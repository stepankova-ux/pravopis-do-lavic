'use strict';
const view=document.querySelector('#view'),msg=document.querySelector('#msg');
let groups=parseBank(readBank());
const demo=!schoolServer;
document.querySelector('#mode').textContent=demo?'Zkušební třída · data v tomto prohlížeči':'Školní procvičování';
let token='',teacher=false,model,exerciseTimer=0,advanceTimer=0;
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
function btn(label,fn,p){
 const b=elem('button',label,p);
 b.onclick=async()=>{
  const status=b.closest('.task-form')?.querySelector('[data-task-status]')||msg;
  status.textContent='';b.disabled=true;
  try{await fn()}catch(err){status.textContent=err.message}finally{b.disabled=false}
 };
 return b;
}
function field(name,p,value='',type='text'){const l=elem('label',name+' ',p),i=elem('input','',l);i.type=type;i.value=value;return i}
function clear(){clearInterval(exerciseTimer);clearTimeout(advanceTimer);exerciseTimer=advanceTimer=0;view.replaceChildren();msg.textContent=''}
let studentTab='Přehled';
let inSpelling=false;
const rememberedKey=demo?'pravopis-zak-zkusebni':'pravopis-zak-prihlaseni';
let teacherSince=null;
function remembered(value){
 try{
  if(value===undefined)return localStorage.getItem(rememberedKey);
  if(value)localStorage.setItem(rememberedKey,value);else localStorage.removeItem(rememberedKey);
 }catch{}
}
function logout(){if(!teacher)remembered(null);login()}
function login(){
 inSpelling=false;
 schoolBankSource=schoolCategoryOrder=null;
 studentTab='Přehled';document.body.classList.remove('student-view');document.body.classList.add('login-view');
 document.body.classList.remove('teacher-view');
 activePupil='';activeTab='Přehled';classSettingsRoom=overviewRoom=null;clear();token='';teacher=false;
 const fromLink=new URLSearchParams(location.hash.slice(1)).get('kod');
 const personalCode=/^[0-9a-f]{16}$/i.test(fromLink||'')?fromLink:'';
 if(personalCode)try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 const s=section('Vstup pro žáka'),code=field('Osobní kód',s,personalCode||(demo?'LAVICE':''));
 const keep=field('Zapamatovat přihlášení v tomto prohlížeči',s,'','checkbox');
 btn('Vstoupit',async()=>{
  teacher=false;token=code.value.trim();await home();remembered(keep.checked?token:null);
 },s);
 const t=section('Učitel');const secret=demo?null:field('Přístupový klíč',t,'','password');
 btn(demo?'Otevřít zkušební přehled':'Otevřít přehled',async()=>{
  teacher=true;token=secret?.value||'';await home('teacher-login');
 },t);
 const saved=personalCode?null:remembered();
 if(saved){
  token=saved;
  void home().catch(error=>{
   if(error.message==='Nesprávný kód.')remembered(null);
   if(s.isConnected){token='';msg.textContent=error.message==='Nesprávný kód.'?'Zadej aktuální osobní kód.':error.message}
  });
 }
}
function picker(s,preset){
 const mode=elem('div','',s);mode.className='practice-mode';
 const method=dropdown(mode,'Počet doplnění',[['total','Celkem'],['precise','Zvlášť pro každý jev']],preset?.quotas?'precise':'total');
 method.setAttribute('aria-label','Počet doplnění');
 const filters=elem('details','',s);const caption=elem('summary','Vybrat pravopisné jevy',filters);
 const settings=categoryNames(groups).map(name=>{
  const row=elem('div','',filters);row.className='practice-topic';
  const l=elem('label','',row);
  const check=elem('input','',l);check.type='checkbox';check.checked=preset?.topics.includes(name)||false;
  l.append(' '+categoryLabel(name));
  const limit=capacityOf(projectedItems(groups,[name]));
  const qty=elem('input','',row);qty.type='number';qty.min=1;qty.step=1;
  qty.value=preset?.quotas?.get(name)||Math.min(3,limit);
  qty.setAttribute('aria-label','Počet doplnění – '+categoryLabel(name));
  return {name,check,qty};
 });
 const n=field('Počet doplnění celkem',mode,preset?.total||'10','number');n.min=1;
 const combinedLabel=elem('label','',s),combined=elem('input','',combinedLabel);
 combined.type='checkbox';combined.checked=Boolean(preset?.combined);combinedLabel.append(' Jen spojení s oběma koncovkami');
 filters.open=Boolean(preset);
 const selectedNames=()=>settings.filter(item=>item.check.checked).map(item=>item.name);
 const precise=()=>method.value==='precise';
 function capacity(){
  const selected=selectedNames();
  caption.textContent='Vybrat pravopisné jevy'+(selected.length?' ('+selected.length+')':'');
  n.parentElement.hidden=precise();
  combinedLabel.hidden=!canCombineEndings(selected);
  if(combinedLabel.hidden)combined.checked=false;
  const pool=exercisePool(groups,selected,combined.checked),max=capacityOf(pool);
  const slots=new Map();
  for(const row of pool)for(const topic of row.gapCategories)slots.set(topic,(slots.get(topic)||0)+1);
  for(const item of settings){
   item.qty.hidden=!(precise()&&item.check.checked);
   item.qty.max=String(slots.get(item.name)||0);
  }
  n.min=combined.checked?'2':'1';n.step=n.min;n.max=String(max);
  if(max&&Number(n.value)>max)n.value=String(max);
  if(combined.checked&&Number(n.value)%2)n.value=String(Math.max(2,Number(n.value)-1));
 }
 for(const {check} of settings)check.onchange=capacity;
 method.onchange=()=>{if(precise())filters.open=true;capacity()};combined.onchange=capacity;capacity();
 function choose(){
  const selected=selectedNames();
  if(!selected.length)throw Error('Vyber alespoň jeden pravopisný jev.');
  const pool=exercisePool(groups,selected,combined.checked);
  if(precise()){
   const targets=new Map();
   for(const {name,check,qty} of settings){
    if(!check.checked)continue;
    const count=qty.valueAsNumber;
    if(!Number.isInteger(count)||count<1||count>Number(qty.max))
     throw Error(categoryLabel(name)+' · zadej počet od 1 do '+qty.max+' nebo jev odškrtni.');
    targets.set(name,count);
   }
   if(combined.checked){
    const [first,second]=targets.values();
    if(first!==second)throw Error('U spojení s oběma koncovkami nastav stejný počet pro oba jevy.');
    return pick(pool,first+second);
   }
   return mix(pickQuotas(pool,targets));
  }
  if(combined.checked&&Number(n.value)%2)throw Error('Zadej sudý počet doplnění. Každé spojení má dvě mezery.');
  return pick(pool,Number(n.value));
 }
 choose.pool=()=>exercisePool(groups,selectedNames(),combined.checked);
 choose.combined=()=>combined.checked;
 choose.precise=precise;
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
 elem('p','Z vybraných spojení se skládá společná nabídka. Dostupné jevy pro jednotlivé třídy nastavíš ve Správě tříd.',host);
 const count=elem('p','',host);
 const updateCount=()=>{count.textContent='Vybraná spojení: '+selected.size};
 updateCount();
 for(const name of categoryNames([...groups,...published])){
  const items=available.get(name);
  if(!items)continue;
  const row=elem('div','',host);row.className='training-category';
  const toggle=field(categoryLabel(name),row,'','checkbox'),caption=elem('small','',row);
  const block=elem('details','',row);elem('summary','Zobrazit spojení',block);
  const list=elem('div','',block);list.className='training-items';
  const keys=[...items.values()].map(item=>itemKey(name,item));
  function refresh(){
   const n=keys.filter(k=>selected.has(k)).length;
   caption.textContent=n+' z '+keys.length;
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
  toggle.onchange=()=>{for(const key of keys){if(toggle.checked)selected.add(key);else selected.delete(key)}refresh();if(block.open)showItems()};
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

async function home(action='home'){
 const currentToken=token,currentRole=teacher;
 const notices=[];
 let next=await api(action);
 if(currentToken!==token||currentRole!==teacher)return;
 if(teacher&&next.categoryLabels===null){
  const initialize=[...readLocalCategoryLabels()];
  if(initialize.length){
   try{next={...next,...await api('category-labels',{initialize}),previousVisit:next.previousVisit}}
   catch(error){notices.push('Přejmenované jevy se nepodařilo zveřejnit. '+error.message)}
  }
 }
 if(currentToken!==token||currentRole!==teacher)return;
 if(teacher&&next.teacherBank===null){
  try{
   const data=await api('teacher-bank-init',{source:readLocalBank(),order:readLocalCategoryOrder()});
   next={...next,...data,previousVisit:next.previousVisit};
  }catch(error){notices.push('Společnou databázi se nepodařilo založit. '+error.message)}
 }
 if(currentToken!==token||currentRole!==teacher)return;
 model=next;
 if(teacher&&!model.pupils)throw Error('Zadej učitelský klíč.');
 schoolCategoryLabels=Array.isArray(model.categoryLabels)?new Map(model.categoryLabels):teacher?null:new Map();
 schoolBankSource=teacher?model.teacherBank??null:null;
 schoolCategoryOrder=teacher?model.teacherCategoryOrder??null:[];
 if(action==='teacher-login')teacherSince=model.previousVisit??null;
 document.body.classList.remove('login-view');
 document.body.classList.toggle('teacher-view',teacher);
 document.body.classList.toggle('student-view',!teacher);
 groups=teacher?parseBank(readBank()):trainingBank(model.bank,model.trainingTopics);
 renderSignedIn();
 if(notices.length)msg.textContent=notices.join(' ');
}
async function updateSharedBank(action,body){
 const currentToken=token;
 if(schoolBankSource===null)throw Error('Společná databáze zatím není připravená. Aktualizuj server nebo obnov stránku.');
 const next=await api(action,body);
 if(!teacher||token!==currentToken)return;
 if(typeof next.teacherBank!=='string')throw Error('Úprava společné databáze vyžaduje novou verzi Cloudflare Workeru.');
 schoolBankSource=next.teacherBank;
 schoolCategoryOrder=next.teacherCategoryOrder;
 model.teacherBank=schoolBankSource;
 model.teacherCategoryOrder=schoolCategoryOrder;
}
async function publishCategoryLabel(key,label){
 const currentToken=token;
 const next=await api('category-labels',{key,label});
 if(!teacher||token!==currentToken)return;
 if(!Array.isArray(next.categoryLabels))
  throw Error('Sdílení názvů jevů vyžaduje novou verzi Cloudflare Workeru.');
 schoolCategoryLabels=new Map(next.categoryLabels);
 model.categoryLabels=next.categoryLabels;
}
function earnedBadges(results){
 const byAccountAndModule=new Map();
 for(const result of results){
  const module=result.module||'pravopis';
  const key=JSON.stringify([result.code||'',module]);
  if(!byAccountAndModule.has(key))byAccountAndModule.set(key,{module,attempts:[]});
  byAccountAndModule.get(key).attempts.push(result);
 }
 return [...byAccountAndModule.values()].flatMap(({module,attempts})=>
  tyden.schoolBadges(attempts).map(award=>({...award,module})));
}
function mainMenu(){
 inSpelling=false;renderSignedIn();
 view.querySelector('.module-menu h2')?.focus();
}
function openSpelling(tab='Přehled'){
 inSpelling=true;
 if(teacher)activeTab=tab;else studentTab=tab;
 renderSignedIn();
 view.querySelector('nav [aria-current="page"]')?.focus();
}
function renderSignedIn(){
 if(inSpelling&&!teacher){studentHome();return}
 clear();
 btn('Odhlásit se',logout,view).className=teacher?'teacher-logout':'student-logout';
 if(inSpelling){dashboard();return}
 const awards=earnedBadges(teacher?model.results:(model.history||[]));
 const menu=section('Hlavní menu');menu.className='module-menu';
 menu.querySelector('h2').tabIndex=-1;
 const header=elem('div','',menu);header.className='module-menu-header';
 const heading=elem('div','',header);
 heading.append(menu.querySelector('h2'));
 if(!teacher)elem('p',model.name,heading).className='module-student-name';
 const summaries=elem('div','',header);summaries.className='module-summaries';
 const today=teacher?'':pragueDate();
 const pending=teacher?[]:studentTaskGroups().pending;
 if(!teacher){
  const overview=elem('div','',summaries);overview.className='module-task-summary';
  elem('p',pending.length?'Celkem '+pendingTaskLabel(pending.length):'Máš hotovo',overview).className='module-task-total';
  const dueToday=pending.filter(({task})=>task.due===today).length;
  const next=pending[0]?.task.due;
  if(dueToday)elem('p',dueToday+' končí dnes',overview).className='due-today';
  else if(next){
   const tomorrow=pragueDate(Date.parse(today+'T12:00:00Z')+86400000);
   const date=next===tomorrow?'zítra':new Date(next+'T12:00:00').toLocaleDateString('cs-CZ');
   elem('p','Nejbližší termín '+date,overview);
  }
 }
 const total=elem('div','',summaries);total.className='module-medal-count';
 badgeIcon(total);
 const count=elem('dl','',total);
 elem('dt',teacher?'Odznaky celkem za všechny žáky':'Moje odznaky celkem',count);
 elem('dd',String(awards.length),count);
 const modules=elem('div','',menu);modules.className='module-grid';
 const spelling=elem('article','',modules);spelling.className='module-card';
 elem('h3','Pravopis',spelling);
 elem('p',badgeCountLabel(awards.filter(award=>award.module==='pravopis').length),spelling).className='module-badge-count';
 if(!teacher)moduleTaskStatus(spelling,pending.filter(({task})=>(task.module||'pravopis')==='pravopis'),today);
 const actions=elem('div','',spelling);actions.className='module-actions';
 btn(teacher?'Otevřít učitelský přehled':'Otevřít procvičování',()=>openSpelling(),actions);
 if(teacher)generatorLink(actions);
 else btn('Odznaky z pravopisu',()=>openSpelling('Odznaky'),actions).className='student-link';
 if(teacher)teacherSummary(schoolRooms().rooms);
}
function trainingBank(source,topics){
 const bank=source?parseBank(source):[];
 if(Array.isArray(topics)){
  const allowed=new Map();
  for(const row of projectedItems(bank,topics)){
   const name=row.gapCategories[0];
   if(!allowed.has(name))allowed.set(name,{name,items:[]});
   allowed.get(name).items.push(row);
  }
  return [...allowed.values()];
 }
 return bank;
}
function openStudentTab(tab){
 studentTab=tab;
 const focus=()=>view.querySelector('.student-tabs [aria-current="page"]')?.focus();
 if(tab==='Slova k dohledání')return home().then(focus);
 studentHome();focus();
}
const taskTopics=task=>task.kind===hledani.kind?['Hledání chyb v textu']:task.topics||tyden.topicsOf(task.rows);
const taskCount=task=>task.kind===hledani.kind?hledani.articlesOf(task).length*hledani.size:task.total||tyden.count(task.rows);
function taskSizeLabel(task){
 if(task.kind!==hledani.kind)return taskCount(task)+' doplnění';
 const size=hledani.articlesOf(task).length;
 return size===1?'4 chybná slova':size+(size<5?' texty':' textů')+' · '+taskCount(task)+' chyb';
}
const pastDue=task=>Boolean(task.due)&&Date.now()>=tyden.deadline(task.due);
const schoolDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'});
const pragueDate=(now=Date.now())=>schoolDate.format(now);
function pendingTaskLabel(count){
 const word=count===1?'úkol':count>=2&&count<=4?'úkoly':'úkolů';
 return count+' '+word+' k odevzdání';
}
function moduleTaskStatus(host,pending,today){
 const status=elem('div','',host);status.className='module-task-status';
 if(!pending.length){
  elem('p','Žádné úkoly k odevzdání',status);
  return;
 }
 btn(pendingTaskLabel(pending.length),()=>openSpelling('Úkoly'),status).className='module-task-link';
 const dueToday=pending.filter(({task})=>task.due===today).length;
 if(dueToday)elem('span',dueToday+' končí dnes',status).className='due-today';
 const resume=pending.find(({task})=>task.weekly&&task.active)?.task;
 if(resume){
  const control=btn('Pokračovat',()=>openWeekly(resume),status);
  control.className='student-link';
  control.setAttribute('aria-label','Pokračovat v úkolu '+resume.title);
 }
}
async function openWeekly(task,host){
 const session=view.firstElementChild;
 const response=await api('start',{task:task.id});
 if(!session?.isConnected)return;
 inSpelling=true;
 task.active=true;
 if(host)host.remove();
 exercise(response.attempt.rows,task.id,task.title,response.attempt);
}
function studentTaskState(task,history){
 if(history.some(result=>!task.weekly||result.onTime))return ['done','✓ Hotovo'];
 if(pastDue(task))return ['late',history.length?'Procvičeno po termínu':'Po termínu bez odevzdání'];
 if(task.active)return ['active','Rozpracováno'];
 return ['todo','Čeká na odevzdání'];
}
function studentTask(host,task,history,today=pragueDate()){
 const [state,label]=studentTaskState(task,history);
 const dueDate=value=>new Date(value+'T12:00:00').toLocaleDateString('cs-CZ');
 const card=elem('article','',host);card.className='student-task task-'+state;
 const info=elem('div','',card);
 const status=elem('div','',info);status.className='task-status-line';
 elem('span',label,status).className='task-status';
 if(history.some(tyden.eligible)){
  const earned=elem('span','',status);earned.className='badge-earned';
  badgeIcon(earned);earned.append('Odznak získán');
 }
 elem('h3',task.title,info);
 const names=taskTopics(task);
 if(names.length)elem('p',names.map(categoryLabel).join(' · '),info);
 elem('small',[task.created?'Zadáno '+new Date(task.created).toLocaleDateString('cs-CZ'):'',taskSizeLabel(task),task.limit?task.limit/60+' min na pokus':''].filter(Boolean).join(' · '),info);
 const action=elem('div','',card);action.className='student-action';
 const dueToday=(state==='todo'||state==='active')&&task.due===today;
 const deadline=elem('strong',dueToday?'Termín dnes':task.due?'Do '+dueDate(task.due):'Bez termínu',action);
 if(dueToday)deadline.className='due-today';
 const best=history.slice().sort((a,b)=>(b.total?b.score/b.total:0)-(a.total?a.score/a.total:0))[0];
 if(best)elem('p',(task.weekly?'Nejlepší pokus':'Výsledek')+' · '+best.score+' / '+best.total,info).className='task-best';
 if(task.weekly){
  const title=task.active?'Pokračovat':pastDue(task)?'Procvičit po termínu':state==='done'?'Procvičit znovu':'Začít';
  const button=btn(title,()=>{
   if(task.active)return openWeekly(task);
   const current=card.querySelector('.attempt-ready');
   if(current){current.querySelector('button').focus();return}
   const ready=elem('div','',card);ready.className='attempt-ready';
   elem('p',taskCount(task)+' doplnění · '+(task.limit?'limit '+task.limit/60+' min':'bez časového limitu')+
    (pastDue(task)?' · po termínu':task.limit?' · čas začne běžet po spuštění':''),ready);
   btn('Spustit',()=>openWeekly(task,ready),ready).focus();
  },action);
  if(state==='done'||state==='late')button.className='task-secondary';
 }else if(!best){
  const button=btn(state==='late'?'Otevřít úkol':'Začít',()=>task.kind===hledani.kind?articleExercise(task):exercise(task.rows,task.id,task.title),action);
  if(state==='late')button.className='task-secondary';
 }
 if(history.length){
  const listing=elem('details','',card);listing.className='student-attempts';
  elem('summary',task.weekly?'Moje pokusy ('+history.length+')':'Moje řešení',listing);
  if(!task.weekly)studentResult(listing,best);
  else for(const entry of history.slice().reverse()){
    const attempt=elem('details','',listing);
    elem('summary',entry.score+' / '+entry.total+' · '+new Date(entry.date).toLocaleString('cs-CZ')+(entry.onTime?'':' · po termínu'),attempt);
    studentResult(attempt,entry);
  }
 }
}
function studentWords(){
 const box=section('Slova k dohledání'),entries=new Map();
 for(const item of model.words||[]){
  const key=item.word.toLocaleLowerCase('cs');
  if(!entries.has(key))entries.set(key,[]);
  entries.get(key).push(item);
 }
 if(!entries.size){elem('p','Tady uvidíš slova, která během cvičení označíš.',box);return}
 for(const items of entries.values()){
  const first=items[0],entry=elem('details','',box),done=items.every(item=>item.understood);
  elem('summary',first.word+(done?' · Už rozumím':''),entry);
  for(const sentence of new Set(items.map(item=>item.context)))elem('p',sentence,entry);
  for(const [caption,url] of [
   ['Najít význam ve slovníku','https://slovnikcestiny.cz/'],
   ['Ověřit tvar v jazykové příručce','https://prirucka.ujc.cas.cz/?slovo='+encodeURIComponent(first.word)],
  ]){
   const line=elem('p','',entry),link=elem('a',caption,line);link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  }
  if(!done)btn('Už rozumím',async()=>{await api('word-understood',{entry:first.key});await home()},entry);
 }
}
function studentTaskGroups(module){
 const historyByTask=new Map(model.tasks.map(task=>[task.id,[]]));
 for(const result of model.history||[])historyByTask.get(result.task)?.push(result);
 const buckets={pending:[],done:[],late:[]};
 for(const task of model.tasks){
  if(module&&(task.module||'pravopis')!==module)continue;
  const attempts=historyByTask.get(task.id),[state]=studentTaskState(task,attempts);
  buckets[state==='active'||state==='todo'?'pending':state].push({task,attempts});
 }
 buckets.pending.sort((a,b)=>(a.task.due||'9999').localeCompare(b.task.due||'9999')||(b.task.created||0)-(a.task.created||0));
 for(const entries of [buckets.done,buckets.late])entries.sort((a,b)=>(b.task.created||0)-(a.task.created||0));
 return buckets;
}
function studentHome(){
 clear();btn('Odhlásit se',logout,view).className='student-logout';
 const tabs=elem('nav','',view);tabs.className='student-tabs';tabs.setAttribute('aria-label','Žákovský přehled');
 btn('Hlavní menu',mainMenu,tabs);
 for(const tab of ['Přehled','Úkoly','Trénink','Moje chyby','Slova k dohledání','Odznaky']){
  const control=btn(tab,()=>openStudentTab(tab),tabs);
  if(tab===studentTab)control.setAttribute('aria-current','page');
 }
 const progress=studentProgress(model.history||[]);
 const buckets=studentTaskGroups('pravopis'),today=pragueDate();
 const pending=buckets.pending;
 if(studentTab==='Přehled'){studentOverview(progress,pending);return}
 if(studentTab==='Odznaky'){badgeCollection(progress);return}
 if(studentTab==='Moje chyby'){mistakePanel(progress);return}
 if(studentTab==='Slova k dohledání'){studentWords();return}
 if(studentTab==='Trénink'){
  const f=section('Trénink');
  if(!groups.length){elem('p','Zatím tu nejsou žádná spojení pro volný trénink.',f);return}
  const quick=elem('div','',f);quick.className='quick-practice';
  elem('p','Chceš začít hned? Vyzkoušej krátký výběr z dostupných jevů.',quick);
  btn('Rychlý trénink',()=>exercise(quickPracticeRows(groups),'','Rychlý trénink'),quick);
  elem('h3','Sestav si vlastní cvičení',f);
  const rows=picker(f);btn('Začít trénink',()=>exercise(rows(),'','Volný trénink'),f);return;
 }
 const active=section('K odevzdání');
 if(!pending.length)elem('p','Právě nemáš žádný úkol k odevzdání.',active).className='student-empty';
 for(const {task,attempts} of pending)studentTask(active,task,attempts,today);
 for(const [label,entries] of [['Hotové úkoly',buckets.done],['Po termínu',buckets.late]]){
  if(!entries.length)continue;
  const sectionForState=section(label);
  for(const {task,attempts} of entries)studentTask(sectionForState,task,attempts);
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
 if(r.kind===hledani.kind){hledani.result(d,r);return}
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
 if(unlocked){
  const celebration=elem('div','',host);celebration.className='badge-celebration';celebration.setAttribute('role','status');
  badgeIcon(celebration);elem('h3',result.weekly?'Nový týdenní odznak':'Nový odznak',celebration);
  elem('p',result.title,celebration);
 }
 if(result.kind===hledani.kind){hledani.result(host,result);return}
 const incorrect=result.total-result.score;
 elem('p','Z '+result.total+' doplnění: '+result.score+' správně, '+incorrect+' špatně.',host).className='scoreline';
 if(result.weekly){
  if(result.reason==='time')elem('p','Čas vypršel. Vyplněné odpovědi se odevzdaly.',host);
  if(!result.onTime)elem('small','Procvičování po termínu',host);
 }else if(!result.task)elem('small','Počítá se první odpověď v každé mezeře.',host);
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
function articleExercise(task){
 clear();
 btn('Zpět k úkolům',()=>openStudentTab('Úkoly'),view).className='exercise-exit';
 const panel=section(task.title);
 const content=elem('div','',panel);
 hledani.solveSet(content,hledani.articlesOf(task),selections=>api('submit-article',{task:task.id,selections}),result=>{
  clear();
  const end=section('Výsledek');end.className='student-result';
  studentResult(end,result,tyden.eligible(result));
  btn('Zpět k úkolům',()=>{studentTab='Úkoly';return home()},end).focus();
 });
}
function exercise(rows,task,title,weekly){
 rows=rows.slice();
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
 const retry=btn('Zkusit odevzdat znovu',()=>clockFailed?checkClock():finish(),actions);retry.hidden=true;
 const feedback=elem('p','',panel);feedback.className='practice-feedback';feedback.setAttribute('role','status');
 const reportBox=elem('div','',panel);
 const attempt=weekly?.id||uid(),answers=weekly?.answers.slice()||[];
 const rowGaps=rows.map(row=>partsOf([row]));
 let rowIndex=0,gap=0,offset=0,slots=[],busy=false,closed=false,waiting=false,ready=false,report,wordPanel;
 const skippedRows=new Set();
 let timeDiff=weekly?weekly.now-Date.now():0,clockFailed=false;
 function syncClock(snapshot){
  weekly.endsAt=snapshot.endsAt;
  timeDiff=snapshot.now-Date.now();
 }
 const connected=()=>panel.isConnected&&!closed;
 function savedCount(){
  const blank=answers.indexOf(null);return blank===-1?answers.length:blank;
 }
 function seek(length){
  offset=0;rowIndex=0;
  while(rowIndex<rows.length-1&&offset+rowGaps[rowIndex].length<=length){
   offset+=rowGaps[rowIndex].length;rowIndex++;
  }
  gap=length-offset;
 }
 if(weekly)seek(savedCount());
 function showResult(result){
  if(!connected())return;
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
  if(busy||!connected())return;
  busy=true;
  try{
   if(weekly){
    const {result}=await api('submit',{task,attempt});
    showResult(result);
   }else showResult(await api('finish',{id:attempt,task,title,rows,answers}));
  }catch(error){
   if(connected()){msg.textContent=error.message;retry.hidden=false;retry.focus()}
  }finally{busy=false}
 }
 function advanceWhenReady(){
  if(!connected()||!ready||report?.isConnected&&report.open||wordPanel?.isConnected&&wordPanel.open)return;
  ready=false;waiting=false;
  if(gap<slots.length){drawControls();return}
  if(rowIndex===rows.length-1){void finish();return}
  offset+=slots.length;rowIndex++;gap=0;showRow();
 }
 function pauseAfterAnswer(){
  waiting=true;
  advanceTimer=setTimeout(()=>{advanceTimer=0;ready=true;advanceWhenReady()},1000);
 }
 function drawControls(){
  const at=Math.min(waiting?gap-1:gap,slots.length-1),blocked=waiting||gap===slots.length;
  progress.textContent='Spojení '+(rowIndex+1)+' z '+rows.length+' · mezera '+(at+1)+' z '+slots.length;
  bar.value=offset+gap;
  for(const [i,slot] of slots.entries()){
   const answered=i<gap;
   slot.textContent=answered?(task?answers[offset+i]:rowGaps[rowIndex][i]):' ';
   slot.className='phrase-gap '+(answered?(task?'filled-gap':'correct'):i===gap&&!waiting?'active-gap':'empty-gap');
  }
  choices.replaceChildren();
  const answer=rowGaps[rowIndex][at],row=rows[rowIndex];
  const options=weekly?row.options[at]:tyden.options(answer,row.gapCategories?.[at]||row.name);
  const selected=task?answers[offset+at]:answer;
  if(options){
   for(const option of options){
    const button=btn(option,()=>choose(option),choices);button.disabled=blocked;
    if(blocked&&option===selected)button.className='chosen-answer';
   }
   if(!blocked)choices.firstChild.focus();
  }else{
   const input=field('Napiš odpověď',choices,blocked?selected||'':'');
   const confirm=btn('Potvrdit',()=>{if(input.value.trim())return choose(input.value.trim().replace(/\s+/g,' ').normalize('NFC'))},choices);
   input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocapitalize','none');
   input.disabled=confirm.disabled=blocked;
   input.onkeydown=e=>{if(e.key==='Enter')confirm.click()};
   if(!blocked)input.focus();
  }
 }
 function showRow(){
  phrase.replaceChildren();slots=[];feedback.textContent='';
  let word=null;
  function wordPart(){
   if(!word){word=elem('span','',phrase);word.className='phrase-word'}
   return word;
  }
  for(const [index,text] of pieces(rows[rowIndex].text).entries()){
   if(index%2){
    const slot=elem('span',' ',wordPart());
    slot.style.minInlineSize=Math.min(Array.from(text).length*0.62,5)+'em';
    slots.push(slot);
   }else for(const part of text.match(/\s+|\S+/g)||[]){
    if(/^\s/.test(part)){phrase.append(part);word=null}
    else wordPart().append(part);
   }
  }
  reportBox.replaceChildren();
  report=reportControl(reportBox,rows[rowIndex],title,()=>Math.max(1,Math.min(gap+(waiting?0:1),slots.length)),weekly?{attempt,task,row:rowIndex}:null,advanceWhenReady);
  report.addEventListener('toggle',advanceWhenReady);
  wordPanel=elem('details','',reportBox);wordPanel.className='report-link';
  elem('summary','Nerozumím slovu',wordPanel);
  const words=tyden.wordTokens(rows[rowIndex].text).map((text,index)=>[String(index),text.replace(/\{[^{}]+\}/g,'…')])
   .filter(([,label])=>/[\p{L}…]/u.test(label));
  const select=dropdown(wordPanel,'Slovo',[['','Vyber slovo'],...words],'');
  wordPanel.addEventListener('toggle',advanceWhenReady);
  btn('Uložit slovo a zkusit jiné spojení',async()=>{
   if(busy||!connected())return;
   if(select.value==='')throw Error('Vyber slovo, kterému nerozumíš.');
   busy=true;
   const original=rows[rowIndex],canReplace=!waiting&&gap===0&&answers[offset]==null;
   try{
    const response=await api('word-note',{task,attempt,row:rowIndex,text:original.text,word:Number(select.value),canReplace});
    if(!connected())return;
    let replaced=response.changed;
    if(weekly&&response.attempt){
     syncClock(response.attempt);
     if(replaced)rows=response.attempt.rows;
    }else if(response.row)rows[rowIndex]=response.row;
    else if(!task&&canReplace){
     const used=new Set([...rows.map(tyden.keyOf),...skippedRows]);
     const pool=projectedItems(groups,tyden.topicsOf([original]));
     const candidate=mix(tyden.compatible(pool,[original])).find(item=>!used.has(tyden.keyOf(item)));
     if(candidate){skippedRows.add(tyden.keyOf(original));rows[rowIndex]=candidate;replaced=true}
    }
    if(replaced){
     rowGaps[rowIndex]=partsOf([rows[rowIndex]]);
     showRow();
     feedback.textContent='Slovo uloženo. Tady je jiné spojení.';
    }else{
     wordPanel.open=false;
     feedback.textContent=canReplace?'Slovo uloženo. Jiné vhodné spojení teď není k dispozici.':'Slovo uloženo. Dokonči rozepsané spojení.';
    }
   }finally{busy=false}
  },wordPanel);
  drawControls();
 }
 async function choose(value){
  if(busy||waiting||!connected()||gap===slots.length)return;
  if(weekly){
   busy=true;
   const requestIndex=offset+gap;
   try{
    const response=await api('answer',{task,attempt,index:requestIndex,value});
    if(!connected())return;
    if(response.result){showResult(response.result);return}
    const saved=response.attempt;
    syncClock(saved);
    answers.splice(0,answers.length,...saved.answers);
    const length=savedCount();
    if(length!==requestIndex+1){
     seek(length);showRow();
     if(length===answers.length){pauseAfterAnswer();drawControls()}
     return;
    }
   }finally{busy=false}
  }else{
   if(answers[offset+gap]===undefined)answers[offset+gap]=value;
   if(!task&&value!==rowGaps[rowIndex][gap]){
    const slot=slots[gap];slot.textContent=value;slot.className='phrase-gap active-gap incorrect';
    feedback.textContent='✕ Zkus to znovu.';return;
   }
  }
  feedback.textContent=task?'Odpověď zaznamenána.':'✓ Správně.';
  gap++;pauseAfterAnswer();drawControls();
 }
 async function checkClock(){
  if(busy||!connected())return;
  busy=true;
  try{
   const response=await api('attempt-status',{task,attempt});
   if(!connected())return;
   if(response.result){showResult(response.result);return}
   syncClock(response.attempt);
   if(clockFailed){clockFailed=false;retry.hidden=true;retry.textContent='Zkusit odevzdat znovu';msg.textContent=''}
  }catch(error){
   if(connected()){msg.textContent=error.message;clockFailed=true;retry.textContent='Zkontrolovat čas znovu';retry.hidden=false}
  }finally{busy=false}
 }
 function updateClock(){
  if(weekly.endsAt==null)return;
  const remaining=Math.max(0,Math.ceil((weekly.endsAt-Date.now()-timeDiff)/1000));
  clock.textContent=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  if(!remaining&&retry.hidden)void checkClock();
 }
 if(gap===rowGaps[rowIndex].length)pauseAfterAnswer();
 showRow();
 if(weekly){
  exerciseTimer=setInterval(updateClock,1000);updateClock();
 }
}

login();
