(function(root){
"use strict";
const AU=149597870.7,SUN_RADIUS=695700,R=6378.137,SOLAR=1361;
const DEFAULT_SCENE={part_mode:"orbit",part_position_km:[6878.137,0,0],
  sun:{right_ascension_deg:45,declination_deg:15,distance_au:1}};
const finite=x=>typeof x==="number"&&Number.isFinite(x);
function validateScene(config){
  if(!config||typeof config!=="object"||Object.keys(config).sort().join("|")!==Object.keys(DEFAULT_SCENE).sort().join("|"))
    throw Error("Scene must contain part_mode, part_position_km and sun.");
  if(!["orbit","cartesian"].includes(config.part_mode))throw Error("Choose orbit or custom coordinates for the part.");
  if(!Array.isArray(config.part_position_km)||config.part_position_km.length!==3||
     !config.part_position_km.every(x=>finite(x)&&Math.abs(x)<=1e12))
    throw Error("Part X/Y/Z must be finite km coordinates within ±1e12 km.");
  const fields={right_ascension_deg:[0,360],declination_deg:[-90,90],distance_au:[.01,1000]},sun=config.sun,clean={};
  if(!sun||typeof sun!=="object"||Object.keys(sun).sort().join("|")!==Object.keys(fields).sort().join("|"))
    throw Error("Provide the Sun direction and distance.");
  for(const [name,[lo,hi]] of Object.entries(fields)){
    const value=sun[name];
    if(!finite(value)||value<lo||value>hi)throw Error("Sun "+name.replaceAll("_"," ")+" must be in "+lo+"–"+hi+".");
    clean[name]=name==="right_ascension_deg"?value%360:value;
  }
  return {part_mode:config.part_mode,part_position_km:[...config.part_position_km],sun:clean};
}
function solarScene(orbit,config){
  const scene=validateScene(config),part=scene.part_mode==="orbit"?orbit.initial_position_km:scene.part_position_km;
  const partRadius=Math.hypot(...part);
  if(partRadius<=R)throw Error("The part reference point must be outside the Earth reference sphere.");
  const s=scene.sun,ra=s.right_ascension_deg*Math.PI/180,dec=s.declination_deg*Math.PI/180,r=s.distance_au*AU;
  const sun=[r*Math.cos(dec)*Math.cos(ra),r*Math.cos(dec)*Math.sin(ra),r*Math.sin(dec)];
  const delta=sun.map((v,k)=>v-part[k]),distance=Math.hypot(...delta);
  if(distance<=SUN_RADIUS)throw Error("The part reference point must be outside the Sun.");
  const direction=delta.map(x=>x/distance);
  const along=Math.max(0,Math.min(distance,-part.reduce((sum,v,k)=>sum+v*direction[k],0)));
  const closest=part.map((v,k)=>v+along*direction[k]),blocked=Math.hypot(...closest)<=R;
  const flux=SOLAR*(AU/distance)**2;
  const warnings=[
    "Manual Sun scenario; the UTC date does not select or move the Sun. No ephemeris is used.",
    "Earth visibility checks only the ray to the Sun center; finite-disc eclipses and penumbra are not modeled.",
    "CAD body axes are fixed parallel to the J2000 inertial axes; camera controls do not change physical attitude.",
    "Decoded geometry uses neutral inspection lighting; simulated irradiance and Earth masking are reported separately.",
    "The Sun icon is a direction cue; its displayed distance and size are schematic."
  ];
  if(scene.part_mode==="cartesian")warnings.push("Custom location has no assigned velocity. The circular orbit is retained only as a reference.");
  if(distance<.5*AU)warnings.push("Close-Sun scenario: finite-source effects can be significant; the center-ray approximation is coarse.");
  return {scene,part_position_km:[...part],part_radius_km:partRadius,sun_position_km:sun,part_sun_distance_km:distance,
    sun_direction_body:direction,earth_blocks_sun_center:blocked,unoccluded_irradiance_w_m2:flux,
    direct_irradiance_w_m2:blocked?0:flux,body_axes:"Fixed parallel to J2000-equatorial inertial axes",warnings};
}
const api={DEFAULT_SCENE,validateScene,solarScene,AU_KM:AU};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.SpaceScene=api;
})(typeof globalThis!=="undefined"?globalThis:this);
