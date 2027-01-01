'use strict';
const view=document.querySelector('#view'),msg=document.querySelector('#msg');
let groups=parseBank(readBank());
const demo=!schoolServer;
document.querySelector('#mode').textContent=demo?'Zkušební třída · data v tomto prohlížeči':'Školní procvičování';
let token='',teacher=false,model,exerciseTimer=0;
const uid=()=>crypto.randomUUID();
const partsOf=rows=>rows.flatMap(r=>pieces(r.text).filter((_,i)=>i%2));
function local(action,b){
 const storageKey='pravopis-demo-v2';
 const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
 const records=new Map(saved||[]);
 if(!saved){
  const legacy=JSON.parse(localStorage.getItem('pravopis-demo')||'null');
  const source=legacy??{pupils:[{code:'LAVICE',name:'Zkušební žák'}],tasks:[],results:[],classes:[],reports:[]};
  const add=(kind,id,value)=>records.set(id,{kind,value});
  for(const pupil of source.pupils)add('p','p:'+pupil.code,pupil);
  for(const task of source.tasks)add('a','a:'+task.id,task);
  for(const [index,result] of source.results.entries()){
   const id='r:'+result.code+':'+(result.task?'task:'+result.task:'free:'+(result.id??index));
   add('r',id,result);
  }
  for(const room of source.classes||[])add('c','c:'+room,room);
  for(const report of source.reports||[])add('h','h:'+report.id,report);
  const demoNames=new Set(['Vyjmenovaná a příbuzná slova po B','Vyjmenovaná a příbuzná slova po L','Vyjmenovaná a příbuzná slova po S']);
  const demoBank=serializeBank(parseBank(approvedBank).filter(group=>demoNames.has(group.name))
   .map(group=>({...group,items:group.items.slice(0,8)})));
  add('bank','bank',source.bank??(legacy?'':demoBank));
 }
 const store={
  read:id=>records.get(id)?.value,
  write:(kind,id,value)=>records.set(id,{kind,value}),
  list:kind=>[...records.values()].filter(entry=>entry.kind===kind).map(entry=>entry.value),
 };
 const output=tyden.route(store,{...b,action},{admin:teacher,key:token});
 localStorage.setItem(storageKey,JSON.stringify([...records]));
 return output;
}
async function api(action,b={}){
 if(demo)return local(action,b);
 const res=await fetch(schoolServer,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({...b,action})});
 const data=await res.json();if(!res.ok)throw Error(data);return data;
}
function elem(tag,text,parent=view){const e=document.createElement(tag);if(text)e.textContent=text;parent.append(e);return e}
function section(title){const s=elem('section');elem('h2',title,s);return s}
function btn(label,fn,p){const b=elem('button',label,p);b.onclick=async()=>{msg.textContent='';b.disabled=true;try{await fn()}catch(err){msg.textContent=err.message}finally{b.disabled=false}};return b}
function field(name,p,value='',type='text'){const l=elem('label',name+' ',p),i=elem('input','',l);i.type=type;i.value=value;return i}
function clear(){clearInterval(exerciseTimer);exerciseTimer=0;view.replaceChildren();msg.textContent=''}
let studentTab='Přehled';
function login(){
 studentTab='Přehled';document.body.classList.remove('student-view');document.body.classList.add('login-view');
 document.body.classList.remove('teacher-view');
 activePupil='';activeTab='Přehled';clear();token='';teacher=false;
 const fromLink=new URLSearchParams(location.hash.slice(1)).get('kod');
 const personalCode=/^[0-9a-f]{16}$/i.test(fromLink||'')?fromLink:'';
 if(personalCode)try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 const s=section('Vstup pro žáka'),code=field('Osobní kód',s,personalCode||(demo?'LAVICE':''));
 btn('Vstoupit',async()=>{teacher=false;token=code.value.trim();await home()},s);
 const t=section('Učitel');const secret=demo?null:field('Přístupový klíč',t,'','password');
 btn(demo?'Otevřít zkušební přehled':'Otevřít přehled',async()=>{teacher=true;token=secret?.value||'';await home()},t);
}
function picker(s,preset){
 const filters=elem('details','',s);elem('summary','Vybrat pravopisné jevy',filters);
 const names=categoryNames(groups);const boxes=names.map(name=>{
  const l=elem('label','',filters);l.style.display='block';
  const check=elem('input','',l);check.type='checkbox';check.checked=preset?.topics.includes(name)||false;
  l.append(' '+categoryLabel(name));return check;
 });
 const n=field('Počet doplnění',s,preset?.total||'10','number');n.min=1;
 const combinedLabel=elem('label','',s),combined=elem('input','',combinedLabel);
 combined.type='checkbox';combined.checked=Boolean(preset?.combined);combinedLabel.append(' Jen spojení s oběma koncovkami');
 filters.open=Boolean(preset);
 const selectedNames=()=>names.filter((_,i)=>boxes[i].checked);
 function capacity(){
  const selected=selectedNames();
  combinedLabel.hidden=!canCombineEndings(selected);
  if(combinedLabel.hidden)combined.checked=false;
  const max=capacityOf(exercisePool(groups,selected,combined.checked));
  n.min=combined.checked?'2':'1';n.step=n.min;n.max=String(max);
  if(max&&Number(n.value)>max)n.value=String(max);
  if(combined.checked&&Number(n.value)%2)n.value=String(Math.max(2,Number(n.value)-1));
 }
 boxes.forEach(check=>{check.onchange=capacity});combined.onchange=capacity;capacity();
 function choose(){
  const selected=selectedNames();
  if(!selected.length)throw Error('Vyber alespoň jeden pravopisný jev.');
  if(combined.checked&&Number(n.value)%2)throw Error('Zadej sudý počet doplnění. Každé spojení má dvě mezery.');
  return pick(exercisePool(groups,selected,combined.checked),Number(n.value));
 }
 choose.pool=()=>exercisePool(groups,selectedNames(),combined.checked);
 choose.combined=()=>combined.checked;
 return choose;
}
function visibilityPanel(host,source,pending){
 host.replaceChildren();
 const published=source?parseBank(source):[];
 const itemKey=(name,item)=>JSON.stringify([name,item.source]);
 const selected=new Set(pending??published.flatMap(g=>g.items.map(item=>itemKey(g.name,item))));
 const available=new Map();
 for(const group of [...groups,...published]){
  if(!available.has(group.name))available.set(group.name,new Map());
  for(const item of group.items)available.get(group.name).set(item.source,item);
 }
 elem('p','Vybraná spojení budou dostupná všem třídám ve volném tréninku po uložení výběru.',host);
 const count=elem('p','',host);
 const updateCount=()=>{count.textContent='Vybraná spojení: '+selected.size};
 updateCount();
 for(const name of categoryNames([...groups,...published])){
  const items=available.get(name);
  if(!items)continue;
  const block=elem('details','',host),caption=elem('summary','',block);
  const toggle=field('Celá kategorie',block,'','checkbox'),list=elem('div','',block);
  const keys=[...items.values()].map(item=>itemKey(name,item));
  function refresh(){
   const n=keys.filter(k=>selected.has(k)).length;
   caption.textContent=categoryLabel(name)+' · '+n+' / '+keys.length;
   toggle.checked=n===keys.length;toggle.indeterminate=n>0&&n<keys.length;
   updateCount();
  }
  function showItems(){
   list.replaceChildren();
   for(const item of items.values()){
    const key=itemKey(name,item),label=elem('label','',list);label.style.display='block';
    const box=elem('input','',label);box.type='checkbox';box.checked=selected.has(key);
    label.append(' '+item.text.replace(/[{}]/g,''));
    box.onchange=()=>{if(box.checked)selected.add(key);else selected.delete(key);refresh()};
   }
  }
  block.ontoggle=()=>{if(block.open)showItems();else list.replaceChildren()};
  toggle.onchange=()=>{for(const key of keys){if(toggle.checked)selected.add(key);else selected.delete(key)}refresh();showItems()};
  refresh();
 }
 btn('Uložit výběr pro žáky',async()=>{
  const lines=[];
  for(const [name,items] of available){
   const included=[...items.values()].filter(item=>selected.has(itemKey(name,item)));
   if(included.length)lines.push('@'+name,...included.map(item=>item.source));
  }
  const bank=lines.join('\n');await api('bank',{source:bank});model.bank=bank;
  msg.textContent='Výběr pro žáky je uložený.';
 },host);
 return selected;
}

