require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { aiClue, aiDiscussion, aiVote } = require("./solo-ai");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const supabaseAdmin =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      })
    : null;


const supabaseAuthClient =
  process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      })
    : null;

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.accessToken;
  socket.data.accountId = null;
  if (!token) return next();
  if (!supabaseAuthClient) return next(new Error("Login service unavailable"));
  try {
    const { data, error } = await supabaseAuthClient.auth.getUser(token);
    if (error || !data?.user?.id) return next(new Error("Account authentication failed"));
    socket.data.accountId = data.user.id;
    next();
  } catch (error) {
    next(new Error("Account authentication failed"));
  }
});

app.get("/api/config", (req, res) => {
  res.json({
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY
  });
});

app.use(express.static("public"));

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const rooms = {};
const { attachSkyfall } = require("./skyfall-server");

const ROOM_DATA_DIR = path.join(__dirname, "data");
const ROOM_DATA_FILE = path.join(ROOM_DATA_DIR, "rooms.json");

function saveOnlineRooms() {
  try {
    fs.mkdirSync(ROOM_DATA_DIR, { recursive: true });
    const saved = {};

    for (const [code, room] of Object.entries(rooms)) {
      if (!room || room.mode !== "online") continue;

      if (room.phase === "clues") {
        room.persistedClueRemainingMs = Math.max(
          1000,
          (room.clueTurnDuration || 45000) -
          (Date.now() - (room.clueTurnStartedAt || Date.now()))
        );
      }

      if (room.phase === "voting" && room.voteEndsAt) {
        room.persistedVoteRemainingMs = Math.max(
          1000, room.voteEndsAt - Date.now()
        );
      }

      saved[code] = JSON.parse(JSON.stringify(room, (key, value) => {
        if (key.startsWith("_") || key === "clueTimer" || key === "voteTimer") {
          return undefined;
        }
        return value;
      }));
    }

    const temp = ROOM_DATA_FILE + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(saved), "utf8");
    fs.renameSync(temp, ROOM_DATA_FILE);
  } catch (err) {
    console.error("Room save error:", err.message);
  }
}

function resumeRecoveredRoom(code) {
  const room = rooms[code];
  if (!room || !room.recoveryPending) return;
  if (!room.players.every(p => !p.disconnected)) return;

  room.recoveryPending = false;
  delete room.recoveryExpiresAt;

  if (room.phase === "clues") {
    const player = room.players.find(
      p => p.id === room.currentTurnPlayerId && !p.eliminated
    );

    if (player) {
      const remaining = Math.max(
        1000, room.persistedClueRemainingMs || 45000
      );

      const token = room.clueTurnToken =
        (room.clueTurnToken || 0) + 1;

      room.clueTurnDuration = 45000;
      room.clueTurnStartedAt = Date.now() - (45000 - remaining);

      room.clueTimer = setTimeout(() => {
        if (
          !rooms[code] ||
          room.phase !== "clues" ||
          room.clueTurnToken !== token
        ) return;

        skipOnlineTurn(code, player.id, "TIME UP");
      }, remaining);
    }
  }

  if (room.phase === "voting") {
    startVoteTimer(
      code, Math.max(1000, room.persistedVoteRemainingMs || 35000)
    );
  }

  saveOnlineRooms();
}

function loadOnlineRooms() {
  try {
    if (!fs.existsSync(ROOM_DATA_FILE)) return;

    const saved = JSON.parse(fs.readFileSync(ROOM_DATA_FILE, "utf8"));
    const now = Date.now();

    for (const [code, room] of Object.entries(saved || {})) {
      if (!/^[A-Z0-9]{6}$/.test(code)) continue;
      if (!room || room.mode !== "online") continue;
      if (!Array.isArray(room.players) || !room.players.length) continue;

      const idMap = new Map();

      room.players.forEach((player, index) => {
        const oldId = player.id;
        const newId = "RECOVER_" + code + "_" + index;
        idMap.set(oldId, newId);
        player.id = newId;
        player.disconnected = true;
        player.afk = false;
        player.reconnectExpiresAt = now + 300000;
      });

      const remap = id => idMap.get(id) || id;

      room.host = remap(room.host);
      if (room.shadow) room.shadow = remap(room.shadow);
      if (room.currentTurnPlayerId) {
        room.currentTurnPlayerId = remap(room.currentTurnPlayerId);
      }
      if (Array.isArray(room.turnOrder)) {
        room.turnOrder = room.turnOrder.map(remap);
      }

      const clues = {};
      for (const [id, clue] of Object.entries(room.clues || {})) {
        clues[remap(id)] = clue;
      }
      room.clues = clues;

      const votes = {};
      for (const [id, target] of Object.entries(room.votes || {})) {
        votes[remap(id)] = remap(target);
      }
      room.votes = votes;

      room.reconnectTokens = room.reconnectTokens || {};
      room.clueTimer = null;
      room.voteTimer = null;
      room.recoveryPending = true;
      room.recoveryExpiresAt = now + 300000;

      rooms[code] = room;
    }

    console.log("Restored online rooms:", Object.keys(rooms).length);
  } catch (err) {
    console.error("Room load error:", err.message);
  }
}

let isShuttingDown = false;

function issueReconnect(socket,room,player){
 if(room.mode==="solo") return;
 room.reconnectTokens=room.reconnectTokens||{};
 player.reconnectKey=player.reconnectKey||crypto.randomBytes(16).toString("hex");
 const token=crypto.randomBytes(32).toString("hex");
 room.reconnectTokens[player.reconnectKey]=token;
 socket.emit("reconnectInfo",{
  roomCode:Object.keys(rooms).find(code=>rooms[code]===room),
  playerKey:player.reconnectKey,
  token
 });
}

function publicPlayers(room){
 return room.players.map(({reconnectKey,reconnectExpiresAt,accountId,...player})=>({
  ...player,
  avatar:player.avatar||"🥷",
  characterId:player.characterId||"kairo",
  level:Math.max(1,Number(player.level)||1),
  xp:Math.max(0,Number(player.xp)||0),
  rank:player.rank||getShadowRank(player.xp),
  selectedTitle:player.selectedTitle||null,
  isHost:player.id===room.host,
  connectionStatus:player.disconnected?"RECONNECTING":"ONLINE",
  reconnectSeconds:player.disconnected
   ?Math.max(0,Math.ceil(((reconnectExpiresAt||Date.now())-Date.now())/1000))
   :0
 }));
}

const SHADOW_TITLE_ACHIEVEMENTS = {
 "FIRST WINNER":"first_win",
 "SPY HUNTER":"spy_hunter",
 "SURVIVOR":"survivor",
 "LEGEND":"legend"
};

function getShadowRank(xp){
 xp=Math.max(0,Number(xp)||0);
 if(xp>=40000)return "LEGEND";
 if(xp>=25000)return "MASTER";
 if(xp>=15000)return "DIAMOND";
 if(xp>=10000)return "PLATINUM";
 if(xp>=6000)return "GOLD";
 if(xp>=3000)return "SILVER";
 if(xp>=1000)return "BRONZE";
 return "ROOKIE";
}

async function loadPlayerIdentity(accountId){
 if(!supabaseAdmin||!accountId)return {};
 try{
  const {data,error}=await supabaseAdmin.from("profiles")
   .select("avatar,level,xp,selected_title,favorite_character")
   .eq("id",accountId).maybeSingle();
  if(error)throw error;
  if(!data)return {};
  const xp=Math.max(0,Number(data.xp)||0);
  return {
   avatar:data.avatar||"🥷",
   characterId:data.favorite_character||"kairo",
   level:Math.max(1,Number(data.level)||1),
   xp,
   rank:getShadowRank(xp),
   selectedTitle:Object.prototype.hasOwnProperty.call(SHADOW_TITLE_ACHIEVEMENTS,data.selected_title)
    ?data.selected_title:null
  };
 }catch(error){
  console.error("Player identity load failed:",error.message);
  return {};
 }
}

async function loadSelectedTitle(accountId){
 if(!supabaseAdmin||!accountId)return null;
 try{
  const {data,error}=await supabaseAdmin
   .from("profiles")
   .select("selected_title")
   .eq("id",accountId)
   .maybeSingle();
  if(error)throw error;
  return Object.prototype.hasOwnProperty.call(SHADOW_TITLE_ACHIEVEMENTS,data?.selected_title)
   ?data.selected_title:null;
 }catch(error){
  console.error("Player title load failed:",error.message);
  return null;
 }
}

