const clueBank = {
GOLF:["COURSE","CLUB","BALL","OUTDOORS","Players aim carefully before taking a shot"],
CRICKET:["BAT","WICKET","PITCH","TEAM","A match can last for several hours"],
FOOTBALL:["GOAL","KICK","TEAM","STADIUM","Players try to score against the other side"],
TENNIS:["RACKET","NET","COURT","SERVE","Players hit a ball across a net"],
BOXING:["GLOVES","RING","PUNCH","FIGHT","Two opponents compete using their fists"],

RICE:["GRAIN","BOIL","PLATE","FOOD","Often served with curry"],
PIZZA:["CHEESE","SLICE","OVEN","ITALIAN","Usually shared in several pieces"],
BURGER:["BUN","PATTY","CHEESE","FAST FOOD","Often eaten with fries"],
BREAD:["BAKERY","TOAST","SLICES","FLOUR","Commonly eaten at breakfast"],
NOODLES:["STRANDS","SOUP","CHOPSTICKS","BOIL","Can be served in a bowl with vegetables"],

LION:["MANE","ROAR","WILD","PREDATOR","Known for its powerful roar"],
TIGER:["STRIPES","JUNGLE","WILD","HUNTER","A large cat with a striped coat"],
ELEPHANT:["TRUNK","TUSKS","GIANT","HERD","The largest land animal"],
MONKEY:["TAIL","TREES","CLIMB","BANANA","Known for climbing and jumping"],
DOLPHIN:["OCEAN","FINS","INTELLIGENT","MAMMAL","Often seen jumping out of water"],

PEAR:["GREEN","JUICY","SWEET","FRUIT","Has a rounded bottom and narrow top"],
MANGO:["TROPICAL","JUICY","SUMMER","SWEET","A popular seasonal fruit"],
APPLE:["CRUNCHY","RED","ORCHARD","FRUIT","Often used in pies and juice"],
BANANA:["YELLOW","PEEL","BUNCH","SOFT","Easy to carry as a snack"],
GRAPES:["VINE","BUNCH","JUICY","PURPLE","Often used to make juice"],

PARK:["BENCH","TREES","GARDEN","WALK","A place where families relax"],
SCHOOL:["CLASSROOM","STUDENTS","TEACHER","LESSONS","Children visit here to learn"],
HOSPITAL:["DOCTOR","NURSE","PATIENT","TREATMENT","People go here when they need medical care"],
AIRPORT:["RUNWAY","PILOT","LUGGAGE","FLIGHT","A busy place for travellers"],
BEACH:["SAND","WAVES","COAST","HOLIDAY","People visit to relax beside the water"],

LAMP:["LIGHT","SWITCH","BRIGHT","DESK","It helps you see when a room is dark"],
MIRROR:["REFLECTION","GLASS","FACE","FRAME","You can see yourself in it"],
CAMERA:["LENS","PHOTO","FLASH","RECORD","Used to capture special moments"],
CLOCK:["TIME","HANDS","TICK","ALARM","Helps people stay on schedule"],
UMBRELLA:["RAIN","HANDLE","CANOPY","MONSOON","Helps keep you dry outside"],

BIKE:["WHEELS","RIDE","ROAD","HELMET","A convenient way to travel"],
CAR:["ENGINE","DRIVE","ROAD","SEATS","Many families use one for daily travel"],
TRAIN:["TRACKS","RAILWAY","STATION","CARRIAGES","Carries many passengers together"],
AIRPLANE:["WINGS","PILOT","SKY","FLIGHT","Travels long distances above the clouds"],
BICYCLE:["PEDALS","CHAIN","TWO WHEELS","BALANCE","Moves forward when you pedal"],

MOUNTAIN:["PEAK","CLIMB","HEIGHT","SNOW","Some people travel far to reach its top"],
RIVER:["FLOWING","BANKS","WATER","BRIDGE","It travels across the land"],
FOREST:["TREES","WILDLIFE","GREEN","WOODS","Many animals make their homes here"],
DESERT:["SAND","DUNES","DRY","CAMEL","Very little rain falls in this place"],
OCEAN:["WAVES","DEEP","SALT WATER","MARINE","It covers a huge part of Earth"],

DOCTOR:["PATIENT","CLINIC","MEDICAL","HEALTH","Helps people recover from illness"],
TEACHER:["CLASSROOM","STUDENTS","LESSON","EDUCATION","Helps others understand new things"],
POLICE:["UNIFORM","BADGE","LAW","SAFETY","Works to protect the public"],
FARMER:["CROPS","SOIL","HARVEST","FIELD","Works outdoors to grow food"],
CHEF:["KITCHEN","RECIPE","COOKING","RESTAURANT","Creates meals for other people"],

PHONE:["SCREEN","CALL","POCKET","APPS","People use it to communicate every day"],
LAPTOP:["KEYBOARD","SCREEN","PORTABLE","WORK","A computer you can carry around"],
ROBOT:["MACHINE","SENSORS","AUTOMATIC","FUTURE","Can perform tasks with programmed instructions"],
KEYBOARD:["TYPING","BUTTONS","LETTERS","DESK","Used to enter information into a computer"],
TELEVISION:["REMOTE","CHANNEL","SCREEN","ENTERTAINMENT","Families often watch it together"],

PILLOW:["SLEEP","SOFT","BED","COMFORT","Usually placed under your head"],
SOFA:["LIVING ROOM","CUSHIONS","SEATS","RELAX","Several people can sit on it"],
REFRIGERATOR:["COLD","KITCHEN","FOOD","FREEZER","Keeps food fresh for longer"],
BUCKET:["HANDLE","WATER","CARRY","PLASTIC","Useful for moving liquids"],
FAN:["BLADES","AIR","SUMMER","SWITCH","Makes a room feel cooler"],

RAIN:["CLOUDS","DROPS","MONSOON","WET","People often carry protection when it starts"],
THUNDER:["LOUD","STORM","BOOM","LIGHTNING","A sudden sound during a storm"],
RAINBOW:["COLOURS","SKY","ARC","AFTER RAIN","It appears as a colourful curve"],
SNOW:["COLD","WHITE","WINTER","FLAKES","It can cover the ground like a blanket"],
WIND:["BREEZE","AIR","GUST","KITES","You can feel it but cannot see it"],

GUITAR:["STRINGS","MUSIC","PICK","CHORDS","Often played at concerts"],
PIANO:["KEYS","NOTES","MUSIC","MELODY","Can produce both high and low sounds"],
DRUM:["BEAT","RHYTHM","STICKS","PERCUSSION","Often keeps the rhythm in a song"],
FLUTE:["BLOW","MUSIC","TUNE","WIND INSTRUMENT","A melody is made by blowing across it"],
MICROPHONE:["VOICE","SOUND","SPEAKER","RECORDING","Helps a voice reach a large audience"]
};

