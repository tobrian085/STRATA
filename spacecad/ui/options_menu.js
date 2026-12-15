/* Properties are opened from Edit and View; there is no separate Options dock. */
(function(root){
"use strict";
const names={"thermal-settings":"Thermal setup","validation-settings":"Validation","orbit-settings":"Orbit & part","sun-settings":"Sun positioning","playback-settings":"Playback options",
 "appearance-settings":"Appearance","reading-settings":"Simulation readings","limits-settings":"Assumptions & limits","model-settings":"Model components","date-settings":"Simulation dates","range-report-settings":"Date-range report","sun-response-settings":"Sun-direction response"};
function createSettings(doc,host){
 const sections=Array.from(doc.querySelectorAll("[data-settings-section]"));let selected="orbit-settings";
 function select(id,show=true){
  if(!names[id])throw Error("Unknown properties section.");
  if(id==="range-report-settings"&&doc.getElementById("data-range-report")?.disabled)return;
  if(id==="sun-response-settings"&&doc.getElementById("data-sun-response")?.disabled)return;
  selected=id;
  for(const section of sections){section.hidden=section.id!==id;if(section.tagName==="DETAILS")section.open=section.id===id;}
  doc.getElementById("settings-title").textContent=names[id];
  if(show){host.SpaceWindows.show("settings");const scroll=doc.getElementById("settings-window")?.querySelector(".options-scroll");if(scroll)scroll.scrollTop=0;const inner=doc.getElementById(id).querySelector(".thermal-page-scroll");if(inner)inner.scrollTop=0;const input=doc.getElementById(id).querySelector("input,select,button");if(input)input.focus({preventScroll:true});}
 }
 for(const button of doc.querySelectorAll("[data-settings-target]"))button.addEventListener("click",()=>{select(button.dataset.settingsTarget);if(button.dataset.focusTarget)doc.getElementById(button.dataset.focusTarget)?.focus({preventScroll:true});});
 doc.getElementById("edit-start-date").addEventListener("click",()=>{select("orbit-settings");doc.getElementById("epoch").focus();});
 doc.getElementById("range-edit-start")?.addEventListener("click",()=>{select("orbit-settings");doc.getElementById("epoch").focus();});
 select(selected,false);return {select,getSelected:()=>selected};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createSettings};else root.SpaceSettings=createSettings(document,root);
})(typeof globalThis!=="undefined"?globalThis:this);