async function translateSoloText(text, language) {
 if(language !== "hi") return text;
 try {
  const url="https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=hi&dt=t&q="+encodeURIComponent(text);
  const response=await fetch(url);
  if(!response.ok) return text;
  const data=await response.json();
  return data[0].map(part=>part[0]).join("");
 } catch(e) { return text; }
}

const words = [
  { category: "SPORTS", word: "GOLF" },
  { category: "SPORTS", word: "CRICKET" },
  { category: "SPORTS", word: "FOOTBALL" },
  { category: "SPORTS", word: "TENNIS" },
  { category: "SPORTS", word: "BOXING" },
  { category: "FOOD", word: "RICE" },
  { category: "FOOD", word: "PIZZA" },
  { category: "FOOD", word: "BURGER" },
  { category: "FOOD", word: "BREAD" },
  { category: "FOOD", word: "NOODLES" },
  { category: "ANIMALS", word: "LION" },
  { category: "ANIMALS", word: "TIGER" },
  { category: "ANIMALS", word: "ELEPHANT" },
  { category: "ANIMALS", word: "MONKEY" },
  { category: "ANIMALS", word: "DOLPHIN" },
  { category: "FRUITS", word: "PEAR" },
  { category: "FRUITS", word: "MANGO" },
  { category: "FRUITS", word: "APPLE" },
  { category: "FRUITS", word: "BANANA" },
  { category: "FRUITS", word: "GRAPES" },
  { category: "PLACES", word: "PARK" },
  { category: "PLACES", word: "SCHOOL" },
  { category: "PLACES", word: "HOSPITAL" },
  { category: "PLACES", word: "AIRPORT" },
  { category: "PLACES", word: "BEACH" },
  { category: "OBJECTS", word: "LAMP" },
  { category: "OBJECTS", word: "MIRROR" },
  { category: "OBJECTS", word: "CAMERA" },
  { category: "OBJECTS", word: "CLOCK" },
  { category: "OBJECTS", word: "UMBRELLA" },
  { category: "VEHICLES", word: "BIKE" },
  { category: "VEHICLES", word: "CAR" },
  { category: "VEHICLES", word: "TRAIN" },
  { category: "VEHICLES", word: "AIRPLANE" },
  { category: "VEHICLES", word: "BICYCLE" },
  { category: "NATURE", word: "MOUNTAIN" },
  { category: "NATURE", word: "RIVER" },
  { category: "NATURE", word: "FOREST" },
  { category: "NATURE", word: "DESERT" },
  { category: "NATURE", word: "OCEAN" },
  { category: "PROFESSIONS", word: "DOCTOR" },
  { category: "PROFESSIONS", word: "TEACHER" },
  { category: "PROFESSIONS", word: "POLICE" },
  { category: "PROFESSIONS", word: "FARMER" },
  { category: "PROFESSIONS", word: "CHEF" },
  { category: "TECHNOLOGY", word: "PHONE" },
  { category: "TECHNOLOGY", word: "LAPTOP" },
  { category: "TECHNOLOGY", word: "ROBOT" },
  { category: "TECHNOLOGY", word: "KEYBOARD" },
  { category: "TECHNOLOGY", word: "TELEVISION" },
  { category: "HOUSEHOLD", word: "PILLOW" },
  { category: "HOUSEHOLD", word: "SOFA" },
  { category: "HOUSEHOLD", word: "REFRIGERATOR" },
  { category: "HOUSEHOLD", word: "BUCKET" },
  { category: "HOUSEHOLD", word: "FAN" },
  { category: "WEATHER", word: "RAIN" },
  { category: "WEATHER", word: "THUNDER" },
  { category: "WEATHER", word: "RAINBOW" },
  { category: "WEATHER", word: "SNOW" },
  { category: "WEATHER", word: "WIND" },
  { category: "MUSIC", word: "GUITAR" },
  { category: "MUSIC", word: "PIANO" },
  { category: "MUSIC", word: "DRUM" },
  { category: "MUSIC", word: "FLUTE" },
  { category: "MUSIC", word: "MICROPHONE" }
];

const socketRateLimits = {
 createRoom:{window:10000,max:3},
 createSoloRoom:{window:10000,max:3},
 joinRoom:{window:10000,max:6},
 reconnectRoom:{window:10000,max:5},
 translateClue:{window:10000,max:5},
 toggleReady:{window:3000,max:5},
 kickPlayer:{window:5000,max:4},
 startGame:{window:5000,max:3},
 submitClue:{window:3000,max:3},
 startVoting:{window:5000,max:3},
 submitVote:{window:5000,max:3},
 activateUltimate:{window:3000,max:2},
 playAgain:{window:5000,max:3},
 claimDailyMission:{window:5000,max:3},
 equipTitle:{window:5000,max:4},
 leaveRoom:{window:3000,max:3},
 "voice:signal":{window:10000,max:50}
};

function allowSocketAction(socket,event){
 const rule=socketRateLimits[event];
 if(!rule)return true;
 const now=Date.now();
 socket._actionLimits=socket._actionLimits||{};
 const entry=socket._actionLimits[event]||{start:now,count:0};
 if(now-entry.start>=rule.window){
  entry.start=now;
  entry.count=0;
 }
 entry.count++;
 socket._actionLimits[event]=entry;
 if(entry.count<=rule.max)return true;
 if(event!=="voice:signal"){
  socket.emit("errorMessage","Too many requests. Please wait a moment.");
 }
 return false;
}

function generateRoomCode(){
 let code;
 do{
  code=Math.random().toString(36).substring(2,8).toUpperCase();
 }while(rooms[code]);
 return code;
}

function findRoom(id) {
  return Object.keys(rooms).find(code =>
    rooms[code].players.some(p => p.id === id)
  );
}


function clearVoteTimer(room) {
 if (room?.voteTimer) {
  clearTimeout(room.voteTimer);
  room.voteTimer = null;
 }
 if (room) room.voteEndsAt = null;
}
async function awardMatchRewards(room) {
  if (!supabaseAdmin || !room || !room.lastGameResult || room.rewardStarted) return;

  const winner = String(room.lastGameResult.winner || "").toUpperCase();
  const detectivesWon = ["DETECTIVES", "INSIDERS"].includes(winner);
  const spyWon = ["SPY", "SHADOW"].includes(winner);
  if (!detectivesWon && !spyWon) return;

  room.matchId ||= crypto.randomUUID();
  room.rewardedAccounts ||= [];
  room.missionTrackedAccounts ||= [];
  room.rewardStarted = true;

  try {
    for (const player of room.players || []) {
      if (!player.accountId || player.isAI) continue;

      const role = player.id === room.shadow ? "SPY" : "DETECTIVE";
      const won = role === "SPY" ? spyWon : detectivesWon;
      const outcome = won ? "WIN" : "LOSS";

      // Record mission progress once per account and match.
      if (!room.missionTrackedAccounts.includes(player.accountId)) {
        const missionResult = await supabaseAdmin.rpc("record_daily_mission_match", {
          p_match_id: room.matchId,
          p_player_id: player.accountId,
          p_outcome: outcome
        });

        if (missionResult.error) {
          console.error("Daily mission progress failed:", missionResult.error.message);
        } else {
          room.missionTrackedAccounts.push(player.accountId);
        }
      }

      if (room.rewardedAccounts.includes(player.accountId)) continue;

      const xp = room.mode === "solo" ? (won ? 50 : 25) : (won ? 100 : 40);
      const { data, error } = await supabaseAdmin.rpc("award_match_result", {
        p_match_id: room.matchId,
        p_player_id: player.accountId,
        p_username: player.username,
        p_mode: room.mode === "solo" ? "practice" : "online",
        p_role: role,
        p_outcome: outcome,
        p_xp: xp
      });

      if (error) {
        console.error("Match reward failed:", error.message);
        continue;
      }

      if (data?.awarded || data?.reason === "already_awarded") {
        room.rewardedAccounts.push(player.accountId);
        const achievementResult = await supabaseAdmin.rpc("unlock_player_achievements", {
          p_player_id: player.accountId
        });

        if (achievementResult.error) {
          console.error("Achievement unlock failed:", achievementResult.error.message);
        } else {
          const unlockedIds = achievementResult.data?.unlocked || [];

          if (Array.isArray(unlockedIds) && unlockedIds.length) {
            const { data: unlockedBadges, error: badgeError } = await supabaseAdmin
              .from("achievements")
              .select("id,title,description,icon,rarity,xp_reward")
              .in("id", unlockedIds);

            if (badgeError) {
              console.error("Achievement details failed:", badgeError.message);
            } else if (unlockedBadges?.length) {
              io.to(player.id).emit("achievementUnlocked", {
                achievements: unlockedBadges,
                xpAdded: achievementResult.data?.xp_added || 0,
                totalXP: achievementResult.data?.total_xp || 0
              });
            }
          }
        }

        // Refresh the player's public identity after match and achievement XP.
        const latestIdentity=await loadPlayerIdentity(player.accountId);
        Object.assign(player,latestIdentity);
        const roomCode=Object.keys(rooms).find(code=>rooms[code]===room);
        if(roomCode)sendPlayers(roomCode);
      }
    }
  } catch (error) {
    console.error("Match reward error:", error.message);
  } finally {
    room.rewardStarted = false;
    if (room.mode === "online") saveOnlineRooms();
  }
}