const styles={
 careful:{short:0.75,detail:["I have seen this in everyday life","There is more to it than people first think"]},
 analytical:{short:0.35,detail:["Its purpose gives us a useful clue","We should compare the details before deciding"]},
 bold:{short:0.5,detail:["Most people will recognize this quickly","That is something many people know well"]}
};

const spyShort=[
"Quite common","Very familiar","Useful every day","I know what you mean",
"That makes sense","Seen it before","It depends on the situation"
];
const spyLong=[
"It can be found in many different situations",
"People may use it in more than one way",
"I think the other clues are pointing in a similar direction",
"There are several ways to look at this"
];

function activePlayers(room){return room.players.filter(p=>!p.eliminated);}

function aiClue(room,player){
 const used=Object.values(room.clues).map(x=>String(x.clue).toLowerCase());
 const isSpy=player.aiRole==="SHADOW";
 const personality=styles[player.personality]||styles.careful;

 if(isSpy){
  const existing=Object.values(room.clues).map(x=>String(x.clue));
  const source=existing.length?spyLong.concat(spyShort):spyShort.concat(spyLong);
  const unused=source.filter(x=>!used.includes(x.toLowerCase()));
  return (unused.length?unused:source)[Math.floor(Math.random()*(unused.length||source.length))];
 }

 const related=clueBank[room.word]||["COMMON","USEFUL","FAMILIAR"];
 let choices=related.filter(x=>!used.includes(x.toLowerCase()));
 if(Math.random()>personality.short){
  choices=choices.concat(personality.detail);
 }
 if(!choices.length)choices=personality.detail.concat(related);
 return choices[Math.floor(Math.random()*choices.length)];
}

function aiDiscussion(room,player){
 const others=Object.entries(room.clues)
  .filter(([id])=>id!==player.id)
  .map(([id,x])=>({id,...x}))
  .filter(x=>activePlayers(room).some(p=>p.id===x.id));

 if(!others.length)return "I want to hear everyone's clues before deciding.";

 const pick=others[Math.floor(Math.random()*others.length)];
 const lines=[
  `${pick.username}, your clue "${pick.clue}" is interesting. Can you explain it?`,
  `I think "${pick.clue}" fits, but I want to compare it with the others.`,
  `${pick.username}'s clue makes sense, but I am still not completely sure.`,
  "We should compare everyone's clues before making a decision.",
  "Some clues seem connected. One player may be hiding something.",
  `I want to know why ${pick.username} chose that particular clue.`,
  "Let's not rush. A suspicious clue can change everything."
 ];
 return lines[Math.floor(Math.random()*lines.length)];
}

function aiVote(room,player){
 const others=activePlayers(room).filter(p=>p.id!==player.id);
 if(!others.length)return null;

 const ownRole=player.aiRole;
 const usedClues=Object.values(room.clues).map(x=>String(x.clue).toLowerCase());
 const expected=ownRole==="INSIDER"?(clueBank[room.word]||[]).map(x=>x.toLowerCase()):[];
 const scores=others.map(target=>{
  const clue=String(room.clues[target.id]?.clue||"").toLowerCase();
  let score=Math.random()*1.2;

  if(!clue)score+=3;
  if(clue.length<7)score+=0.35;
  if(/common|useful|familiar|everyday|similar|depends/i.test(clue))score+=0.9;

  const repeated=usedClues.filter(x=>x===clue).length;
  if(repeated>1)score+=0.5;

  if(ownRole==="INSIDER"&&clue){
   const matches=expected.some(word=>clue.includes(word));
   if(matches)score-=1.4;
   else score+=0.7;
  }

  if(ownRole==="SHADOW"&&target.isAI)score+=0.15;
  return {id:target.id,score};
 }).sort((a,b)=>b.score-a.score);

 const top=scores.filter(x=>x.score>=scores[0].score-0.5);
 return top[Math.floor(Math.random()*top.length)].id;
}

module.exports={aiClue,aiDiscussion,aiVote};
