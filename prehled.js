'use strict';
let activeRoom='',activePupil='',activeTab='Přehled',editorSearch='',classSettingsRoom=null;
const roomLabel=name=>name||'Původní třída';
function mix(rows){
 const copy=rows.slice();for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy;
}
function dropdown(parent,label,options,value){
 const l=elem('label',label+' ',parent),select=elem('select','',l);
 for(const [key,text] of options){const o=elem('option',text,select);o.value=key}select.value=value;return select;
}
function reportControl(host,row,title,currentGap,attempt,sent){
 const panel=elem('details','',host);panel.className='report-link';elem('summary','Nahlásit chybu',panel);
 const n=partsOf([row]).length;
 const gaps=dropdown(panel,'Místo',[['0','Celé spojení'],...Array.from({length:n},(_,i)=>[String(i+1),(i+1)+'. mezera'])],'0');
 panel.ontoggle=()=>{if(panel.open&&currentGap)gaps.value=String(currentGap())};
 const l=elem('label','Poznámka (nepovinná)',panel),note=elem('textarea','',l);note.maxLength=1000;
 const id=uid();btn('Odeslat hlášení',async()=>{
  await api('report',{id,text:row.text,title,gap:Number(gaps.value),note:note.value.trim(),...attempt});
  panel.replaceWith(document.createTextNode('Hlášení odesláno.'));sent?.();
 },panel);
 return panel;
}
function classErrors(results){
 const items=new Map();
 for(const r of results){let n=0;
  for(const row of r.rows){
   const missed=[];let cats=[];
   const text=visitGaps(row,(answer,pos,i)=>{
    const grade=r.grades?.[n],given=r.answers[n++];
    if(grade?.skipped||(grade?.correct??given===answer))return answer;
    missed.push(pos);cats.push(row.gapCategories?.[i]||row.name||'Pravopis');return '{'+answer+'}';
   });
   if(!missed.length)continue;
   const key=sentenceKey(text);if(!items.has(key))items.set(key,{people:new Set(),rows:[]});
   const e=items.get(key);e.people.add(r.code);e.rows.push({text,count:missed.length,gapCategories:cats,name:cats.join(', ')});
  }
 }
 return [...items.values()].map(e=>({row:mergeSentenceRows(e.rows),count:e.people.size})).sort((a,b)=>b.count-a.count);
}
function composer(room,seed,pool,defaultTitle='Pravopisné cvičení',copied){
 clear();btn('Zpět na přehled',home,view);const s=section('Zadat úkol · '+roomLabel(room));
 const savedTemplate=model.tasks.filter(task=>task.weekly&&task.template&&(task.room||'')===room)
  .sort((a,b)=>b.created-a.created)[0];
 const preset=copied?.weekly?copied:!seed?savedTemplate:null;
 const title=field('Název',s,defaultTitle),due=field('Odevzdat do',s,'','date');
 const weekly=field('Týdenní úkol s odznakem',s,'','checkbox');
 weekly.checked=Boolean(preset?.weekly||!seed);
 const limit=field('Čas na pokus v minutách (0 = bez limitu)',s,(preset?.limit||0)/60,'number');
 limit.min=0;limit.max=120;limit.step=1;
 const template=field('Použít nastavení jako šablonu pro třídu',s,'','checkbox');
 function flags(){
  limit.parentElement.hidden=template.parentElement.hidden=!weekly.checked;
 }
 weekly.onchange=flags;flags();
 const rows=seed?seed.slice():null;let choose;
 if(rows){
  const list=elem('ol','',s);
  function draw(){list.replaceChildren();rows.forEach((row,i)=>{
   const li=elem('li',row.text.replace(/[{}]/g,''),list);
   if(pool){const used=new Set(rows.map(r=>sentenceKey(r.text)));
    const choices=pool.filter(r=>!used.has(sentenceKey(r.text)));
    if(choices.length)btn('Vyměnit',()=>{rows[i]=mix(choices)[0];draw()},li)}
  })}
  draw();
 }else{
  const quotas=preset?.precise?new Map():null;
  if(quotas)for(const row of preset.rows)for(const topic of tyden.rowTopics(row))quotas.set(topic,(quotas.get(topic)||0)+1);
  choose=picker(s,preset?{topics:taskTopics(preset),total:taskCount(preset),combined:preset.combined,quotas}:null);
 }
 function plan(){
  const sample=rows||choose();
  const candidates=copied?.weekly?copied.pool:choose?choose.pool():[...sample,...projectedItems(groups,tyden.topicsOf(sample))];
  return {sample,available:tyden.compatible(candidates,sample)};
 }
 const preview=elem('details','',s);preview.hidden=true;
 elem('summary','Náhled pokusu',preview);const previewBody=elem('div','',preview);
 btn('Ukázat náhled pokusu',()=>{
  const {sample,available}=plan();
  previewBody.replaceChildren();
  if(weekly.checked){
   const possibilities=tyden.poolSize(available,sample);
   elem('p','Různé pokusy před prvním opakováním vět · nejméně '+possibilities,previewBody);
  }
  const list=elem('ol','',previewBody);
  for(const row of sample)elem('li',row.text.replace(/\{[^{}]+\}/g,'__'),list);
  preview.hidden=false;preview.open=true;
 },s);
 const id=uid();
 btn('Zadat třídě',async()=>{
  if(!title.value.trim())throw Error('Vyplň název úkolu.');
  if(weekly.checked&&!due.value)throw Error('U týdenního úkolu nastav termín.');
  const {sample,available}=plan();
  await api('assign',{id,title:title.value.trim(),due:due.value,rows:sample,room,weekly:weekly.checked,
   limit:Number(limit.value)*60,pool:available,template:template.checked,combined:choose?.combined()??copied?.combined,
   precise:choose?.precise()??copied?.precise});
  activeTab='Přehled';activeRoom=room;activePupil='';await home();
 },s);
}
function pupilCodeImport(roster,room){
 const panel=elem('details','',roster);elem('summary','Načíst kódy z offline generátoru',panel);
 const file=field('Soubor s kódy',panel,'','file');file.accept='.json,application/json';
 const preview=elem('p','',panel);preview.setAttribute('role','status');
 let batch;
 const save=btn('Přidat žáky a jejich kódy',async()=>{
  if(!batch)return;
  const data=await api('import-pupil-codes',{format:batch.format,pupils:batch.pupils,room});
  if(!data.codeImport)throw Error('Import kódů vyžaduje novou verzi Cloudflare Workeru.');
  await home();
  msg.textContent='Přidáno: '+data.codeImport.added+' · Již v této třídě: '+data.codeImport.existing+
   (data.codeImport.archived?' · V archivu: '+data.codeImport.archived:'');
 },panel);save.disabled=true;
 file.onchange=async()=>{
  const chosen=file.files[0];batch=null;save.disabled=true;preview.textContent='';
  if(!chosen)return;
  try{
   if(chosen.size>100000)throw Error('Vyber menší soubor s kódy.');
   const data=JSON.parse(await chosen.text());
   if(chosen!==file.files[0])return;
   if(data?.format!=='pravopis-kody-v1'||!Array.isArray(data.pupils)||!data.pupils.length||data.pupils.length>100)
    throw Error('Vyber soubor s kódy vytvořený v offline generátoru.');
   batch=data;save.disabled=false;
   const source=typeof data.room==='string'&&data.room?' · Třída v souboru: '+data.room:'';
   preview.textContent='Přidáš '+data.pupils.length+' kódů do třídy '+roomLabel(room)+source;
  }catch(error){if(chosen===file.files[0])preview.textContent=error instanceof SyntaxError?'Soubor s kódy se nepodařilo přečíst.':error.message}
 };
}
const pupilCountLabel=count=>count+(count===1?' žák':count>=2&&count<=4?' žáci':' žáků');
const badgeCountLabel=count=>count+(count===1?' odznak':count>=2&&count<=4?' odznaky':' odznaků');
function showClassSettings(room){
 activeTab='Správa tříd';classSettingsRoom=room;
 if(room!==null){activeRoom=room;activePupil=''}
 return home().then(()=>view.querySelector('.teacher-head h2')?.focus());
}
async function changeArchive(action,data){
 const updated=await api(action,data);
 if(!Array.isArray(updated.archivedRooms))throw Error('Odebírání vyžaduje aktualizaci Cloudflare Workeru.');
}
function archivedPupil(host,pupil,results,canRestore){
 const entry=elem('details','',host);entry.className='archived-entry';
 elem('summary',pupil.name+(pupil.archived&&!canRestore?' · odebraný žák':''),entry);
 if(canRestore)btn('Obnovit žáka',async()=>{
  await changeArchive('restore-pupil',{code:pupil.code});await home();
  msg.textContent='Žák je zpět ve třídě a může se přihlásit původním kódem.';
 },entry);
 let rendered=false;
 entry.addEventListener('toggle',()=>{
  if(!entry.open||rendered)return;
  rendered=true;
  const history=results.filter(result=>result.code===pupil.code);
  elem('p',badgeCountLabel(tyden.schoolBadges(history).length),entry);
  if(!history.length)elem('p','Zatím žádné odevzdané cvičení.',entry);
  else for(const result of history.sort((a,b)=>b.date-a.date))detail(entry,result.title,result);
 });
}
function classesOverview(rooms,allRooms,archivedRooms){
 const top=section('Všechny třídy');top.className='teacher-head';top.querySelector('h2').tabIndex=-1;
 const room=field('Nová třída',top);
 btn('Přidat třídu',async()=>{
  const name=room.value.trim();
  if(!name)throw Error('Zadej název třídy.');
  if(archivedRooms.has(name))throw Error('Třída s tímto názvem je v archivu. Můžeš ji obnovit.');
  if(allRooms.includes(name))throw Error('Třída s tímto názvem už existuje.');
  await api('class',{room:name});await showClassSettings(name);
 },top);
 const classes=elem('div','',view);classes.className='class-directory';
 const counts=new Map();
 for(const pupil of model.pupils){if(!pupil.archived){const name=pupil.room||'';counts.set(name,(counts.get(name)||0)+1)}}
 const listed=rooms.filter(name=>name||counts.has(name)||model.pupils.some(p=>!p.room)||rooms.length===1||model.tasks.some(task=>!task.room));
 for(const name of listed){
  const tile=btn('',()=>showClassSettings(name),classes);tile.className='class-tile';
  elem('strong',roomLabel(name),tile);
  elem('span',pupilCountLabel(counts.get(name)||0),tile);
  const arrow=elem('span','›',tile);arrow.className='class-tile-arrow';arrow.setAttribute('aria-hidden','true');
 }
 if(listed.length)trainingSettings(listed);
 else elem('p','Zatím nemáš žádnou aktivní třídu.',classes);
 if(archivedRooms.size){
  const archive=section('Odebrané třídy');archive.className='archive-panel';
  const taskRooms=new Map(model.tasks.map(task=>[task.id,task.room||'']));
  for(const name of archivedRooms){
   const entry=elem('details','',archive);entry.className='archived-entry';
   const results=model.results.filter(result=>(taskRooms.get(result.task)??(result.room||''))===name);
   const participants=new Set(results.map(result=>result.code));
   const pupils=model.pupils.filter(p=>(p.room||'')===name||participants.has(p.code)).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
   const count=pupils.filter(p=>(p.room||'')===name).length;
   elem('summary',roomLabel(name)+' · '+pupilCountLabel(count),entry);
   btn('Obnovit třídu',async()=>{
    await changeArchive('restore-class',{room:name});await showClassSettings(name);
    msg.textContent='Třída je zpět mezi aktivními třídami.';
   },entry);
   for(const pupil of pupils)archivedPupil(entry,pupil,results,false);
  }
 }
}
function trainingSettings(rooms,room=null){
 const bulk=room===null,box=section(bulk?'Hromadné nastavení volného tréninku':'Volný trénink');
 const published=model.bank?parseBank(model.bank):[];
 const available=categoryNames(published);
 const saved=(model.trainingSettings||[]).find(setting=>setting.room===room)?.topics??null;
 const classControls=[];
 if(bulk){
  const targets=elem('fieldset','',box);elem('legend','Třídy pro uložení',targets);
  const all=field('Všechny třídy',targets,'','checkbox');
  for(const name of rooms)classControls.push({name,control:field(roomLabel(name),targets,'','checkbox')});
  all.onchange=()=>{for(const {control} of classControls)control.checked=all.checked};
  for(const {control} of classControls)control.onchange=()=>{
   const selected=classControls.filter(item=>item.control.checked).length;
   all.checked=selected===classControls.length;all.indeterminate=selected>0&&!all.checked;
  };
 }
 const inherited=field('Použít všechny jevy ze společné nabídky',box,'','checkbox');inherited.checked=!bulk&&saved===null;
 const topics=elem('fieldset','',box);elem('legend','Dostupné jevy',topics);
 const options=available.map(name=>{
  const control=field(categoryLabel(name),topics,'','checkbox');control.checked=!bulk&&(saved===null||saved.includes(name));
  return {name,control};
 });
 if(!available.length){
  elem('p','Společná nabídka je zatím prázdná. Spojení zpřístupníš v Databázi.',topics);
  btn('Otevřít Databázi',()=>{activeTab='Databáze';return home()},topics);
 }
 const update=()=>{topics.hidden=inherited.checked};
 inherited.onchange=update;update();
 btn(bulk?'Uložit vybraným třídám':'Uložit volný trénink',async()=>{
  const target=bulk?classControls.filter(item=>item.control.checked).map(item=>item.name):[room];
  if(!target.length)throw Error('Vyber alespoň jednu třídu.');
  const selection=options.filter(item=>item.control.checked).map(item=>item.name);
  // Keep the class preference for a topic temporarily missing from the shared offer.
  if(!bulk&&saved)selection.push(...saved.filter(name=>!available.includes(name)));
  const data=await api('training-topics',{rooms:target,topics:inherited.checked?null:selection});
  if(!data.trainingSettings)throw Error('Nastavení tréninku vyžaduje novou verzi Cloudflare Workeru.');
  if(bulk)await home();
  msg.textContent=bulk?'Výběr je uložený pro vybrané třídy.':'Výběr pro třídu je uložený.';
 },box);
}
function classBadges(pupils){
 const box=section('Odznaky žáků');box.className='class-badges';
 const byPupil=new Map(pupils.map(pupil=>[pupil.code,[]]));
 for(const result of model.results)byPupil.get(result.code)?.push(result);
 const badges=pupils.map(pupil=>({pupil,earned:tyden.schoolBadges(byPupil.get(pupil.code)).reverse()}));
 const total=badges.reduce((count,row)=>count+row.earned.length,0);
 elem('p',pupils.length?'Celkem '+badgeCountLabel(total):'V této třídě zatím nejsou žádní žáci.',box);
 for(const {pupil,earned} of badges){
  const detail=elem('details','',box),label=elem('summary','',detail);
  elem('span',pupil.name,label);elem('strong',badgeCountLabel(earned.length),label);
  if(!earned.length)elem('p','Zatím žádný odznak.',detail);
  else{
   const list=elem('ul','',detail);
   for(const award of earned)elem('li',award.title+' · '+new Date(award.date).toLocaleDateString('cs-CZ'),list);
  }
 }
}
const pupilCardId=code=>'pupil-card-'+code;
function printPupilCard(card,qr){
 document.querySelector('.pupil-print-sheet')?.remove();
 const sheet=elem('div','',document.body);sheet.className='pupil-print-sheet';
 const copy=card.cloneNode(true),copyQR=copy.querySelector('canvas');
 copyQR.getContext('2d').drawImage(qr,0,0);
 sheet.append(copy);document.body.classList.add('printing-pupil-card');
 function cleanup(){
  sheet.remove();
  if(!document.querySelector('.pupil-print-sheet'))document.body.classList.remove('printing-pupil-card');
 }
 window.addEventListener('afterprint',cleanup,{once:true});
 try{window.print()}
 catch(error){window.removeEventListener('afterprint',cleanup);cleanup();throw error}
}
function pupilCard(host,pupil,room){
 const panel=elem('details','',host);panel.id=pupilCardId(pupil.code);panel.className='pupil-card-details';
 elem('summary','Přihlašovací kartička',panel);
 panel.addEventListener('toggle',()=>{
  if(!panel.open||panel.querySelector('article'))return;
  const article=document.createElement('article');article.className='pupil-login-card';
  const address=new URL(location.href);address.search='';address.hash='';
  const qr=elem('canvas','',article);qr.setAttribute('role','img');qr.setAttribute('aria-label','QR kód pro žáka '+pupil.name);
  let link;
  try{
   link=pupilLoginLink(address,pupil.code);
   drawPupilQR(qr,link);
  }catch{
   msg.textContent='QR kód se nepodařilo načíst. Obnov stránku a zkus kartičku otevřít znovu.';
   return;
  }
  const info=elem('div','',article);info.className='pupil-card-info';
  elem('p','Pravopis do lavic',info).className='pupil-card-brand';
  elem('h3',pupil.name,info);
  elem('p',roomLabel(room),info).className='pupil-card-room';
  const code=elem('p','Osobní kód ',info);code.className='pupil-card-code';elem('strong',pupil.code,code);
  if(demo)elem('p','Zkušební kartička platí jen v této zkušební třídě.',info).className='pupil-card-instruction';
  else{
   elem('p',address.host+address.pathname.replace(/\/index\.html$/,'/'),info).className='pupil-card-instruction';
   elem('p','Naskenuj QR kód nebo zadej kód na webu. Potom zvol Vstoupit.',info).className='pupil-card-instruction';
  }
  panel.append(article);
  const actions=elem('div','',panel);actions.className='pupil-card-actions';
  btn('Vytisknout kartičku',()=>printPupilCard(article,qr),actions);
  const open=elem('a','Otevřít odkaz pro žáka',actions);
  open.href=link;open.target='_blank';open.rel='noopener noreferrer';
 });
}
function classAdministration(pupils,rooms,removed){
 const top=section(roomLabel(activeRoom));top.className='teacher-head class-settings-head';top.querySelector('h2').tabIndex=-1;
 const roomName=activeRoom;
 elem('p',pupilCountLabel(pupils.length),top);
 btn('Všechny třídy',()=>showClassSettings(null),top).className='teacher-head-link';
 classBadges(pupils);
 trainingSettings(rooms,activeRoom);
 const bonus=section('Odznaky a klasifikace');
 const threshold=model.thresholds.find(item=>item.room===activeRoom)?.amount||0;
 const enabled=field('Bonusová jednička za odznaky',bonus,'','checkbox');enabled.checked=threshold>0;
 const amount=field('Počet odznaků na jedničku',bonus,threshold||5,'number');amount.min=1;amount.max=50;
 enabled.onchange=()=>{amount.disabled=!enabled.checked};enabled.onchange();
 btn('Uložit pravidlo pro třídu',async()=>{
  const value=Number(amount.value);
  if(enabled.checked&&(!Number.isInteger(value)||value<1||value>50))throw Error('Počet odznaků musí být od 1 do 50.');
  await api('threshold',{room:activeRoom,amount:enabled.checked?value:0});await home();
 },bonus);
 const roster=section('Žáci a osobní kódy');
 const name=field('Zobrazené jméno',roster);name.placeholder='Eliška N.';
 const singleId=uid();
 btn('Vytvořit kód',async()=>{
  const label=name.value.trim(),known=new Set(model.pupils.map(pupil=>pupil.code));
  const data=await api('pupil',{id:singleId,name:label,room:roomName});
  if(!roster.isConnected)return;
  const created=data.pupils.filter(pupil=>!pupil.archived&&(pupil.room||'')===roomName&&pupil.name===label&&!known.has(pupil.code));
  await home();
  const card=created.length===1?document.getElementById(pupilCardId(created[0].code)):null;
  if(card){card.parentElement.open=true;card.open=true;card.querySelector('summary').focus()}
  else msg.textContent='Žák byl přidán. Jeho kartičku otevřeš po rozkliknutí jména.';
 },roster);
 const bulk=elem('details','',roster);elem('summary','Vložit více žáků',bulk);
 elem('p','Každého žáka napiš na vlastní řádek v podobě, v jaké se má jeho jméno zobrazovat.',bulk);
 const names=elem('textarea','',bulk);names.rows=5;names.setAttribute('aria-label','Seznam žáků');
 const batchId=uid();
 btn('Vygenerovat kódy pro seznam',async()=>{
  const entries=names.value.split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean).map(name=>({name}));
  await api('pupils',{id:batchId,pupils:entries,room:activeRoom});await home();
 },bulk);
 pupilCodeImport(roster,activeRoom);
 if(pupils.length)btn('Zkopírovat jména a kódy',async()=>{
  const lines=pupils.map(pupil=>pupil.name+' — '+pupil.code).join('\n');
  try{await navigator.clipboard.writeText(lines);msg.textContent='Seznam zkopírován.'}
  catch{
   let copy=roster.querySelector('.code-copy');
   if(!copy){copy=elem('textarea','',roster);copy.className='code-copy';copy.setAttribute('aria-label','Jména a kódy ke zkopírování');copy.readOnly=true}
   copy.value=lines;copy.focus();copy.select();
  }
 },roster);
 for(const pupil of pupils){
  const detail=elem('details','',roster);elem('summary',pupil.name,detail);
  elem('p','Osobní kód: '+pupil.code,detail);
  pupilCard(detail,pupil,roomName);
  const rename=elem('details','',detail);elem('summary','Upravit zobrazené jméno',rename);
  const displayed=field('Zobrazené jméno',rename,pupil.name);
  btn('Uložit jméno',async()=>{await api('rename-pupil',{code:pupil.code,name:displayed.value});await home()},rename);
  const target=dropdown(detail,'Přesunout do',rooms.map(r=>[r,roomLabel(r)]),activeRoom);
  btn('Přesunout žáka',async()=>{await api('move',{code:pupil.code,room:target.value});await home()},detail);
  btn('Odebrat žáka',async()=>{
   if(!window.confirm('Odebrat žáka '+pupil.name+'? Jeho kód se vypne a výsledky zůstanou v archivu.'))return;
   await changeArchive('archive-pupil',{code:pupil.code});await home();
   msg.textContent='Žák byl přesunut do archivu. Jeho kód je vypnutý.';
  },detail).className='archive-control';
 }
 if(removed.length){
  const archive=section('Odebraní žáci');archive.className='archive-panel';
  for(const pupil of removed)archivedPupil(archive,pupil,model.results,true);
 }
 btn('Odebrat třídu',async()=>{
  if(!window.confirm('Odebrat třídu '+roomLabel(roomName)+'? Přístupové kódy žáků této třídy se vypnou a výsledky zůstanou v archivu.'))return;
  await changeArchive('archive-class',{room:roomName});await showClassSettings(null);
  msg.textContent='Třída byla přesunuta do archivu. Přihlášení žáků této třídy je vypnuté.';
 },top).className='teacher-head-link archive-control';
}
function classGrades(pupils){
 const threshold=model.thresholds.find(item=>item.room===activeRoom)?.amount||0;
 const roomGrades=model.grades.filter(entry=>entry.room===activeRoom);
 const grading=pupils.map(pupil=>({pupil,...tyden.gradeState(model.results.filter(row=>row.code===pupil.code),
  roomGrades.filter(entry=>entry.code===pupil.code),threshold,activeRoom)}));
 const pending=grading.filter(row=>row.available);
 if(!threshold&&!roomGrades.length)return;
 const box=section('Bonusové jedničky');
 for(const {pupil,available} of pending){
  const line=elem('div','',box);elem('strong',pupil.name+' · '+available+' k zapsání',line);
  const id=uid();
  btn('Označit jednu jako zapsanou',async()=>{
   await api('record-grade',{id,room:activeRoom,code:pupil.code});await home();
  },line);
 }
 if(!pending.length)elem('p','Teď nečeká žádná jednička k zapsání.',box);
 if(roomGrades.length){
  const past=elem('details','',box);elem('summary','Zapsané jedničky ('+roomGrades.length+')',past);
  for(const entry of roomGrades.slice().reverse())elem('p',(model.pupils.find(p=>p.code===entry.code)?.name||'Žák')+' · '+new Date(entry.date).toLocaleDateString('cs-CZ'),past);
 }
}
function correctionControl(host,report){
 const task=model.tasks.find(item=>item.id===report.task&&item.weekly);
 const row=task?.pool.find(item=>tyden.keyOf(item)===tyden.keyOf({text:report.text}));
 if(!row)return;
 const panel=elem('details','',host);elem('summary','Upravit hodnocení této věty',panel);
 const gap=dropdown(panel,'Mezera',tyden.gapsOf(row).map((answer,index)=>[String(index),String(index+1)+' · '+answer]),
  String(Math.max(0,(report.gap||1)-1)));
 const accepted=field('Další správná odpověď',panel),skip=field('Mezeru vyřadit z hodnocení',panel,'','checkbox');
 const status=elem('p','',panel),apply=btn('Potvrdit přepočet',async()=>{
  if(pending){await api('correct',pending);await home()}
 },panel);
 let pending=null;apply.disabled=true;
 function reset(){pending=null;apply.disabled=true;status.textContent=''}
 gap.onchange=skip.onchange=accepted.oninput=reset;
 btn('Zkontrolovat změnu',()=>{
  const value=accepted.value.trim().normalize('NFC');
  if(!skip.checked&&!value)throw Error('Zadej další správnou odpověď nebo vyřaď mezeru.');
  const sentence=tyden.keyOf(row),index=Number(gap.value),edits=task.corrections?.[sentence]||{};
  const adjusted={...task,corrections:{...task.corrections,[sentence]:{
   ...edits,[index]:{skip:skip.checked,accepted:skip.checked?[]:[...(edits[index]?.accepted||[]),value]},
  }}};
  const changed=model.results.filter(result=>result.task===task.id).filter(result=>{
   const updated=tyden.scored(adjusted,result);return updated.total!==result.total||updated.score!==result.score;
  });
  pending={task:task.id,sentence,gap:index,skip:skip.checked,accepted:value};apply.disabled=false;
  status.textContent='Pokusy, u kterých se přepočte výsledek · '+changed.length;
 },panel);
}
function weeklySummary(host,task,pupils){
 const stats=tyden.taskSummary(task,model.results,pupils);
 const panel=elem('details','',host);panel.className='weekly-summary';
 elem('summary','Souhrn třídy k termínu',panel);
 const percent=value=>value==null?'—':value+' %';
 const tiles=elem('dl','',panel);tiles.className='summary-metrics';
 for(const [label,value] of [
  ['Odevzdali včas',stats.submitted+' / '+stats.pupils],['Získali odznak',stats.perfect],
  ['Odznak až při opakování',stats.recovered],['První → nejlepší pokus',percent(stats.first)+' → '+percent(stats.best)],
  ['Zlepšili se',stats.improved],
 ]){
  const tile=elem('div','',tiles);elem('dt',label,tile);elem('dd',String(value),tile);
 }
 if(stats.missing.length)elem('p','Bez včasného odevzdání · '+stats.missing.map(code=>model.pupils.find(p=>p.code===code)?.name||'Žák').join(', '),panel);
 if(task.limit)elem('p','Žáci, kterým vypršel čas · '+stats.timedPeople+' · nevyplněné mezery v těchto pokusech · '+stats.timedEmpty,panel);
 const troubled=stats.topics.filter(topic=>topic.wrong.size);
 if(troubled.length){
  elem('h4','Chyby podle jevů v prvním pokusu',panel);
  for(const topic of troubled){
   const detail=elem('details','',panel);elem('summary',categoryLabel(topic.name)+' · '+topic.wrong.size+' z '+topic.people.size+' žáků',detail);
   for(const example of topic.examples){
    const who=model.pupils.find(p=>p.code===example.code)?.name||'Žák';
    elem('p',who+' · '+example.row.text.replace(/[{}]/g,'')+' · '+example.answer+' → '+example.expected,detail);
   }
  }
  btn('Připravit krátké opakování',()=>{
   const examples=troubled.flatMap(topic=>topic.examples).slice(0,20);
   const practice=classErrors(examples.map(example=>({
    code:example.code,rows:[example.row],
    answers:tyden.gapsOf(example.row).map((answer,i)=>i===example.gap?example.answer:answer),
   }))).map(entry=>entry.row);
   composer(task.room,practice.slice(0,5),practice,'Opakování · '+task.title);
  },panel);
 }else elem('p','V prvních včas odevzdaných pokusech zatím nejsou zaznamenané chyby.',panel);
}
function dashboard(){
 const archivedRooms=new Set(model.archivedRooms||[]);
 const allRooms=[...new Set(['',...(model.classes||[]),...model.pupils.map(p=>p.room||''),...model.tasks.map(task=>task.room||'')])];
 const rooms=allRooms.filter(room=>!archivedRooms.has(room));
 if(!rooms.includes(activeRoom)){activeRoom=rooms[0]??'';activePupil=''}
 const members=model.pupils.filter(p=>(p.room||'')===activeRoom).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
 const pupils=members.filter(p=>!p.archived);
 if(activePupil&&!pupils.some(p=>p.code===activePupil))activePupil='';
 const tasks=model.tasks.filter(t=>(t.room||'')===activeRoom).sort((a,b)=>(b.created||0)-(a.created||0));
 const reports=rooms.length?(model.reports||[]).filter(r=>(r.room||'')===activeRoom&&!r.resolved):[];
 const nav=elem('nav','',view);
 for(const tab of ['Přehled','Správa tříd','Databáze','Hlášení']){
  const b=btn(tab+(tab==='Hlášení'&&reports.length?' ('+reports.length+')':''),()=>{
   if(tab==='Správa tříd')return showClassSettings(null);
   activeTab=tab;return home();
  },nav);
  b.setAttribute('aria-current',tab===activeTab?'page':'false');
 }
 if(activeTab==='Správa tříd'){
  if(classSettingsRoom===null||!rooms.includes(classSettingsRoom))classesOverview(rooms,allRooms,archivedRooms);
  else classAdministration(pupils,rooms,members.filter(p=>p.archived));
  return;
 }
 const top=section(activeTab==='Přehled'?'Přehled třídy':activeTab);top.className='teacher-head';
 if(rooms.length){
  const roomSelect=dropdown(top,'Třída',rooms.map(r=>[r,roomLabel(r)]),activeRoom);
  roomSelect.onchange=()=>{activeRoom=roomSelect.value;activePupil='';home()};
 }
 if(activeTab==='Databáze'){
  const bank=section('Databáze úloh'),vis=section('Společná nabídka pro volný trénink'),panel=elem('div','',vis);
  let selection=visibilityPanel(panel,model.bank);
  importUI(bank,change=>{
   groups=parseBank(readBank());
   selection=visibilityPanel(panel,model.bank,change==='preferences'?selection:undefined);
  });
  if(editorSearch){const editor=bank.querySelector('details');editor.open=true;const search=editor.querySelector('[type=search]');search.value=editorSearch;search.oninput();editorSearch='';const hit=editor.querySelector('.hits button');if(hit)hit.click()}
  return;
 }
 if(activeTab==='Hlášení'){
  if(!reports.length)elem('p','Žádná otevřená hlášení.',top);
  for(const r of reports){const card=section(r.text.replace(/[{}]/g,''));const p=model.pupils.find(p=>p.code===r.code);
   elem('small',[p?.name,r.title,r.gap?r.gap+'. mezera':'Celé spojení'].filter(Boolean).join(' · '),card);
   if(r.note)elem('p',r.note,card);btn('Otevřít v editoru',()=>{activeTab='Databáze';editorSearch=r.text.replace(/[{}]/g,'');return home()},card);
   correctionControl(card,r);
   btn('Označit jako vyřešené',async()=>{await api('resolve',{id:r.id});await home()},card);
  }return;
 }
 if(!rooms.length){
  elem('p','Zatím nemáš žádnou aktivní třídu.',top);
  btn('Otevřít správu tříd',()=>showClassSettings(null),top);return;
 }
 const filter=dropdown(top,'Žák',[['','Celá třída'],...pupils.map(p=>[p.code,p.name])],activePupil);
 filter.onchange=()=>{activePupil=filter.value;home()};
 btn('Nastavení třídy',()=>showClassSettings(activeRoom),top).className='teacher-head-link';
 btn('Zadat úkol',()=>composer(activeRoom),top);
 if(activePupil){
  const pupil=pupils.find(p=>p.code===activePupil);
  const r=section('Výsledky · '+(pupil?.name||''));const own=model.results.filter(x=>x.code===activePupil);
  if(!own.length)elem('p','Zatím žádné odevzdané cvičení.',r);
  for(const item of own.slice().reverse())detail(r,item.title,item);
  const pending=tasks.filter(t=>!own.some(x=>x.task===t.id));if(pending.length)elem('p','K odevzdání: '+pending.map(t=>t.title).join(', '),r);return;
 }
 const roster=new Set(pupils.map(p=>p.code));
 const assigned=model.results.filter(r=>roster.has(r.code)&&tasks.some(t=>t.id===r.task));
 classGrades(pupils);
 const summary=section('Zadané úkoly');summary.className='assignment-panel';
 const board=elem('div','',summary);board.className='assignments';
 if(tasks.length){const labels=elem('div','',board);labels.className='assignment-labels';labels.setAttribute('aria-hidden','true');
 for(const name of ['Úkol','Termín','Odevzdáno','Úspěšnost'])elem('span',name,labels)}
 if(!tasks.length)elem('p','Třída zatím nemá žádný zadaný úkol.',summary);
 for(const t of tasks){
  const item=elem('article','',board);item.className='assignment-row';
  const identity=elem('div','',item);identity.className='assignment-identity';elem('h3',t.title,identity);
  const names=taskTopics(t);
  elem('p',names.map(categoryLabel).join(' · '),identity);
  elem('small',[t.created?'Zadáno '+new Date(t.created).toLocaleDateString('cs-CZ'):'',taskCount(t)+' doplnění'].filter(Boolean).join(' · '),identity);
  const deadline=elem('div','',item);deadline.className='assignment-date';elem('small','Termín',deadline).className='mobile-caption';
  elem('span',t.due?new Date(t.due+'T12:00:00').toLocaleDateString('cs-CZ'):'Bez termínu',deadline);
  const allAttempts=assigned.filter(r=>r.task===t.id);
  const byPupil=new Map();
  for(const result of allAttempts){
   const earlier=byPupil.get(result.code);
   if(!earlier||result.score/(result.total||1)>earlier.score/(earlier.total||1))byPupil.set(result.code,result);
  }
  const passed=[...byPupil.values()],codes=new Set(byPupil.keys());
  const pending=pupils.filter(p=>!codes.has(p.code));
  const total=passed.reduce((sum,r)=>sum+r.total,0),score=passed.reduce((sum,r)=>sum+r.score,0);
  const completion=elem('div','',item);completion.className='completion';
  elem('small','Odevzdáno',completion).className='mobile-caption';
  const percentage=elem('div','',item);percentage.className='percentage';elem('small','Úspěšnost',percentage).className='mobile-caption';
  const value=elem('span',total?Math.round(100*score/total)+' %':'—',percentage);value.title=total?'Podíl správných doplnění':'Zatím bez výsledků';
  const d=elem('details','',completion);const toggle=elem('summary',codes.size+' z '+pupils.length,d);toggle.setAttribute('aria-label','Odevzdalo '+codes.size+' z '+pupils.length);
  const meter=elem('progress','',completion);meter.max=pupils.length||1;meter.value=codes.size;meter.setAttribute('aria-label','Odevzdané úkoly');
  elem('p',pending.length?'Čekáme na: '+pending.map(p=>p.name).join(', '):'Všichni odevzdali.',d);
  if(t.weekly){
   const tools=elem('div','',item);tools.className='weekly-summary';
   if(pastDue(t))weeklySummary(tools,t,pupils);
   const candidates=tyden.compatible(projectedItems(groups,taskTopics(t)),t.rows);
   const existing=new Set(t.pool.map(tyden.keyOf));
   const extras=candidates.filter(row=>!existing.has(tyden.keyOf(row)));
   if(extras.length)btn('Rozšířit balíček o '+extras.length+' vět',async()=>{await api('extend',{task:t.id,pool:extras});await home()},tools);
  }
  const others=rooms.filter(r=>r!==activeRoom);
  if(others.length){const cp=elem('details','',item);cp.className='copy-task';elem('summary','Zadat také jiné třídě',cp);
   const dest=dropdown(cp,'Třída',others.map(r=>[r,roomLabel(r)]),others[0]);btn('Připravit kopii',()=>composer(dest.value,t.rows,null,t.title,t),cp)}
 }
 const stats=classErrors(assigned),errors=section('Nejčastější chyby');errors.className='error-panel';
 if(!stats.length){elem('p',assigned.length?'V odevzdaných úkolech nejsou žádné chyby.':'Přehled chyb se zobrazí po prvním odevzdání úkolu.',errors);return}
 const list=elem('ol','',errors);
 for(const e of stats.slice(0,3))elem('li',e.row.text.replace(/[{}]/g,'')+' · počet žáků s chybou: '+e.count,list);
 if(stats.length>3){const more=elem('details','',errors);elem('summary','Další spojení',more);
  for(const e of stats.slice(3))elem('div',e.row.text.replace(/[{}]/g,'')+' · '+e.count+'×',more)}
 const trouble=stats.map(e=>e.row);
 btn('Připravit krátké opakování',()=>composer(activeRoom,trouble.slice(0,5),[...trouble,...projectedItems(groups,[...new Set(trouble.flatMap(r=>r.gapCategories))])],'Opakování podle chyb'),errors);
}