function getUltimateEnergy(room,playerId){
 if(!room)return 0;
 room.ultimateEnergy ||= {};
 return Math.max(0,Math.min(100,Number(room.ultimateEnergy[playerId])||0));
}
function setUltimateEnergy(room,playerId,energy,reason){
 if(!room||!playerId)return;
 room.ultimateEnergy ||= {};
 const value=Math.max(0,Math.min(100,Number(energy)||0));
 room.ultimateEnergy[playerId]=value;
 io.to(playerId).emit("ultimateEnergyUpdate",{energy:value,reason:reason||""});
}
function addUltimateEnergy(room,playerId,amount,reason){
 setUltimateEnergy(room,playerId,getUltimateEnergy(room,playerId)+amount,reason);
}
function broadcastGameResult(code,data){
 const room=rooms[code];
 if(!room)return;
 room.lastGameResult=data;
 room.ultimateEnergy={};
 room.ultimateCooldowns={};
 room.players.forEach(p=>io.to(p.id).emit("ultimateEnergyUpdate",{energy:0,reason:"MATCH ENDED"}));
 room.matchId ||= crypto.randomUUID();
 room.rewardedAccounts ||= [];
 data.matchId = room.matchId;
 io.to(code).emit("gameResult",data);
 awardMatchRewards(room);
}

function getValidVotes(room){
 if(!room||!Array.isArray(room.players))return [];
 const votes=room.votes||{};
 return Object.entries(votes).flatMap(([voterId,targetId])=>{
  const voter=room.players.find(p=>p.id===voterId);
  const target=room.players.find(p=>p.id===targetId);
  if(!voter||!target||voter.eliminated||target.eliminated||
     voter.disconnected||voter.afk||target.disconnected||target.afk)return [];
  return [{voter,target}];
 });
}
function startVoteTimer(code, durationMs = 35000) {
 const room = rooms[code];
 if (!room) return;

 clearVoteTimer(room);
 durationMs = Math.max(1000, Number(durationMs) || 35000);
 room.voteEndsAt = Date.now() + durationMs;

 room.voteTimer = setTimeout(() => {
  if (!rooms[code] || room.phase !== "voting") return;
  room.voteEndsAt = null;

  const eligible = room.players.filter(
   p => !p.eliminated && (p.isAI || (!p.disconnected && !p.afk))
  );

  eligible.filter(p => !room.votes[p.id]).forEach(p => {
   io.to(code).emit("voteAbstainUpdate", { voter: p.username });
  });

  if (room.mode === "solo") finishShadowVoting(code, true);
  else finishOnlineVoting(code);
 }, durationMs);
}

function finishOnlineVoting(code){
 const room=rooms[code];
 if(!room||room.mode==="solo"||room.phase!=="voting")return;
 clearVoteTimer(room);

 const counts={};
 getValidVotes(room).forEach(({target})=>{
  counts[target.username]=(counts[target.username]||0)+1;
 });

 const highest=Math.max(0,...Object.values(counts));
 const leaders=Object.keys(counts).filter(name=>counts[name]===highest);

 if(highest===0||leaders.length!==1){
  io.to(code).emit("onlineVoteResult",{
   tie:highest>0,
   noVotes:highest===0,
   votes:counts
  });
  startOnlineRound(code);
  return;
 }

 const eliminated=room.players.find(p=>p.username===leaders[0]&&!p.eliminated);
 if(!eliminated){startOnlineRound(code);return;}

 eliminated.eliminated=true;
 const caught=eliminated.id===room.shadow;
 const active=room.players.filter(p=>!p.eliminated);

 if(caught){
  room.phase="finished";
  broadcastGameResult(code,{
   spy:eliminated.username,
   spyWord:room.spyWord,
   detectiveWord:room.detectiveWord,
   word:room.spyWord,
   votes:counts,
   eliminated:eliminated.username,
   caught:true,
   tie:false,
   winner:"DETECTIVES"
  });
  return;
 }

 io.to(code).emit("playerEliminated",{
  username:eliminated.username,
  players:room.players.map(p=>({
   id:p.id,username:p.username,
   eliminated:!!p.eliminated,
   offline:!!p.disconnected
  }))
 });

 if(active.length<=2){
  const spy=room.players.find(p=>p.id===room.shadow);
  room.phase="finished";
  broadcastGameResult(code,{
   spy:spy?.username||"Unknown",
   spyWord:room.spyWord,
   detectiveWord:room.detectiveWord,
   word:room.spyWord,
   votes:counts,
   eliminated:eliminated.username,
   caught:false,
   tie:false,
   winner:"SPY"
  });
  return;
 }
 startOnlineRound(code);
}

function clearClueTimer(room){
 if(room?.clueTimer){clearTimeout(room.clueTimer);room.clueTimer=null;}
}

function clearRoomTimers(room){
 if(!room)return;
 clearClueTimer(room);
 clearVoteTimer(room);
 for(const p of room.players||[]){
  if(p._reconnectTimer){
   clearTimeout(p._reconnectTimer);
   p._reconnectTimer=null;
  }
 }
}

function destroyRoom(code){
 const room=rooms[code];
 if(!room)return;
 clearRoomTimers(room);
 delete rooms[code];
}

function shufflePlayers(players){
 const list=[...players];
 for(let i=list.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [list[i],list[j]]=[list[j],list[i]];
 }
 return list;
}

function beginOnlineVoting(code){
 const room=rooms[code];
 if(!room||room.mode==="solo"||room.phase!=="clues")return;
 clearClueTimer(room);
 room.phase="voting";
 room.currentTurnPlayerId=null;
 room.votes={};
 const active=room.players.filter(p=>!p.eliminated);
 io.to(code).emit("votingStarted",active.map(p=>p.username));
 startVoteTimer(code);
}

function skipOnlineTurn(code,playerId,reason){
 const room=rooms[code];
 if(!room||room.mode==="solo"||room.phase!=="clues"||room.currentTurnPlayerId!==playerId)return;
 const player=room.players.find(p=>p.id===playerId);
 if(!player)return;
 clearClueTimer(room);
 room.clues[playerId]={
  username:player.username,
  clue:reason==="AFK"?"NO HINT · AFK":reason==="OFFLINE"?"NO HINT · OFFLINE":"NO HINT · TIME UP"
 };
 io.to(code).emit("cluesUpdate",Object.values(room.clues));
 io.to(code).emit("voiceTurnEnded",{playerId});
 io.to(code).emit("turnSkipped",{playerId,username:player.username,reason});
 room.clueIndex++;
 room.currentTurnPlayerId=null;
 room.clueTurnToken=(room.clueTurnToken||0)+1;
 setTimeout(()=>emitOnlineTurn(code),150);
}

