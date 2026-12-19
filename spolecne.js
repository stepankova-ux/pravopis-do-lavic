const bankKey='pravopis-banka-v1';
function readBank(){let base=localStorage.getItem(bankKey)||initialBank;if(!localStorage.getItem('pravopis-migrace-mezer')&&localStorage.getItem(bankKey)){base=base.split('\n').map(l=>l==='Lesníci označili zdravé strom{y}.'?'Lesníci označil{i|Shoda přísudku s podmětem} zdravé strom{y}.':l).join('\n');localStorage.setItem(bankKey,base);localStorage.setItem('pravopis-migrace-mezer','1')}const migrated=base.replace(/^bl\{ý\}štivý poklad$/gm,'bl{y}štivý poklad');return migrated.split('\n').includes(writingBank.split('\n')[0])?migrated:migrated+'\n'+writingBank}
function pieces(text){return text.split(/\{([^{}]+)\}/g)}
function blank(text){return text.replace(/\{[^{}]+\}/g,'____')}
function parseBank(source){
 const groups=new Map();
 let group;
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim(); if(!line)continue;
  if(line.startsWith('@')&&line.slice(1).trim()){
   const name=line.slice(1).trim(); if(!groups.has(name))groups.set(name,{name,items:[]});
   group=groups.get(name);continue;
  }
  const parts=pieces(line);
  if(!group||parts.length<3||parts.some((s,i)=>i%2===0&&/[{}]/.test(s)))throw Error('Zkontroluj kategorii a řešení ve složených závorkách: '+line);
  if(!group.items.some(x=>x.source===line))group.items.push(decodeItem(line,group.name));
 }
 const result=[...groups.values()].filter(g=>g.items.length);
 if(!result.length)throw Error('Chybí položky.');return result;
}
const caseCategory='Velká a malá písmena';
function caseOptions(answer){
 if(answer.toLowerCase()==='ch')return ['Ch','ch'];
 return [answer.toUpperCase(),answer.toLowerCase()];
}
function decodeItem(source,category){
 const markedText=source.replace(/\{([Cc])(\|[^{}]+)?\}h/g,(marked,letter,tag)=>{
  const kind=tag?tag.slice(1).trim():category;
  return kind===caseCategory?'{'+letter+'h'+(tag||'')+'}':marked;
 });
 const gapCategories=[];
 const text=markedText.replace(/\{([^{}]+)\}/g,(_,value)=>{
  const fields=value.split('|');
  if(fields.length>2||fields.some(x=>!x.trim()))throw Error('Zkontroluj zápis mezery: '+value);
  gapCategories.push(fields[1]?.trim()||category);return '{'+fields[0]+'}';
 });
 return {text,source,gapCategories,count:gapCategories.length};
}
function categoryNames(bank){
 return [...new Set([...bank.map(g=>g.name),...bank.flatMap(g=>g.items.flatMap(x=>x.gapCategories))])];
}
function sentenceKey(text){
 return text.replace(/[{}]/g,'').normalize('NFC').trim().replace(/\s+/g,' ').replace(/\.$/,'');
}
function mergeSentenceRows(rows){
 if(rows.length===1)return rows[0];
 // Offsets ignore whitespace so equivalent spacing does not shift marked letters.
 const canonical=rows[0].text.replace(/[{}]/g,'').normalize('NFC').trim().replace(/\s+/g,' ');
 const offsets=[];
 for(let i=0;i<canonical.length;i++)if(!/\s/.test(canonical[i]))offsets.push(i);
 const gaps=[];
 for(const row of rows){
  let offset=0,gap=0;
  for(const [i,piece] of pieces(row.text.normalize('NFC')).entries()){
   const end=offset+piece.replace(/\s/g,'').length;
   if(i%2){
    const category=row.gapCategories[gap++];
    // One position contributes at most one answer, including overlapping annotations.
    if(end>offset&&!gaps.some(g=>g.start<end&&offset<g.end))gaps.push({start:offset,end,category});
   }
   offset=end;
  }
 }
 if(!gaps.length)return rows[0];
 gaps.sort((a,b)=>a.start-b.start);
 let text='',cursor=0;
 for(const g of gaps){
  const start=offsets[g.start],end=offsets[g.end-1]+1;
  if(start===undefined||!Number.isFinite(end))return rows[0];
  text+=canonical.slice(cursor,start)+'{'+canonical.slice(start,end)+'}';cursor=end;
 }
 const gapCategories=gaps.map(g=>g.category);
 return {text:text+canonical.slice(cursor),gapCategories,count:gaps.length,name:[...new Set(gapCategories)].join(', ')};
}

