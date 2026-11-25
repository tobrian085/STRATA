/* Accessible local combobox: typing filters options without changing the assignment. */
(function(root){
"use strict";
function create(doc,kind,onChoose){
 const box=doc.getElementById('thermal-'+kind+'-library'),input=doc.getElementById('thermal-'+kind+'-search'),list=doc.getElementById('thermal-'+kind+'-options'),toggle=doc.getElementById('thermal-'+kind+'-open');
 let rows=[],assigned=null,query='',opened=false,active=-1,options=[];
 function close(){opened=false;list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');input.value=assigned?.name||'';query='';}
 function highlight(index){active=index;options.forEach((option,i)=>{option.dataset.active=String(i===active);});if(options[active]){input.setAttribute('aria-activedescendant',options[active].id);options[active].scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');}
 function choose(id){const item=rows.find(row=>row.id===id);if(!item)return;close();onChoose(item.id);}
 function render(){
  list.replaceChildren();options=[];const matches=root.SpaceMaterialLibrary.search(rows,query);let family=null;
  for(const item of matches){if(item.family!==family){family=item.family;const group=doc.createElement('div');group.className='thermal-picker-group';group.setAttribute('role','presentation');group.textContent=family;list.append(group);}const option=doc.createElement('div');option.id='thermal-'+kind+'-option-'+options.length;option.className='thermal-picker-option';option.setAttribute('role','option');option.setAttribute('aria-selected',String(item.id===assigned?.id));option.dataset.value=item.id;option.textContent=item.name;option.addEventListener('pointerdown',event=>event.preventDefault());option.addEventListener('click',()=>choose(item.id));options.push(option);list.append(option);}
  if(!matches.length){const empty=doc.createElement('div');empty.className='thermal-picker-empty';empty.setAttribute('role','status');empty.textContent='No matching '+(kind==='material'?'materials':'finishes')+'. Try another search or check Enter manually.';list.append(empty);}
  active=-1;input.removeAttribute('aria-activedescendant');
 }
 function open(){query='';render();opened=true;list.hidden=false;input.setAttribute('aria-expanded','true');}
 input.addEventListener('focus',()=>{open();input.select();});
 input.addEventListener('input',()=>{query=input.value;render();opened=true;list.hidden=false;input.setAttribute('aria-expanded','true');});
 input.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&opened){event.preventDefault();event.stopPropagation();close();return;}
  if(event.key==='Tab'){close();return;}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!opened)open();highlight(event.key==='ArrowDown'?(active+1)%Math.max(1,options.length):(active<0?options.length-1:(active-1+options.length)%Math.max(1,options.length)));}
  else if(opened&&(event.key==='Home'||event.key==='End')){event.preventDefault();highlight(event.key==='Home'?0:options.length-1);}
  else if(opened&&event.key==='Enter'){event.preventDefault();if(options[active<0?0:active])choose(options[active<0?0:active].dataset.value);}
 });
 input.addEventListener('blur',close);
 toggle.addEventListener('pointerdown',event=>event.preventDefault());toggle.addEventListener('click',()=>{const wasOpen=opened;input.focus();if(wasOpen)close();else open();});
 doc.addEventListener('pointerdown',event=>{if(!box.contains(event.target))close();});
 return {set(nextRows,nextAssigned){rows=nextRows;assigned=nextAssigned;box.dataset.value=assigned?.id||'';if(opened)render();else input.value=assigned?.name||'';},close};
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpaceThermalPicker=api;
})(typeof globalThis!=='undefined'?globalThis:this);