function emitOnlineTurn(code) {
  const room = rooms[code];
  if (!room || room.mode === "solo" || room.phase !== "clues") return;

  clearClueTimer(room);

  if (room.clueIndex >= room.turnOrder.length) {
    room.phase = "discussion";
    room.currentTurnPlayerId = null;
    io.to(code).emit("cluesComplete");
    return;
  }

  const playerId = room.turnOrder[room.clueIndex];
  const player = room.players.find(p => p.id === playerId && !p.eliminated);

  if (!player) {
    room.clueIndex++;
    return emitOnlineTurn(code);
  }

  room.currentTurnPlayerId = player.id;
  const token = room.clueTurnToken = (room.clueTurnToken || 0) + 1;
  if(player.disconnected||player.afk){
    skipOnlineTurn(code,player.id,player.disconnected?"OFFLINE":"AFK");
    return;
  }

  room.clueTurnStartedAt=Date.now();
  room.clueTurnDuration=45000;
  io.to(code).emit("clueTurn", {
    username: player.username,
    playerId: player.id,
    index: room.clueIndex + 1,
    total: room.turnOrder.length,
    duration: 45,
    round: room.round,
    voiceOnly: true,
    offline: !!player.offline
  });

  room.clueTimer = setTimeout(() => {
    if (!rooms[code] || room.phase !== "clues" || room.clueTurnToken !== token) return;
    skipOnlineTurn(code,player.id,"TIME UP");
  }, 45000);
}

function startOnlineRound(code){
 const room=rooms[code];
 if(!room||room.mode==="solo"||room.phase==="finished")return;
 clearClueTimer(room);
 clearVoteTimer(room);

 const active=room.players.filter(p=>!p.eliminated);
 if(active.length<=2){
  const spy=room.players.find(p=>p.id===room.shadow);
  room.phase="finished";
  broadcastGameResult(code,{
   spy:spy?.username||"Unknown",
   spyWord:room.spyWord,
   detectiveWord:room.detectiveWord,
   word:room.spyWord,
   votes:{},eliminated:null,caught:false,tie:false,winner:"SPY"
  });
  return;
 }

 room.round=(room.round||0)+1;
 room.phase="clues";
 room.clues={};
 room.votes={};
 room.clueIndex=0;
 room.turnOrder=shufflePlayers(active).map(p=>p.id);
 room.currentTurnPlayerId=null;

 io.to(code).emit("onlineNewRound",{
  round:room.round,
  players:room.players.map(p=>({
   id:p.id,username:p.username,
   eliminated:!!p.eliminated,
   offline:!!p.offline
  }))
 });
 emitOnlineTurn(code);
}

function emitClueTurn(code,player,index,total){
 const room=rooms[code];
 if(!room||room.phase!=="clues"||!player)return;

 if(room.mode!=="solo"){
  emitOnlineTurn(code);
  return;
 }

 clearClueTimer(room);
 room.clueTurnToken=(room.clueTurnToken||0)+1;
 const token=room.clueTurnToken;
 io.to(code).emit("clueTurn",{
  username:player.username,index,total,duration:40
 });

 room.clueTimer=setTimeout(()=>{
  if(!rooms[code]||room.phase!=="clues"||room.clueTurnToken!==token)return;
  const active=room.players.filter(p=>!p.eliminated);
  if(active[room.clueIndex]?.id!==player.id)return;
  if(!room.clues[player.id]){
   room.clues[player.id]={username:player.username,clue:"No hint (time up)"};
   io.to(code).emit("cluesUpdate",Object.values(room.clues));
  }
  room.clueIndex++;
  advanceSoloClues(code);
 },40000);
}
function sendPlayers(code){
 if(rooms[code]){
  io.to(code).emit("playerUpdate",publicPlayers(rooms[code]));
 }
}

function resetRoom(code) {
  const room = rooms[code];
  if (!room) return;

  clearClueTimer(room);
  clearVoteTimer(room);
  room.phase = "lobby";
  room.lastGameResult=null;
  room.matchId = null;
  room.rewardedAccounts = [];
  room.rewardStarted = false;
  room.clueTurnStartedAt=null;
  room.clueTurnDuration=0;
  room.currentTurnPlayerId=null;
  room.round = 1;
  room.players.forEach(p => p.eliminated = false);
  room.word = null;
  room.category = null;
  room.shadow = null;
  room.clues = {};
  room.clueIndex = 0;
  room.votes = {};
  room.ultimateEnergy = {};
  room.ultimateCooldowns = {};
  room.players.forEach(p=>io.to(p.id).emit("ultimateEnergyUpdate",{energy:0,reason:"NEW MATCH"}));

  io.to(code).emit("gameReset", {
    players: publicPlayers(room),
    host: room.host
  });

  sendPlayers(code);
}

function finishShadowVoting(code,force=false){
 const room=rooms[code];
 if(!room||room.mode!=="solo"||room.phase!=="voting")return;

 const active=room.players.filter(p=>!p.eliminated);
 const spy=room.players.find(p=>p.id===room.shadow);
 if(!spy)return;

 const validVotes=getValidVotes(room);
 const eligible=active.filter(p=>p.isAI||(!p.disconnected&&!p.afk));

 if(!force&&validVotes.length<eligible.length)return;
 clearVoteTimer(room);

 if(!validVotes.length){
  if(active.length===2){
   room.phase="finished";
   broadcastGameResult(code,{
    spy:spy.username,word:room.word,votes:{},
    eliminated:null,caught:false,tie:false,winner:"SHADOW"
   });
   return;
  }
  room.round=(room.round||1)+1;
  room.phase="clues";
  room.clues={};
  room.votes={};
  room.clueIndex=0;
  io.to(code).emit("soloNewRound",{
   round:room.round,
   players:room.players.map(p=>({
    id:p.id,username:p.username,isAI:!!p.isAI,
    avatar:p.avatar||"",personality:p.personality||"",
    eliminated:!!p.eliminated
   }))
  });
  advanceSoloClues(code);
  return;
 }

 const counts={};
 validVotes.forEach(({target})=>{
  counts[target.username]=(counts[target.username]||0)+1;
 });

 const detectives=active.filter(p=>p.id!==room.shadow);
 const spyVotes=counts[spy.username]||0;
 const maxVotes=Math.max(0,...detectives.map(p=>counts[p.username]||0));

 if(!detectives.length||active.length===2){
  room.phase="finished";
  broadcastGameResult(code,{
   spy:spy.username,word:room.word,votes:counts,
   eliminated:null,caught:false,tie:false,winner:"SHADOW"
  });
  return;
 }

 if(spyVotes>maxVotes){
  room.phase="finished";
  broadcastGameResult(code,{
   spy:spy.username,word:room.word,votes:counts,
   eliminated:spy.username,caught:true,tie:false,winner:"INSIDERS"
  });
  return;
 }

 const leaders=detectives.filter(p=>(counts[p.username]||0)===maxVotes);
 if(maxVotes>0&&leaders.length){
  const out=leaders[Math.floor(Math.random()*leaders.length)];
  out.eliminated=true;
  io.to(code).emit("playerEliminated",{
   username:out.username,
   players:room.players.map(p=>({
    id:p.id,username:p.username,isAI:!!p.isAI,
    avatar:p.avatar||"",personality:p.personality||"",
    eliminated:!!p.eliminated
   }))
  });
 }

 if(room.players.filter(p=>!p.eliminated).length<=2){
  room.phase="finished";
  broadcastGameResult(code,{
   spy:spy.username,word:room.word,votes:counts,
   eliminated:leaders[0]?.username||null,
   caught:false,tie:false,winner:"SHADOW"
  });
  return;
 }

 room.round=(room.round||1)+1;
 room.phase="clues";
 room.clues={};
 room.votes={};
 room.clueIndex=0;
 io.to(code).emit("soloNewRound",{
  round:room.round,
  players:room.players.map(p=>({
   id:p.id,username:p.username,isAI:!!p.isAI,
   avatar:p.avatar||"",personality:p.personality||"",
   eliminated:!!p.eliminated
  }))
 });
 advanceSoloClues(code);
}

function advanceSoloClues(code) {
 const room=rooms[code];
 if(!room||room.phase!=="clues")return;
 const active=room.players.filter(p=>!p.eliminated);
 if(room.clueIndex>=active.length){
  clearClueTimer(room);
  room.phase="discussion";
  io.to(code).emit("cluesComplete");
  active.filter(p=>p.isAI).forEach((bot,i)=>setTimeout(()=>{
   if(room.phase==="discussion")translateSoloText(aiDiscussion(room,bot),room.language).then(message=>{if(room.phase==="discussion")io.to(code).emit("aiDiscussionMessage",{username:bot.username,message});});
  },2500+i*5000));
  if(room.mode==="solo"){
   setTimeout(()=>{
    if(room.phase==="discussion")beginSoloVoting(code);
   },30000);
  }
  return;
 }
 const player=active[room.clueIndex];
 emitClueTurn(code,player,room.clueIndex+1,active.length);
 if(!player.isAI)return;
 setTimeout(()=>{
  if(!rooms[code]||room.phase!=="clues")return;
  translateSoloText(aiClue(room,player),room.language).then(clue=>{
   if(room.phase!=="clues")return;
   clearClueTimer(room);
   room.clues[player.id]={username:player.username,clue};
   io.to(code).emit("cluesUpdate",Object.values(room.clues));
   room.clueIndex++;
   advanceSoloClues(code);
  });
 },5000);
}