async function home(){model=await api('home');document.body.classList.remove('login-view');if(teacher&&!model.pupils)throw Error('Zadej učitelský klíč.');clear();btn('Odhlásit se',login,view);
 if(teacher){
 document.body.classList.add('teacher-view');groups=parseBank(readBank());
 dashboard();return;
 }
 groups=model.bank?parseBank(model.bank):[];
 document.body.classList.add('student-view');
 studentHome();
}
function openStudentTab(tab){
 studentTab=tab;studentHome();view.querySelector('.student-tabs [aria-current="page"]').focus();
}
const taskTopics=task=>task.topics||tyden.topicsOf(task.rows);
const taskCount=task=>task.total||tyden.count(task.rows);
const pastDue=task=>Boolean(task.due)&&Date.now()>=tyden.deadline(task.due);
async function openWeekly(task,host){
 if(host)host.remove();
 const response=await api('start',{task:task.id});
 exercise(response.attempt.rows,task.id,task.title,response.attempt);
}
function studentTask(host,task){
 const dueDate=value=>new Date(value+'T12:00:00').toLocaleDateString('cs-CZ');
 const card=elem('article','',host);card.className='student-task';
 const info=elem('div','',card);elem('h3',task.title,info);
 const names=taskTopics(task);
 if(names.length)elem('p',names.map(categoryLabel).join(' · '),info);
 elem('small',[task.created?'Zadáno '+new Date(task.created).toLocaleDateString('cs-CZ'):'',taskCount(task)+' doplnění',task.limit?task.limit/60+' min na pokus':''].filter(Boolean).join(' · '),info);
 const action=elem('div','',card);action.className='student-action';elem('strong',task.due?'Do '+dueDate(task.due):'Bez termínu',action);
 if(!task.weekly){btn('Otevřít úkol',()=>exercise(task.rows,task.id,task.title),action);return}
 const history=(model.history||[]).filter(result=>result.task===task.id);
 const best=history.slice().sort((a,b)=>(b.total?b.score/b.total:0)-(a.total?a.score/a.total:0))[0];
 if(best)elem('p','Nejlepší pokus · '+best.score+' / '+best.total,info);
 const badge=history.some(tyden.eligible);
 if(badge)elem('small','Odznak získán',info).className='badge-earned';
 const title=task.active?'Pokračovat v pokusu':pastDue(task)?'Procvičit po termínu':history.length?'Zkusit další pokus':'Začít pokus';
 btn(title,()=>{
  if(task.active)return openWeekly(task);
  if(card.querySelector('.attempt-ready'))return;
  const ready=elem('div','',card);ready.className='attempt-ready';
  elem('p',taskCount(task)+' doplnění · '+(task.limit?'limit '+task.limit/60+' min':'bez časového limitu')+
   (pastDue(task)?' · po termínu':task.limit?' · čas začne běžet po spuštění':''),ready);
  btn('Spustit',()=>openWeekly(task,ready),ready).focus();
 },action);
 if(history.length){
  const listing=elem('details','',card);listing.className='student-attempts';
  elem('summary','Moje pokusy ('+history.length+')',listing);
  for(const entry of history.slice().reverse()){
   const attempt=elem('details','',listing);
   elem('summary',entry.score+' / '+entry.total+' · '+new Date(entry.date).toLocaleString('cs-CZ')+(entry.onTime?'':' · po termínu'),attempt);
   studentResult(attempt,entry);
  }
 }
}
function studentHome(){
 clear();btn('Odhlásit se',login,view).className='student-logout';
 const tabs=elem('nav','',view);tabs.className='student-tabs';tabs.setAttribute('aria-label','Žákovský přehled');
 for(const tab of ['Přehled','Úkoly','Trénink','Moje chyby','Odznaky']){
  const control=btn(tab,()=>openStudentTab(tab),tabs);
  if(tab===studentTab)control.setAttribute('aria-current','page');
 }
 const history=model.history||[],progress=studentProgress(history);
 const done=new Set(model.done||[]);
 const pending=model.tasks.filter(t=>!pastDue(t)&&(!done.has(t.id)||t.weekly&&!history.some(result=>result.task===t.id&&tyden.eligible(result))))
  .sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||(b.created||0)-(a.created||0));
 if(studentTab==='Přehled'){studentOverview(progress,pending);return}
 if(studentTab==='Odznaky'){badgeCollection(progress);return}
 if(studentTab==='Moje chyby'){mistakePanel(progress);return}
 if(studentTab==='Trénink'){
  const f=section('Trénink');
  if(!groups.length){elem('p','Zatím tu nejsou žádná spojení pro volný trénink.',f);return}
  const quick=elem('div','',f);quick.className='quick-practice';
  elem('p','Chceš začít hned? Vyzkoušej krátký výběr z dostupných jevů.',quick);
  btn('Rychlý trénink',()=>exercise(quickPracticeRows(groups),'','Rychlý trénink'),quick);
  elem('h3','Sestav si vlastní cvičení',f);
  const rows=picker(f);btn('Začít trénink',()=>exercise(rows(),'','Volný trénink'),f);return;
 }
 const active=section('Zadané úkoly');
 const available=model.tasks.filter(t=>t.weekly||!done.has(t.id)).slice().sort((a,b)=>(b.created||0)-(a.created||0));
 if(!available.length)elem('p','Právě nemáš žádný úkol k odevzdání.',active).className='student-empty';
 for(const task of available)studentTask(active,task);
 const completed=model.tasks.filter(t=>!t.weekly&&done.has(t.id));
 if(!completed.length)return;
 const previous=section('Odevzdané úkoly');
 for(const task of completed){
  const result=history.find(r=>r.task===task.id);const d=elem('details','',previous);d.className='past-task';
  const line=elem('summary','',d);elem('strong',task.title,line);
  if(result)elem('span',result.score+' / '+result.total,line);
  taskInfo(task,d);if(result)studentResult(d,result);
 }
}

