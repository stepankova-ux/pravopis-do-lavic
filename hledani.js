'use strict';

globalThis.hledani=(()=>{
 const kind='find-errors',size=4,maxLength=3500;
 const instruction='Najdi čtyři slova s pravopisnou chybou.';
 function tokens(text){
  return Array.from(text.matchAll(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu),match=>({word:match[0],at:match.index}));
 }
 function validate(title,text,faults){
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
  return {title:name,text:article,faults:key};
 }
 function validSelection(text,selected){
  if(!Array.isArray(selected)||selected.length!==size||new Set(selected).size!==size)return false;
  const length=tokens(text).length;
  return selected.every(index=>Number.isInteger(index)&&index>=0&&index<length);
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
 function selector(host,text,selected,change){
  const controls=[];
  const block=article(host,text,(line,word,index)=>{
   const control=el(line,'button',word);control.type='button';control.className='hunt-word';
   control.setAttribute('aria-pressed',String(selected.has(index)));
   control.onclick=()=>{
    if(selected.has(index))selected.delete(index);
    else if(selected.size<size)selected.add(index);
    control.setAttribute('aria-pressed',String(selected.has(index)));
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
 function editor(host,preset){
  const name=input(host,'Název','input',preset?.title||'Najdi chyby v textu');name.maxLength=150;
  const source=input(host,'Článek se čtyřmi chybami','textarea',preset?.text||'');
  source.rows=6;source.maxLength=maxLength;
  const note=status(host),content=el(host,'div');
  const selected=new Set(preset?.faults.map(item=>item.index)),repairs=new Map(preset?.faults.map(item=>[item.index,item.correction]));
  let text='';
  const cleared=()=>{text='';selected.clear();repairs.clear();content.replaceChildren();note.textContent='Připrav upravený text a znovu označ chyby.'};
  source.oninput=cleared;
  function prepare(){
   const next=source.value.trim().normalize('NFC'),words=tokens(next);
   if(words.length<size)throw Error('Vlož článek s alespoň čtyřmi slovy.');
   if(next.length>maxLength)throw Error('Zkrať článek na nejvýše '+maxLength+' znaků.');
   text=next;content.replaceChildren();
   el(content,'p','Označ čtyři chybná slova a doplň jejich správné tvary.');
   const counter=status(content);
   selector(content,text,selected,update);
   const fields=el(content,'div');fields.className='hunt-corrections';
   function update(){
    counter.textContent='Označeno '+selected.size+' ze '+size+'.';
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
   return validate(name.value,text,[...selected].map(index=>({index,correction:repairs.get(index)})));
  }};
 }
 function result(host,data){
  const {targets,extra,score}=grade(data.text,data.faults,data.selected);
  el(host,'p','Nalezené chyby: '+score+' ze '+size+'.').className='hunt-score';
  const byIndex=new Map(targets.map(item=>[item.index,item])),misidentified=new Set(extra.map(item=>item.index));
  article(host,data.text,(line,word,index)=>{
   const target=byIndex.get(index);
   if(!target&&!misidentified.has(index)){line.append(word);return}
   el(line,'mark',word).className=target?(target.found?'hunt-found':'hunt-missed'):'hunt-extra';
  });
  const list=el(host,'ul');
  for(const entry of targets)el(list,'li',(entry.found?'Nalezeno: ':'Přehlédnuto: ')+entry.word+' → '+entry.correction);
  if(extra.length)el(host,'p','Označeno omylem: '+extra.map(item=>item.word).join(', ')+'.');
 }
 function solve(host,text,submit,done){
  el(host,'p',instruction);
  el(host,'p','Výběr můžeš do odevzdání změnit opětovným kliknutím na slovo.');
  const counter=status(host),selected=new Set();
  const {controls}=selector(host,text,selected,update);
  const note=status(host);
  const send=el(host,'button','Odevzdat výběr');send.type='button';
  let saving=false;
  function update(){
   counter.textContent='Označeno '+selected.size+' ze '+size+'.';
   send.disabled=saving||selected.size!==size;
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
 function print(data,key=false){
  document.querySelector('.hunt-print-sheet')?.remove();
  const sheet=el(document.body,'article');sheet.className='hunt-print-sheet';
  el(sheet,'h1',data.title+(key?' · Klíč':''));
  if(key){
   const words=tokens(data.text),corrections=new Map(data.faults.map(item=>[item.index,item.correction]));
   article(sheet,data.text,(host,word,index)=>{
    if(corrections.has(index))el(host,'strong',corrections.get(index));else host.append(word);
   });
   const list=el(sheet,'ol');
   for(const item of data.faults)el(list,'li',words[item.index].word+' → '+item.correction);
  }else{
   el(sheet,'p','Jméno ____________________     Třída ______     Datum __________');
   el(sheet,'p','Zakroužkuj čtyři slova s pravopisnou chybou.');
   el(sheet,'p',data.text).className='hunt-text';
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
 return {kind,size,tokens,validate,validSelection,grade,editor,result,solve,printControls};
})();