function beginSoloVoting(code){
 const room=rooms[code];
 if(!room||room.mode!=="solo"||room.phase!=="discussion")return;
 const active=room.players.filter(p=>!p.eliminated);
 room.phase="voting";
 room.votes={};
 io.to(code).emit("votingStarted",active.map(p=>p.username));
 startVoteTimer(code);
 active.filter(p=>p.isAI).forEach((bot,i)=>setTimeout(()=>{
  if(room.phase!=="voting"||room.votes[bot.id])return;
  const target=aiVote(room,bot);
  room.votes[bot.id]=target;
  const chosen=room.players.find(p=>p.id===target);
  io.to(code).emit("aiVoteUpdate",{voter:bot.username,target:chosen?.username||""});
  finishShadowVoting(code);
 },6000+i*6000));
}

io.on("connection", socket => {
  attachSkyfall(socket, io);

  socket.on("translateClue", async data => {
    if(!allowSocketAction(socket,"translateClue")) return;
    if (!data || typeof data.text !== "string") return;
    if(data.text.length>500) return;
    const text = data.text.trim();
    const target = data.target === "hi" ? "hi" : "en";
    if (!text) return;
    try {
      const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + target + "&dt=t&q=" + encodeURIComponent(text);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Translation service unavailable");
      const result = await response.json();
      const translated = result[0].map(part => part[0]).join("");
      socket.emit("clueTranslated", { original: text, translated, target, requestId: data.requestId });
    } catch (error) {
      socket.emit("clueTranslated", { original: text, error: "Translation failed. Please try again.", requestId: data.requestId });
    }
  });


  console.log("Player connected:", socket.id);

  socket.on("reconnectRoom",data=>{
    if(!allowSocketAction(socket,"reconnectRoom")) return;
    if(!data||typeof data.roomCode!=="string"||
       typeof data.playerKey!=="string"||typeof data.token!=="string") return;

    if(!/^[A-Z0-9]{6}$/.test(data.roomCode) ||
       data.playerKey.length>64 || data.token.length>128){
      return socket.emit("reconnectFailed");
    }
    const code=data.roomCode.toUpperCase();
    const room=rooms[code];
    if(!room||room.mode==="solo") return socket.emit("reconnectFailed");

    const player=room.players.find(p=>p.reconnectKey===data.playerKey);
    if(!player||room.reconnectTokens?.[data.playerKey]!==data.token||
       !player.disconnected||Date.now()>player.reconnectExpiresAt){
      return socket.emit("reconnectFailed");
    }

    if ((player.accountId || null) !== (socket.data.accountId || null)) {
      return socket.emit("reconnectFailed");
    }

    const oldId=player.id;
    player.id=socket.id;
    if(player._reconnectTimer){clearTimeout(player._reconnectTimer);player._reconnectTimer=null;}
    player.disconnected=false;
    player.afk=false;
    player.lastActivityAt=Date.now();
    delete player.reconnectExpiresAt;

    if(room.turnOrder) room.turnOrder=room.turnOrder.map(id=>id===oldId?socket.id:id);
    if(room.shadow===oldId) room.shadow=socket.id;
    if(room.currentTurnPlayerId===oldId) room.currentTurnPlayerId=socket.id;

    if(room.clues?.[oldId]){
      room.clues[socket.id]=room.clues[oldId];
      delete room.clues[oldId];
    }
    if(room.votes?.[oldId]){
      room.votes[socket.id]=room.votes[oldId];
      delete room.votes[oldId];
    }
    Object.keys(room.votes||{}).forEach(voterId=>{
      if(room.votes[voterId]===oldId) room.votes[voterId]=socket.id;
    });
    if(room.host===oldId) room.host=socket.id;

    socket.join(code);
    issueReconnect(socket,room,player);
    socket.emit("roomJoined",{
      roomCode:code,
      players:publicPlayers(room),
      host:room.host,
      reconnected:true
    });
    sendPlayers(code);
    resumeRecoveredRoom(code);

    if(room.phase==="finished"&&room.lastGameResult){
      socket.emit("gameResult",room.lastGameResult);
      return;
    }

    if(room.phase!=="lobby"&&room.phase!=="finished"){
      socket.emit("gameStarted",{players:room.players.map(p=>p.username)});
      const isShadow=player.id===room.shadow;
      socket.emit("yourRole",{
        role:isShadow?"SHADOW":"INSIDER",
        category:isShadow?"":room.category,
        word:isShadow?"":room.word
      });
      socket.emit("cluesUpdate",Object.values(room.clues||{}));

      if(room.phase==="clues"){
        const current=room.players.find(p=>p.id===room.currentTurnPlayerId);
        if(current){
          socket.emit("clueTurn",{
            username:current.username,
            playerId:current.id,
            index:(room.clueIndex||0)+1,
            total:room.turnOrder?.length||room.players.length,
            duration:Math.max(1,Math.ceil(((room.clueTurnDuration||45000)-(Date.now()-(room.clueTurnStartedAt||Date.now())))/1000)),
            round:room.round||1,
            voiceOnly:true
          });
        }
      }else if(room.phase==="discussion"){
        socket.emit("cluesComplete");
      }else if(room.phase==="voting"){
        socket.emit("cluesComplete");
        socket.emit("votingStarted",room.players.filter(p=>!p.eliminated).map(p=>p.username));
        Object.entries(room.votes||{}).forEach(([voterId,targetId])=>{
          const voter=room.players.find(p=>p.id===voterId);
          const target=room.players.find(p=>p.id===targetId);
          if(voter&&target){
            socket.emit("votePublicUpdate",{voter:voter.username,target:target.username});
          }
          if(voterId===socket.id) socket.emit("voteReceived");
        });
      }
    }
  });

  socket.on("equipCharacter", async characterId => {
    if(!allowSocketAction(socket,"equipCharacter"))return;
    const allowed={kairo:1,raiden:5,akira:10,renji:15,kazan:20,zero:30};
    if(typeof characterId!=="string"||!Object.prototype.hasOwnProperty.call(allowed,characterId)){
      return socket.emit("errorMessage","Invalid character.");
    }
    const accountId=socket.data.accountId;
    if(!accountId||!supabaseAdmin){
      return socket.emit("errorMessage","Sign in with Google to sync your character.");
    }
    try{
      const identity=await loadPlayerIdentity(accountId);
      if((identity.level||1)<allowed[characterId]){
        return socket.emit("errorMessage","Unlock this character by reaching Level "+allowed[characterId]+".");
      }
      const {data,error}=await supabaseAdmin.from("profiles")
        .update({favorite_character:characterId})
        .eq("id",accountId).select("id").maybeSingle();
      if(error)throw error;
      if(!data)return socket.emit("errorMessage","Character could not be saved.");
      const code=findRoom(socket.id);
      if(code&&rooms[code]){
        const player=rooms[code].players.find(p=>p.id===socket.id);
        if(player)player.characterId=characterId;
        sendPlayers(code);
      }
      socket.emit("characterEquipped",{characterId});
    }catch(error){
      console.error("Equip character failed:",error.message);
      socket.emit("errorMessage","Could not equip character. Please try again.");
    }
  });

  socket.on("equipTitle", async title => {
    if(!allowSocketAction(socket,"equipTitle"))return;
    const accountId=socket.data.accountId;
    if(!accountId||!supabaseAdmin){
      return socket.emit("errorMessage","Sign in with Google to equip titles.");
    }

    if(title!==null && (typeof title!=="string" || !SHADOW_TITLE_ACHIEVEMENTS[title])){
      return socket.emit("errorMessage","Invalid player title.");
    }

    try{
      if(title){
        const achievementId=SHADOW_TITLE_ACHIEVEMENTS[title];
        const {data,error}=await supabaseAdmin
          .from("player_achievements")
          .select("achievement_id")
          .eq("player_id",accountId)
          .eq("achievement_id",achievementId)
          .maybeSingle();

        if(error)throw error;
        if(!data)return socket.emit("errorMessage","Unlock this achievement before equipping its title.");
      }

      const {error:updateError}=await supabaseAdmin
        .from("profiles")
        .update({selected_title:title})
        .eq("id",accountId);

      if(updateError)throw updateError;

      const code=findRoom(socket.id);
      if(code&&rooms[code]){
        const player=rooms[code].players.find(p=>p.id===socket.id);
        if(player)player.selectedTitle=title;
        sendPlayers(code);
      }

      socket.emit("titleEquipped",{selectedTitle:title});
    }catch(error){
      console.error("Equip title failed:",error.message);
      socket.emit("errorMessage","Could not equip title. Please try again.");
    }
  });

  socket.on("createRoom", async username => {
    if(!allowSocketAction(socket,"createRoom")) return;
    if (typeof username !== "string") return;

    username = username.trim().slice(0, 18);
    if (!username) {
      return socket.emit("errorMessage", "Enter a valid username!");
    }

    const code = generateRoomCode();

    rooms[code] = {
      host: socket.id,
      players: [{ id: socket.id, username, accountId: socket.data.accountId || null, ready: false, lastActivityAt: Date.now(), afk: false }],
      mode: "online",
      maxPlayers: 8,
      reconnectTokens: {},
      phase: "lobby",
      clues: {},
      votes: {}
    };

    socket.join(code);
    Object.assign(rooms[code].players[0],await loadPlayerIdentity(socket.data.accountId));
    issueReconnect(socket,rooms[code],rooms[code].players[0]);
    socket.emit("roomCreated", {
      roomCode: code,
      players: publicPlayers(rooms[code])
    });
  });

  socket.on("createSoloRoom", async (username, language) => {
    if(!allowSocketAction(socket,"createSoloRoom")) return;
    if (typeof username !== "string") return;
    username = username.trim().slice(0, 18);
    if (!username) return socket.emit("errorMessage", "Enter a valid username!");

    const code = generateRoomCode();
    const aiNames = ["KAI", "RAVEN", "ZERO"];
    const players = [{ id: socket.id, username, isAI: false, ready: true, accountId: socket.data.accountId || null }];
    aiNames.forEach((name, i) => {
      players.push({
        id: "AI_" + code + "_" + (i + 1),
        username: name,
        isAI: true,
        personality: ["careful", "analytical", "bold"][i]
      });
    });

    rooms[code] = {
      host: socket.id,
      players,
      mode: "solo",
      language: language === "hi" ? "hi" : "en",
      phase: "lobby",
      clues: {},
      votes: {}
    };

    socket.join(code);
    Object.assign(players[0],await loadPlayerIdentity(socket.data.accountId));
    socket.emit("roomCreated", {
      roomCode: code,
      players:publicPlayers(rooms[code]),
      mode: "solo"
    });
  });

  socket.on("joinRoom", async data => {
    if(!allowSocketAction(socket,"joinRoom")) return;
    if (!data || typeof data.username !== "string" ||
        typeof data.roomCode !== "string") return;

    const username = data.username.trim().slice(0, 18);
    const code = data.roomCode.trim().toUpperCase();
    if(!/^[A-Z0-9]{6}$/.test(code)){
      return socket.emit("errorMessage","Invalid room code!");
    }
    const room = rooms[code];

    if (!username) return socket.emit("errorMessage", "Enter a valid username!");
    if (!room) return socket.emit("errorMessage", "Room not found!");
    if (room.phase !== "lobby") return socket.emit("errorMessage", "Game already started!");
    if (room.players.length >= 8) return socket.emit("errorMessage", "Room is full! Maximum 8 players allowed.");
    if (room.players.some(p => p.username.toLowerCase() === username.toLowerCase())) {
      return socket.emit("errorMessage", "Username already taken!");
    }

    const identity=await loadPlayerIdentity(socket.data.accountId);
    room.players.push({
     id:socket.id,username,accountId:socket.data.accountId||null,
     ...identity,ready:false,lastActivityAt:Date.now(),afk:false
    });
    socket.join(code);
    issueReconnect(socket,room,room.players[room.players.length-1]);

    socket.emit("roomJoined", {
      roomCode: code,
      players: publicPlayers(room),
      host: room.host
    });

    sendPlayers(code);
  });


  socket.on("playerActivity", () => {
    const code=findRoom(socket.id);
    if(!code||!rooms[code]) return;
    const player=rooms[code].players.find(p=>p.id===socket.id);
    if(!player||player.disconnected||player.isAI) return;
    player.lastActivityAt=Date.now();
    if(player.afk){
      player.afk=false;
      sendPlayers(code);
    }
  });

  socket.on("toggleReady", () => {
    if(!allowSocketAction(socket,"toggleReady")) return;
    const code = findRoom(socket.id);
    if (!code) return;
    const room = rooms[code];
    if (room.mode === "solo" || room.phase !== "lobby") return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player || player.isAI || player.disconnected || player.afk) return;
    player.ready = !player.ready;
    sendPlayers(code);
  });

  socket.on("kickPlayer", targetId => {
    if(!allowSocketAction(socket,"kickPlayer")) return;
    const code = findRoom(socket.id);
    if (!code) return;
    const room = rooms[code];
    if (room.host !== socket.id || room.phase !== "lobby") return;
    if (typeof targetId !== "string" || targetId === socket.id) return;
    const target = room.players.find(p => p.id === targetId);
    if (!target || target.isAI) return;
    if(target.reconnectKey) delete room.reconnectTokens?.[target.reconnectKey];
    io.to(targetId).emit("kickedFromRoom", {
      message: "The host removed you from this room."
    });
    const targetSocket = io.sockets.sockets.get(targetId);
    if (targetSocket) targetSocket.leave(code);
    room.players = room.players.filter(p => p.id !== targetId);
    sendPlayers(code);
  });

  socket.on("startGame", () => {
    if(!allowSocketAction(socket,"startGame")) return;
    const code = findRoom(socket.id);
    if (!code) return;

    const room = rooms[code];

    if (room.host !== socket.id) {
      return socket.emit("errorMessage", "Only host can start!");
    }
    if (room.phase !== "lobby") return;

    if (room.mode === "solo") {
      if (room.players.length !== 4) {
        return socket.emit("errorMessage", "Solo mode requires 4 players!");
      }
    } else {
      if (room.players.length < 3 || room.players.length > 8) {
        return socket.emit("errorMessage", "Rooms require 3 to 8 players!");
      }
      if (room.players.some(p => p.disconnected || p.afk)) {
        return socket.emit("errorMessage", "All players must be ONLINE and active!");
      }
      if (!room.players.every(p => p.ready)) {
        return socket.emit("errorMessage", "Everyone must be READY before starting!");
      }
    }

    room.players.forEach(p => p.eliminated = false);
    room.usedWords = room.usedWords || [];

    let availableWords = words.filter(
      item => !room.usedWords.includes(item.word)
    );

    if (!availableWords.length) {
      room.usedWords = [];
      availableWords = words;
    }

    const selected = availableWords[
      Math.floor(Math.random() * availableWords.length)
    ];

    room.usedWords.push(selected.word);
    room.word = selected.word;
    room.category = selected.category;
    room.shadow = room.players[
      Math.floor(Math.random() * room.players.length)
    ].id;

    room.phase = "clues";
    room.clues = {};
    room.votes = {};
    room.clueIndex = 0;
    room.round = 1;
    room.ultimateEnergy = {};
    room.ultimateCooldowns = {};
    room.players.filter(p=>!p.isAI).forEach(p=>setUltimateEnergy(room,p.id,0,"MATCH START"));

    io.to(code).emit("gameStarted", {
      players: room.players.map(p => p.username)
    });

    room.players.forEach(player => {
      const isShadow = player.id === room.shadow;

      if (player.isAI) {
        player.aiRole = isShadow ? "SHADOW" : "INSIDER";
      } else {
        io.to(player.id).emit("yourRole", {
          role: isShadow ? "SHADOW" : "INSIDER",
          category: isShadow ? "" : room.category,
          word: isShadow ? "" : room.word
        });
      }
    });

    if (room.mode === "solo") {
      emitClueTurn(code, room.players[0], 1, room.players.length);
    } else {
      room.turnOrder = shufflePlayers(
        room.players.filter(p => !p.eliminated)
      ).map(p => p.id);

      room.currentTurnPlayerId = null;
      emitOnlineTurn(code);
    }
  });

  socket.on("submitClue", clue => {
    if(!allowSocketAction(socket,"submitClue")) return;
    const code = findRoom(socket.id);
    if (!code) return;

    const room = rooms[code];
    if (room.phase !== "clues") return;

    const sender = room.players.find(p => p.id === socket.id);
    if (!sender || sender.eliminated || sender.disconnected || sender.afk || sender.isAI) {
      return socket.emit("errorMessage", "You are not eligible to give a clue!");
    }
    if(room.mode!=="solo" && room.currentTurnPlayerId!==socket.id){
      return socket.emit("errorMessage", "It is not your clue turn!");
    }

    if (typeof clue !== "string" || !clue.trim() || clue.trim().length > 100) return;
    if (room.clues[socket.id]) return;

    const cluePlayers = room.mode === "solo"
      ? room.players.filter(p => !p.eliminated)
      : (room.turnOrder || []).map(id =>
          room.players.find(p => p.id === id)
        ).filter(Boolean);

    if (cluePlayers[room.clueIndex]?.id !== socket.id) {
      return socket.emit("errorMessage", "Wait for your clue turn!");
    }

    const player = cluePlayers[room.clueIndex];
    clearClueTimer(room);

    room.clues[socket.id] = {
      username: player.username,
      clue: clue.trim()
    };
    addUltimateEnergy(room,socket.id,25,"CLUE");

    io.to(code).emit("cluesUpdate", Object.values(room.clues));
    if (room.mode !== "solo") io.to(code).emit("voiceTurnEnded", { playerId: socket.id });
    room.clueIndex++;

    if (room.mode === "solo") {
      advanceSoloClues(code);
    } else {
      room.currentTurnPlayerId = null;
      emitOnlineTurn(code);
    }
  });

  socket.on("startVoting", () => {
    if(!allowSocketAction(socket,"startVoting")) return;
    const code = findRoom(socket.id);
    if (!code) return;
    const room = rooms[code];
    if (room.phase !== "discussion") return;
    const starter=room.players.find(p=>p.id===socket.id);
    if(!starter || starter.isAI || starter.eliminated || starter.disconnected || starter.afk){
      return socket.emit("errorMessage","Only active players can start voting!");
    }
    if (room.mode === "solo") { beginSoloVoting(code); return; }
    room.phase = "voting";
    room.votes = {};
    io.to(code).emit("votingStarted", room.players.filter(p => !p.eliminated).map(p => p.username));
    startVoteTimer(code);

    if (room.mode === "solo") {
      room.players.filter(p => p.isAI).forEach((bot,i) => {
        setTimeout(() => {
          if (!rooms[code] || room.phase !== "voting" || room.votes[bot.id]) return;
          const target = aiVote(room,bot);
          room.votes[bot.id] = target;
          const chosen = room.players.find(p => p.id === target);
          io.to(code).emit("aiVoteUpdate", {voter:bot.username,target:chosen?.username || ""});
          finishShadowVoting(code);
        },6000+i*6000);
      });
    }
  });

  socket.on("submitVote", username => {
    if(!allowSocketAction(socket,"submitVote")) return;
    const code = findRoom(socket.id);
    if (!code) return;

    const room = rooms[code];

    if (room.phase !== "voting" || room.votes[socket.id]) return;
    if (typeof username !== "string") return;

    const activeVoters = room.players.filter(p =>
      !p.eliminated && !p.disconnected && !p.afk
    );
    const votingPlayer=room.players.find(p=>p.id===socket.id);
    if (!activeVoters.some(p => p.id === socket.id))
      return socket.emit("errorMessage", "Eliminated players cannot vote!");
    if(!votingPlayer||votingPlayer.disconnected||votingPlayer.afk)
      return socket.emit("errorMessage","Reconnect or become active before voting!");
    const target = activeVoters.find(p => p.username === username);
    if (!target) return socket.emit("errorMessage", "Invalid vote!");
    if (target.id === socket.id) {
      return socket.emit("errorMessage", "You cannot vote for yourself!");
    }

    room.votes[socket.id] = target.id;
    addUltimateEnergy(room,socket.id,15,"VOTE");
    const voter = room.players.find(p => p.id === socket.id);
    io.to(code).emit("votePublicUpdate", {voter:voter?.username || "Player", target:target.username});
    socket.emit("voteReceived");

    if (room.mode === "solo") return finishShadowVoting(code);
    if (activeVoters.every(p => !!room.votes[p.id])) finishOnlineVoting(code);
  });

  socket.on("activateUltimate", () => {
    if(!allowSocketAction(socket,"activateUltimate")) return;
    const code=findRoom(socket.id);
    if(!code)return;
    const room=rooms[code];
    const player=room.players.find(p=>p.id===socket.id);
    if(!player||player.isAI||player.eliminated||player.disconnected||player.afk){
      return socket.emit("errorMessage","You cannot activate Ultimate right now!");
    }
    if(!["clues","discussion","voting"].includes(room.phase)){
      return socket.emit("errorMessage","Ultimate is only available during a match!");
    }
    room.ultimateCooldowns ||= {};
    if(Date.now()<(room.ultimateCooldowns[socket.id]||0)){
      return socket.emit("errorMessage","ULTIMATE RECHARGING...");
    }
    if(getUltimateEnergy(room,socket.id)<100){
      return socket.emit("errorMessage","ULTIMATE NEEDS 100% ENERGY!");
    }
    room.ultimateCooldowns[socket.id]=Date.now()+6000;
    setUltimateEnergy(room,socket.id,0,"ULTIMATE USED");
    io.to(code).emit("ultimateActivated",{playerId:socket.id,username:player.username});
  });

  socket.on("playAgain", () => {
    if(!allowSocketAction(socket,"playAgain")) return;
    const code = findRoom(socket.id);
    if (!code) return;

    const room = rooms[code];

    const hostPlayer=room.players.find(p=>p.id===socket.id);
    if (room.host !== socket.id || !hostPlayer || hostPlayer.disconnected || hostPlayer.afk) {
      return socket.emit("errorMessage", "Only the active host can restart!");
    }
    if (room.phase !== "finished") return;

    resetRoom(code);
  });

  socket.on("claimDailyMission", async payload => {
    if (!allowSocketAction(socket, "claimDailyMission")) return;

    const accountId = socket.data.accountId;
    const missionId = typeof payload === "string" ? payload : payload?.missionId;

    if (!accountId) {
      return socket.emit("dailyMissionClaimResult", {
        success: false,
        reason: "LOGIN_REQUIRED"
      });
    }

    if (typeof missionId !== "string" || !/^[a-z0-9_-]{1,40}$/.test(missionId)) {
      return socket.emit("dailyMissionClaimResult", {
        success: false,
        reason: "INVALID_MISSION"
      });
    }

    if (!supabaseAdmin) {
      return socket.emit("dailyMissionClaimResult", {
        success: false,
        reason: "SERVICE_UNAVAILABLE"
      });
    }

    try {
      const { data, error } = await supabaseAdmin.rpc("claim_daily_mission_reward", {
        p_player_id: accountId,
        p_mission_id: missionId
      });

      if (error) {
        console.error("Daily mission claim failed:", error.message);
        return socket.emit("dailyMissionClaimResult", {
          success: false,
          reason: "CLAIM_FAILED"
        });
      }

      socket.emit("dailyMissionClaimResult", data || {
        success: false,
        reason: "CLAIM_FAILED"
      });
    } catch (error) {
      console.error("Daily mission claim error:", error.message);
      socket.emit("dailyMissionClaimResult", {
        success: false,
        reason: "CLAIM_FAILED"
      });
    }
  });

  socket.on("voice:signal", data => {
    if(!allowSocketAction(socket,"voice:signal")) return;
    if(!data || typeof data!=="object" ||
       typeof data.target!=="string" ||
       data.target===socket.id) return;

    const code=findRoom(socket.id);
    if(!code || !rooms[code]) return;

    const room=rooms[code];
    const sender=room.players.find(p=>p.id===socket.id);
    const target=room.players.find(p=>p.id===data.target);
    if(!sender || sender.disconnected || !target || target.disconnected) return;

    const payload={from:socket.id};

    if(data.description!==undefined){
      const d=data.description;
      if(!d || typeof d!=="object" ||
         !["offer","answer"].includes(d.type) ||
         typeof d.sdp!=="string" || d.sdp.length>20000) return;
      payload.description={type:d.type,sdp:d.sdp};
    }

    if(data.candidate!==undefined && data.candidate!==null){
      const c=data.candidate;
      if(!c || typeof c!=="object" ||
         typeof c.candidate!=="string" || c.candidate.length>2048 ||
         (c.sdpMid!==null && c.sdpMid!==undefined &&
          (typeof c.sdpMid!=="string" || c.sdpMid.length>128)) ||
         (c.sdpMLineIndex!==null && c.sdpMLineIndex!==undefined &&
          (!Number.isInteger(c.sdpMLineIndex) ||
           c.sdpMLineIndex<0 || c.sdpMLineIndex>255))) return;

      payload.candidate={
        candidate:c.candidate,
        sdpMid:c.sdpMid??null,
        sdpMLineIndex:c.sdpMLineIndex??null
      };
    }

    if(!payload.description && !payload.candidate) return;
    io.to(data.target).emit("voice:signal",payload);
  });

  socket.on("leaveRoom", () => {
    if(!allowSocketAction(socket,"leaveRoom")) return;
    const code = findRoom(socket.id);
    if (!code || !rooms[code]) return;

    const room = rooms[code];
    io.to(code).emit("voice:peer-left", { id: socket.id });
    const leaving=room.players.find(p=>p.id===socket.id);
  if(leaving?.reconnectKey) delete room.reconnectTokens?.[leaving.reconnectKey];
  room.players=room.players.filter(p=>p.id!==socket.id);
  socket.leave(code);

    if (!room.players.length) {
      destroyRoom(code);
    } else {
      if (room.host === socket.id) {
        room.host = room.players[0].id;
        io.to(code).emit("hostChanged", {
          host: room.host,
          username: room.players[0].username
        });
      }

      if (room.phase !== "lobby") {
        resetRoom(code);
        io.to(code).emit("errorMessage", "A player left. Game reset to lobby.");
      } else {
        sendPlayers(code);
      }
    }
    socket.emit("roomLeft");
  });

  socket.on("disconnect", () => {
    if(isShuttingDown)return;
    const code=findRoom(socket.id);
    if(!code||!rooms[code]) return;

    const room=rooms[code];
    if(room.mode==="solo"){
      room.players=room.players.filter(p=>p.id!==socket.id);
      if(!room.players.length) destroyRoom(code);
      return;
    }

    const player=room.players.find(p=>p.id===socket.id);
    if(!player) return;

    io.to(code).emit("voice:peer-left",{id:socket.id});
    player.disconnected=true;
    player.reconnectExpiresAt=Date.now()+30000;

    // Immediately skip an offline player's active clue turn.
    if(room.phase==="clues"&&room.currentTurnPlayerId===player.id){
      skipOnlineTurn(code,player.id,"OFFLINE");
    }
    player.afk=false;
    player._lastReconnectBroadcastSecond=30;

    if(room.host===socket.id){
      const next=room.players.find(p=>p.id!==socket.id&&!p.disconnected);
      if(next){
        room.host=next.id;
        io.to(code).emit("hostChanged",{
          host:room.host,
          username:next.username
        });
      }
    }

    sendPlayers(code);
    const oldId=socket.id;

    player._reconnectTimer=setTimeout(()=>{
      if(!rooms[code]) return;
      const current=rooms[code].players.find(p=>p.id===oldId);
      if(!current||!current.disconnected||
         Date.now()<current.reconnectExpiresAt) return;

      current._reconnectTimer=null;
      rooms[code].players=rooms[code].players.filter(p=>p.id!==oldId);
      if(current.reconnectKey) delete rooms[code].reconnectTokens?.[current.reconnectKey];

      if(!rooms[code].players.length){
        destroyRoom(code);
        return;
      }

      if(rooms[code].host===oldId){
        const next=rooms[code].players.find(p=>!p.disconnected);
        if(next) rooms[code].host=next.id;
      }

      if(rooms[code].phase!=="lobby"){
        resetRoom(code);
        io.to(code).emit("errorMessage","A player did not reconnect. Game returned to lobby.");
      }else{
        sendPlayers(code);
      }
    },30000);
  });
});

