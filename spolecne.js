const bankKey='pravopis-banka-v1';
let schoolBankSource=null,schoolCategoryOrder=null;
function readBank(){return schoolBankSource??readLocalBank()}
function readLocalBank(){
 const saved=localStorage.getItem(bankKey);
 let base=saved;
 if(!base){
  const defaults=new Map(parseBank(initialBank).map(group=>[group.name,group]));
  for(const group of parseBank(approvedBank))defaults.set(group.name,group);
  base=serializeBank([...defaults.values()]);
 }
 if(saved&&!localStorage.getItem('pravopis-migrace-mezer')){
  base=base.split('\n').map(line=>line==='Lesníci označili zdravé strom{y}.'?'Lesníci označil{i|Shoda přísudku s podmětem} zdravé strom{y}.':line).join('\n');
  localStorage.setItem(bankKey,base);
  localStorage.setItem('pravopis-migrace-mezer','1');
 }
 const migrated=base.replace(/^bl\{ý\}štivý poklad$/gm,'bl{y}štivý poklad');
 return migrated.split('\n').includes(writingBank.split('\n')[0])?migrated:migrated+'\n'+writingBank;
}
function pieces(text){return text.split(/\{([^{}]+)\}/g)}
function blank(text){return text.replace(/\{[^{}]+\}/g,'____')}
function categoryKey(name){
 if(name==='Vyjmenovaná a příbuzná slova po F')return 'I/í a y/ý po F';
 return name.replace(/^I\/í a y\/ý po ([BLMPSVZ])$/,'Vyjmenovaná a příbuzná slova po $1');
}
function parseBank(source){
 const groups=new Map();
 let group;
 for(const raw of source.split(/\r?\n/)){
  const line=raw.trim().replace(/\{([^{}|]+)\|([^{}|]+)\}/g,(marked,answer,category)=>{
   const name=category.trim(),key=categoryKey(name);
   return name===key?marked:'{'+answer+'|'+key+'}';
  });
  if(!line)continue;
  if(line.startsWith('@')&&line.slice(1).trim()){
   const name=categoryKey(line.slice(1).trim());if(!groups.has(name))groups.set(name,{name,items:[]});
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
function isCaseCategory(category){
 return category===caseCategory||category===caseCategory+' s nápovědou';
}
function caseOptions(answer){
 if(answer.toLowerCase()==='ch')return ['Ch','ch'];
 return [answer.toUpperCase(),answer.toLowerCase()];
}
function decodeItem(source,category){
 const markedText=source.replace(/\{([Cc])(\|[^{}]+)?\}h/g,(marked,letter,tag)=>{
  const kind=tag?tag.slice(1).trim():category;
  return isCaseCategory(kind)?'{'+letter+'h'+(tag||'')+'}':marked;
 });
 const gapCategories=[];
 const text=markedText.replace(/\{([^{}]+)\}/g,(_,value)=>{
  const fields=value.split('|');
  if(fields.length>2||fields.some(x=>!x.trim()))throw Error('Zkontroluj zápis mezery: '+value);
  gapCategories.push(fields[1]?.trim()||category);return '{'+fields[0]+'}';
 });
 return {text,source,gapCategories,count:gapCategories.length};
}
const endingCategories=['Koncovky podstatných jmen: i/y/í/ý','Koncovky přídavných jmen: i/y/í/ý'];
const categoryOrderKey='pravopis-poradi-jevu-v1';
const categoryLabelsKey='pravopis-nazvy-jevu-v1';
const defaultCategoryOrder=[
 'I / Y – slovní spojení',
 ...['B','F','L','M','P','S','V','Z'].map(letter=>letter==='F'?'I/í a y/ý po F':'Vyjmenovaná a příbuzná slova po '+letter),
 ...endingCategories,
 'Shoda přísudku s podmětem','Mě / mně','Bě/bje, vě/vje, pě, mě/mně',
 'S/Z na začátku slov','Ú/U/Ů',caseCategory,caseCategory+' s nápovědou',
 'Tvary slov – výběr','Celá slova a spojení – psaní',
];
function categoryNames(bank){
 const available=new Set([...bank.map(g=>g.name),...bank.flatMap(g=>g.items.flatMap(x=>x.gapCategories))]);
 return [...new Set([...(schoolCategoryOrder??readLocalCategoryOrder()),...defaultCategoryOrder,...available])].filter(name=>available.has(name));
}
function readLocalCategoryOrder(){
 try{
  const saved=JSON.parse(localStorage.getItem(categoryOrderKey));
  if(Array.isArray(saved))return saved.filter(name=>typeof name==='string'&&name.trim());
 }catch{}
 return [];
}
function defaultCategoryLabel(name){
 return name.replace(/^Vyjmenovaná a příbuzná slova po ([BLMPSVZ])$/,'I/í a y/ý po $1');
}
let schoolCategoryLabels=null;
function readLocalCategoryLabels(){
 try{return new Map(JSON.parse(localStorage.getItem(categoryLabelsKey)||'[]'))}
 catch{return new Map()}
}
function readCategoryLabels(){return schoolCategoryLabels??readLocalCategoryLabels()}
function categoryLabel(name){
 const key=categoryKey(name);
 return readCategoryLabels().get(key)||defaultCategoryLabel(key);
}
function serializeBank(groups){
 return groups.filter(group=>group.items.length).map(group=>['@'+group.name,...group.items.map(item=>item.source)].join('\n')).join('\n');
}
function newBankItems(existing,incoming){
 const known=new Map(existing.map(group=>[group.name,new Set(group.items.map(item=>item.source))]));
 return incoming.map(group=>({
  name:group.name,
  items:group.items.filter(item=>!known.get(group.name)?.has(item.source)),
 })).filter(group=>group.items.length);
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
function canCombineEndings(names){
 return names.length===endingCategories.length&&endingCategories.every(name=>names.includes(name));
}
function exercisePool(bank,names,onlyCombined){
 const rows=projectedItems(bank,names);
 return onlyCombined?rows.filter(row=>row.count===2&&endingCategories.every(name=>row.gapCategories.includes(name))):rows;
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
function replaceBankItem(groups,category,original,replacement){
 const items=groups.find(g=>g.name===category)?.items;
 const item=items?.find(x=>x.source===original);
 if(!item)throw Error('Položka se mezitím změnila. Otevři editor znovu.');
 const text=replacement.trim();
 if(!text||/[\r\n]/.test(text)||text.startsWith('@')||text.includes('___'))throw Error('Zadej jedno spojení a doplnění označ závorkami, například bl{y}štivý poklad.');
 const parsed=parseBank('@Kontrola\n'+text)[0].items[0];
 if(items.some(x=>x!==item&&x.source===text))throw Error('Stejné spojení už v této kategorii je.');
 item.source=parsed.source;
 return groups;
}
globalThis.pravopisBank={parseBank,serializeBank,newBankItems,replaceBankItem};
function editorUI(host,afterSave,saveEdit){
 const editor=document.createElement('details');host.append(editor);
 editor.innerHTML='<summary>Upravit slovní spojení</summary><p><label>Pravopisná kategorie <select style="max-width:100%"></select></label></p><p><label>Hledat ve spojeních <input type="search" placeholder="např. poklad"></label></p><p class="count" aria-live="polite"></p><div class="hits"></div><div class="paging"><button type="button">Předchozí</button> <button type="button">Další</button></div><div class="edit" hidden><label>Znění položky <textarea rows="2" style="width:100%"></textarea></label><p>Doplňované místo vyznač závorkami, například bl{y}štivý poklad.</p><div class="gap-types"></div><button type="button">Uložit změnu</button></div><p role="status"></p>';
 const get=s=>editor.querySelector(s),category=get('select'),search=get('input'),hits=get('.hits'),form=get('.edit'),line=get('textarea'),status=get('[role=status]');
 const [prev,next]=get('.paging').querySelectorAll('button');
 const fold=s=>s.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,'');
 const groups=parseBank(readBank());
 category.add(new Option('Všechny kategorie',''));
 const names=categoryNames(groups);for(const name of names)category.add(new Option(categoryLabel(name),name));
 const entries=groups.flatMap(g=>g.items.map(item=>({category:g.name,...item})));
 let page=0,selected=null;
 const types=get('.gap-types');
 function gapSelectors(previous){
  types.replaceChildren();
  pieces(line.value).forEach((answer,i)=>{
   if(i%2===0)return;
   const label=document.createElement('label');label.style.display='block';label.append(((i+1)/2)+'. mezera ('+answer+') ');
   const select=document.createElement('select');select.style.maxWidth='100%';
   for(const name of names)select.add(new Option(categoryLabel(name),name));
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
   row.textContent=item.text.replace(/[{}]/g,'');row.title=categoryLabel(item.category);hits.append(row);
   row.onclick=()=>{selected=item;line.value=item.text;form.hidden=false;gapSelectors(item.gapCategories);status.textContent=categoryLabel(item.category);line.focus()};
  }
  prev.disabled=page===0;next.disabled=start+size>=filtered.length;get('.paging').hidden=filtered.length<=size;
 }
 category.onchange=search.oninput=()=>{page=0;render()};
 prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};
 const save=form.querySelector('button');
 save.onclick=async()=>{if(!selected)return;save.disabled=true;try{
  const entry=selected;
  const labels=[...types.querySelectorAll('select')];let index=0;
  const source=line.value.trim().replace(/\{([^{}]+)\}/g,(marked,answer)=>{
   const name=labels[index++].value;return name===entry.category?marked:'{'+answer+'|'+name+'}';
  });
  if(saveEdit)await saveEdit({category:entry.category,original:entry.source,replacement:source});
  else localStorage.setItem(bankKey,serializeBank(replaceBankItem(parseBank(readBank()),entry.category,entry.source,source)));
  Object.assign(entry,decodeItem(source,entry.category));
  page=0;render();afterSave();status.textContent='Změna uložena.';
 }catch(e){status.textContent=e.message}finally{save.disabled=false}};
 render();
}

function categoryOrderUI(host,afterSave,publishLabel,publishOrder){
 const details=document.createElement('details');host.append(details);
 details.innerHTML='<summary>Pořadí a názvy pravopisných jevů</summary><p>Vyber jev a uprav jeho pořadí nebo zobrazovaný název. Nastavení se uloží v tomto prohlížeči.</p><select size="7" aria-label="Pořadí jevů" style="display:block;max-width:100%;margin-bottom:8px"></select><p><button type="button" class="up">Posunout výš</button> <button type="button" class="down">Posunout níž</button> <button type="button" class="reset">Obnovit výchozí pořadí</button></p><p><label>Zobrazovaný název <input type="text" maxlength="80"></label> <button type="button" class="rename">Uložit název</button> <button type="button" class="restore-name">Obnovit výchozí název</button></p><p role="status"></p>';
 const select=details.querySelector('select'),nameInput=details.querySelector('input'),status=details.querySelector('[role=status]');
 if(publishOrder)details.querySelector('p').textContent='Pořadí je společné pro učitelský přehled na všech počítačích. Zobrazované názvy uvidí i žáci.';
 const [up,down,reset,rename,restoreName]=details.querySelectorAll('button');
 let saving=false;
 function updateSelection(){
  const index=select.selectedIndex;
  up.disabled=index<=0;down.disabled=index<0||index>=select.options.length-1;
  nameInput.disabled=rename.disabled=restoreName.disabled=index<0||saving;
  nameInput.value=index<0?'':categoryLabel(select.value);
 }
 function refresh(){
  const selected=select.value;
  select.replaceChildren(...categoryNames(parseBank(readBank())).map(name=>new Option(categoryLabel(name),name)));
  select.value=selected;
  if(select.selectedIndex<0&&select.options.length)select.selectedIndex=0;
  updateSelection();
 }
 async function saveOrder(order,notice){
  if(saving)return;
  saving=true;up.disabled=down.disabled=reset.disabled=true;
  try{
   if(publishOrder)await publishOrder(order);
   else localStorage.setItem(categoryOrderKey,JSON.stringify(order));
   afterSave();status.textContent=notice;
  }catch(error){status.textContent=error.message}
  finally{saving=false;reset.disabled=false;refresh()}
 }
 function move(offset){
  const order=[...select.options].map(option=>option.value),index=select.selectedIndex,target=index+offset;
  if(index<0||target<0||target>=order.length)return;
  [order[index],order[target]]=[order[target],order[index]];
  return saveOrder(order,'Pořadí uloženo.');
 }
 select.onchange=updateSelection;up.onclick=()=>move(-1);down.onclick=()=>move(1);
 reset.onclick=()=>saveOrder([],'Výchozí pořadí obnoveno.');
 async function saveLabel(label){
  if(select.selectedIndex<0||saving)return;
  const name=select.value,value=label===defaultCategoryLabel(name)?null:label;
  saving=true;nameInput.disabled=rename.disabled=restoreName.disabled=true;
  try{
   if(publishLabel)await publishLabel(name,value);
   else{
    const labels=readLocalCategoryLabels();
    if(value===null)labels.delete(name);
    else labels.set(name,value);
    localStorage.setItem(categoryLabelsKey,JSON.stringify([...labels]));
   }
   status.textContent=publishLabel?'Název uložen i pro žáky.':'Název uložen.';
   refresh();afterSave();
  }catch(error){status.textContent=error.message}
  finally{
   saving=false;
   nameInput.disabled=rename.disabled=restoreName.disabled=select.selectedIndex<0;
  }
 }
 rename.onclick=()=>{
  const label=nameInput.value.trim();
  if(!label){status.textContent='Zadej název jevu.';return}
  const taken=[...select.options].some(option=>option.value!==select.value&&[option.text,defaultCategoryLabel(option.value)].some(other=>other.toLocaleLowerCase('cs')===label.toLocaleLowerCase('cs')));
  if(taken){status.textContent='Tento název už používá jiný jev.';return}
  saveLabel(label);
 };
 restoreName.onclick=()=>saveLabel(defaultCategoryLabel(select.value));
 refresh();return refresh;
}

function importUI(host,afterSave,{publishLabel,publishOrder,saveEdit,saveImport}={}){
 const editorHost=document.createElement('div');host.append(editorHost);
 function refreshEditor(){
  const wasOpen=editorHost.querySelector('details')?.open;
  editorHost.replaceChildren();
  editorUI(editorHost,afterSave,saveEdit);
  editorHost.querySelector('details').open=Boolean(wasOpen);
 }
 refreshEditor();
 const refreshOrder=categoryOrderUI(host,()=>{refreshEditor();afterSave('preferences')},publishLabel,publishOrder);
 const details=document.createElement('details');host.append(details);
 details.innerHTML='<summary>Import a export úloh</summary><p>Vlož spojení oddělená čárkou nebo řádky. Každé ___ nahraď řešením ve složených závorkách, například ml{í}t. Soubor TXT může obsahovat více kategorií označených @.</p><label>Kategorie <input class="category" value="Vlastní spojení"></label><p><input type="file" accept=".txt"></p><textarea rows="5" aria-label="Text importu"></textarea><p><button class="bundled">Načíst schválené sady</button> <button class="prepare">Připravit náhled</button> <button class="save" disabled>Přidat do databáze</button> <button class="export">Export databáze TXT</button></p><div class="import-status" role="status"></div><details class="import-preview" hidden><summary>Zobrazit spojení k přidání</summary><pre style="white-space:pre-wrap;max-height:24rem;overflow:auto"></pre></details>';
 const get=s=>details.querySelector(s), area=get('textarea'),preview=get('pre'),save=get('.save');let pending='';
 const status=get('.import-status'),previewDetails=get('.import-preview');
 function reset(){pending='';save.disabled=true;status.textContent='';preview.textContent='';previewDetails.hidden=true;previewDetails.open=false}
 area.oninput=get('.category').oninput=reset;
 get('[type=file]').onchange=async e=>{reset();if(e.target.files[0])area.value=await e.target.files[0].text()};
 function prepare(){
 reset();try{
 const previous=parseBank(readBank());
 let raw=area.value.trim();if(!raw.startsWith('@'))raw='@'+get('.category').value.trim()+'\n'+(raw.includes('\n')?raw:raw.split(/,\s*/).join('\n'));
 if(raw.includes('___')){
 const known=new Map(previous.flatMap(g=>g.items.map(x=>[blank(x.text).replace(/_+/g,'___'),x.source])));
 raw=raw.split('\n').map(l=>known.get(l.trim().replace(/_+/g,'___'))||l).join('\n');area.value=raw;
 if(raw.includes('___'))throw Error('U nových spojení doplň řešení místo ___, například {í}, a znovu otevři náhled.');
 }
 const incoming=parseBank(raw),additions=newBankItems(previous,incoming);
 const count=groups=>groups.reduce((sum,group)=>sum+group.items.length,0);
 const total=count(additions),repeated=count(incoming)-total;
 status.textContent=total?('Nová spojení · '+total+(repeated?' · Již v databázi · '+repeated:'')):'Všechna tato spojení už jsou v databázi.';
 if(!total)return;
 preview.textContent=additions.map(g=>categoryLabel(g.name)+' · '+capacityOf(g.items)+' doplnění\n'+g.items.map(x=>x.text.replace(/[{}]/g,'')).join('\n')).join('\n\n');
 previewDetails.hidden=false;pending=serializeBank(additions);save.disabled=false;
 }catch(e){status.textContent=e.message}
 }
 get('.prepare').onclick=prepare;
 get('.bundled').onclick=()=>{area.value=approvedBank;prepare()};
 save.onclick=async()=>{save.disabled=true;try{
  if(!pending)return;
  const base=readBank(),additions=newBankItems(parseBank(base),parseBank(pending));
  if(saveImport)await saveImport(pending);
  else if(additions.length)localStorage.setItem(bankKey,serializeBank(parseBank(base+'\n'+serializeBank(additions))));
  reset();refreshEditor();refreshOrder();afterSave();
  status.textContent=additions.length?'Spojení byla přidána do databáze.':'Všechna tato spojení už jsou v databázi.';
 }catch(e){status.textContent=e.message}finally{save.disabled=!pending}};
 get('.export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([readBank()],{type:'text/plain;charset=utf-8'}));a.download='Pravopis-banka.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
}
