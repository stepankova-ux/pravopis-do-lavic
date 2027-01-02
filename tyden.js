'use strict';

globalThis.tyden = (() => {
 const keyOf = row => row.text.replace(/[{}]/g,'').normalize('NFC').trim().replace(/\s+/g,' ').replace(/\.$/,'');
 const gapsOf = row => [...row.text.matchAll(/\{([^{}]+)\}/g)].map(match=>match[1]);
 const rowTopics = row => row.gapCategories || gapsOf(row).map(()=>row.name||'Pravopis');
 const topicsOf = rows => [...new Set(rows.flatMap(rowTopics))];
 const count = rows => rows.reduce((total,row)=>total+gapsOf(row).length,0);
 const signature = row => JSON.stringify([...rowTopics(row)].sort());
 const unique = rows => [...new Map(rows.map(row=>[keyOf(row),row])).values()];
 const shuffle = rows => {
  const shuffled=rows.slice();
  for(let i=shuffled.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  return shuffled;
 };
 function requireInput(ok,message){
  if(!ok){const error=new Error(message);error.input=true;throw error}
 }
 function deadline(due){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(due||''))return null;
  const start=Date.parse(due+'T00:00:00Z');
  if(!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==due)return null;
  const next=start+86400000;
  const zone=new Intl.DateTimeFormat('en',{timeZone:'Europe/Prague',timeZoneName:'shortOffset'}).formatToParts(next)
   .find(part=>part.type==='timeZoneName')?.value;
  const [hours=0,minutes=0]=(zone||'').replace(/^GMT[+-]?/,'').split(':').map(Number);
  return next-(zone?.startsWith('GMT-')?-1:1)*(hours*60+minutes)*60000;
 }
 function grouped(rows){
  const groups=new Map();
  for(const row of rows){
   const type=signature(row);
   if(!groups.has(type))groups.set(type,[]);
   groups.get(type).push(row);
  }
  return groups;
 }
 function compatible(pool,sample){
  const kinds=grouped(sample);
  return unique(pool).filter(row=>kinds.has(signature(row)));
 }
 function poolSize(pool,sample){
  const available=grouped(compatible(pool,sample)),needed=grouped(sample);
  return Math.min(...[...needed].map(([type,rows])=>Math.floor((available.get(type)?.length||0)/rows.length)));
 }
 function variant(task,seen={}){
  const byType=grouped(task.pool);
  const rows=[];
  const next={};
  for(const [type,needed] of grouped(task.rows)){
   const seenBefore=new Set(seen[type]||[]),used=new Set();
   const candidates=shuffle(byType.get(type)||[]);
   for(let i=0;i<needed.length;i++){
    let row=candidates.find(item=>!seenBefore.has(keyOf(item)));
    if(!row){
     seenBefore.clear();
     for(const key of used)seenBefore.add(key);
     row=candidates.find(item=>!seenBefore.has(keyOf(item)));
    }
    requireInput(row,'V balíčku není dost různých vět. Rozšiř ho v učitelském přehledu.');
    rows.push(row);used.add(keyOf(row));seenBefore.add(keyOf(row));
   }
   next[type]=[...seenBefore];
  }
  return {rows:shuffle(rows),seen:next};
 }
 function options(answer,kind){
  if(kind==='Celá slova a spojení – psaní')return null;
  if(kind==='Shoda přísudku s podmětem')return ['i','y','a'];
  if(/^Velká a malá písmena(?: s nápovědou)?$/.test(kind||'')){
   return answer.toLowerCase()==='ch'?['Ch','ch']:[answer.toUpperCase(),answer.toLowerCase()];
  }
  if(kind==='Tvary slov – výběr'&&['očima','oky'].includes(answer))return ['očima','oky'];
  const families=[['i','y'],['í','ý'],['a','i','y'],['mě','mně'],['ě','je','ně'],['s','z'],['u','ú','ů']];
  const family=families.find(list=>list.includes(answer.toLowerCase()));
  if(!family)return null;
  return (answer===answer.toLowerCase()?family:family.map(value=>value[0].toUpperCase()+value.slice(1)));
 }
 function publicAttempt(attempt,now){
  return {
   id:attempt.id,task:attempt.task,endsAt:attempt.endsAt,timed:attempt.timed,late:attempt.late,answers:attempt.answers,now,
   rows:attempt.rows.map(row=>({
    text:row.text.replace(/\{([^{}]+)\}/g,(_,answer)=>'{'+ '□'.repeat(Array.from(answer).length)+'}'),
    gapCategories:rowTopics(row),name:row.name,options:gapsOf(row).map((answer,index)=>options(answer,rowTopics(row)[index])),
   })),
  };
 }
 function scored(task,result){
  if(!task?.weekly||!Array.isArray(result.rows))return result;
  let index=0,score=0,total=0;
  const grades=[];
  for(const row of result.rows){
   const edits=task.corrections?.[keyOf(row)];
   for(const [gap,expected] of gapsOf(row).entries()){
    const answer=result.answers[index++],edit=edits?.[gap];
    const skipped=edit?.skip===true,correct=!skipped&&(answer===expected||edit?.accepted?.includes(answer)===true);
    if(!skipped)total++;
    if(correct)score++;
    grades.push({correct,skipped,empty:answer==null||answer===''});
   }
  }
  return {...result,score,total,grades};
 }
 const badgesEnabled = task => task?.badgesEnabled??Boolean(task?.weekly);
 const eligible = result => Boolean(result.badgesEnabled??result.weekly)&&result.onTime===true&&result.total>0&&result.score===result.total;
 function onTime(task,now){
  const due=deadline(task?.due);
  return due==null||now<due;
 }
 function schoolBadges(results){
  const earned=new Map();
  for(const row of results){
   if(eligible(row)&&(!earned.has(row.task)||row.date<earned.get(row.task).date))earned.set(row.task,row);
  }
  return [...earned.values()].sort((a,b)=>a.date-b.date);
 }
 function gradeState(results,entries,threshold,room){
  const recorded=new Set(entries.flatMap(entry=>entry.tasks));
  const pending=schoolBadges(results).filter(row=>row.room===room&&!recorded.has(row.task));
  return {threshold,available:threshold?Math.floor(pending.length/threshold):0,pending,entries};
 }
 function taskSummary(task,results,pupils){
  const roster=new Set(task.roster||pupils.map(pupil=>pupil.code));
  const assigned=results.filter(result=>result.task===task.id&&roster.has(result.code));
  const timely=assigned.filter(result=>result.onTime??onTime(task,result.date));
  const attempts=new Map();
  for(const result of timely.sort((a,b)=>a.date-b.date)){
   if(!attempts.has(result.code))attempts.set(result.code,[]);
   attempts.get(result.code).push(result);
  }
  const firsts=[],bests=[],topics=new Map();
  let perfect=0,recovered=0,improved=0;
  for(const [code,rows] of attempts){
   const first=rows[0];
   const best=rows.reduce((a,b)=>(b.total?b.score/b.total:0)>(a.total?a.score/a.total:0)?b:a);
   firsts.push(first);bests.push(best);
   if(best!==first)improved++;
   if(rows.some(eligible)){
    perfect++;if(!eligible(first))recovered++;
   }
   let i=0;
   for(const row of first.rows){
    for(const [gap,answer] of gapsOf(row).entries()){
     const grade=first.grades?.[i],given=first.answers[i++];
     if(grade?.skipped)continue;
     const name=rowTopics(row)[gap]||'Pravopis';
     if(!topics.has(name))topics.set(name,{name,people:new Set(),wrong:new Set(),examples:[]});
     const topic=topics.get(name);
     topic.people.add(code);
     if(given!=null&&given!==''&&!(grade?.correct??given===answer)){
      topic.wrong.add(code);
      topic.examples.push({code,row,answer:given,expected:answer,gap});
     }
    }
   }
  }
  const average=rows=>rows.length?Math.round(100*rows.reduce((sum,row)=>sum+(row.total?row.score/row.total:0),0)/rows.length):null;
  const timed=timely.filter(row=>row.reason==='time');
  return {
   pupils:roster.size,submitted:attempts.size,perfect,recovered,improved,first:average(firsts),best:average(bests),
   missing:[...roster].filter(code=>!attempts.has(code)),
   timedPeople:new Set(timed.map(row=>row.code)).size,timedEmpty:timed.reduce((sum,row)=>sum+row.answers.filter(answer=>answer==null||answer==='').length,0),
   topics:[...topics.values()].sort((a,b)=>b.wrong.size-a.wrong.size),
  };
 }
 function pupilName(first,initial){
  const name=String(first||'').trim().replace(/\s+/g,' '),letter=String(initial||'').trim().replace(/\.$/,'');
  requireInput(name.length>0&&name.length<=50&&/^\p{L}+(?:[ '-]\p{L}+)*$/u.test(name),'Vyplň křestní jméno.');
  requireInput(/^\p{L}$/u.test(letter),'Zadej jen první písmeno příjmení.');
  return name+' '+letter.toLocaleUpperCase('cs')+'.';
 }
 function displayedPupilName(entry){
  requireInput(entry&&typeof entry==='object','Vyplň jméno žáka.');
  if(entry.name===undefined)return pupilName(entry.first,entry.initial);
  const name=typeof entry.name==='string'?entry.name.trim():'';
  requireInput(name&&!/[\r\n]/.test(name),'Vyplň jméno žáka na jeden řádek.');
  return name;
 }
 function codeId(){return crypto.randomUUID().replaceAll('-','').slice(0,16)}
 function unusedLoginCode(store){
  let code;
  do{code=codeId()}while(store.read('p:'+code)||store.read('login:'+code));
  return code;
 }
 const pupilLoginCode=pupil=>pupil.loginCode||pupil.code;
 function wordTokens(text){
  return (text.match(/\{[^{}]+\}|[^\s{}]+|\s+/gu)||[]).reduce((words,part)=>{
   if(/^\s/u.test(part)){words.push('');return words}
   if(!words.length)words.push('');
   words[words.length-1]+=part;
   return words;
  },[]).filter(Boolean);
 }
 function weeklyStateKey(code,task){return 'w:'+code+':'+task}
 function weeklyResultKey(code,id){return 'r:'+code+':weekly:'+id}
 function saveState(store,state){
  store.write(state.active?'w-active':'w',weeklyStateKey(state.code,state.task),state);
 }
 function attemptCutoff(startedAt,due,timerEndsAt){
  const late=startedAt>=due;
  const cutoff=late?null:due;
  const endsAt=cutoff==null?timerEndsAt:timerEndsAt==null?cutoff:Math.min(cutoff,timerEndsAt);
  return {late,endsAt,stopReason:endsAt===cutoff?'deadline':'time'};
 }
 function rememberWord(store,student,b,row,now,waiting){
  const index=Number(b.word);
  const word=wordTokens(row.text)[index]?.replace(/[{}]/g,'').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
  requireInput(Number.isInteger(index)&&word&&word.length<=150,'Vyber slovo ve spojení.');
  const context=row.text.replace(/[{}]/g,'');
  const key='word:'+student.code+':'+JSON.stringify([word.toLocaleLowerCase('cs'),context,b.task||'',waiting||'']);
  if(!store.read(key))store.write('word',key,{key,code:student.code,room:student.room||'',word,context,date:now,task:b.task||'',waiting:waiting||''});
 }
 function replacement(pool,rows,row,used=[]){
  const unavailable=new Set([...rows.map(keyOf),...used]);
  return shuffle(pool.filter(item=>signature(item)===signature(row)&&!unavailable.has(keyOf(item))))[0];
 }
 function complete(store,state,task,date,reason){
  const attempt=state.active,id=weeklyResultKey(state.code,attempt.id);
  const result={
   id:attempt.id,code:state.code,task:task.id,title:task.title,room:task.room,weekly:true,
   onTime:!attempt.late,badgesEnabled:badgesEnabled(task),date,reason,rows:attempt.rows,answers:attempt.answers,
  };
  store.write('r',id,result);
  state.active=null;saveState(store,state);
  return scored(task,result);
 }
 function closeExpired(store,now){
  for(const state of store.list('w-active')){
   const attempt=state.active;
   if(attempt.endsAt==null||attempt.endsAt>now)continue;
   const task=store.read('a:'+state.task);
   if(task)complete(store,state,task,attempt.endsAt-1,attempt.stopReason);
  }
 }
 function nextAlarm(store){
  const dates=store.list('w-active').map(state=>state.active.endsAt).filter(Number.isFinite);
  return dates.length?Math.min(...dates):null;
 }
 function taskFor(store,student,id){
  const task=store.read('a:'+id);
  requireInput(task&&(task.room||'')===(student.room||''),'Úkol není určen této třídě.');
  requireInput(!task.cancelled,'Tento úkol byl zrušen.');
  return task;
 }
 function historyFor(store,code){
  const tasks=new Map(store.list('a').map(task=>[task.id,task]));
  return store.list('r').filter(row=>!code||row.code===code).map(row=>scored(tasks.get(row.task),row));
 }
 function assertRows(rows){
  requireInput(Array.isArray(rows)&&rows.length>0&&rows.length<=2500&&rows.every(row=>
   row&&typeof row.text==='string'&&row.text.length<=3000&&gapsOf(row).length>0
   &&rowTopics(row).length===gapsOf(row).length&&rowTopics(row).every(name=>typeof name==='string')),
  'Cvičení nemá platná spojení.');
  return rows;
 }
 function knownRooms(store){
  return new Set(['',...store.list('c'),...store.list('p').map(p=>p.room||''),...store.list('a').map(task=>task.room||'')]);
 }
 function isArchivedRoom(store,room){return Boolean(store.read('room-status:'+room)?.archived)}
 function updateTeacherBank(store,b){
  const {parseBank,serializeBank,newBankItems,replaceBankItem}=globalThis.pravopisBank;
  const stored=store.read('teacher-bank');
  const validateOrder=order=>Array.isArray(order)&&order.length<=3000&&order.every(name=>
   typeof name==='string'&&name.trim()&&name.length<=300);
  if(b.action==='teacher-bank-init'&&stored!==undefined)return;
  try{
   if(b.action==='teacher-bank-init'||b.action==='teacher-bank-add')
    requireInput(typeof b.source==='string'&&b.source.length<=500000,'Databáze je příliš velká nebo má neplatný formát.');
   if(b.action==='teacher-bank-init'){
    requireInput(validateOrder(b.order),'Pořadí jevů se nepodařilo načíst.');
    const source=serializeBank(parseBank(b.source));
    store.write('preference','teacher-bank',source);
    store.write('preference','teacher-category-order',[...new Set(b.order)]);
    return;
   }
   requireInput(stored!==undefined,'Nejdřív otevři databázi z domácího prohlížeče.');
   if(b.action==='teacher-category-order'){
    const order=store.read('teacher-category-order')||[];
    requireInput(validateOrder(b.order),'Pořadí jevů má neplatný formát.');
    requireInput(JSON.stringify(order)===JSON.stringify(b.previous),'Pořadí se mezitím změnilo. Obnov stránku a zkus změnu znovu.');
    store.write('preference','teacher-category-order',[...new Set(b.order)]);
    return;
   }
   const groups=parseBank(stored);
   let source;
   if(b.action==='teacher-bank-add'){
    const additions=newBankItems(groups,parseBank(b.source));
    if(!additions.length)return;
    source=serializeBank(parseBank(stored+'\n'+serializeBank(additions)));
   }else{
    requireInput([b.category,b.original,b.replacement].every(value=>typeof value==='string'&&value.length<=5000),'Zadej platné znění spojení.');
    source=serializeBank(replaceBankItem(groups,b.category,b.original,b.replacement));
   }
   requireInput(source.length<=500000,'Databáze je příliš velká.');
   store.write('preference','teacher-bank',source);
  }catch(error){requireInput(false,error.message)}
 }
 function adminAction(store,b,now){
  const room=String(b.room||'').trim();
  let codeImport,previousVisit;
  if(b.action==='teacher-login'){
   previousVisit=store.read('teacher-visit')??null;
   store.write('preference','teacher-visit',now);
  }
  if(b.action==='rotate-code'){
   const pupil=store.read('p:'+b.code);
   requireInput(pupil&&!pupil.archived&&!isArchivedRoom(store,pupil.room||''),'Tento žák není aktivní.');
   requireInput(b.previous===pupilLoginCode(pupil),'Kód už se změnil. Obnov přehled žáka.');
   const loginCode=unusedLoginCode(store);
   store.write('login','login:'+loginCode,pupil.code);
   store.write('p','p:'+pupil.code,{...pupil,loginCode});
  }
  if(['class','move','pupil','pupils','test-pupil','import-pupil-codes','assign','assign-article','threshold'].includes(b.action))
   requireInput(!isArchivedRoom(store,room),'Tato třída je v archivu. Nejdřív ji obnov.');
  if(b.action==='bank')store.write('bank','bank',String(b.source));
  if(['teacher-bank-init','teacher-bank-add','teacher-bank-edit','teacher-category-order'].includes(b.action))
   updateTeacherBank(store,b);
  if(b.action==='category-labels'){
   const saved=store.read('category-labels');
   const validKey=key=>typeof key==='string'&&key.trim()===key&&key.length>0&&key.length<=300;
   const validLabel=label=>typeof label==='string'&&label.trim()===label&&label.length>0&&label.length<=80&&!/[\r\n]/.test(label);
   if(b.initialize!==undefined){
    if(saved===undefined){
     requireInput(Array.isArray(b.initialize)&&b.initialize.length<=1000&&b.initialize.every(pair=>
      Array.isArray(pair)&&pair.length===2&&validKey(pair[0])&&validLabel(pair[1])),'Názvy jevů se nepodařilo načíst.');
     store.write('preference','category-labels',[...new Map(b.initialize)]);
    }
   }else{
    requireInput(validKey(b.key)&&(b.label===null||validLabel(b.label)),'Zadej platný název jevu do 80 znaků.');
    const labels=new Map(saved||[]);
    if(b.label===null)labels.delete(b.key);
    else labels.set(b.key,b.label);
    store.write('preference','category-labels',[...labels]);
   }
  }
  if(b.action==='training-topics'){
   const rooms=knownRooms(store);
   requireInput(Array.isArray(b.rooms)&&b.rooms.length&&b.rooms.every(name=>rooms.has(name)&&!isArchivedRoom(store,name)),'Vyber alespoň jednu dostupnou třídu.');
   requireInput(b.topics===null||Array.isArray(b.topics)&&b.topics.every(topic=>typeof topic==='string'&&topic.trim()),
    'Vyber platné pravopisné jevy.');
   const topics=b.topics===null?null:[...new Set(b.topics)];
   for(const name of new Set(b.rooms))store.write('training','training:'+name,{room:name,topics});
  }
  if(b.action==='class'&&room)store.write('c','c:'+room,room);
  if(b.action==='archive-class'||b.action==='restore-class'){
   const name=b.room;
   requireInput(typeof name==='string'&&knownRooms(store).has(name),'Neznámá třída.');
   store.write('room-status','room-status:'+name,{room:name,archived:b.action==='archive-class'});
  }
  if(b.action==='archive-pupil'||b.action==='restore-pupil'){
   const pupil=store.read('p:'+b.code);requireInput(pupil,'Neznámý žák.');
   requireInput(!isArchivedRoom(store,pupil.room||''),'Tato třída je v archivu. Nejdřív ji obnov.');
   store.write('p','p:'+pupil.code,{...pupil,archived:b.action==='archive-pupil'});
  }
  if(b.action==='move'){
   const pupil=store.read('p:'+b.code);requireInput(pupil,'Neznámý žák.');
   requireInput(!pupil.test,'Testovací žák patří ke své třídě.');
   requireInput(!pupil.archived&&!isArchivedRoom(store,pupil.room||''),'Nejdřív obnov žáka nebo jeho třídu z archivu.');
   store.write('p','p:'+b.code,{...pupil,room});
  }
  if(b.action==='resolve'){
   const report=store.read('h:'+b.id);
   if(report)store.write('h','h:'+b.id,{...report,resolved:true});
  }
  if(b.action==='test-pupil'){
   requireInput(knownRooms(store).has(room),'Vyber dostupnou třídu.');
   const existing=store.list('p').find(pupil=>pupil.test&&(pupil.room||'')===room);
   if(!existing){
    const code=unusedLoginCode(store);
    store.write('p','p:'+code,{code,name:'Testovací žák',room,test:true});
   }
  }
  if(b.action==='pupil'||b.action==='pupils'){
   const entries=b.action==='pupils'?b.pupils:[b];
   requireInput(Array.isArray(entries)&&entries.length>0&&entries.length<=100,'Přidej nejvýše 100 žáků najednou.');
   const names=entries.map(displayedPupilName);
   const batch='p-batch:'+String(b.id||'');
   if(!b.id||!store.read(batch)){
    for(const name of names){const code=unusedLoginCode(store);store.write('p','p:'+code,{code,name,room})}
    if(b.id)store.write('batch',batch,true);
   }
  }
  if(b.action==='import-pupil-codes'){
   requireInput(b.format==='pravopis-kody-v1'&&Array.isArray(b.pupils)&&b.pupils.length>0&&b.pupils.length<=100,
    'Vyber soubor s 1 až 100 kódy z offline generátoru.');
   const seen=new Set(),newPupils=[];
   let archived=0,revoked=0;
   for(const entry of b.pupils){
    const code=entry?.code;
    requireInput(typeof code==='string'&&/^[a-f0-9]{16}$/.test(code)&&!seen.has(code),'Soubor obsahuje neplatný nebo opakovaný kód.');
    seen.add(code);
    const alias=store.read('login:'+code);
    const name=displayedPupilName(entry),existing=store.read('p:'+code)||(alias&&store.read('p:'+alias));
    requireInput(!existing||existing.name===name&&(existing.room||'')===room,'Některý kód už patří jinému žákovi nebo jiné třídě.');
    if(!existing)newPupils.push({code,name,room});
    else if(existing.archived)archived++;
    else if(pupilLoginCode(existing)!==code)revoked++;
   }
   for(const pupil of newPupils)store.write('p','p:'+pupil.code,pupil);
   codeImport={added:newPupils.length,existing:b.pupils.length-newPupils.length};
   if(archived)codeImport.archived=archived;
   if(revoked)codeImport.revoked=revoked;
  }
  if(b.action==='rename-pupil'){
   const pupil=store.read('p:'+b.code);requireInput(pupil,'Neznámý žák.');
   store.write('p','p:'+b.code,{...pupil,name:displayedPupilName(b)});
  }
  if(b.action==='save-article'){
   requireInput(typeof b.id==='string'&&b.id.length>0&&b.id.length<=100,'Text nemá platný identifikátor.');
   let article;
   try{article=hledani.validateArticle(b.article)}catch(error){requireInput(false,error.message)}
   store.write('article','article:'+b.id,{...article,id:b.id,updated:now});
  }
  if(b.action==='assign-article'){
   requireInput(typeof b.id==='string'&&b.id.length>0&&b.id.length<=100,'Úkol nemá platný identifikátor.');
   requireInput(knownRooms(store).has(room),'Vyber dostupnou třídu.');
   const existing=store.read('a:'+b.id);
   if(existing)requireInput(existing.kind===hledani.kind&&(existing.room||'')===room,'Úkol už existuje.');
   else{
    const title=typeof b.title==='string'?b.title.trim():'';
    requireInput(title&&title.length<=150,'Zadej název do 150 znaků.');
    const submitted=hledani.articlesOf(b);
    requireInput(submitted.length>0&&submitted.length<=hledani.maxArticles,'Vyber jeden až '+hledani.maxArticles+' textů.');
    let articles;
    try{articles=submitted.map(hledani.validateArticle)}catch(error){requireInput(false,error.message)}
    requireInput(!b.due||deadline(b.due),'Zadej platný termín.');
    requireInput(!b.badgesEnabled||deadline(b.due),'Úkol s odznakem potřebuje termín odevzdání.');
    store.write('a','a:'+b.id,{title,articles,id:b.id,room,kind:hledani.kind,due:b.due||'',
     badgesEnabled:b.badgesEnabled===true,created:now});
   }
  }
  if(b.action==='assign'&&!store.read('a:'+b.id)){
   const title=String(b.title||'').trim(),rows=assertRows(b.rows);
   requireInput(title&&title.length<=150,'Vyplň název úkolu do 150 znaků.');
   requireInput(count(rows)<=150,'Úkol může mít nejvýše 150 doplnění.');
   const task={id:String(b.id),title,rows,room,due:b.due||'',created:now};
   if(b.weekly){
    requireInput(deadline(task.due),'Týdenní úkol potřebuje termín odevzdání.');
    const limit=Number(b.limit||0);
    requireInput(Number.isInteger(limit)&&limit>=0&&limit<=7200,'Nastav limit od 1 do 120 minut nebo ponech 0.');
    task.weekly=true;task.limit=limit;
    task.pool=compatible(assertRows(b.pool),rows);
    requireInput(poolSize(task.pool,rows)>=1,'V balíčku není dost různých spojení.');
    task.roster=store.list('p').filter(p=>(p.room||'')===room&&!p.archived&&!p.test).map(p=>p.code);
    task.combined=Boolean(b.combined);task.precise=Boolean(b.precise);task.template=Boolean(b.template);
   }
   else if(b.pool)task.pool=compatible(assertRows(b.pool),rows);
   store.write('a','a:'+task.id,task);
  }
  if(b.action==='edit-task'||b.action==='cancel-task'){
   const task=store.read('a:'+b.task);
   requireInput(task,'Úkol už není dostupný.');
   if(b.action==='cancel-task'&&!task.cancelled){
    task.cancelled=now;
    for(const state of store.list('w-active').filter(entry=>entry.task===task.id)){
     state.active=null;saveState(store,state);
    }
   }
   if(b.action==='edit-task'){
    requireInput(!task.cancelled,'Tento úkol byl zrušen.');
    requireInput(typeof b.due==='string'&&(deadline(b.due)||!task.weekly&&!b.due),'Zadej platný termín odevzdání.');
    requireInput(typeof b.badgesEnabled==='boolean','Vyber, zda se za úkol uděluje odznak.');
    if(task.weekly&&task.due!==b.due){
     const due=deadline(b.due);
     for(const state of store.list('w-active').filter(entry=>entry.task===task.id)){
      const active=state.active;
      const startedAt=active.startedAt??(active.late?now:Math.min(now,deadline(task.due)-1));
      const timerEndsAt=active.timerEndsAt??(active.timed?active.endsAt:null);
      Object.assign(active,attemptCutoff(startedAt,due,timerEndsAt));
      if(active.endsAt!=null&&active.endsAt<=now){
       active.late=true;
       complete(store,state,task,now,'deadline');
      }else{
       if(!active.late&&!task.roster.includes(state.code)&&!store.read('p:'+state.code)?.test)task.roster.push(state.code);
       saveState(store,state);
      }
     }
    }
    task.due=b.due;
    task.badgesEnabled=b.badgesEnabled;
   }
   store.write('a','a:'+task.id,task);
  }
  if(b.action==='extend'||b.action==='correct'){
   const task=store.read('a:'+b.task);
   requireInput(task?.weekly,'Týdenní úkol už není dostupný.');
   if(b.action==='extend'){
    requireInput(!task.cancelled,'Tento úkol byl zrušen.');
    task.pool=unique([...task.pool,...compatible(assertRows(b.pool),task.rows)]);
   }
   else{
    const row=task.pool.find(entry=>keyOf(entry)===b.sentence),gap=Number(b.gap);
    requireInput(row&&Number.isInteger(gap)&&gap>=0&&gap<gapsOf(row).length,'Vyber konkrétní mezeru.');
    const old=task.corrections?.[b.sentence]||{};
    const accepted=String(b.accepted||'').trim().normalize('NFC');
    requireInput(b.skip||(accepted&&accepted.length<=100),'Zadej další uznávanou odpověď.');
    const fix={skip:Boolean(b.skip),accepted:b.skip?[]:[...new Set([...(old[gap]?.accepted||[]),accepted])]};
    task.corrections={...task.corrections,[b.sentence]:{...old,[gap]:fix}};
   }
   store.write('a','a:'+task.id,task);
  }
  if(b.action==='threshold'){
   const amount=Number(b.amount);
   requireInput(Number.isInteger(amount)&&amount>=0&&amount<=50,'Zadej počet od 1 do 50 nebo bonus vypni.');
   store.write('threshold','threshold:'+room,{room,amount});
  }
  if(b.action==='record-grade'){
   const pupil=store.read('p:'+b.code);
   requireInput(pupil,'Neznámý žák.');
   requireInput(!pupil.test,'Testovací žák se do klasifikace nezapočítává.');
   const id='grade:'+b.id;
   if(!store.read(id)){
    const threshold=store.read('threshold:'+room)?.amount||0;
    const entries=store.list('grade').filter(entry=>entry.room===room&&entry.code===pupil.code);
    const available=gradeState(historyFor(store,pupil.code),entries,threshold,room);
    requireInput(available.available,'Žádná jednička zatím nečeká na zápis.');
    store.write('grade',id,{room,code:pupil.code,date:now,tasks:available.pending.slice(0,threshold).map(row=>row.task)});
   }
  }
  const accounts=store.list('p'),testPupils=accounts.filter(pupil=>pupil.test);
  const testCodes=new Set(testPupils.map(pupil=>pupil.code)),history=historyFor(store);
  const official=row=>!testCodes.has(row.code);
  return {now,classes:store.list('c'),archivedRooms:store.list('room-status').filter(item=>item.archived).map(item=>item.room),
   reports:store.list('h').filter(official),words:store.list('word').filter(official),bank:store.read('bank')||'',
   pupils:accounts.filter(official),testPupils,tasks:store.list('a'),results:history.filter(official),
   testResults:history.filter(row=>!official(row)),thresholds:store.list('threshold'),grades:store.list('grade').filter(official),
   trainingSettings:store.list('training'),categoryLabels:store.read('category-labels')??null,
   articleLibrary:store.list('article'),teacherBank:store.read('teacher-bank')??null,
   teacherCategoryOrder:store.read('teacher-category-order')??null,codeImport,previousVisit};
 }
 function studentAction(store,b,student,now){
  const code=student.code,room=student.room||'';
  if(b.action==='submit-article'){
   const task=taskFor(store,student,b.task);
   requireInput(task.kind===hledani.kind,'Tento úkol není hledání chyb v textu.');
   const id='r:'+code+':task:'+task.id;
   const saved=store.read(id);
   if(saved)return saved;
   const articles=hledani.articlesOf(task);
   const selections=b.selections??[b.selected];
   requireInput(Array.isArray(selections)&&selections.length===articles.length&&articles.every((entry,index)=>
    hledani.validSelection(entry.text,selections[index],entry.protectedWords)),'V každém textu označ přesně čtyři slova. Podtržená slova jsou správně.');
   const graded=articles.map(({title,text,faults,protectedWords},index)=>{
    const selected=selections[index].slice().sort((a,b)=>a-b);
    const {score}=hledani.grade(text,faults,selected);
    return {title,text,faults,protectedWords,selected,score,total:hledani.size};
   });
   const result={code,room,task:task.id,title:task.title,date:now,kind:task.kind,
    onTime:onTime(task,now),badgesEnabled:badgesEnabled(task),articles:graded,
    score:graded.reduce((sum,entry)=>sum+entry.score,0),total:graded.length*hledani.size,rows:[],answers:[]};
   if(graded.length===1){const {text,faults,selected}=graded[0];Object.assign(result,{text,faults,selected})}
   store.write('r',id,result);return result;
  }
  if(b.action==='word-understood'){
   const entry=store.read(String(b.entry||''));
   requireInput(entry?.code===code&&typeof entry.word==='string','Slovo už není dostupné.');
   for(const row of store.list('word')){
    if(row.code===code&&row.word.toLocaleLowerCase('cs')===entry.word.toLocaleLowerCase('cs'))
     store.write('word',row.key,{...row,understood:true});
   }
   return {};
  }
  if(b.action==='word-note'){
   const task=b.task?taskFor(store,student,b.task):null;
   requireInput(task?.kind!=='find-errors','Tento úkol se řeší výběrem slov.');
   const index=Number(b.row);
   requireInput(Number.isInteger(index)&&index>=0,'Spojení už není otevřené.');
   if(task?.weekly){
    const state=store.read(weeklyStateKey(code,task.id)),active=state?.active;
    requireInput(active&&active.id===b.attempt&&active.rows[index],'Pokus už je zavřený. Otevři týdenní úkol znovu.');
    const publicRows=publicAttempt(active,now);
    requireInput(publicRows.rows[index].text===b.text,'Spojení se mezitím změnilo. Otevři úkol znovu.');
    const row=active.rows[index],offset=count(active.rows.slice(0,index));
    const firstEmpty=active.answers.indexOf(null);
    requireInput(firstEmpty>=offset&&firstEmpty<offset+count([row]),'Spojení už není otevřené.');
    rememberWord(store,student,b,row,now,active.id);
    const swapped=firstEmpty===offset?replacement(task.pool,active.rows,row,active.swapped||[]):null;
    if(swapped){
     active.swapped=[...(active.swapped||[]),keyOf(row)];
     active.rows[index]=swapped;
     const kind=signature(row);state.seen[kind]=[...new Set([...(state.seen[kind]||[]),keyOf(swapped)])];
     saveState(store,state);
    }
    return {changed:Boolean(swapped),attempt:publicAttempt(active,now)};
   }
   if(task){
    const draftKey='word-draft:'+JSON.stringify([code,task.id,String(b.attempt||'').slice(0,50)]);
    const draft=store.read(draftKey)||{rows:task.rows.slice(),used:[]},row=draft.rows[index];
    requireInput(row&&row.text===b.text,'Spojení se mezitím změnilo.');
    rememberWord(store,student,b,row,now);
    const swapped=b.canReplace?replacement(task.pool||[],draft.rows,row,draft.used):null;
    if(swapped){draft.used.push(keyOf(row));draft.rows[index]=swapped;store.write('word-draft',draftKey,draft)}
    return {changed:Boolean(swapped),row:swapped};
   }
   requireInput(typeof b.text==='string'&&b.text.length<=3000,'Spojení není dostupné.');
   rememberWord(store,student,b,{text:b.text},now);return {};
  }
  if(['start','answer','submit','attempt-status'].includes(b.action)){
   const task=taskFor(store,student,b.task);
   requireInput(task.weekly,'Tento úkol nemá opakované pokusy.');
   const key=weeklyStateKey(code,task.id);
   const state=store.read(key)||{code,task:task.id,seen:{}};
   if(b.action==='start'){
    if(!state.active){
     const timerEndsAt=task.limit?now+task.limit*1000:null;
     const timing=attemptCutoff(now,deadline(task.due),timerEndsAt);
     const {rows,seen}=variant(task,state.seen);
     state.seen=seen;state.active={id:codeId(),task:task.id,rows,answers:Array(count(rows)).fill(null),
      startedAt:now,timerEndsAt,timed:Boolean(task.limit),...timing};
     if(!student.test&&!timing.late&&!task.roster.includes(code)){task.roster.push(code);store.write('a','a:'+task.id,task)}
     saveState(store,state);
    }
    return {attempt:publicAttempt(state.active,now)};
   }
   const saved=store.read(weeklyResultKey(code,b.attempt));
   if(saved?.task===task.id)return {result:scored(task,saved)};
   requireInput(state.active&&state.active.id===b.attempt,'Pokus už je zavřený. Otevři týdenní úkol znovu.');
   if(b.action==='attempt-status')return {attempt:publicAttempt(state.active,now)};
   if(b.action==='submit')return {result:complete(store,state,task,now,'submit')};
   const index=Number(b.index),value=String(b.value||'').trim().normalize('NFC');
   requireInput(Number.isInteger(index)&&index>=0&&index<state.active.answers.length&&value.length>0&&value.length<=150,'Zadej platnou odpověď.');
   const next=state.active.answers.indexOf(null);
   if(index===next){state.active.answers[index]=value;saveState(store,state)}
   return {attempt:publicAttempt(state.active,now)};
  }
  if(b.action==='report'){
   const id=code+':'+String(b.id).slice(0,60);
   const saved=b.attempt&&store.read(weeklyResultKey(code,b.attempt));
   const current=b.task&&store.read(weeklyStateKey(code,b.task))?.active;
   const source=saved||(current?.id===b.attempt?current:null);
   const text=source?.rows[Number(b.row)]?.text||b.text;
   if(!store.read('h:'+id))store.write('h','h:'+id,{
    id,code,room,date:now,text:String(text||'').slice(0,3000),note:String(b.note||'').slice(0,1000),
    title:String(b.title||'').slice(0,200),gap:b.gap,task:source?.task||'',
   });
   return {};
  }
  if(b.action==='finish'){
   const task=b.task?taskFor(store,student,b.task):null;
   requireInput(task?.kind!=='find-errors','Tento úkol odevzdej výběrem slov.');
   requireInput(!task?.weekly,'Týdenní pokus odevzdej ze svého rozpracovaného úkolu.');
   const draft=task&&store.read('word-draft:'+JSON.stringify([code,task.id,String(b.id).slice(0,50)]));
   const rows=assertRows(task?(draft?.rows||task.rows):b.rows),expected=rows.flatMap(gapsOf);
   requireInput(Array.isArray(b.answers)&&expected.length===b.answers.length&&b.answers.every(answer=>typeof answer==='string'),'Neplatné odpovědi.');
   const id='r:'+code+':'+(task?'task:'+task.id:'free:'+String(b.id).slice(0,50));
   let result=store.read(id);
   if(!result){
    result={code,room,task:task?.id||'',title:task?.title||String(b.title||'Volný trénink').slice(0,150),date:now,
     onTime:onTime(task,now),badgesEnabled:badgesEnabled(task),rows,answers:b.answers,
     score:expected.filter((answer,i)=>answer===b.answers[i]).length,total:expected.length};
    store.write('r',id,result);
   }
   return result;
  }
  const history=historyFor(store,code),entries=store.list('grade').filter(row=>row.code===code);
  const threshold=store.read('threshold:'+room)?.amount||0;
  const grade=gradeState(history,entries,threshold,room);
  const tasks=store.list('a').filter(task=>!task.cancelled&&(task.room||'')===room).map(task=>{
   if(task.kind==='find-errors'){
    const {id,title,room,due,created,kind}=task;
    const articles=hledani.articlesOf(task).map(({title,text,protectedWords})=>({title,text,protectedWords}));
    return {id,title,room,due,created,kind,articles,text:articles[0].text,total:articles.length*hledani.size};
   }
   if(!task.weekly)return task;
   const state=store.read(weeklyStateKey(code,task.id));
   return {weekly:true,id:task.id,title:task.title,room,due:task.due,created:task.created,limit:task.limit,
    total:count(task.rows),topics:topicsOf(task.rows),active:Boolean(state?.active)};
  });
  const words=store.list('word').filter(entry=>entry.code===code&&(!entry.waiting||store.read(weeklyResultKey(code,entry.waiting))));
  return {now,bank:store.read('bank')||'',trainingTopics:store.read('training:'+room)?.topics??null,
   categoryLabels:store.read('category-labels')??null,name:student.name,tasks,history,words,done:[...new Set(history.filter(row=>row.task).map(row=>row.task))],
   bonus:{threshold,count:threshold?grade.pending.length%threshold:0,waiting:grade.available,recorded:entries.filter(entry=>entry.room===room).length}};
 }
 function route(store,b,{admin=false,key,now=Date.now()}){
  const typed=String(key||'').trim();
  const normalized=/^[0-9a-f]{16}$/i.test(typed)?typed.toLowerCase():typed;
  const alias=admin?null:store.read('login:'+normalized);
  const student=admin?null:store.read('p:'+(alias||typed))||store.read('p:'+normalized);
  requireInput(admin||student&&[typed,normalized].includes(pupilLoginCode(student))&&!student.archived&&!isArchivedRoom(store,student.room||''),'Nesprávný kód.');
  closeExpired(store,now);
  return admin?adminAction(store,b,now):studentAction(store,b,student,now);
 }
 return {route,nextAlarm,closeExpired,keyOf,gapsOf,rowTopics,topicsOf,count,deadline,compatible,poolSize,variant,options,scored,badgesEnabled,eligible,schoolBadges,gradeState,taskSummary,pupilName,pupilLoginCode,wordTokens};
})();