const roomActivityInterval=setInterval(()=>{
  const now=Date.now();
  for(const [code,room] of Object.entries(rooms)){
    if(!room.players.length){
      destroyRoom(code);
      continue;
    }
    const validKeys=new Set(room.players.map(p=>p.reconnectKey).filter(Boolean));
    for(const key of Object.keys(room.reconnectTokens||{})){
      if(!validKeys.has(key))delete room.reconnectTokens[key];
    }
    if(room.mode!=="online") continue;
    let changed=false;
    for(const player of room.players){
      if(player.disconnected){
        const seconds=Math.max(0,Math.ceil(((player.reconnectExpiresAt||now)-now)/1000));
        if(seconds!==player._lastReconnectBroadcastSecond){
          player._lastReconnectBroadcastSecond=seconds;
          changed=true;
        }
      }else if(!player.isAI){
        const shouldBeAfk=now-(player.lastActivityAt||now)>=60000;
        if(!!player.afk!==shouldBeAfk){
          player.afk=shouldBeAfk;
          changed=true;
          if(player.afk&&room.phase==="clues"&&room.currentTurnPlayerId===player.id){
            skipOnlineTurn(code,player.id,"AFK");
          }
        }
      }
    }
    if(changed) sendPlayers(code);
  }
},1000);

