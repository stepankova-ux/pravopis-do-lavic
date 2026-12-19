'use strict';
let activeRoom='',activePupil='',activeTab='Přehled',editorSearch='';
const roomLabel=name=>name||'Původní třída';
function mix(rows){
 const copy=rows.slice();for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy;
}
function dropdown(parent,label,options,value){
 const l=elem('label',label+' ',parent),select=elem('select','',l);
 for(const [key,text] of options){const o=elem('option',text,select);o.value=key}select.value=value;return select;
}
function taskInfo(task,host){
 const date=value=>new Date(value).toLocaleDateString('cs-CZ');
 const due=task.due?date(task.due+'T12:00:00'):'bez termínu';
 elem('div',(task.created?'Zadáno '+date(task.created):'Datum zadání neuvedeno')+' · Odevzdat do: '+due,host).className='meta';
 const names=[...new Set(task.rows.flatMap(r=>r.gapCategories||[r.name]).filter(Boolean))];
 elem('div',(names.length?names.join(' · ')+' · ':'')+partsOf(task.rows).length+' doplnění',host).className='meta';
}
function reportControl(host,row,title,currentGap){
 const panel=elem('details','',host);panel.className='report-link';elem('summary','Nahlásit chybu',panel);
 const n=partsOf([row]).length;
 const gaps=dropdown(panel,'Místo',[['0','Celé spojení'],...Array.from({length:n},(_,i)=>[String(i+1),(i+1)+'. mezera'])],'0');
 panel.ontoggle=()=>{if(panel.open&&currentGap)gaps.value=String(currentGap())};
 const l=elem('label','Poznámka (nepovinná)',panel),note=elem('textarea','',l);note.maxLength=1000;
 const id=uid();btn('Odeslat hlášení',async()=>{
  await api('report',{id,text:row.text,title,gap:Number(gaps.value),note:note.value.trim()});panel.replaceWith(document.createTextNode('Hlášení odesláno.'));
 },panel);
}
function classErrors(results){
 const items=new Map();
 for(const r of results){let n=0;
  for(const row of r.rows){
   const missed=[];let cats=[];
   const text=visitGaps(row,(answer,pos,i)=>{
    if(r.answers[n++]===answer)return answer;
    missed.push(pos);cats.push(row.gapCategories?.[i]||row.name||'Pravopis');return '{'+answer+'}';
   });
   if(!missed.length)continue;
   const key=sentenceKey(text);if(!items.has(key))items.set(key,{people:new Set(),rows:[]});
   const e=items.get(key);e.people.add(r.code);e.rows.push({text,count:missed.length,gapCategories:cats,name:cats.join(', ')});
  }
 }
 return [...items.values()].map(e=>({row:mergeSentenceRows(e.rows),count:e.people.size})).sort((a,b)=>b.count-a.count);
}
function composer(room,seed,pool,defaultTitle='Pravopisné cvičení'){
 clear();btn('Zpět na přehled',home,view);const s=section('Zadat úkol · '+roomLabel(room));
 const title=field('Název',s,defaultTitle),due=field('Odevzdat do',s,'','date');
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
 }else choose=picker(s);
 const id=uid();
 btn('Zadat třídě',async()=>{
  if(!title.value.trim())throw Error('Vyplň název úkolu.');
  await api('assign',{id,title:title.value.trim(),due:due.value,rows:rows||choose(),room});
  activeTab='Přehled';activeRoom=room;activePupil='';await home();
 },s);
}
function dashboard(){
 const rooms=[...new Set(['',...(model.classes||[]),...model.pupils.map(p=>p.room||'')])];
 if(!rooms.includes(activeRoom))activeRoom='';
 const pupils=model.pupils.filter(p=>(p.room||'')===activeRoom).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
 const tasks=model.tasks.filter(t=>(t.room||'')===activeRoom).sort((a,b)=>(b.created||0)-(a.created||0));
 const reports=(model.reports||[]).filter(r=>(r.room||'')===activeRoom&&!r.resolved);
 const nav=elem('nav','',view);
 for(const tab of ['Přehled','Správa třídy','Databáze','Hlášení']){
  const b=btn(tab+(tab==='Hlášení'&&reports.length?' ('+reports.length+')':''),()=>{activeTab=tab;return home()},nav);
  b.setAttribute('aria-current',tab===activeTab?'page':'false');
 }
 const top=section(activeTab==='Přehled'?'Přehled třídy':activeTab);top.className='teacher-head';
 const roomSelect=dropdown(top,'Třída',rooms.map(r=>[r,roomLabel(r)]),activeRoom);
 roomSelect.onchange=()=>{activeRoom=roomSelect.value;activePupil='';home()};
 if(activeTab==='Databáze'){
  const bank=section('Databáze úloh'),vis=section('Společná nabídka pro volný trénink'),panel=elem('div','',vis);
  visibilityPanel(panel,model.bank);importUI(bank,()=>{groups=parseBank(readBank());visibilityPanel(panel,model.bank)});
  if(editorSearch){const editor=bank.querySelector('details');editor.open=true;const search=editor.querySelector('[type=search]');search.value=editorSearch;search.oninput();editorSearch='';const hit=editor.querySelector('.hits button');if(hit)hit.click()}
  return;
 }
 if(activeTab==='Hlášení'){
  if(!reports.length)elem('p','Žádná otevřená hlášení.',top);
  for(const r of reports){const card=section(r.text.replace(/[{}]/g,''));const p=model.pupils.find(p=>p.code===r.code);
   elem('small',[p?.name,r.title,r.gap?r.gap+'. mezera':'Celé spojení'].filter(Boolean).join(' · '),card);
   if(r.note)elem('p',r.note,card);btn('Otevřít v editoru',()=>{activeTab='Databáze';editorSearch=r.text.replace(/[{}]/g,'');return home()},card);
   btn('Označit jako vyřešené',async()=>{await api('resolve',{id:r.id});await home()},card);
  }return;
 }
 if(activeTab==='Správa třídy'){
  const room=field('Nová třída',top);btn('Přidat třídu',async()=>{const name=room.value.trim();if(!name||rooms.includes(name))throw Error('Zadej nový název třídy.');await api('class',{room:name});activeRoom=name;activePupil='';await home()},top);
  const roster=section('Žáci a osobní kódy'),person=field('Jméno nebo přezdívka',roster);btn('Vytvořit kód',async()=>{if(!person.value.trim())throw Error('Vyplň jméno.');await api('pupil',{name:person.value.trim(),room:activeRoom});await home()},roster);
  for(const p of pupils){
   const d=elem('details','',roster);elem('summary',p.name,d);elem('p','Osobní kód: '+p.code,d);
   const target=dropdown(d,'Přesunout do',rooms.map(r=>[r,roomLabel(r)]),activeRoom);
   btn('Přesunout žáka',async()=>{await api('move',{code:p.code,room:target.value});await home()},d);
  }return;
 }
 const filter=dropdown(top,'Žák',[['','Celá třída'],...pupils.map(p=>[p.code,p.name])],activePupil);
 filter.onchange=()=>{activePupil=filter.value;home()};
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
 const summary=section('Zadané úkoly');summary.className='assignment-panel';
 const board=elem('div','',summary);board.className='assignments';
 if(tasks.length){const labels=elem('div','',board);labels.className='assignment-labels';labels.setAttribute('aria-hidden','true');
 for(const name of ['Úkol','Termín','Odevzdáno','Úspěšnost'])elem('span',name,labels)}
 if(!tasks.length)elem('p','Třída zatím nemá žádný zadaný úkol.',summary);
 for(const t of tasks){
  const item=elem('article','',board);item.className='assignment-row';
  const identity=elem('div','',item);identity.className='assignment-identity';elem('h3',t.title,identity);
  const names=[...new Set(t.rows.flatMap(r=>r.gapCategories||[r.name]).filter(Boolean))];
  elem('p',names.join(' · '),identity);
  elem('small',[t.created?'Zadáno '+new Date(t.created).toLocaleDateString('cs-CZ'):'',partsOf(t.rows).length+' doplnění'].filter(Boolean).join(' · '),identity);
  const deadline=elem('div','',item);deadline.className='assignment-date';elem('small','Termín',deadline).className='mobile-caption';
  elem('span',t.due?new Date(t.due+'T12:00:00').toLocaleDateString('cs-CZ'):'Bez termínu',deadline);
  const passed=assigned.filter(r=>r.task===t.id),codes=new Set(passed.map(r=>r.code));
  const pending=pupils.filter(p=>!codes.has(p.code));
  const total=passed.reduce((sum,r)=>sum+r.total,0),score=passed.reduce((sum,r)=>sum+r.score,0);
  const completion=elem('div','',item);completion.className='completion';
  elem('small','Odevzdáno',completion).className='mobile-caption';
  const percentage=elem('div','',item);percentage.className='percentage';elem('small','Úspěšnost',percentage).className='mobile-caption';
  const value=elem('span',total?Math.round(100*score/total)+' %':'—',percentage);value.title=total?'Podíl správných doplnění':'Zatím bez výsledků';
  const d=elem('details','',completion);const toggle=elem('summary',codes.size+' z '+pupils.length,d);toggle.setAttribute('aria-label','Odevzdalo '+codes.size+' z '+pupils.length);
  const meter=elem('progress','',completion);meter.max=pupils.length||1;meter.value=codes.size;meter.setAttribute('aria-label','Odevzdané úkoly');
  elem('p',pending.length?'Čekáme na: '+pending.map(p=>p.name).join(', '):'Všichni odevzdali.',d);
  const others=rooms.filter(r=>r!==activeRoom);
  if(others.length){const cp=elem('details','',item);cp.className='copy-task';elem('summary','Zadat také jiné třídě',cp);
   const dest=dropdown(cp,'Třída',others.map(r=>[r,roomLabel(r)]),others[0]);btn('Připravit kopii',()=>composer(dest.value,t.rows,null,t.title),cp)}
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