function visitGaps(row,visit){
 let offset=0,gap=0;
 return pieces(row.text).map((part,i)=>{
  const start=offset;offset+=part.normalize('NFC').replace(/\s/g,'').length;
  return i%2?visit(part,start+':'+offset,gap++):part;
 }).join('');
}
function mistakePanel(progress){
 const box=section('Moje chyby'),history=progress.mistakes;
 if(!history.size){elem('p',progress.results.length?'V uložených výsledcích zatím nemáš žádnou chybu.':'Po prvním odevzdaném cvičení tu najdeš slova k zopakování.',box);return}
 const entries=[...history.values()].flatMap(gaps=>[...gaps.values()]);
 const active=entries.filter(entry=>!entry.resolved),resolved=entries.filter(entry=>entry.resolved);
 function showMistakes(host,items){
  const list=elem('ul','',host);list.className='mistake-list';
  for(const entry of items){
   const line=elem('li','',list);
   for(const [i,t] of pieces(entry.text).entries()){if(i%2)elem('strong',t,line);else line.append(t)}
   if(!entry.resolved)elem('small',' · počet chyb: '+entry.count,line);
  }
 }
 const available=new Map(projectedItems(groups,categoryNames(groups)).map(row=>[sentenceKey(row.text),row]));
 for(const [key,gaps] of history){
  if(available.has(key))continue;
  const rows=[...gaps.values()].filter(entry=>entry.category).map(entry=>({
   text:entry.text,count:1,gapCategories:[entry.category],name:entry.category,
  }));
  if(rows.length)available.set(key,mergeSentenceRows(rows));
 }
 const retry=[];
 for(const row of available.values()){
  const gaps=history.get(sentenceKey(row.text));if(!gaps)continue;
  const categories=[];
  const text=visitGaps(row,(answer,position,index)=>{
   if(!gaps.has(position)||gaps.get(position).resolved)return answer;
   categories.push(row.gapCategories[index]);return '{'+answer+'}';
  });
  if(categories.length)retry.push({text,count:categories.length,gapCategories:categories,name:[...new Set(categories)].join(', ')});
 }
 if(retry.length)btn('Procvičit problémová slova',()=>exercise(retry,'','Moje chyby'),box);
 const types=[...new Set(active.map(entry=>entry.category).filter(Boolean))];
 const extras=projectedItems(groups,types).filter(r=>!history.has(sentenceKey(r.text)));
 if(extras.length)btn('Další spojení na stejné jevy',()=>exercise(mix(extras).slice(0,5),'','Procvičení jevů'),box);
 if(active.length){
  elem('h3','K zopakování',box);showMistakes(box,active);
  if(!retry.length)elem('p','Tato spojení zatím nejsou zpřístupněná pro volný trénink.',box);
 }else elem('p','Všechna dříve chybná místa už máš zopakovaná.',box);
 if(resolved.length){
  const done=elem('details','',box);
  elem('summary','Zvládnuto při opakování ('+resolved.length+')',done);
  showMistakes(done,resolved);
 }
}