function gracefulShutdown(signal) {
 if (isShuttingDown) return;
 isShuttingDown = true;
 console.log("SHADOW shutting down: " + signal);

 clearInterval(roomActivityInterval);
 clearInterval(roomSaveInterval);
 if (typeof recoveryCleanupInterval !== "undefined") {
  clearInterval(recoveryCleanupInterval);
 }

 const shutdownNow = Date.now();

 for (const room of Object.values(rooms)) {
  if (!room || room.mode !== "online") continue;

  if (room.phase !== "lobby" && room.phase !== "finished") {
   room.recoveryPending = true;
  }

  room.recoveryExpiresAt = shutdownNow + 300000;

  for (const player of room.players) {
   player.disconnected = true;
   player.afk = false;
   player.reconnectExpiresAt = shutdownNow + 300000;
  }
 }

 saveOnlineRooms();

 for (const room of Object.values(rooms)) {
  clearRoomTimers(room);
 }

 const forceExit = setTimeout(() => process.exit(1), 10000);
 forceExit.unref();

 io.close(() => {
  clearTimeout(forceExit);
  process.exit(0);
 });
}

process.once("SIGINT",()=>gracefulShutdown("SIGINT"));
process.once("SIGTERM",()=>gracefulShutdown("SIGTERM"));