function projectedItems(bank,names){
 const selected=new Set(names),out=[];
 for(const group of bank)for(const item of group.items){
  let index=0;const gapCategories=[];
  const text=item.text.replace(/\{([^{}]+)\}/g,(marked,answer)=>{
   const category=item.gapCategories[index++];
   if(!selected.has(category))return answer;
   gapCategories.push(category);return marked;
  });
  if(gapCategories.length)out.push({text,gapCategories,count:gapCategories.length,name:[...new Set(gapCategories)].join(', ')});
 }
 const bySentence=new Map();
 for(const row of out){
  const key=sentenceKey(row.text);
  if(!bySentence.has(key))bySentence.set(key,[]);
  bySentence.get(key).push(row);
 }
 return [...bySentence.values()].map(mergeSentenceRows);
}
function pickQuotas(rows,targets){
 const singles=new Map([...targets.keys()].map(k=>[k,[]])),mixed=[];
 for(const row of rows){
  const kinds=new Set(row.gapCategories);
  if(kinds.size===1)singles.get(row.gapCategories[0]).push(row);else mixed.push(row);
 }
 const failed=new Set(),chosen=[];
 function solve(index){
  const key=index+':'+[...targets.values()].join(',');
  if(failed.has(key))return null;
  if(index===mixed.length){
   const result=chosen.slice();
   for(const [name,n] of targets){if(!n)continue;try{result.push(...pick(singles.get(name),n))}catch{return null}}
   return result;
  }
  const row=mixed[index];
  function take(){
   for(const k of row.gapCategories)targets.set(k,targets.get(k)-1);
   chosen.push(row);
   const result=[...targets.values()].every(n=>n>=0)?solve(index+1):null;
   chosen.pop();for(const k of row.gapCategories)targets.set(k,targets.get(k)+1);
   return result;
  }
  const result=Math.random()<0.5?(take()||solve(index+1)):(solve(index+1)||take());
  if(!result)failed.add(key);return result;
 }
 const result=solve(0);if(!result)throw Error('Z celých spojení nelze sestavit přesné počty vybraných jevů. Uprav počty doplnění.');
 return result;
}

function capacityOf(items){return items.reduce((sum,item)=>sum+item.count,0)}
function pick(items,n){
 if(!Number.isInteger(n)||n<1||n>capacityOf(items))throw Error('Zadaný počet doplnění není dostupný.');
 const pool=items.slice();
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 const paths=new Map([[0,null]]);
 for(const item of pool){for(const k of [...paths.keys()]){const next=k+item.count;if(next<=n&&!paths.has(next))paths.set(next,{item,k})}if(paths.has(n))break}
 if(!paths.has(n))throw Error('Přesný počet z celých spojení nelze sestavit. Změň počet nebo výběr.');
 const result=[];while(n){const step=paths.get(n);result.push(step.item);n=step.k}return result;
}
function editBankItem(category, original, replacement){
 const groups=parseBank(readBank());
 const items=groups.find(g=>g.name===category)?.items;
 const item=items?.find(x=>x.source===original);
 if(!item)throw Error('Položka se mezitím změnila. Otevři editor znovu.');
 const text=replacement.trim();
 if(!text||/[\r\n]/.test(text)||text.startsWith('@')||text.includes('___'))throw Error('Zadej jedno spojení a doplnění označ závorkami, například bl{y}štivý poklad.');
 parseBank('@Kontrola\n'+text);
 if(items.some(x=>x!==item&&x.source===text))throw Error('Stejné spojení už v této kategorii je.');
 item.source=text;
 const source=groups.map(g=>['@'+g.name,...g.items.map(x=>x.source)].join('\n')).join('\n');
 localStorage.setItem(bankKey,source);
}
function editorUI(host,afterSave){
 const editor=document.createElement('details');host.append(editor);
 editor.innerHTML='<summary>Upravit slovní spojení</summary><p><label>Pravopisná kategorie <select style="max-width:100%"></select></label></p><p><label>Hledat ve spojeních <input type="search" placeholder="např. poklad"></label></p><p class="count" aria-live="polite"></p><div class="hits"></div><div class="paging"><button type="button">Předchozí</button> <button type="button">Další</button></div><div class="edit" hidden><label>Znění položky <textarea rows="2" style="width:100%"></textarea></label><p>Doplňované místo vyznač závorkami, například bl{y}štivý poklad.</p><div class="gap-types"></div><button type="button">Uložit změnu</button></div><p role="status"></p>';
 const get=s=>editor.querySelector(s),category=get('select'),search=get('input'),hits=get('.hits'),form=get('.edit'),line=get('textarea'),status=get('[role=status]');
 const [prev,next]=get('.paging').querySelectorAll('button');
 const fold=s=>s.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,'');
 const groups=parseBank(readBank());
 category.add(new Option('Všechny kategorie',''));
 const names=categoryNames(groups);for(const name of names)category.add(new Option(name,name));
 const entries=groups.flatMap(g=>g.items.map(item=>({category:g.name,...item})));
 let page=0,selected=null;
 const types=get('.gap-types');
 function gapSelectors(previous){
  types.replaceChildren();
  pieces(line.value).forEach((answer,i)=>{
   if(i%2===0)return;
   const label=document.createElement('label');label.style.display='block';label.append(((i+1)/2)+'. mezera ('+answer+') ');
   const select=document.createElement('select');select.style.maxWidth='100%';
   for(const name of names)select.add(new Option(name,name));
   select.value=previous[(i-1)/2]||selected.category;label.append(select);types.append(label);
  });
 }
 line.oninput=()=>gapSelectors([...types.querySelectorAll('select')].map(el=>el.value));
 const size=10;
 function render(){
  const query=fold(search.value.trim());
  const filtered=entries.filter(item=>(!category.value||item.gapCategories.includes(category.value))&&fold(item.text.replace(/[{}]/g,'')).includes(query));
  const start=page*size;
  hits.replaceChildren();form.hidden=true;selected=null;status.textContent='';
  get('.count').textContent=filtered.length?'Zobrazeno '+(start+1)+'–'+Math.min(start+size,filtered.length)+' z '+filtered.length:'Žádné odpovídající spojení.';
  for(const item of filtered.slice(start,start+size)){
   const row=document.createElement('button');row.type='button';row.style.cssText='display:block;width:100%;text-align:left;margin:3px 0;padding:5px 8px;white-space:normal';
   row.textContent=item.text.replace(/[{}]/g,'');row.title=item.category;hits.append(row);
   row.onclick=()=>{selected=item;line.value=item.text;form.hidden=false;gapSelectors(item.gapCategories);status.textContent=item.category;line.focus()};
  }
  prev.disabled=page===0;next.disabled=start+size>=filtered.length;get('.paging').hidden=filtered.length<=size;
 }
 category.onchange=search.oninput=()=>{page=0;render()};
 prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};
 form.querySelector('button').onclick=()=>{try{
  const labels=[...types.querySelectorAll('select')];let index=0;
  const source=line.value.trim().replace(/\{([^{}]+)\}/g,(marked,answer)=>{
   const name=labels[index++].value;return name===selected.category?marked:'{'+answer+'|'+name+'}';
  });
  editBankItem(selected.category,selected.source,source);Object.assign(selected,decodeItem(source,selected.category));
  page=0;render();afterSave();status.textContent='Změna uložena.';
 }catch(e){status.textContent=e.message}};
 render();
}

