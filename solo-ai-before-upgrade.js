const clueBank = {
 GOLF:["COURSE","CLUB","BALL","SPORT","A game played outdoors","Players aim carefully before taking a shot"],
 RICE:["FOOD","GRAIN","BOIL","PLATE","Often served with curry","A staple meal in many homes"],
 LION:["WILD","MANE","ROAR","ANIMAL","Known as the king of the jungle","A powerful animal with a loud roar"],
 PEAR:["FRUIT","GREEN","JUICY","SWEET","A sweet fruit with a narrow top","Often eaten fresh or used in desserts"],
 PARK:["TREES","BENCH","GARDEN","PLAY","A place where families relax","People visit to walk and enjoy fresh air"],
 LAMP:["LIGHT","SWITCH","ROOM","BRIGHT","It helps you see in darkness","Usually kept on a desk or beside a bed"],
 BIKE:["WHEELS","RIDE","ROAD","HELMET","A convenient way to travel","You need balance to ride one"]
};

const styles = {
 careful: {short:0.75,detail:["It is quite common in everyday life","Many people use or see it regularly"]},
 analytical:{short:0.35,detail:["There are several ways to describe this","Its purpose makes it easy to recognize"]},
 bold:{short:0.5,detail:["This one is hard to forget","You probably know it very well"]}
};

function activePlayers(room){
 return room.players.filter(p=>!p.eliminated);
}

function aiClue(room,player){
 const used=Object.values(room.clues).map(x=>String(x.clue).toUpperCase());
 const isDetective=player.aiRole==="INSIDER";
 const related=clueBank[room.word]||["COMMON","USEFUL","FAMILIAR","EVERYDAY","POPULAR"];
 const personality=styles[player.personality]||styles.careful;
 let choices;

 if(isDetective){
  choices=related.filter(x=>!used.includes(x.toUpperCase()));
 }else{
  const existing=Object.values(room.clues).map(x=>String(x.clue));
  choices=existing.length
   ? ["Something similar to that","I have seen this in daily life","It depends on how you use it","Many people are familiar with it","That is a useful description","It can be found in different places"]
   : ["Everyday","Quite familiar","Very common","Useful in many situations"];
 }
 if(Math.random()>personality.short){
  const long=related.filter(x=>x.includes(" "));
  choices=choices.concat(long,personality.detail);
 }
 if(!choices.length)choices=personality.detail;
 return choices[Math.floor(Math.random()*choices.length)];
}

function aiDiscussion(room,player){
 const clues=Object.entries(room.clues)
  .filter(([id])=>id!==player.id)
  .map(([id,x])=>({id,...x}));
 const active=activePlayers(room);
 const others=clues.filter(x=>active.some(p=>p.id===x.id));
 if(!others.length)return "I want to hear everyone's clues before deciding.";
 const pick=others[Math.floor(Math.random()*others.length)];
 const lines=[
  `${pick.username}, your clue "${pick.clue}" is interesting. Can you explain it?`,
  `I think "${pick.clue}" fits, but I want to compare it with the others.`,
  `Some clues seem connected. We should look at the unusual ones.`,
  `I am not fully convinced yet. Everyone should explain their clue.`,
  `${pick.username}'s clue gives me something to think about.`
 ];
 return lines[Math.floor(Math.random()*lines.length)];
}

function aiVote(room,player){
 const others=activePlayers(room).filter(p=>p.id!==player.id);
 if(!others.length)return null;
 const clues=room.clues||{};
 const spy=player.aiRole==="SHADOW";
 const scores=others.map(target=>{
  const clue=clues[target.id]?.clue||"";
  let score=Math.random()*1.5;
  if(!clue)score+=1.5;
  if(spy){
   if(target.aiRole!=="SHADOW")score+=1.2;
   if(target.isAI)score+=0.2;
  }else{
   if(target.aiRole==="SHADOW")score+=2.5;
   const text=String(clue).toLowerCase();
   if(text.length<4)score+=0.4;
   if(/common|useful|familiar|everyday|similar/i.test(text))score+=0.3;
  }
  return {id:target.id,score};
 }).sort((a,b)=>b.score-a.score);
 const top=scores.filter(x=>x.score>=scores[0].score-0.45);
 return top[Math.floor(Math.random()*top.length)].id;
}

module.exports={aiClue,aiDiscussion,aiVote};
