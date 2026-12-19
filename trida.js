'use strict';
const view=document.querySelector('#view'),msg=document.querySelector('#msg');
let groups=parseBank(readBank());
const demo=!schoolServer;
document.querySelector('#mode').textContent=demo?'Zkušební třída · data v tomto prohlížeči':'Školní procvičování';
let token='',teacher=false,model;
const uid=()=>crypto.randomUUID();
const partsOf=rows=>rows.flatMap(r=>pieces(r.text).filter((_,i)=>i%2));
function local(action,b){
 const state=JSON.parse(localStorage.getItem('pravopis-demo')||'null')||{pupils:[{code:'LAVICE',name:'Zkušební žák'}],tasks:[],results:[]};
 state.classes??=[];state.reports??=[];
 if(teacher){
  if(action==='class'&&!state.classes.includes(b.room))state.classes.push(b.room);
  if(action==='move'){const pupil=state.pupils.find(p=>p.code===b.code);if(!pupil)throw Error('Neznámý žák.');pupil.room=b.room}
  if(action==='resolve'){const r=state.reports.find(r=>r.id===b.id);if(r)r.resolved=true}
  if(action==='bank')state.bank=b.source;
  if(action==='pupil')state.pupils.push({code:uid().slice(0,8),name:b.name,room:b.room});
  if(action==='assign'&&!state.tasks.some(t=>t.id===b.id))state.tasks.push({...b,created:Date.now()});
 }else{
 const p=state.pupils.find(p=>p.code===token);if(!p)throw Error('Kód žáka nebyl nalezen.');
 const tasks=state.tasks.filter(t=>(t.room||'')===(p.room||''));
 if(action==='report'){
  if(!state.reports.some(r=>r.id===b.id))state.reports.push({...b,code:token,room:p.room||'',date:Date.now()});
  localStorage.setItem('pravopis-demo',JSON.stringify(state));return {};
 }
 if(action!=='finish'){
  const history=state.results.filter(r=>r.code===token);
  return {bank:state.bank||'',name:p.name,tasks,history,done:history.map(r=>r.task)};
 }
 if(b.task&&!tasks.some(t=>t.id===b.task))throw Error('Úkol není určen této třídě.');
 const existing=state.results.find(r=>r.code===token&&(b.task?r.task===b.task:r.id===b.id));if(existing)return existing;
 const expected=partsOf(b.rows);const r={...b,code:token,date:Date.now(),total:expected.length,score:expected.filter((x,i)=>x===b.answers[i]).length};
 state.results.push(r);localStorage.setItem('pravopis-demo',JSON.stringify(state));return r;
 }
 localStorage.setItem('pravopis-demo',JSON.stringify(state));return state;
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
function clear(){view.replaceChildren();msg.textContent=''}
let studentTab='Úkoly';
function login(){
 studentTab='Úkoly';document.body.classList.remove('student-view');document.body.classList.add('login-view');
 document.body.classList.remove('teacher-view');
 activePupil='';activeTab='Přehled';clear();token='';teacher=false;
 const s=section('Vstup pro žáka'),code=field('Osobní kód',s,demo?'LAVICE':'');
 btn('Vstoupit',async()=>{teacher=false;token=code.value.trim();await home()},s);
 const t=section('Učitel');const secret=demo?null:field('Přístupový klíč',t,'','password');
 btn(demo?'Otevřít zkušební přehled':'Otevřít přehled',async()=>{teacher=true;token=secret?.value||'';await home()},t);
}
function picker(s){
 const filters=elem('details','',s);elem('summary','Vybrat pravopisné jevy',filters);
 const names=categoryNames(groups);const boxes=names.map((name,i)=>{
  const l=elem('label','',filters);l.style.display='block';
  const check=elem('input','',l);check.type='checkbox';check.checked=i===0;l.append(' '+name);return check;
 });
 const n=field('Počet doplnění',s,'10','number');n.min=1;
 function capacity(){
  const selected=names.filter((_,i)=>boxes[i].checked);
  const max=capacityOf(projectedItems(groups,selected));n.max=String(max);
  if(max&&Number(n.value)>max)n.value=String(max);
 }
 boxes.forEach(check=>{check.onchange=capacity});capacity();
 return ()=>{
  const selected=names.filter((name,i)=>boxes[i].checked);
  if(!selected.length)throw Error('Vyber alespoň jeden pravopisný jev.');
  return pick(projectedItems(groups,selected),Number(n.value));
 };
}
function visibilityPanel(host,source){
 host.replaceChildren();
 const published=source?parseBank(source):[];
 const itemKey=(name,item)=>JSON.stringify([name,item.source]);
 const selected=new Set(published.flatMap(g=>g.items.map(item=>itemKey(g.name,item))));
 const available=new Map();
 for(const group of [...groups,...published]){
  if(!available.has(group.name))available.set(group.name,new Map());
  for(const item of group.items)available.get(group.name).set(item.source,item);
 }
 const count=elem('p','',host);
 const updateCount=()=>{count.textContent='Vybraná spojení: '+selected.size};
 updateCount();
 for(const [name,items] of available){
  const block=elem('details','',host),caption=elem('summary','',block);
  const toggle=field('Celá kategorie',block,'','checkbox'),list=elem('div','',block);
  const keys=[...items.values()].map(item=>itemKey(name,item));
  function refresh(){
   const n=keys.filter(k=>selected.has(k)).length;
   caption.textContent=name+' · '+n+' / '+keys.length;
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
function studentHome(){
 clear();btn('Odhlásit se',login,view).className='student-logout';
 const hero=section('Můj přehled');hero.className='student-hero';elem('span',model.name,hero).className='student-name';
 const tabs=elem('nav','',view);tabs.setAttribute('aria-label','Žákovský přehled');
 for(const tab of ['Úkoly','Volný trénink','Moje chyby']){
  const control=btn(tab,()=>{studentTab=tab;studentHome();view.querySelector('nav [aria-current="page"]').focus()},tabs);
  control.setAttribute('aria-current',tab===studentTab?'page':'false');
 }
 const history=model.history||[];
 if(studentTab==='Moje chyby'){mistakePanel(history);return}
 if(studentTab==='Volný trénink'){
  const f=section('Volný trénink');if(!groups.length){elem('p','Zatím tu nejsou žádná spojení pro volný trénink.',f);return}
  const rows=picker(f);btn('Začít trénink',()=>exercise(rows(),'','Volný trénink'),f);return;
 }
 const pending=model.tasks.filter(t=>!model.done.includes(t.id)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||(b.created||0)-(a.created||0));
 const dueDate=value=>new Date(value+'T12:00:00').toLocaleDateString('cs-CZ');
 const active=section('K odevzdání');
 if(!pending.length)elem('p','Právě nemáš žádný úkol k odevzdání.',active).className='student-empty';
 for(const task of pending){
  const card=elem('article','',active);card.className='student-task';
  const info=elem('div','',card);elem('h3',task.title,info);
  const names=[...new Set(task.rows.flatMap(r=>r.gapCategories||[r.name]).filter(Boolean))];
  elem('p',names.join(' · '),info);elem('small',[task.created?'Zadáno '+new Date(task.created).toLocaleDateString('cs-CZ'):'',partsOf(task.rows).length+' doplnění'].filter(Boolean).join(' · '),info);
  const action=elem('div','',card);action.className='student-action';elem('strong',task.due?'Do '+dueDate(task.due):'Bez termínu',action);
  btn('Otevřít úkol',()=>exercise(task.rows,task.id,task.title),action);
 }
 const completed=model.tasks.filter(t=>model.done.includes(t.id));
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
function mistakeHistory(results){
 const history=new Map();
 for(const result of results){
  let index=0;
  for(const row of result.rows){
   const key=sentenceKey(row.text);
   visitGaps(row,(answer,position)=>{
    if(result.answers[index++]!==answer){
     if(!history.has(key))history.set(key,new Map());
     const gaps=history.get(key),entry=gaps.get(position)||{count:0,text:''};
     entry.count++;entry.text=visitGaps(row,(s,p)=>p===position?'{'+s+'}':s);
     gaps.set(position,entry);
    }
    return answer;
   });
  }
 }
 return history;
}
function mistakePanel(results){
 const box=section('Moje chyby'),history=mistakeHistory(results);
 if(!history.size){elem('p',results.length?'V uložených výsledcích zatím nemáš žádnou chybu.':'Po prvním odevzdaném cvičení tu najdeš slova k zopakování.',box);return}
 const list=elem('ul','',box);list.className='mistake-list';
 for(const gaps of history.values())for(const entry of gaps.values()){
  const line=elem('li','',list);
  for(const [i,t] of pieces(entry.text).entries()){if(i%2)elem('strong',t,line);else line.append(t)}
  elem('small',' · počet chyb: '+entry.count,line);
 }
 const retry=[];
 for(const row of projectedItems(groups,categoryNames(groups))){
  const gaps=history.get(sentenceKey(row.text));if(!gaps)continue;
  const categories=[];
  const text=visitGaps(row,(answer,position,index)=>{
   if(!gaps.has(position))return answer;
   categories.push(row.gapCategories[index]);return '{'+answer+'}';
  });
  if(categories.length)retry.push({text,count:categories.length,gapCategories:categories,name:[...new Set(categories)].join(', ')});
 }
 if(retry.length)btn('Procvičit problémová slova',()=>exercise(retry,'','Moje chyby'),box);
 const types=new Set();for(const result of results){let n=0;for(const row of result.rows)partsOf([row]).forEach((a,i)=>{if(result.answers[n++]!==a&&row.gapCategories?.[i])types.add(row.gapCategories[i])})}
 const extras=projectedItems(groups,[...types]).filter(r=>!history.has(sentenceKey(r.text)));
 if(extras.length)btn('Další spojení na stejné jevy',()=>exercise(mix(extras).slice(0,5),'','Procvičení jevů'),box);
 if(!retry.length)elem('p','Tato spojení zatím nejsou zpřístupněná pro volný trénink.',box);
}

function detail(host,name,r){
 const d=elem('details','',host);elem('summary',name+' · '+r.score+' / '+r.total+' · '+new Date(r.date).toLocaleString('cs'),d);
 const totals=new Map();let position=0;
 for(const row of r.rows)for(const [i,answer] of partsOf([row]).entries()){
  const name=row.gapCategories?.[i];const correct=r.answers[position++]===answer;
  if(name){const stat=totals.get(name)||{total:0,correct:0};stat.total++;if(correct)stat.correct++;totals.set(name,stat)}
 }
 for(const [name,stat] of totals)elem('p',name+' · '+stat.correct+' správně, '+(stat.total-stat.correct)+' špatně',d);
 let i=0;for(const row of r.rows){const errors=[];const text=pieces(row.text).map((s,k)=>{if(k%2){const a=r.answers[i++];if(a!==s)errors.push(a+' → '+s)}return s}).join('');elem('div',text+' · '+(errors.join(', ')||'správně'),d)}
}
function studentResult(host,result){
 const incorrect=result.total-result.score;
 elem('p','Z '+result.total+' doplnění: '+result.score+' správně, '+incorrect+' špatně.',host).className='scoreline';
 const list=elem('ul','',host);list.className='solutions';
 let index=0;
 for(const row of result.rows){
  const line=elem('li','',list);let missed=false;
  for(const [part,text] of pieces(row.text).entries()){
   if(part%2&&result.answers[index++]!==text){
    elem('strong',text,line);missed=true;
   }else line.append(text);
  }
  reportControl(line,row,result.title);
  if(missed){line.className='missed';line.setAttribute('aria-label','K zopakování: '+row.text.replace(/[{}]/g,''))}
 }
}
function alternatives(answer) {
 const families=[['i','y'],['í','ý'],['a','i','y'],['mě','mně'],['ě','je','ně'],['s','z'],['u','ú','ů']];
 const family=families.find(options=>options.includes(answer.toLowerCase()));
 if(!family)return null;
 return answer===answer.toLowerCase()?family:family.map(v=>v[0].toUpperCase()+v.slice(1));
}
function exercise(rows,task,title){
 clear();
 const panel=section(title), progress=elem('small','',panel), phrase=elem('p','',panel);
 panel.className='exercise-panel';phrase.className='practice-phrase';
 const bar=elem('progress','',panel);panel.insertBefore(bar,phrase);bar.max=partsOf(rows).length;bar.value=0;bar.setAttribute('aria-label','Dokončená doplnění');
 const choices=elem('div','',panel),feedback=elem('p','',panel),navigation=elem('div','',panel);
 choices.className='practice-choices';feedback.setAttribute('role','status');
 const reportBox=elem('div','',panel);
 const attempt=uid(),answers=[];
 let rowIndex=0, gap=0, offset=0, slots=[], expected=[];
 async function finish(){
  const result=await api('finish',{id:attempt,task,title,rows,answers});
  clear();const end=section('Výsledek');studentResult(end,result);
  btn('Zpět na přehled',home,end);
 }
 function showRow(){
  phrase.replaceChildren();slots=[];gap=0;feedback.textContent='';
  for(const [index,text] of pieces(rows[rowIndex].text).entries()){
   if(index%2){
    const slot=elem('span','\u00a0',phrase);
    slot.style.inlineSize=(Array.from(text).length*0.62)+'em';
    slot.className='empty-gap';
    slots.push(slot);
   }else phrase.append(text);
  }
  reportBox.replaceChildren();reportControl(reportBox,rows[rowIndex],title,()=>Math.min(gap+1,slots.length));
  expected=partsOf([rows[rowIndex]]);showChoices();
 }
 function choose(value){
  const slot=slots[gap],correct=value===expected[gap];
  if(answers[offset+gap]===undefined)answers[offset+gap]=value;
  slot.textContent=value;
  if(!task&&!correct){
   slot.className='active-gap incorrect';feedback.textContent='✕ Zkus to znovu.';
   return;
  }
  slot.className=task?'filled-gap':'correct';feedback.textContent=task?'Volba uložena.':'✓ Správně.';
  gap++;bar.value=offset+gap;
  if(gap<slots.length){showChoices();return}
  choices.replaceChildren();const last=rowIndex===rows.length-1;
  const next=btn(last?(task?'Odevzdat cvičení':'Uložit výsledek'):'Další spojení',last?finish:()=>{
   offset+=slots.length;rowIndex++;navigation.replaceChildren();showRow()
  },navigation);
  next.focus();
 }
 function showChoices(){
  progress.textContent='Spojení '+(rowIndex+1)+' z '+rows.length+' · mezera '+(gap+1)+' z '+slots.length;
  slots[gap].className='active-gap';choices.replaceChildren();
  const answer=expected[gap],row=rows[rowIndex];
  const group=groups.find(g=>g.items.some(item=>item.text===row.text));
  const kind=row.gapCategories?.[gap]||group?.name;
  let options=alternatives(answer);
  if(kind==='Shoda přísudku s podmětem')options=['i','y','a'];
  if(kind===caseCategory)options=caseOptions(answer);
  if(kind==='Tvary slov – výběr'&&['očima','oky'].includes(answer))options=['očima','oky'];
  if(kind==='Celá slova a spojení – psaní')options=null;
  if(options){
   for(const option of options)btn(option,()=>choose(option),choices);
   choices.firstChild.focus();
  }else{
   const input=field('Napiš odpověď',choices);const confirm=btn('Potvrdit',()=>{if(input.value.trim())choose(input.value.trim().replace(/\s+/g,' ').normalize('NFC'))},choices);
   input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocapitalize','none');input.onkeydown=e=>{if(e.key==='Enter')confirm.click()};input.focus();
  }
 }
 showRow();
}
login();
