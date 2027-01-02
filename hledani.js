'use strict';

globalThis.hledani=(()=>{
 const kind='find-errors',size=4,maxLength=3500,maxArticles=20;
 const levels=[['','Bez obtížnosti'],['easy','Lehké'],['medium','Střední'],['hard','Těžké']];
 const articlesOf=data=>Array.isArray(data.articles)?data.articles:[data];
 const instruction='Najdi čtyři slova s pravopisnou chybou.';
 function tokens(text){
  return Array.from(text.matchAll(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu),match=>({word:match[0],at:match.index}));
 }
 function validate(title,text,faults,protectedWords=[],difficulty=''){
  const name=typeof title==='string'?title.trim():'',article=typeof text==='string'?text.trim().normalize('NFC'):'';
  if(!name||name.length>150)throw Error('Zadej název do 150 znaků.');
  if(!article||article.length>maxLength)throw Error('Vlož článek o délce nejvýše '+maxLength+' znaků.');
  const words=tokens(article);
  if(!Array.isArray(faults)||faults.length!==size||new Set(faults.map(item=>item?.index)).size!==size)
   throw Error('Označ přesně čtyři chybná slova.');
  const key=faults.map(item=>{
   const index=item?.index,correction=typeof item?.correction==='string'?item.correction.trim().normalize('NFC'):'';
   if(!Number.isInteger(index)||!words[index])throw Error('Vyber slovo z článku.');
   if(!correction||correction.length>100||/[\r\n]/.test(correction)||correction===words[index].word)
    throw Error('Doplň správný tvar pro slovo „'+words[index].word+'“.');
   return {index,correction};
  }).sort((a,b)=>a.index-b.index);
  if(!Array.isArray(protectedWords)||new Set(protectedWords).size!==protectedWords.length||
     !protectedWords.every(index=>Number.isInteger(index)&&words[index]&&!key.some(item=>item.index===index)))
   throw Error('Slovo může být označené buď jako chyba, nebo jako potvrzené správné slovo.');
  if(!levels.some(([value])=>value===difficulty))throw Error('Vyber platnou obtížnost.');
  return {title:name,text:article,faults:key,protectedWords:protectedWords.slice().sort((a,b)=>a-b),difficulty};
 }
 function validateArticle(data){return validate(data?.title,data?.text,data?.faults,data?.protectedWords,data?.difficulty)}
 function validSelection(text,selected,protectedWords=[]){
  if(!Array.isArray(selected)||selected.length!==size||new Set(selected).size!==size)return false;
  const length=tokens(text).length;
  return selected.every(index=>Number.isInteger(index)&&index>=0&&index<length&&!protectedWords.includes(index));
 }
 function grade(text,faults,selected){
  const words=tokens(text),chosen=new Set(selected),key=new Set(faults.map(fault=>fault.index));
  const targets=faults.map(({index,correction})=>({index,word:words[index].word,correction,found:chosen.has(index)}));
  const extra=selected.filter(index=>!key.has(index)).map(index=>({index,word:words[index].word}));
  return {targets,extra,score:targets.filter(item=>item.found).length};
 }
 function el(host,tag,text=''){
  const node=document.createElement(tag);node.textContent=text;host.append(node);return node;
 }
 function status(host){
  const note=el(host,'p');note.setAttribute('role','status');return note;
 }
 function button(host,label,run,message){
  const control=el(host,'button',label);control.type='button';
  control.onclick=async()=>{
   if(message)message.textContent='';
   control.disabled=true;
   try{await run()}catch(error){if(message)message.textContent=error.message;else throw error}
   finally{control.disabled=false}
  };
  return control;
 }
 function article(host,text,wordElement){
  const block=el(host,'p');block.className='hunt-text';
  let end=0;
  tokens(text).forEach(({word,at},index)=>{
   block.append(text.slice(end,at));
   wordElement(block,word,index);
   end=at+word.length;
  });
  block.append(text.slice(end));return block;
 }
 function selector(host,text,selected,change,protectedWords=new Set(),teacherMode){
  const controls=[];
  const block=article(host,text,(line,word,index)=>{
   if(!teacherMode&&protectedWords.has(index)){el(line,'span',word).className='hunt-protected';return}
   const control=el(line,'button',word);control.type='button';control.className='hunt-word';
   function refresh(){
    const marked=protectedWords.has(index);
    control.classList.toggle('hunt-protected',marked);
    control.setAttribute('aria-pressed',String(selected.has(index)||marked));
    if(teacherMode)control.setAttribute('aria-label',word+(marked?', potvrzené správné slovo':selected.has(index)?', označená chyba':''));
   }
   refresh();
   control.onclick=()=>{
    if(teacherMode?.()==='protected'){
     if(protectedWords.has(index))protectedWords.delete(index);
     else{selected.delete(index);protectedWords.add(index)}
    }else if(selected.has(index))selected.delete(index);
    else if(selected.size<size){protectedWords.delete(index);selected.add(index)}
    refresh();
    change();
   };
   controls.push(control);
  });
  return {block,controls};
 }
 function input(host,label,tag,value){
  const caption=el(host,'label',label+' '),control=el(caption,tag);
  control.value=value;return control;
 }
 function difficultySelect(host,label,selected=''){
  const control=input(host,label,'select','');
  for(const [key,text] of levels)el(control,'option',text).value=key;
  control.value=selected;
  return control;
 }
 function editor(host,preset){
  const name=input(host,'Název','input',preset?.title||'Najdi chyby v textu');name.maxLength=150;
  const difficulty=difficultySelect(host,'Obtížnost',preset?.difficulty);
  const source=input(host,'Článek se čtyřmi chybami','textarea',preset?.text||'');
  source.rows=6;source.maxLength=maxLength;
  const note=status(host),content=el(host,'div');
  const selected=new Set(preset?.faults.map(item=>item.index)),repairs=new Map(preset?.faults.map(item=>[item.index,item.correction]));
  const protectedWords=new Set(preset?.protectedWords);
  let text='';
  const cleared=()=>{text='';selected.clear();repairs.clear();protectedWords.clear();content.replaceChildren();note.textContent='Připrav upravený text a znovu označ slova.'};
  source.oninput=cleared;
  function prepare(){
   const next=source.value.trim().normalize('NFC'),words=tokens(next);
   if(words.length<size)throw Error('Vlož článek s alespoň čtyřmi slovy.');
   if(next.length>maxLength)throw Error('Zkrať článek na nejvýše '+maxLength+' znaků.');
   text=next;content.replaceChildren();
   const label=el(content,'label','Označuji ');
   const mode=el(label,'select');
   el(mode,'option','Chybná slova').value='fault';
   el(mode,'option','Potvrzená správná slova').value='protected';
   el(content,'p','Označ čtyři chyby. Správná slova, která mají žáci při hledání přeskočit, můžeš podtrhnout.');
   const counter=status(content);
   selector(content,text,selected,update,protectedWords,()=>mode.value);
   const fields=el(content,'div');fields.className='hunt-corrections';
   function update(){
    counter.textContent='Chyby '+selected.size+' ze '+size+' · potvrzená správná slova '+protectedWords.size;
    fields.replaceChildren();
    for(const index of [...selected].sort((a,b)=>a-b)){
     const control=input(fields,'Správný tvar slova „'+words[index].word+'“','input',repairs.get(index)||'');
     control.maxLength=100;control.oninput=()=>repairs.set(index,control.value);
    }
   }
   update();
  }
  const prepareButton=button(host,'Připravit text',prepare,note);
  host.insertBefore(prepareButton,content);
  if(preset)prepare();
  return {get(){
   if(!text)throw Error('Nejdřív klikni na Připravit text.');
   return validate(name.value,text,[...selected].map(index=>({index,correction:repairs.get(index)})),[...protectedWords],difficulty.value);
  }};
 }
 function result(host,data){
  if(Array.isArray(data.articles)){
   if(data.articles.length===1){result(host,data.articles[0]);return}
   el(host,'p','Celkem nalezeno '+data.score+' z '+data.total+' chyb.').className='hunt-score';
   for(const entry of data.articles){el(host,'h4',entry.title);result(host,entry)}
   return;
  }
  const {targets,extra,score}=grade(data.text,data.faults,data.selected);
  el(host,'p','Nalezené chyby: '+score+' ze '+size+'.').className='hunt-score';
  const byIndex=new Map(targets.map(item=>[item.index,item])),misidentified=new Set(extra.map(item=>item.index));
  article(host,data.text,(line,word,index)=>{
   const target=byIndex.get(index);
   if(!target&&!misidentified.has(index)){
    if(data.protectedWords?.includes(index))el(line,'span',word).className='hunt-protected';
    else line.append(word);
    return;
   }
   el(line,'mark',word).className=target?(target.found?'hunt-found':'hunt-missed'):'hunt-extra';
  });
  const list=el(host,'ul');
  for(const entry of targets)el(list,'li',(entry.found?'Nalezeno: ':'Přehlédnuto: ')+entry.word+' → '+entry.correction);
  if(extra.length)el(host,'p','Označeno omylem: '+extra.map(item=>item.word).join(', ')+'.');
 }
 function solve(host,text,submit,done,{protectedWords=[],selection=[],label='Odevzdat výběr',back}={}){
  el(host,'p',instruction);
  el(host,'p','Výběr můžeš do odevzdání změnit opětovným kliknutím na slovo.');
  if(protectedWords.length)el(host,'p','Podtržená slova jsou napsaná správně.');
  const counter=status(host),selected=new Set(selection);
  const {controls}=selector(host,text,selected,update,new Set(protectedWords));
  const note=status(host);
  const actions=el(host,'div');actions.className='hunt-actions';
  const previous=back?button(actions,'Předchozí text',()=>back([...selected]),note):null;
  const send=el(actions,'button',label);send.type='button';
  let saving=false;
  function update(){
   counter.textContent='Označeno '+selected.size+' ze '+size+'.';
   send.disabled=saving||selected.size!==size;
   if(previous)previous.disabled=saving;
   for(const control of controls)control.disabled=saving;
  }
  send.onclick=async()=>{
   saving=true;note.textContent='';update();
   try{const response=await submit([...selected]);if(host.isConnected)done(response)}
   catch(error){note.textContent=error.message}
   finally{saving=false;update()}
  };
  update();
 }
 function solveSet(host,articles,submit,done){
  const saved=articles.map(()=>[]);
  function show(index){
   host.replaceChildren();
   const entry=articles[index],last=index===articles.length-1,heading=el(host,'h3',
    articles.length>1?'Text '+(index+1)+' z '+articles.length+' · '+entry.title:entry.title);
   heading.tabIndex=-1;heading.focus();
   solve(host,entry.text,async selected=>{
    saved[index]=selected;
    return last?submit(saved):null;
   },response=>last?done(response):show(index+1),{
    protectedWords:entry.protectedWords,selection:saved[index],
    label:last?'Odevzdat úkol':'Další text',
    back:index>0?selected=>{saved[index]=selected;show(index-1)}:null,
   });
  }
  show(0);
 }
 function print(data,key=false){
  document.querySelector('.hunt-print-sheet')?.remove();
  const sheet=el(document.body,'article');sheet.className='hunt-print-sheet';
  el(sheet,'h1',data.title+(key?' · Klíč':''));
  if(key){
   const words=tokens(data.text),corrections=new Map(data.faults.map(item=>[item.index,item.correction]));
   article(sheet,data.text,(host,word,index)=>{
    if(corrections.has(index))el(host,'strong',corrections.get(index));
    else if(data.protectedWords?.includes(index))el(host,'span',word).className='hunt-protected';
    else host.append(word);
   });
   const list=el(sheet,'ol');
   for(const item of data.faults)el(list,'li',words[item.index].word+' → '+item.correction);
  }else{
   el(sheet,'p','Jméno ____________________     Třída ______     Datum __________');
   el(sheet,'p','Zakroužkuj čtyři slova s pravopisnou chybou.');
   if(data.protectedWords?.length)el(sheet,'p','Podtržená slova jsou napsaná správně.');
   article(sheet,data.text,(host,word,index)=>{
    if(data.protectedWords?.includes(index))el(host,'span',word).className='hunt-protected';
    else host.append(word);
   });
  }
  document.body.classList.add('printing-hunt');
  const cleanup=()=>{
   sheet.remove();if(!document.querySelector('.hunt-print-sheet'))document.body.classList.remove('printing-hunt');
  };
  window.addEventListener('afterprint',cleanup,{once:true});
  try{window.print()}catch(error){window.removeEventListener('afterprint',cleanup);cleanup();throw error}
 }
 function printControls(host,read){
  const note=status(host);
  button(host,'Vytisknout zadání',()=>print(read()),note);
  button(host,'Vytisknout klíč',()=>print(read(),true),note);
 }
 function exportText(read){
  const data=validateArticle(read());
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'pravopis-text-v1',article:data},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='Text-pro-hledani-chyb.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function libraryUI(host,readItems,save,{offline=false}={}){
  const filter=difficultySelect(host,'Filtrovat podle obtížnosti');
  filter.options[0].textContent='Všechny obtížnosti';
  const list=el(host,'div'),form=el(host,'div'),notice=status(host);
  list.className='hunt-library-list';
  button(host,'Nový text',()=>open(),notice);
  const file=input(host,'Načíst text z generátoru','input','');file.type='file';file.accept='.json,application/json';
  file.onchange=async()=>{
   if(!file.files[0])return;
   try{
    const data=JSON.parse(await file.files[0].text());
    if(data?.format!=='pravopis-text-v1')throw Error('Vyber soubor s textem z generátoru.');
    open(validateArticle(data.article));
   }catch(error){notice.textContent=error instanceof SyntaxError?'Soubor neobsahuje platný text.':error.message}
   finally{file.value=''}
  };
  host.append(list,form,notice);
  function render(){
   list.replaceChildren();
   const items=readItems().filter(entry=>!filter.value||entry.difficulty===filter.value);
   if(!items.length)el(list,'p','V tomto výběru zatím nejsou žádné texty.');
   for(const entry of items){
    const level=levels.find(([key])=>key===(entry.difficulty||''))?.[1];
    button(list,entry.title+' · '+level,()=>open(entry),notice);
   }
  }
  function open(entry){
   form.replaceChildren();notice.textContent='';
   el(form,'h3',entry?.id?'Upravit uložený text':'Připravit text');
   const panel=el(form,'div');panel.className='hunt-editor';
   const draft=editor(panel,entry);
   const actions=el(form,'div');actions.className='hunt-actions';
   const id=entry?.id||globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2);
   button(actions,'Uložit do knihovny',async()=>{
    await save({...draft.get(),id});
    render();notice.textContent='Text uložený do knihovny.';
   },notice);
   if(offline)button(actions,'Stáhnout text pro školní web',()=>exportText(draft.get),notice);
   printControls(actions,draft.get);
  }
  filter.onchange=render;
  render();
  if(offline)open();
 }
 return {kind,size,maxArticles,levels,articlesOf,tokens,validateArticle,validSelection,grade,editor,difficultySelect,result,solveSet,printControls,libraryUI};
})();