loadOnlineRooms();
const roomSaveInterval = setInterval(saveOnlineRooms, 2000);
roomSaveInterval.unref();

const recoveryCleanupInterval = setInterval(() => {
 const now = Date.now();

 for (const [code, room] of Object.entries(rooms)) {
  if (!room || room.mode !== "online") continue;

  if (room.recoveryPending &&
      room.recoveryExpiresAt &&
      now >= room.recoveryExpiresAt) {
   destroyRoom(code);
   continue;
  }

  const expired = room.players.filter(p =>
   p.disconnected &&
   p.reconnectExpiresAt &&
   now >= p.reconnectExpiresAt
  );

  if (!expired.length) continue;

  for (const p of expired) {
   if (p.reconnectKey && room.reconnectTokens) {
    delete room.reconnectTokens[p.reconnectKey];
   }
  }

  room.players = room.players.filter(p => !expired.includes(p));

  if (!room.players.length) {
   destroyRoom(code);
   continue;
  }

  if (!room.players.some(p => p.id === room.host)) {
   room.host = room.players.find(p => !p.disconnected)?.id ||
               room.players[0].id;
  }

  sendPlayers(code);
  saveOnlineRooms();
 }
}, 1000);

recoveryCleanupInterval.unref();

server.listen(process.env.PORT || 3000, "0.0.0.0", () => {
  console.log("SHADOW server running on port " + (process.env.PORT || 3000));
});
