/* Display preference only. Runs in the head to apply the theme before paint. */
(function(root){
"use strict";
const storageKey="spacecad-theme",valid=value=>["system","light","dark"].includes(value);
const media=root.matchMedia?root.matchMedia("(prefers-color-scheme: dark)"):{matches:true};
const palettes={
 dark:{canvas:"#0b0b0b",canvasRgb:[11/255,11/255,11/255],meshGray:.82,wireGray:.04,wire:"#0a0a0a",
  text:"#dddddd",muted:"#999999",axis:"#444444",orbit:"#eeeeee",orbitBack:"#777777",orbitRef:"#888888",
  ray:"#aaaaaa",rayBlocked:"#777777",earth0:"#60b8ed",earth1:"#175b9b",earth2:"#08294b",earthEdge:"#72c7ff",earthText:"#ffffff",part:"#ffffff",sun:"#ffca48"},
 light:{canvas:"#f0f0f0",canvasRgb:[240/255,240/255,240/255],meshGray:.55,wireGray:.04,wire:"#0a0a0a",
  text:"#111111",muted:"#555555",axis:"#bdbdbd",orbit:"#222222",orbitBack:"#999999",orbitRef:"#777777",
  ray:"#666666",rayBlocked:"#999999",earth0:"#60b8ed",earth1:"#175b9b",earth2:"#08294b",earthEdge:"#175b9b",earthText:"#ffffff",part:"#111111",sun:"#ac6500"}
};
let preference="system",resolved;
try{const saved=root.localStorage.getItem(storageKey);if(valid(saved))preference=saved;}catch{}
function apply(){
 const next=preference==="system"?(media.matches?"dark":"light"):preference,changed=next!==resolved;resolved=next;
 if(root.document){
  root.document.documentElement.dataset.theme=resolved;
  const select=root.document.getElementById("theme-mode");if(select)select.value=preference;
 }
 if(changed&&root.dispatchEvent)root.dispatchEvent(new root.Event("spacecad:themechange"));
}
function setPreference(value){
 if(!valid(value))throw Error("Choose System, Light or Dark theme.");
 preference=value;try{root.localStorage.setItem(storageKey,value);}catch{}apply();
}
function bind(){const select=root.document.getElementById("theme-mode");if(select){select.value=preference;select.addEventListener("change",()=>setPreference(select.value));}}
media.addEventListener?.("change",()=>{if(preference==="system")apply();});
apply();
if(root.document){if(root.document.readyState==="loading")root.document.addEventListener("DOMContentLoaded",bind,{once:true});else bind();}
const api={palette:()=>palettes[resolved],getPreference:()=>preference,getResolved:()=>resolved,setPreference};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceTheme=api;
})(typeof globalThis!=="undefined"?globalThis:this);
