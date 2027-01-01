'use strict';

function studentProgress(history){
 const results=history.filter(result=>Array.isArray(result.rows)&&Array.isArray(result.answers)&&Number.isInteger(result.score))
  .slice().sort((a,b)=>(a.date||0)-(b.date||0));
 const mistakes=new Map();
 let correct=0;
 for(const result of results){
  correct+=result.score;
  let answerIndex=0;
  for(const row of result.rows){
   const key=sentenceKey(row.text);
   visitGaps(row,(expected,position,gap)=>{
    const recorded=result.grades?.[answerIndex],answer=result.answers[answerIndex++];
    const gaps=mistakes.get(key),previous=gaps?.get(position);
    if(recorded?.skipped)return expected;
    if(recorded?.correct??answer===expected){
     if(previous&&previous.lastMiss!==result)previous.resolved=true;
    }else if(typeof answer==='string'&&answer){
     const named=row.gapCategories?.[gap]||row.name;
     const entry=previous??{count:0};
     entry.count++;entry.resolved=false;entry.category=named?categoryKey(named):'';
     entry.lastMiss=result;entry.row=row;entry.gap=gap;
     entry.text=visitGaps(row,(text,at)=>at===position?'{'+text+'}':text);
     if(!gaps)mistakes.set(key,new Map([[position,entry]]));
     else gaps.set(position,entry);
    }
    return expected;
   });
  }
 }
 return {correct,results:results.reverse(),mistakes,badges:tyden.schoolBadges(results).reverse()};
}

function quickPracticeRows(bank){
 const pool=mix(projectedItems(bank,categoryNames(bank)));
 const rows=[];
 let remaining=5;
 for(const row of pool){
  if(row.count>remaining)continue;
  rows.push(row);remaining-=row.count;
  if(!remaining)break;
 }
 return rows.length?rows:pool.sort((a,b)=>a.count-b.count).slice(0,1);
}

function badgeIcon(host){
 const icon=elem('span','',host);icon.className='badge-icon';
 icon.setAttribute('aria-hidden','true');
 const face=elem('span','',icon);face.className='medal-face';
 const paw=elem('span','',face);paw.className='medal-paw';
 for(let i=0;i<4;i++)elem('i','',paw);
 return icon;
}
function fox(host){
 const mascot=elem('span','🦊',host);mascot.className='award-fox';mascot.setAttribute('aria-hidden','true');
}
function bonusProgress(host){
 const bonus=model.bonus;
 if(!bonus?.threshold)return;
 const box=elem('div','',host);box.className='bonus-progress';
 const current=bonus.count+' z '+bonus.threshold+' odznaků k další jedničce';
 elem('strong',current,box);
 const meter=elem('progress','',box);meter.max=bonus.threshold;meter.value=bonus.count;
 meter.setAttribute('aria-label',current);
 if(bonus.waiting)elem('small','Jedničky k zapsání · '+bonus.waiting,box);
}
function badgeCollection(progress){
 const box=section('Album odznaků');box.className='student-album';
 bonusProgress(box);
 if(!progress.badges.length){
  fox(box);elem('p','První odznak získáš, jakmile zvládneš týdenní úkol bez jediné chyby do termínu.',box);
  btn('Přejít k úkolům',()=>openStudentTab('Úkoly'),box);
  return;
 }
 const grid=elem('div','',box);grid.className='badge-grid';
 for(const result of progress.badges){
  const card=elem('details','',grid);card.className='badge-card is-earned';
  const heading=elem('summary','',card);badgeIcon(heading);
  elem('strong',result.title,heading);
  elem('small',new Date(result.date).toLocaleDateString('cs-CZ'),heading);
  const history=progress.results.filter(row=>row.task===result.task).slice().reverse();
  elem('p',tyden.topicsOf(result.rows).map(categoryLabel).join(' · '),card);
  const list=elem('ol','',card);
  for(const item of history)elem('li',item.score+' / '+item.total+(item.onTime?'':' · po termínu'),list);
 }
}
function studentOverview(progress,pending){
 const hero=section('Můj pravopis');hero.className='student-hero';
 const student=elem('p',model.name,hero);student.className='student-name';
 const stats=elem('dl','',hero);stats.className='student-stats';
 for(const [label,value] of [
  ['Dokončená cvičení',progress.results.length],
  ['Správná doplnění',progress.correct],
  ['Odznaky',progress.badges.length],
 ]){
  const tile=elem('div','',stats);
  elem('dt',label,tile);elem('dd',String(value),tile);
 }
 const columns=elem('div','',view);columns.className='student-overview-grid';
 const next=elem('section','',columns);
 if(pending.length){
  elem('h2','Nejbližší úkol',next);
  studentTask(next,pending[0].task,pending[0].attempts);
  if(pending.length>1)btn('Všechny úkoly ('+pending.length+')',()=>openStudentTab('Úkoly'),next).className='student-link';
 }else{
  elem('h2','Pusť se do tréninku',next);
  elem('p',groups.length?'Pár doplnění na rozehřátí z jevů, které máš k dispozici.':'Teď nemáš úkol k odevzdání ani zpřístupněný volný trénink.',next);
  if(groups.length)btn('Rychlý trénink',()=>exercise(quickPracticeRows(groups),'','Rychlý trénink'),next);
 }
 const goal=elem('section','',columns);goal.className='student-goal';
 elem('h2','Moje odznaky',goal);
 if(progress.badges.length)badgeIcon(goal);else fox(goal);
 if(progress.badges.length)elem('p','Naposledy získaný · '+progress.badges[0].title,goal);
 else elem('p','Zvládni týdenní úkol na 100 % do termínu a získáš svůj první odznak.',goal);
 bonusProgress(goal);
 btn('Otevřít album',()=>openStudentTab('Odznaky'),goal).className='student-link';
 if(progress.results.length){
  const recent=section('Poslední cvičení'),list=elem('ul','',recent);
  list.className='recent-results';
  for(const result of progress.results.slice(0,3)){
   const item=elem('li','',list),title=elem('div','',item);
   elem('strong',result.title||'Pravopisné cvičení',title);
   if(result.date)elem('small',new Date(result.date).toLocaleDateString('cs-CZ'),title);
   elem('span',result.score+' / '+result.total,item).className='recent-score';
  }
 }
}
