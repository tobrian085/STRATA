/* Circular Earth-orbit setup, kept in parity with spacecad/orbit.py.
   WGS84 constants: https://earth-info.nga.mil/?action=wgs84&dir=wgs84
   No propagation, sunlight or eclipse calculations occur here. */
(function(root){
  "use strict";
  const R=6378.137, MU=398600.4418,J2=1.08262668e-3;
  const fields=["altitude_km","inclination_deg","raan_deg","argument_of_latitude_deg","epoch_utc"];
  function validateOrbit(config){
    if(!config || typeof config!=="object" || Array.isArray(config) ||
       Object.keys(config).filter(k=>k!=="j2").sort().join("|")!==fields.slice().sort().join("|"))
      throw Error("Provide all five orbit settings.");
    const limits={altitude_km:[0,1000000],inclination_deg:[0,180],raan_deg:[0,360],argument_of_latitude_deg:[0,360]};
    const c={};
    if(Object.hasOwn(config,"j2")){if(typeof config.j2!=="boolean")throw Error("J2 must be enabled or disabled.");c.j2=config.j2;}
    for(const [name,[lo,hi]] of Object.entries(limits)){
      const v=config[name];
      if(typeof v!=="number" || !Number.isFinite(v) || v<lo || v>hi || (name==="altitude_km" && v<=0))
        throw Error(name.replaceAll("_"," ")+" must be in "+lo+"–"+hi+(name==="altitude_km"?" and positive.":"."));
      c[name]=(name==="raan_deg" || name==="argument_of_latitude_deg")?v%360:v;
    }
    const epoch=config.epoch_utc;
    if(typeof epoch!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|\+00:00)$/.test(epoch))
      throw Error("Choose a whole-second UTC start date and time.");
    const date=new Date(epoch);
    if(!Number.isFinite(date.getTime()) || date.getUTCFullYear()<1 ||
       date.toISOString().slice(0,19)!==epoch.slice(0,19))
      throw Error("The UTC start date or time is invalid.");
    c.epoch_utc=date.toISOString().replace(".000Z","Z");
    return c;
  }
  function nodalRate(config){
    const c=validateOrbit(config),i=c.inclination_deg*Math.PI/180,r=R+c.altitude_km;
    if(!c.j2||Math.abs(Math.sin(i))<1e-12||c.inclination_deg===90)return 0;
    return -1.5*J2*Math.sqrt(MU/r**3)*(R/r)**2*Math.cos(i);
  }
  function circularOrbit(config){
    const c=validateOrbit(config), r=R+c.altitude_km, speed=Math.sqrt(MU/r), rad=Math.PI/180;
    const i=c.inclination_deg*rad,o=c.raan_deg*rad,u=c.argument_of_latitude_deg*rad;
    const ci=Math.cos(i),si=Math.sin(i),co=Math.cos(o),so=Math.sin(o),cu=Math.cos(u),su=Math.sin(u);
    const warnings=[
      "Circular orbit definition only; time evolution and attitude history are pending.",
      "Spherical Earth reference radius; altitude is radial height above 6378.137 km, not geodetic height.",
      "Two-body circular state; no J2, drag, maneuvers, or Earth-fixed conversion.",
      "The UTC epoch labels the state; changing it alone does not change this inertial orbit shape."
    ];
    if(Math.abs(si)<1e-12)warnings.push("For an equatorial orbit the ascending node is undefined; RAAN is used as a reference convention.");
    if(c.altitude_km<160)warnings.push("This low altitude is definable mathematically; atmospheric drag and orbital lifetime are not assessed.");
    const rate=nodalRate(c);
    if(c.j2){warnings[0]="Circular mean-plane approximation with first-order secular J2 node drift.";
      warnings[2]="J2 rotates the orbit plane only; no short-period J2 terms, apsidal/mean-motion corrections, drag or maneuvers. Not a full J2 force integration.";}
    const position=[r*(co*cu-so*su*ci),r*(so*cu+co*su*ci),r*su*si];
    return {schema_version:1,kind:"circular-earth-orbit",reference_frame:"J2000-equatorial",orbit:c,
      eccentricity:0,radius_km:r,circular_speed_km_s:speed,period_s:2*Math.PI*r/speed,
      initial_position_km:position,
      initial_velocity_km_s:[speed*(-co*su-so*cu*ci)-rate*position[1],speed*(-so*su+co*cu*ci)+rate*position[0],speed*cu*si],
      dynamics:{model:c.j2?"j2-node-drift":"two-body",j2:J2,raan_rate_rad_s:rate,raan_rate_deg_day:rate*180/Math.PI*86400},
      constants:{earth_reference_radius_km:R,earth_mu_km3_s2:MU},warnings};
  }
  const api={validateOrbit,circularOrbit,nodalRate};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  else root.SpaceOrbit=api;
})(typeof globalThis!=="undefined"?globalThis:this);
