'use strict';
let activeRoom='',activePupil='',activeTab='Přehled',editorSearch='',classSettingsRoom=null,overviewRoom=null;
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
function taskPanel(room,title,back){
 clear();
 const backBar=elem('div','',view);backBar.className='task-back';
 btn(back?'Zpět na výběr typu':'Zpět na přehled',back||home,backBar);
 const panel=section(title);panel.className='task-form';
 const heading=panel.querySelector('h2');heading.tabIndex=-1;
 const roomName=elem('p',roomLabel(room),panel);roomName.className='task-room-name';
 heading.focus();
 return panel;
}
function taskTypeChooser(room){
 const panel=taskPanel(room,'Zadat úkol');
 const choices=elem('div','',panel);choices.className='task-form-types';
 for(const [name,description,open] of [
  ['Doplňování','Vybereš jevy a počet doplnění. Cvičení lze zadat i jako týdenní úkol s odznakem.',()=>composer(room)],
  ['Hledání chyb v textu','Připravíš nový text nebo vybereš několik textů z knihovny.',()=>articleComposer(room)],
 ]){
  const tile=btn('',open,choices);
  elem('strong',name,tile);elem('span',description,tile);
  tile.setAttribute('aria-label',name);
 }
}
function taskGroup(panel,title){
 const group=elem('fieldset','',panel);group.className='task-form-group';elem('legend',title,group);return group;
}
function taskActions(panel){
 const actions=elem('div','',panel);actions.className='task-form-actions';
 const status=elem('p','',actions);status.dataset.taskStatus='';status.setAttribute('role','status');
 return actions;
}
function composer(room,seed,pool,defaultTitle='Pravopisné cvičení',copied){
 const s=taskPanel(room,'Doplňování',seed?null:()=>taskTypeChooser(room));
 const savedTemplate=model.tasks.filter(task=>!task.cancelled&&task.weekly&&task.template&&(task.room||'')===room)
  .sort((a,b)=>b.created-a.created)[0];
 const preset=copied?.weekly?copied:!seed?savedTemplate:null;
 const basics=taskGroup(s,'Základní údaje');
 const basicsGrid=elem('div','',basics);basicsGrid.className='task-form-fields';
 const title=field('Název',basicsGrid,defaultTitle),due=field('Odevzdat do',basicsGrid,'','date');
 const weekly=field('Týdenní úkol s odznakem',basics,'','checkbox');
 weekly.checked=Boolean(preset?.weekly||!seed);
 const options=elem('details','',basics);
 elem('summary','Časový limit a šablona',options);
 options.open=Boolean(preset?.limit);
 const limit=field('Čas na pokus v minutách (0 = bez limitu)',options,(preset?.limit||0)/60,'number');
 limit.min=0;limit.max=120;limit.step=1;
 const template=field('Použít nastavení jako šablonu pro třídu',options,'','checkbox');
 function flags(){
  options.hidden=!weekly.checked;
 }
 weekly.onchange=flags;flags();
 const content=taskGroup(s,'Obsah cvičení');
 const rows=seed?seed.slice():null;let choose;
 if(rows){
  const list=elem('ol','',content);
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
  choose=picker(content,preset?{topics:taskTopics(preset),total:taskCount(preset),combined:preset.combined,quotas}:null);
 }
 function plan(){
  const sample=rows||choose();
  const candidates=copied?.weekly?copied.pool:choose?choose.pool():[...sample,...projectedItems(groups,tyden.topicsOf(sample))];
  return {sample,available:tyden.compatible(candidates,sample)};
 }
 const preview=elem('details','',s);preview.hidden=true;
 elem('summary','Náhled pokusu',preview);const previewBody=elem('div','',preview);
 const actions=taskActions(s);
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
  preview.querySelector('summary').focus();
 },actions).className='task-secondary-action';
 const id=uid();
 btn('Zadat třídě',async()=>{
  if(!title.value.trim())throw Error('Vyplň název úkolu.');
  if(weekly.checked&&!due.value)throw Error('U týdenního úkolu nastav termín.');
  const {sample,available}=plan();
  await api('assign',{id,title:title.value.trim(),due:due.value,rows:sample,room,weekly:weekly.checked,
   limit:Number(limit.value)*60,pool:available,template:template.checked,combined:choose?.combined()??copied?.combined,
   precise:choose?.precise()??copied?.precise});
  activeTab='Přehled';activeRoom=room;activePupil='';await home();
 },actions).className='task-submit-action';
}
function articleComposer(room,preset){
 const panel=taskPanel(room,'Hledání chyb v textu',preset?null:()=>taskTypeChooser(room));
 const basics=taskGroup(panel,'Nastavení úkolu');
 const fields=elem('div','',basics);fields.className='task-form-fields';
 const title=field('Název úkolu',fields,preset?.title||'Najdi chyby v textu');title.maxLength=150;
 const due=field('Odevzdat do',fields,'','date');
 const badge=field('Udělit odznak za výsledek bez chyby',basics,'','checkbox');
 badge.checked=preset?tyden.badgesEnabled(preset):false;
 const content=taskGroup(panel,'Texty k procvičení');
 const prior=preset?hledani.articlesOf(preset):[];
 const library=(model.articleLibrary||[]).slice().sort((a,b)=>a.title.localeCompare(b.title,'cs'));
 const choices=[...prior.map((article,index)=>({key:'copy-'+index,article})),...library.map(article=>({key:article.id,article}))];
 const picked=new Set(prior.map((_,index)=>'copy-'+index));
 const method=dropdown(content,'Použít',[['library','Texty z knihovny'],['new','Napsat nový text']],choices.length?'library':'new');
 const picking=elem('div','',content);
 const filter=hledani.difficultySelect(picking,'Filtrovat podle obtížnosti');
 filter.options[0].textContent='Všechny obtížnosti';
 const available=elem('div','',picking),selection=elem('p','',picking);
 function picker(){
  available.replaceChildren();
  const shown=choices.filter(({article})=>!filter.value||article.difficulty===filter.value);
  if(!shown.length)elem('p','V tomto výběru zatím nejsou žádné texty.',available);
  for(const {key,article} of shown){
   const difficulty=hledani.levels.find(([value])=>value===(article.difficulty||''))[1];
   const box=field(article.title+' · '+difficulty,elem('div','',available),'','checkbox');
   box.checked=picked.has(key);
   box.onchange=()=>{if(box.checked)picked.add(key);else picked.delete(key);update()};
  }
 }
 function update(){
  selection.textContent=picked.size?'Vybrané texty v pořadí zadání · '+[...picked].map(key=>choices.find(choice=>choice.key===key).article.title).join(', '):'Vyber alespoň jeden text.';
 }
 filter.onchange=picker;picker();update();
 const editor=elem('div','',content);editor.className='hunt-editor';
 const draft=hledani.editor(editor);
 const draftId=uid();
 btn('Uložit nový text do knihovny',async()=>{
  const article={...draft.get(),id:draftId};
  await saveLibraryArticle(article);
  const existing=choices.find(choice=>choice.key===draftId);
  if(existing)existing.article=article;
  else choices.push({key:draftId,article});
  picker();update();
  msg.textContent='Text uložený do knihovny.';
 },editor);
 const printing=elem('details','',editor);elem('summary','Tisk zadání a klíče',printing);
 hledani.printControls(printing,draft.get);
 method.onchange=()=>{editor.hidden=method.value!=='new';picking.hidden=method.value!=='library'};
 method.onchange();
 const preview=elem('div','',panel),actions=taskActions(panel);
 function read(){
  const articles=method.value==='new'?[draft.get()]:[...picked].map(key=>choices.find(choice=>choice.key===key).article);
  if(!articles.length||articles.length>hledani.maxArticles)throw Error('Vyber jeden až '+hledani.maxArticles+' textů.');
  return articles;
 }
 btn('Náhled pro žáka',()=>{
  const articles=read();
  hledani.solveSet(preview,articles,async selections=>{
   const graded=articles.map((article,index)=>({...article,selected:selections[index],...hledani.grade(article.text,article.faults,selections[index])}));
   return {articles:graded,score:graded.reduce((sum,entry)=>sum+entry.score,0),total:graded.length*hledani.size};
  },result=>{preview.replaceChildren();hledani.result(preview,result)});
 },actions).className='task-secondary-action';
 const id=uid();
 btn('Zadat třídě',async()=>{
  const articles=read();
  const data=await api('assign-article',{id,room,title:title.value,due:due.value,badgesEnabled:badge.checked,articles});
  if(!data.tasks?.some(task=>task.id===id&&task.kind===hledani.kind))
   throw Error('Nejdřív aktualizuj Cloudflare Worker pro hledání chyb.');
  activeTab='Přehled';activeRoom=room;activePupil='';await home();
 },actions).className='task-submit-action';
}
async function saveLibraryArticle(article){
 const currentToken=token;
 const data=await api('save-article',{id:article.id,article});
 if(!data.articleLibrary?.some(entry=>entry.id===article.id))
  throw Error('Knihovna textů vyžaduje novou verzi Cloudflare Workeru.');
 if(teacher&&token===currentToken)model.articleLibrary=data.articleLibrary;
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
   (data.codeImport.archived?' · V archivu: '+data.codeImport.archived:'')+
   (data.codeImport.revoked?' · Staré kódy po výměně: '+data.codeImport.revoked:'');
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
 const common=elem('p','',box);
 common.textContent=available.length?'Ve společné nabídce je '+available.length+' pravopisných jevů.':
  'Společná nabídka je zatím prázdná. Spojení zpřístupníš v Databázi.';
 if(!available.length)btn('Otevřít Databázi',()=>{activeTab='Databáze';return home()},box);
 const topics=elem('fieldset','',box);elem('legend','Dostupné jevy',topics);
 const options=available.map(name=>{
  const control=field(categoryLabel(name),topics,'','checkbox');control.checked=!bulk&&(saved===null||saved.includes(name));
  return {name,control};
 });
 const update=()=>{topics.hidden=inherited.checked||!available.length};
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
function openPupilCard(code){
 const card=document.getElementById(pupilCardId(code));
 if(!card)return false;
 const entry=card.parentElement.closest('details');
 if(entry)entry.open=true;
 card.open=true;card.querySelector('summary').focus();
 return true;
}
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
 const loginCode=tyden.pupilLoginCode(pupil);
 const panel=elem('details','',host);panel.id=pupilCardId(pupil.code);panel.className='pupil-card-details';
 elem('summary','Přihlašovací kartička',panel);
 panel.addEventListener('toggle',()=>{
  if(!panel.open||panel.querySelector('article'))return;
  const article=document.createElement('article');article.className='pupil-login-card';
  const address=new URL(location.href);address.search='';address.hash='';
  const qr=elem('canvas','',article);qr.setAttribute('role','img');qr.setAttribute('aria-label','QR kód pro žáka '+pupil.name);
  let link;
  try{
   link=pupilLoginLink(address,loginCode);
   drawPupilQR(qr,link);
  }catch{
   msg.textContent='QR kód se nepodařilo načíst. Obnov stránku a zkus kartičku otevřít znovu.';
   return;
  }
  const info=elem('div','',article);info.className='pupil-card-info';
  elem('p','Pravopis do lavic',info).className='pupil-card-brand';
  elem('h3',pupil.name,info);
  elem('p',roomLabel(room),info).className='pupil-card-room';
  const code=elem('p','Osobní kód ',info);code.className='pupil-card-code';elem('strong',loginCode,code);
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
function previewClass(room){
 clear();
 const back=elem('div','',view);back.className='task-back';
 btn('Zpět do nastavení třídy',()=>showClassSettings(room),back);
 const tasks=section('Náhled pro žáka · '+roomLabel(room));
 const heading=tasks.querySelector('h2');heading.tabIndex=-1;heading.focus();
 const available=model.tasks.filter(task=>!task.cancelled&&(task.room||'')===room);
 if(!available.length)elem('p','Třída teď nemá zadaný úkol.',tasks);
 for(const task of available){
  const row=elem('article','',tasks);elem('h3',task.title,row);
  elem('p',(task.due?'Do '+new Date(task.due+'T12:00:00').toLocaleDateString('cs-CZ'):'Bez termínu')+
   ' · '+taskSizeLabel(task)+' · '+taskTopics(task).map(categoryLabel).join(' · '),row);
 }
 const training=section('Dostupné jevy pro volný trénink');
 const topics=(model.trainingSettings||[]).find(setting=>setting.room===room)?.topics;
 const bank=trainingBank(model.bank,topics),names=categoryNames(bank);
 if(names.length){
  const list=elem('ul','',training);
  for(const name of names)elem('li',categoryLabel(name),list);
 }else{
  elem('p','Třída teď nemá zpřístupněná spojení pro volný trénink.',training);
  btn('Otevřít společnou nabídku v Databázi',()=>{activeTab='Databáze';return home()},training);
 }
}
function testPupilPanel(room){
 const panel=section('Testovací žák');
 const pupil=(model.testPupils||[]).find(account=>(account.room||'')===room);
 elem('p','Vyzkoušíš si skutečné úkoly i trénink této třídy. Výsledky a odznaky se ukládají do testovacího účtu mimo statistiky třídy.',panel);
 if(!pupil){
  btn('Vytvořit testovacího žáka',async()=>{
   const next=await api('test-pupil',{room});
   const created=next.testPupils?.find(account=>(account.room||'')===room);
   if(!created)throw Error('Testovací žák vyžaduje novou verzi Cloudflare Workeru.');
   if(!panel.isConnected)return;
   await home();
   openPupilCard(created.code);
  },panel);
  return;
 }
 pupilCard(panel,pupil,room);
 const attempts=(model.testResults||[]).filter(result=>result.code===pupil.code);
 if(attempts.length){
  const history=elem('details','',panel);elem('summary','Testovací výsledky ('+attempts.length+')',history);
  for(const entry of attempts.slice().reverse())detail(history,entry.title,entry);
 }
}
function classAdministration(pupils,rooms,removed){
 const top=section(roomLabel(activeRoom));top.className='teacher-head class-settings-head';top.querySelector('h2').tabIndex=-1;
 const roomName=activeRoom;
 elem('p',pupilCountLabel(pupils.length),top);
 btn('Všechny třídy',()=>showClassSettings(null),top).className='teacher-head-link';
 btn('Náhled pro žáka',()=>previewClass(roomName),top).className='teacher-head-link';
 btn('Zadat úkol',()=>taskTypeChooser(roomName),top);
 const history=assignmentSections(assignmentTasks(roomName),rooms,'Třída zatím nemá žádný zadaný úkol.');
 classErrorSummary(history,roomName);
 testPupilPanel(roomName);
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
  if(created.length!==1||!openPupilCard(created[0].code))
   msg.textContent='Žák byl přidán. Jeho kartičku otevřeš po rozkliknutí jména.';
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
  const lines=pupils.map(pupil=>pupil.name+' — '+tyden.pupilLoginCode(pupil)).join('\n');
  try{await navigator.clipboard.writeText(lines);msg.textContent='Seznam zkopírován.'}
  catch{
   let copy=roster.querySelector('.code-copy');
   if(!copy){copy=elem('textarea','',roster);copy.className='code-copy';copy.setAttribute('aria-label','Jména a kódy ke zkopírování');copy.readOnly=true}
   copy.value=lines;copy.focus();copy.select();
  }
 },roster);
 for(const pupil of pupils){
  const detail=elem('details','',roster);elem('summary',pupil.name,detail);
  elem('p','Osobní kód: '+tyden.pupilLoginCode(pupil),detail);
  pupilCard(detail,pupil,roomName);
  btn('Vygenerovat nový kód',async()=>{
   if(!window.confirm('Vyměnit kód žákovi '+pupil.name+'? Starý kód a QR kartička přestanou fungovat. Výsledky i rozpracované pokusy zůstanou uložené.'))return;
   const updated=await api('rotate-code',{code:pupil.code,previous:tyden.pupilLoginCode(pupil)});
   if(!updated.pupils?.some(person=>person.code===pupil.code&&tyden.pupilLoginCode(person)!==tyden.pupilLoginCode(pupil)))
    throw Error('Výměna kódu vyžaduje novou verzi Cloudflare Workeru.');
   await home();openPupilCard(pupil.code);
   msg.textContent='Nový kód je připravený. Původní kód už je vypnutý.';
  },detail);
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
function weeklySummary(host,task,pupils,attempts,canAssign){
 const stats=tyden.taskSummary(task,attempts,pupils);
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
  if(canAssign)btn('Připravit krátké opakování',()=>{
   const examples=troubled.flatMap(topic=>topic.examples).slice(0,20);
   const practice=classErrors(examples.map(example=>({
    code:example.code,rows:[example.row],
    answers:tyden.gapsOf(example.row).map((answer,i)=>i===example.gap?example.answer:answer),
   }))).map(entry=>entry.row);
   composer(task.room,practice.slice(0,5),practice,'Opakování · '+task.title);
  },panel);
 }else elem('p','V prvních včas odevzdaných pokusech zatím nejsou zaznamenané chyby.',panel);
}
function errorsByGap(results){
 const entries=new Map();
 for(const result of results.slice().sort((a,b)=>a.date-b.date)){
  let index=0;
  for(const row of result.rows){
   visitGaps(row,(answer,position,gap)=>{
    const grade=result.grades?.[index],given=result.answers[index++];
    if(grade?.skipped)return answer;
    const key=sentenceKey(row.text)+'\n'+position;
    const existing=entries.get(key);
    if(grade?.correct??given===answer){if(existing)existing.resolved=true;return answer}
    const entry=existing||{row,gap,people:new Set(),attempts:[],variants:new Map()};
    const variant=entry.variants.get(given??'')||new Set();
    variant.add(result.code);
    entry.variants.set(given??'',variant);
    entry.people.add(result.code);
    entry.attempts.push({given,result});
    entry.resolved=false;
    entries.set(key,entry);
    return answer;
   });
  }
 }
 return [...entries.values()].sort((a,b)=>b.people.size-a.people.size||b.attempts.length-a.attempts.length);
}
function errorWords(entry){
 const parts=pieces(entry.row.text),at=entry.gap*2+1;
 const before=parts.slice(0,at).join(''),after=parts.slice(at+1).join('');
 const prefix=before.match(/[\p{L}\p{M}\p{N}]+$/u)?.[0]||'';
 const suffix=after.match(/^[\p{L}\p{M}\p{N}]+/u)?.[0]||'';
 return {before:before.slice(0,before.length-prefix.length),after:after.slice(suffix.length),prefix,suffix,answer:parts[at]};
}
function renderError(host,entry,individual){
 const {before,after,prefix,suffix,answer}=errorWords(entry);
 const row=elem('li','',host);
 row.append(before);
 const word=elem('mark',prefix,row);elem('strong',answer,word);word.append(suffix);row.append(after);
 const actual=[...entry.variants].map(([given,people])=>
  (given?prefix+given+suffix:'bez odpovědi')+(individual?'':' · '+pupilCountLabel(people.size)));
 if(individual){
  elem('p','Odpovědi: '+actual.join(', ')+' · '+entry.attempts.length+'×'+(entry.resolved?' · později správně':''),row).className='meta';
  const history=elem('details','',row);elem('summary','Chyby v pokusech',history);
  for(const {given,result} of entry.attempts)
   elem('p',result.title+' · '+new Date(result.date).toLocaleString('cs-CZ')+' · '+(given?prefix+given+suffix:'bez odpovědi'),history);
 }else elem('p','Chybovalo '+pupilCountLabel(entry.people.size)+' · '+actual.join(', '),row).className='meta';
}
function pupilErrors(results){
 const box=section('Přehled chyb'),body=elem('div','',box);
 const tasks=new Map(results.filter(result=>result.task).map(result=>[result.task,result.title]));
 const select=dropdown(box,'Úkol',[['','Všechny pokusy'],...tasks],'');
 box.append(body);
 function render(){
  body.replaceChildren();
  const selection=select.value?results.filter(row=>row.task===select.value):results;
  const entries=errorsByGap(selection);
  const articles=selection.filter(row=>row.kind===hledani.kind&&row.score<row.total);
  if(!entries.length&&!articles.length){elem('p','V tomto výběru zatím nejsou zaznamenané chyby.',body);return}
  for(const entry of articles)detail(body,entry.title,entry);
  if(!entries.length)return;
  const list=elem('ol','',body);list.className='error-list';
  for(const entry of entries)renderError(list,entry,true);
  const topics=[...new Set(entries.map(entry=>tyden.rowTopics(entry.row)[entry.gap]))];
  const missed=new Set(entries.map(entry=>tyden.keyOf(entry.row)));
  const similar=mix(projectedItems(groups,topics)).filter(row=>!missed.has(tyden.keyOf(row))).slice(0,5);
  if(similar.length)btn('Navrhnout podobná spojení k procvičení',()=>{
   if(body.querySelector('.similar-practice'))return;
   const preview=elem('ol','',body);preview.className='similar-practice';
   for(const row of similar)elem('li',blank(row.text),preview);
  },body);
 }
 select.onchange=render;render();
}
function articleClassResults(host,task,results){
 if(!results.length)return;
 const panel=elem('details','',host);panel.className='weekly-summary';
 elem('summary','Chyby podle slov',panel);
 const articles=hledani.articlesOf(task);
 for(const [index,entry] of articles.entries()){
  const outcomes=results.map(result=>hledani.articlesOf(result)[index]).filter(Boolean);
  if(!outcomes.length)continue;
  const textPanel=articles.length>1?elem('details','',panel):panel;
  if(articles.length>1){
   const score=outcomes.reduce((sum,outcome)=>sum+outcome.score,0);
   elem('summary',entry.title+' · '+score+' z '+outcomes.length*hledani.size,textPanel);
  }
  articleWordResults(textPanel,entry,outcomes);
 }
}
function articleWordResults(panel,task,results){
 const words=hledani.tokens(task.text),targets=new Map(task.faults.map(item=>[item.index,0])),mistaken=new Map();
 const context=index=>{
  const word=words[index].word;
  if(words.filter(item=>item.word.toLocaleLowerCase('cs')===word.toLocaleLowerCase('cs')).length===1)return '';
  const start=words[Math.max(0,index-2)].at;
  const end=words[Math.min(words.length-1,index+2)];
  return ' · „'+task.text.slice(start,end.at+end.word.length)+'“';
 };
 for(const result of results){
  const selected=new Set(result.selected);
  for(const [index,count] of targets){if(selected.has(index))targets.set(index,count+1)}
  for(const index of selected){if(!targets.has(index))mistaken.set(index,(mistaken.get(index)||0)+1)}
 }
 const correct=elem('ul','',panel);
 for(const {index,correction} of task.faults.slice().sort((a,b)=>targets.get(a.index)-targets.get(b.index))){
  const count=targets.get(index);
  elem('li',words[index].word+' → '+correction+' · našlo '+count+' z '+results.length+' · přehlédlo '+(results.length-count)+context(index),correct);
 }
 if(mistaken.size){
  elem('h4','Označeno omylem',panel);
  const extras=elem('ul','',panel);
  for(const [index,count] of [...mistaken].sort((a,b)=>b[1]-a[1]))elem('li',words[index].word+' · '+pupilCountLabel(count)+context(index),extras);
 }
}
function classVocabulary(room){
 const items=new Map();
 for(const entry of model.words||[]){
  if(entry.room!==room)continue;
  const key=entry.word.toLocaleLowerCase('cs');
  if(!items.has(key))items.set(key,{word:entry.word,pupils:new Set(),sentences:new Set()});
  const item=items.get(key);item.pupils.add(entry.code);item.sentences.add(entry.context);
 }
 if(!items.size)return;
 const box=section('Slova k dohledání ve třídě');
 for(const item of [...items.values()].sort((a,b)=>b.pupils.size-a.pupils.size||a.word.localeCompare(b.word,'cs'))){
  const detail=elem('details','',box);
  elem('summary',item.word+' · '+pupilCountLabel(item.pupils.size),detail);
  for(const sentence of item.sentences)elem('p',sentence,detail);
 }
}
function teacherSummary(rooms){
 const interval=section(teacherSince===null?'Úvodní souhrn':'Od posledního přihlášení');
 const results=model.results.filter(row=>teacherSince===null||row.date>teacherSince);
 const badges=earnedBadges(model.results).filter(row=>teacherSince===null||row.date>teacherSince);
 const bank=section('Databáze');
 const show=(host,pairs)=>{
  const grid=elem('dl','',host);grid.className='summary-metrics';
  for(const [label,value] of pairs){const node=elem('div','',grid);elem('dt',label,node);elem('dd',String(value),node)}
 };
 show(interval,[['Žáci, kteří odevzdali',new Set(results.map(row=>row.code)).size],['Odevzdané pokusy',results.length],['Získané odznaky',badges.length]]);
 const taskById=new Map(model.tasks.map(task=>[task.id,task]));
 const roomByPupil=new Map(model.pupils.map(pupil=>[pupil.code,pupil.room||'']));
 const activity=new Map();
 for(const result of results){
  const task=taskById.get(result.task),room=task?.room??result.room??roomByPupil.get(result.code);
  if(!rooms.includes(room))continue;
  const key=JSON.stringify([room,task?.id||'']);
  if(!activity.has(key))activity.set(key,{room,task,count:0});
  activity.get(key).count++;
 }
 const openTask=(room,task)=>{
  overviewRoom=room;activeRoom=room;activePupil='';openSpelling();
  if(task)document.getElementById('task-'+task.id)?.focus();
 };
 if(activity.size){
  const detail=elem('details','',interval);elem('summary','Aktivita podle tříd a úkolů',detail);
  for(const {room,task,count} of activity.values())
   btn(roomLabel(room)+' · '+(task?.title||'Volný trénink')+' · '+count,()=>openTask(room,task),detail);
 }
 const published=model.bank?parseBank(model.bank):[];
 show(bank,[['Spojení v databázi',projectedItems(groups,categoryNames(groups)).length],
  ['Zpřístupněná pro volný trénink',projectedItems(published,categoryNames(published)).length]]);
 btn('Otevřít Databázi',()=>openSpelling('Databáze'),bank);
 const next=section('Nejbližší termíny');
 const upcoming=model.tasks.filter(task=>!task.cancelled&&task.due&&!pastDue(task)&&rooms.includes(task.room||''))
  .sort((a,b)=>a.due.localeCompare(b.due)).slice(0,5);
 if(!upcoming.length)elem('p','Žádný úkol s blížícím se termínem.',next);
 for(const task of upcoming){
  const room=task.room||'',roster=model.pupils.filter(p=>(p.room||'')===room&&!p.archived);
  const submitted=new Set(model.results.filter(row=>row.task===task.id).map(row=>row.code));
  const count=roster.filter(p=>submitted.has(p.code)).length;
  const row=elem('p','',next);
  btn(roomLabel(room)+' · '+task.title,()=>openTask(room,task),row);
  row.append(' Do '+new Date(task.due+'T12:00:00').toLocaleDateString('cs-CZ')+' · odevzdalo '+count+' z '+roster.length);
 }
}
function generatorLink(host){
 const generator=elem('a','Generátor cvičení',host);
 generator.href='Generator.html';generator.target='_blank';generator.rel='noopener';
 return generator;
}
function assignmentSettings(host,task){
 const settings=elem('details','',host);settings.className='copy-task assignment-settings';
 elem('summary','Upravit úkol',settings);
 const form=elem('div','',settings);form.className='task-form';
 const fields=elem('div','',form);fields.className='assignment-settings-fields';
 const date=field('Odevzdat do',fields,task.due||'','date');
 const badges=field('Udělit odznak za výsledek bez chyby',fields,'','checkbox');
 badges.checked=tyden.badgesEnabled(task);
 const note=elem('p','Změna odznaku platí pro další odevzdání. Získané odznaky zůstanou.',form);
 note.className='assignment-settings-note';
 const actions=elem('div','',form);actions.className='task-form-actions';
 const status=elem('p','',actions);status.dataset.taskStatus='';status.setAttribute('role','status');
 let saving=false;
 async function save(action,changes,notice){
  if(saving)return;
  saving=true;
  try{
   const next=await api(action,{task:task.id,...changes});
   if(!host.isConnected)return;
   const saved=next.tasks?.find(entry=>entry.id===task.id);
   if(!(action==='cancel-task'?saved?.cancelled:saved?.due===changes.due&&saved?.badgesEnabled===changes.badgesEnabled))
    throw Error('Na školním serveru nejdřív aktualizuj Cloudflare Worker.');
   model=next;renderSignedIn();
   document.getElementById(host.id)?.focus();
   msg.textContent=notice;
  }finally{saving=false}
 }
 btn('Uložit změny',()=>save('edit-task',{due:date.value,badgesEnabled:badges.checked},'Nastavení úkolu je uložené.'),actions);
 const cancel=btn('Zrušit úkol',()=>{
  if(saving||!window.confirm('Zrušit úkol „'+task.title+'“ pro třídu '+roomLabel(task.room)+'? Žáci už ho nebudou moct otevřít. Odevzdané výsledky a odznaky zůstanou.'))return;
  return save('cancel-task',{},'Úkol byl zrušen.');
 },actions);
 cancel.className='task-secondary-action';
}
function schoolRooms(){
 const archivedRooms=new Set(model.archivedRooms||[]);
 const allRooms=[...new Set(['',...(model.classes||[]),...model.pupils.map(p=>p.room||''),...model.tasks.map(task=>task.room||'')])];
 return {archivedRooms,allRooms,rooms:allRooms.filter(room=>!archivedRooms.has(room))};
}
function dashboard(){
 const {rooms,allRooms,archivedRooms}=schoolRooms();
 if(!rooms.includes(activeRoom)){activeRoom=rooms[0]??'';activePupil=''}
 const members=model.pupils.filter(p=>(p.room||'')===activeRoom).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
 const pupils=members.filter(p=>!p.archived);
 const reports=rooms.length?(model.reports||[]).filter(r=>(r.room||'')===activeRoom&&!r.resolved):[];
 const nav=elem('nav','',view);
 btn('Hlavní menu',mainMenu,nav);
 for(const tab of ['Přehled','Správa tříd','Databáze','Hlášení']){
  const b=btn(tab+(tab==='Hlášení'&&reports.length?' ('+reports.length+')':''),()=>{
   if(tab==='Správa tříd')return showClassSettings(null);
   if(tab==='Přehled'){overviewRoom=null;activePupil=''}
   activeTab=tab;return home();
  },nav);
  b.setAttribute('aria-current',tab===activeTab?'page':'false');
 }
 generatorLink(nav);
 if(activeTab==='Správa tříd'){
  if(classSettingsRoom===null||!rooms.includes(classSettingsRoom))classesOverview(rooms,allRooms,archivedRooms);
  else classAdministration(pupils,rooms,members.filter(p=>p.archived));
  return;
 }
 const top=section(activeTab==='Přehled'?'Přehled úkolů':activeTab);top.className='teacher-head';
 if(activeTab==='Přehled'){
  assignmentOverview(top,rooms,allRooms,archivedRooms);
  return;
 }
 if(rooms.length){
  const roomSelect=dropdown(top,'Třída',rooms.map(r=>[r,roomLabel(r)]),activeRoom);
  roomSelect.onchange=()=>{activeRoom=roomSelect.value;activePupil='';home()};
 }
 if(activeTab==='Databáze'){
  const bank=section('Databáze úloh'),texts=section('Knihovna textů pro hledání chyb');
  elem('p','Učitelská databáze je společná pro školní i domácí počítač. Výběr pro žáky se zveřejňuje samostatně.',bank);
  const vis=section('Společná nabídka pro volný trénink'),panel=elem('div','',vis);
  let selection=visibilityPanel(panel,model.bank);
  importUI(bank,change=>{
   groups=parseBank(readBank());
   selection=visibilityPanel(panel,model.bank,change==='preferences'?selection:undefined);
  },{
   publishLabel:publishCategoryLabel,
   publishOrder:order=>updateSharedBank('teacher-category-order',{order,previous:schoolCategoryOrder}),
   saveEdit:entry=>updateSharedBank('teacher-bank-edit',entry),
   saveImport:source=>updateSharedBank('teacher-bank-add',{source}),
  });
  hledani.libraryUI(texts,()=>model.articleLibrary||[],saveLibraryArticle);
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
}
function assignmentTasks(room=null){
 return model.tasks.filter(task=>room===null||(task.room||'')===room).sort((a,b)=>
  (a.due||'9999-99-99').localeCompare(b.due||'9999-99-99')||
  (b.created||0)-(a.created||0)||a.title.localeCompare(b.title,'cs'));
}
function assignmentOverview(top,rooms,allRooms,archivedRooms){
 if(overviewRoom!==null&&!allRooms.includes(overviewRoom))overviewRoom=null;
 const room=overviewRoom,current=room===null?[]:model.pupils.filter(p=>(p.room||'')===room&&!p.archived);
 if(!current.some(pupil=>pupil.code===activePupil))activePupil='';
 const options=new Map(allRooms.map((name,index)=>[String(index),name]));
 const selected=[...options].find(([,name])=>name===room)?.[0]??'all';
 const roomSelect=dropdown(top,'Třída',[['all','Všechny třídy'],...[...options].map(([key,name])=>
  [key,roomLabel(name)+(archivedRooms.has(name)?' · v archivu':'')])],selected);
 roomSelect.onchange=()=>{
  overviewRoom=options.get(roomSelect.value)??null;
  if(overviewRoom!==null&&rooms.includes(overviewRoom))activeRoom=overviewRoom;
  activePupil='';renderSignedIn();view.querySelector('.teacher-head select')?.focus();
 };
 if(current.length){
  const filter=dropdown(top,'Žák',[['','Celá třída'],...current.map(p=>[p.code,p.name])],activePupil);
  filter.onchange=()=>{activePupil=filter.value;renderSignedIn()};
 }
 if(room!==null&&rooms.includes(room)){
  btn('Nastavení třídy',()=>showClassSettings(room),top).className='teacher-head-link';
  btn('Zadat úkol',()=>taskTypeChooser(room),top);
 }else if(rooms.length){
  btn('Zadat úkol',()=>{
   clear();
   const back=elem('div','',view);back.className='task-back';
   btn('Zpět na přehled',renderSignedIn,back);
   const form=section('Vyber třídu pro nový úkol');
   const dest=dropdown(form,'Třída',rooms.map(name=>[name,roomLabel(name)]),rooms.includes(activeRoom)?activeRoom:rooms[0]);
   btn('Pokračovat',()=>taskTypeChooser(dest.value),form);
   dest.focus();
  },top);
 }
 const tasks=assignmentTasks(room);
 const pupil=current.find(person=>person.code===activePupil);
 if(pupil){
  const own=model.results.filter(row=>row.code===pupil.code);
  pupilErrors(own);
  const output=section('Výsledky · '+pupil.name);
  elem('p','Odznaky celkem · '+earnedBadges(own).length,output);
  if(!own.length)elem('p','Zatím žádné odevzdané cvičení.',output);
  for(const item of own.slice().reverse())detail(output,item.title,item);
  const pending=tasks.filter(task=>!task.cancelled&&!own.some(row=>row.task===task.id));
  if(pending.length)elem('p','K odevzdání: '+pending.map(task=>task.title).join(', '),output);
  return;
 }
 const assigned=assignmentSections(tasks,rooms,room===null?'Zatím nebyl zadaný žádný úkol.':'Třída zatím nemá žádný zadaný úkol.');
 if(room!==null){
  classErrorSummary(assigned,room);
  if(rooms.includes(room)){classGrades(current);classVocabulary(room)}
 }
}
function assignmentSections(tasks,rooms,emptyText){
 const activeRooms=new Set(rooms);
 const projections=new Map();
 const byTask=new Map(tasks.map(task=>[task.id,[]]));
 for(const result of model.results)byTask.get(result.task)?.push(result);
 const people=new Map(model.pupils.map(pupil=>[pupil.code,pupil]));
 const byRoom=new Map();
 for(const pupil of model.pupils){
  if(pupil.archived)continue;
  const room=pupil.room||'';
  if(!byRoom.has(room))byRoom.set(room,[]);
  byRoom.get(room).push(pupil.code);
 }
 const summary=section('Zadané úkoly');summary.className='assignment-panel';
 const board=elem('div','',summary);board.className='assignments';
 if(tasks.length){const labels=elem('div','',board);labels.className='assignment-labels';labels.setAttribute('aria-hidden','true');
 for(const name of ['Úkol','Termín','Odevzdáno','Úspěšnost'])elem('span',name,labels)}
 if(!tasks.length)elem('p',emptyText,summary);
 for(const t of tasks){
  const room=t.room||'',editable=!t.cancelled&&activeRooms.has(room);
  const allAttempts=byTask.get(t.id);
  const codesForTask=new Set([...(t.roster||byRoom.get(room)||[]),...allAttempts.map(row=>row.code)]);
  const pupils=[...codesForTask].map(code=>people.get(code)||{code,name:'Žák'}).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
  const item=elem('article','',board);item.className='assignment-row';
  item.id='task-'+t.id;item.tabIndex=-1;
  const identity=elem('div','',item);identity.className='assignment-identity';elem('h3',t.title,identity);
  elem('p','Třída · '+roomLabel(room)+(activeRooms.has(room)?'':' · v archivu'),identity).className='assignment-room';
  if(t.cancelled)elem('span','Zrušený úkol',identity).className='assignment-cancelled';
  const names=taskTopics(t);
  elem('p',names.map(categoryLabel).join(' · '),identity);
  elem('small',[t.created?'Zadáno '+new Date(t.created).toLocaleDateString('cs-CZ'):'',taskSizeLabel(t)].filter(Boolean).join(' · '),identity);
  const deadline=elem('div','',item);deadline.className='assignment-date';elem('small','Termín',deadline).className='mobile-caption';
  elem('span',t.due?new Date(t.due+'T12:00:00').toLocaleDateString('cs-CZ'):'Bez termínu',deadline);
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
  const submitted=pupils.filter(p=>codes.has(p.code));
  elem('p',t.cancelled?(submitted.length?'Odevzdali: '+submitted.map(p=>p.name).join(', '):'Před zrušením nikdo neodevzdal.'):
   pending.length?'Neodevzdali: '+pending.map(p=>p.name).join(', '):pupils.length?'Všichni odevzdali.':'K úkolu nejsou evidovaní žádní žáci.',d);
  if(t.kind===hledani.kind)articleClassResults(item,t,passed);
  else if(allAttempts.length){
   const stats=errorsByGap(allAttempts),mistakes=elem('details','',item);mistakes.className='weekly-summary';
   elem('summary','Nejčastější chyby v úkolu',mistakes);
   if(stats.length)errorList(mistakes,stats);
   else elem('p','V odevzdaných pokusech nejsou chyby.',mistakes);
  }
  if(t.weekly){
   const tools=elem('div','',item);tools.className='weekly-summary';
   if(pastDue(t))weeklySummary(tools,t,pupils,allAttempts,activeRooms.has(room));
   if(editable){
    const key=JSON.stringify(names);
    if(!projections.has(key))projections.set(key,projectedItems(groups,names));
    const candidates=tyden.compatible(projections.get(key),t.rows);
    const existing=new Set(t.pool.map(tyden.keyOf));
    const extras=candidates.filter(row=>!existing.has(tyden.keyOf(row)));
    if(extras.length)btn('Rozšířit balíček o '+extras.length+' vět',async()=>{await api('extend',{task:t.id,pool:extras});await home()},tools);
   }
  }
  if(editable)assignmentSettings(item,t);
  const others=rooms.filter(r=>r!==room);
  if(!t.cancelled&&others.length){const cp=elem('details','',item);cp.className='copy-task';elem('summary','Zadat také jiné třídě',cp);
   const dest=dropdown(cp,'Třída',others.map(r=>[r,roomLabel(r)]),others[0]);
   btn('Připravit kopii',()=>t.kind===hledani.kind?articleComposer(dest.value,t):composer(dest.value,t.rows,null,t.title,t),cp)}
 }
 return [...byTask.values()].flat();
}
function classErrorSummary(assigned,room){
 const stats=errorsByGap(assigned),errors=section('Nejčastější chyby');errors.className='error-panel';
 if(!stats.length){
  const articles=assigned.some(row=>row.kind===hledani.kind);
  elem('p',articles?'Výsledky hledání chyb najdeš u daného úkolu pod položkou Chyby podle slov.':
   assigned.length?'V odevzdaných úkolech nejsou žádné chyby.':'Přehled chyb se zobrazí po prvním odevzdání úkolu.',errors);
  return;
 }
 errorList(errors,stats);
 const trouble=classErrors(assigned).map(e=>e.row);
 if(schoolRooms().rooms.includes(room))btn('Připravit krátké opakování',()=>composer(room,trouble.slice(0,5),[...trouble,...projectedItems(groups,[...new Set(trouble.flatMap(r=>r.gapCategories))])],'Opakování podle chyb'),errors);
}
function errorList(host,stats){
 const list=elem('ol','',host);list.className='error-list';
 for(const entry of stats.slice(0,3))renderError(list,entry,false);
 if(stats.length>3){
  const more=elem('details','',host);elem('summary','Další spojení',more);
  const rest=elem('ol','',more);rest.start=4;rest.className='error-list';
  for(const entry of stats.slice(3))renderError(rest,entry,false);
 }
}