function importUI(host,afterSave=()=>location.reload()){
 editorUI(host,afterSave);
 const details=document.createElement('details');host.append(details);
 details.innerHTML='<summary>Import a export úloh</summary><p>Vlož spojení oddělená čárkou nebo řádky. Každé ___ nahraď řešením ve složených závorkách, například ml{í}t. Soubor TXT může obsahovat více kategorií označených @.</p><label>Kategorie <input class="category" value="Vlastní spojení"></label><p><input type="file" accept=".txt"></p><textarea rows="5" aria-label="Text importu"></textarea><p><button class="prepare">Připravit náhled</button> <button class="save" disabled>Přidat do databáze</button> <button class="export">Export databáze TXT</button></p><pre style="white-space:pre-wrap"></pre>';
 const get=s=>details.querySelector(s), area=get('textarea'),preview=get('pre'),save=get('.save');let pending='';
 function reset(){pending='';save.disabled=true;preview.textContent=''}
 details.addEventListener('input',reset);
 get('[type=file]').onchange=async e=>{if(e.target.files[0])area.value=await e.target.files[0].text();reset()};
 get('.prepare').onclick=()=>{reset();try{
 let raw=area.value.trim();if(!raw.startsWith('@'))raw='@'+get('.category').value.trim()+'\n'+raw.split(/,\s*|\n/).join('\n');
 if(raw.includes('___')){
 const known=new Map(parseBank(readBank()).flatMap(g=>g.items.map(x=>[blank(x.text).replace(/_+/g,'___'),x.source])));
 raw=raw.split('\n').map(l=>known.get(l.trim().replace(/_+/g,'___'))||l).join('\n');area.value=raw;
 if(raw.includes('___'))throw Error('U nových spojení doplň řešení místo ___, například {í}, a znovu otevři náhled.');
 }
 const groups=parseBank(raw);preview.textContent=groups.map(g=>g.name+' · '+capacityOf(g.items)+' doplnění\n'+g.items.map(x=>x.text.replace(/[{}]/g,'')).join('\n')).join('\n\n');pending=raw;save.disabled=false
 }catch(e){preview.textContent=e.message}};
 save.onclick=()=>{localStorage.setItem(bankKey,readBank()+'\n'+pending);location.reload()};
 get('.export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([readBank()],{type:'text/plain;charset=utf-8'}));a.download='Pravopis-banka.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
}