function detail(host,name,r){
 const d=elem('details','',host);
 const when=r.weekly?(r.onTime?' · v termínu':' · po termínu'):'';
 elem('summary',name+' · '+r.score+' / '+r.total+' · '+new Date(r.date).toLocaleString('cs')+when,d);
 if(r.reason==='time')elem('p','Odevzdáno po vypršení časového limitu.',d);
 const totals=new Map();let position=0;
 for(const row of r.rows)for(const [i,answer] of partsOf([row]).entries()){
  const name=row.gapCategories?.[i],grade=r.grades?.[position],given=r.answers[position++];
  if(grade?.skipped)continue;
  const correct=grade?.correct??given===answer;
  if(name){const stat=totals.get(name)||{total:0,correct:0};stat.total++;if(correct)stat.correct++;totals.set(name,stat)}
 }
 for(const [name,stat] of totals)elem('p',categoryLabel(name)+' · '+stat.correct+' správně, '+(stat.total-stat.correct)+' špatně',d);
 let i=0;
 for(const row of r.rows){
  const errors=[];
  const text=pieces(row.text).map((part,k)=>{
   if(k%2){
    const grade=r.grades?.[i],given=r.answers[i++];
    if(grade?.skipped)errors.push('vyřazená mezera');
    else if(!(grade?.correct??given===part))errors.push((given||'bez odpovědi')+' → '+part);
   }
   return part;
  }).join('');
  elem('div',text+' · '+(errors.join(', ')||'správně'),d);
 }
}
function studentResult(host,result,unlocked=false){
 const incorrect=result.total-result.score;
 elem('p','Z '+result.total+' doplnění: '+result.score+' správně, '+incorrect+' špatně.',host).className='scoreline';
 if(result.weekly){
  if(result.reason==='time')elem('p','Čas vypršel. Vyplněné odpovědi se odevzdaly.',host);
  if(!result.onTime)elem('small','Procvičování po termínu',host);
 }else if(!result.task)elem('small','Počítá se první odpověď v každé mezeře.',host);
 if(unlocked){
  const celebration=elem('div','',host);celebration.className='badge-celebration';celebration.setAttribute('role','status');
  fox(celebration);elem('h3','Nový týdenní odznak',celebration);
  elem('p',result.title,celebration);
 }
 const list=elem('ul','',host);list.className='solutions';
 let index=0;
 for(const [rowIndex,row] of result.rows.entries()){
  const line=elem('li','',list),differences=[];
  for(const [part,text] of pieces(row.text).entries()){
   if(!(part%2)){line.append(text);continue}
   const given=result.answers[index],grade=result.grades?.[index];index++;
   if(grade?.skipped){line.append(text);differences.push('mezera vyřazena z hodnocení');continue}
   if(!(grade?.correct??given===text)){
    elem('strong',text,line);line.className='missed';
    differences.push(given?'tvoje odpověď „'+given+'“':'mezera bez odpovědi');
   }else line.append(text);
  }
  if(differences.length)elem('small',differences.join(' · '),line).className='answer-difference';
  reportControl(line,row,result.title,null,result.weekly?{attempt:result.id,task:result.task,row:rowIndex}:null);
 }
}
function exercise(rows,task,title,weekly){
 clear();
 const exit=btn('Ukončit cvičení',()=>{
  if(weekly||!answers.length||window.confirm('Ukončit cvičení? Rozpracované odpovědi se neuloží.'))openStudentTab('Přehled');
 },view);
 exit.className='exercise-exit';
 const panel=section(title);panel.className='exercise-panel';
 const header=elem('div','',panel);header.className='practice-header';
 const progress=elem('small','',header),clock=elem('small','',header);
 clock.className='practice-clock';clock.hidden=!weekly?.timed;
 const bar=elem('progress','',panel);bar.max=partsOf(rows).length;bar.setAttribute('aria-label','Dokončená doplnění');
 const phrase=elem('p','',panel);phrase.className='practice-phrase';
 const actions=elem('div','',panel);actions.className='practice-actions';
 const choices=elem('div','',actions);choices.className='practice-choices';
 const next=btn('Další spojení',advance,actions);next.className='practice-next';
 const feedback=elem('p','',panel);feedback.className='practice-feedback';feedback.setAttribute('role','status');
 const reportBox=elem('div','',panel);
 const attempt=weekly?.id||uid(),answers=weekly?.answers.slice()||[];
 let rowIndex=0, gap=0, offset=0, slots=[], expected=[], completed=false,busy=false,closed=false;
 let timeDiff=weekly?weekly.now-Date.now():0;
 if(weekly){
  const filled=answers.indexOf(null),length=filled<0?answers.length:filled;
  while(rowIndex<rows.length-1&&offset+partsOf([rows[rowIndex]]).length<=length){
   offset+=partsOf([rows[rowIndex]]).length;rowIndex++;
  }
  gap=length-offset;completed=length===answers.length;
 }
 function showResult(result){
  closed=true;
  const history=model.history||[],prior=history.filter(entry=>entry.id!==result.id||!result.id);
  const old=prior.filter(entry=>result.task&&entry.task===result.task);
  const before=old.reduce((best,entry)=>Math.max(best,entry.total?entry.score/entry.total:0),0);
  const unlocked=tyden.eligible(result)&&!old.some(tyden.eligible);
  model.history=result.weekly?[...prior,result]:[...prior.filter(entry=>!result.task||entry.task!==result.task),result];
  if(task)model.done=[...new Set([...(model.done||[]),task])];
  clear();
  const end=section('Výsledek');end.className='student-result';studentResult(end,result,unlocked);
  if(result.weekly&&old.length&&result.total&&result.score/result.total>before)
   elem('p','Nový nejlepší výsledek · '+result.score+' / '+result.total,end).className='new-best';
  if(result.weekly){
   const assignment=model.tasks.find(item=>item.id===result.task);
   if(assignment){assignment.active=false;btn('Zpět k týdennímu úkolu',()=>{studentTab='Úkoly';return home()},end)}
  }
  btn('Zpět na přehled',()=>{studentTab='Přehled';return home()},end).focus();
  if(unlocked)btn('Moje odznaky',()=>openStudentTab('Odznaky'),end).className='student-link';
 }
 async function finish(){
  if(busy||closed)return;
  busy=true;
  try{
   if(weekly){
    const {result}=await api('submit',{task,attempt});
    showResult(result);
   }else showResult(await api('finish',{id:attempt,task,title,rows,answers}));
  }finally{busy=false}
 }
 function advance(){
  if(!completed)return;
  if(rowIndex===rows.length-1)return finish();
  offset+=slots.length;rowIndex++;gap=0;completed=false;showRow();
 }
 function drawControls(){
  const last=rowIndex===rows.length-1;
  next.textContent=last?(task?'Odevzdat cvičení':'Uložit výsledek'):'Další spojení';
  next.disabled=!completed;
  const at=Math.min(gap,slots.length-1);
  progress.textContent='Spojení '+(rowIndex+1)+' z '+rows.length+' · mezera '+(at+1)+' z '+slots.length;
  bar.value=offset+gap;
  for(const [i,slot] of slots.entries()){
   const answered=i<gap;
   const previous=answered?answers[offset+i]:null;
   if(weekly)slot.textContent=previous??' ';
   if(!weekly&&i!==at&&!answered)slot.textContent=' ';
   slot.className=answered?(task?'filled-gap':'correct'):i===gap?'active-gap':'empty-gap';
  }
  choices.replaceChildren();
  const answer=expected[at],row=rows[rowIndex],given=answers[offset+at];
  const options=weekly?row.options[at]:tyden.options(answer,row.gapCategories?.[at]||row.name);
  if(options){
   for(const option of options){
    const button=btn(option,()=>choose(option),choices);
    if(completed){button.disabled=true;if(option===(weekly||task?given:answer))button.className='chosen-answer'}
   }
   if(!completed)choices.firstChild.focus();
  }else{
   const input=field('Napiš odpověď',choices,completed?(weekly||task?given:answer):'');
   const confirm=btn('Potvrdit',()=>{if(input.value.trim())return choose(input.value.trim().replace(/\s+/g,' ').normalize('NFC'))},choices);
   input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocapitalize','none');
   input.disabled=confirm.disabled=completed;
   input.onkeydown=e=>{if(e.key==='Enter')confirm.click()};
   if(!completed)input.focus();
  }
  if(completed)next.focus();
 }
 function showRow(){
  phrase.replaceChildren();slots=[];feedback.textContent='';
  for(const [index,text] of pieces(rows[rowIndex].text).entries()){
   if(index%2){
    const slot=elem('span',' ',phrase);
    slot.style.minInlineSize=(Array.from(text).length*0.62)+'em';
    slots.push(slot);
   }else phrase.append(text);
  }
  reportBox.replaceChildren();
  reportControl(reportBox,rows[rowIndex],title,()=>Math.min(gap+1,slots.length),weekly?{attempt,task,row:rowIndex}:null);
  expected=partsOf([rows[rowIndex]]);drawControls();
 }
 async function choose(value){
  if(busy||completed||closed)return;
  const slot=slots[gap];
  if(weekly){
   busy=true;
   const requestIndex=offset+gap;
   try{
    const response=await api('answer',{task,attempt,index:requestIndex,value});
    if(response.result){showResult(response.result);return}
    const saved=response.attempt;
    timeDiff=saved.now-Date.now();
    answers.splice(0,answers.length,...saved.answers);
    const firstEmpty=answers.indexOf(null);
    const length=firstEmpty<0?answers.length:firstEmpty;
    // A previous device may already have answered a later row.
    const filled=length-offset;
    if(filled>slots.length){
     while(rowIndex<rows.length-1&&offset+partsOf([rows[rowIndex]]).length<length){
      offset+=partsOf([rows[rowIndex]]).length;rowIndex++;
     }
     gap=length-offset;completed=gap===partsOf([rows[rowIndex]]).length;showRow();
    }else{
     gap=Math.max(0,filled);completed=gap===slots.length;drawControls();
    }
   }finally{busy=false}
   return;
  }
  const correct=value===expected[gap];
  if(answers[offset+gap]===undefined)answers[offset+gap]=value;
  slot.textContent=value;
  if(!task&&!correct){
   slot.className='active-gap incorrect';feedback.textContent='✕ Zkus to znovu.';return;
  }
  feedback.textContent=task?'':'✓ Správně.';
  gap++;completed=gap===slots.length;drawControls();
 }
 async function updateClock(){
  const remaining=Math.max(0,Math.ceil((weekly.endsAt-Date.now()-timeDiff)/1000));
  clock.textContent=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  if(remaining||closed||busy)return;
  try{await finish()}catch(error){msg.textContent=error.message}
 }
 showRow();
 if(weekly?.endsAt!=null){
  exerciseTimer=setInterval(updateClock,1000);updateClock();
 }
}
login();
