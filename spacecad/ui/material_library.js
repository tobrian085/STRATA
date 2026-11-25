/* Offline, explicit thermal presets. Bulk Cp and surface optics are independent.
   Selection copies editable constants, never mass, geometry, CAD appearance or attitude.
   Sources and conditions were checked 2026-11-18; see README material-library notes. */
(function(root){
"use strict";
const revision='2026-11-18',bulkPrefix='Material library v1:',surfacePrefix='Surface library v1:';
const nistBase='https://trc.nist.gov/cryogenics/materials/';
function nist(id,name,family,cp,path,coefficients,fitError,range=[4,300]){return {id,name,family,specific_heat_j_kg_k:cp,reference_temperature_k:293.15,conditions:'NIST Cp fit at 293.15 K (20 °C); rounded to 0.1 J/(kg K). Constant Cp in this simulation.',source_title:'NIST Cryogenic Material Properties',source_url:nistBase+path,fit:{coefficients,range_k:range,relative_fit_error_percent_at_reference:fitError},keywords:name.replaceAll('Aluminum','Aluminium')};}
const aluminumFit=[46.6467,-314.292,866.662,-1298.3,1162.27,-637.795,210.351,-38.3094,2.96344];
const materials=[
 nist('al-6061-t6','Aluminum 6061-T6','Metals & alloys',943.1,'6061%20Aluminum/6061_T6Aluminum_rev.htm',aluminumFit,5),
 nist('al-5083-o','Aluminum 5083-O','Metals & alloys',943.1,'5083%20Aluminum/5083Aluminum_rev.htm',aluminumFit,5),
 {id:'al-7075',name:'Aluminum 7075 · sheet / plate',family:'Metals & alloys',specific_heat_j_kg_k:960,reference_temperature_k:373.15,conditions:'Typical specific heat at 100 °C, not a room-temperature value. Constant Cp in this simulation.',source_title:'Kaiser Aluminum · Alloy 7075 sheet, coil & plate',source_url:'https://online.kaiseraluminum.com/depot/PublicProductInformation/Document/1017/Kaiser_Aluminum_7075_Sheet_Coil_and_Plate.pdf',keywords:'aluminium T6 T651 T7351'},
 nist('ss-304','Stainless steel 304','Metals & alloys',470.5,'304Stainless/304Stainless_rev.htm',[22.0061,-127.5528,303.647,-381.0098,274.0328,-112.9212,24.7593,-2.239153,0],5),
 nist('ss-316','Stainless steel 316','Metals & alloys',485.4,'316Stainless/316Stainless_rev.htm',[-1879.464,3643.198,76.70125,-6176.028,7437.6247,-4305.7217,1382.4627,-237.22704,17.05262],2,[50,300]),
 nist('copper-ofhc','Copper · OFHC C10100 / C10200','Metals & alloys',389.1,'OFHC%20Copper/OFHC_Copper_rev1.htm',[-1.91844,-.15973,8.61013,-18.996,21.9661,-12.7328,3.54322,-.3797,0],5),
 {id:'ti-6al-4v',name:'Titanium Ti-6Al-4V · annealed sheet',family:'Metals & alloys',specific_heat_j_kg_k:548,reference_temperature_k:null,conditions:'Published annealed-sheet value; the record does not state a Cp reference temperature. Constant Cp in this simulation.',source_title:'NASA MAPTIS / MMPDS · Ti-6Al-4V annealed sheet',source_url:'https://ntrs.nasa.gov/api/citations/20120014854/downloads/20120014854.pdf',keywords:'titanium grade 5'},
 {id:'alloy-718',name:'Nickel alloy 718 · Inconel equivalent',family:'Metals & alloys',specific_heat_j_kg_k:435,reference_temperature_k:294.15,conditions:'Manufacturer specific heat at 21 °C. Constant Cp in this simulation.',source_title:'TOKKIN · Alloy 718 physical properties',source_url:'https://www.tokkin.com/search/superalloys/nickel-alloys/718/',keywords:'superalloy Inconel nickel'},
 nist('ptfe','PTFE · Teflon','Polymers & composites',1016,'Teflon/Teflon_rev.htm',[31.88256,-166.51949,352.01879,-393.44232,259.98072,-104.61429,24.99276,-3.20792,.16503],1.5),
 nist('polyimide-kapton','Polyimide · Kapton','Polymers & composites',747.2,'Polyimide%20Kapton/PolyimideKapton_rev.htm',[-1.3684,.65892,2.8719,.42651,-3.0088,1.9558,-.51998,.051574,0],3),
 nist('nylon','Polyamide · Nylon','Polymers & composites',1590,'Polyamide%20(Nylon)/PolyamideNylon_rev.htm',[-5.2929,25.301,-54.874,71.061,-52.236,21.648,-4.7317,.42518,0],4),
 nist('g10-cr','G-10 CR · fiberglass / epoxy','Polymers & composites',977.3,'G-10%20CR%20Fiberglass%20Epoxy/G10CRFiberglassEpoxy_rev.htm',[-2.4083,7.6006,-8.2982,7.3301,-4.2386,1.4294,-.24396,.015236,0],2),
 {id:'peek-450g',name:'PEEK · VICTREX 450G unfilled',family:'Polymers & composites',specific_heat_j_kg_k:2200,reference_temperature_k:296.15,conditions:'DSC specific heat at 23 °C, unfilled 450G grade. Constant Cp in this simulation.',source_title:'VICTREX · automotive materials brochure, thermal properties',source_url:'https://www.victrex.com/-/media/downloads/literature/de/victrex_automotive_brochure_en-20130624_.pdf',keywords:'thermoplastic polyetheretherketone'},
 {id:'alumina-ad96',name:'Alumina · CoorsTek AD-96 (96%)',family:'Ceramics',specific_heat_j_kg_k:880,reference_temperature_k:373.15,conditions:'Manufacturer specific heat at 100 °C, not a room-temperature value. Constant Cp in this simulation.',source_title:'CoorsTek · alumina properties, AD-96',source_url:'https://www2.coorstek.com/en/materials/alumina/',keywords:'ceramic aluminum oxide aluminium Al2O3'},
 {id:'macor',name:'MACOR · machinable glass ceramic',family:'Ceramics',specific_heat_j_kg_k:790,reference_temperature_k:298.15,conditions:'Corning specific heat at 25 °C; 0.79 kJ/(kg K) converted to J/(kg K). Constant Cp in this simulation.',source_title:'Corning · MACOR technical brochure (Glass Fab copy)',source_url:'https://www.glassfab.com/wp-content/uploads/2015/08/Corning-Macor.pdf',keywords:'insulator ceramic glass'}
];
const azURL='https://www.aztechnology.com/products-cat/1/paints-coatings';
function az(id,name,family,alpha,epsilon){return {id,name,family,solar_absorptance:alpha,infrared_emittance:epsilon,conditions:'Nominal as-applied coating values; published tolerance ±0.02 for each coefficient. Finish, thickness and exposure affect the actual values.',source_title:'AZ Technology · coating specifications',source_url:azURL};}
const surfaces=[
 {id:'black-anodized-example',name:'Black anodized aluminum · example',family:'Anodized metal',solar_absorptance:.88,infrared_emittance:.88,conditions:'Representative landing-gear model values, not universal anodize properties; review the actual process and finish.',source_title:'NASA TFAWS 2023 · landing gear optical properties, slide 18',source_url:'https://tfaws.nasa.gov/wp-content/uploads/TFAWS23-AT-4-Presentation.pdf'},
 {id:'z306',name:'Chemglaze Z-306 · black paint',family:'Black coatings',solar_absorptance:.95,infrared_emittance:.87,conditions:'Typical values from NASA guidebook §5.7; review application and exposure for your finish.',source_title:'NASA Passive Thermal Control Engineering Guidebook Rev.4 · p.132',source_url:'https://ntrs.nasa.gov/api/citations/20230013900/downloads/NASA%20Thermal%20Control%20Engineering%20Guidebook%20v4.pdf'},
 az('az-93','AZ-93 · white thermal-control paint','White coatings',.15,.91),
 az('azw-la-ii','AZW/LA-II · white thermal-control paint','White coatings',.09,.91),
 az('az-2000','AZ-2000-IECW · white ESD coating','White coatings',.28,.90),
 az('az-400','AZ-400-LSW · white organic coating','White coatings',.15,.89),
 az('ml-210','ML-210-IB · black inorganic coating','Black coatings',.98,.91),
 az('az-1000','AZ-1000-ECB · black ESD coating','Black coatings',.97,.89)
];
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
freeze(materials);freeze(surfaces);
const find=(rows,id)=>rows.find(item=>item.id===id)||null;
function materialSource(item){return bulkPrefix+' '+item.id+' ['+revision+'] · '+item.name+' · Cp '+item.specific_heat_j_kg_k+' J/(kg K). '+item.conditions+' '+item.source_title+'; '+item.source_url;}
function surfaceSource(item){return surfacePrefix+' '+item.id+' ['+revision+'] · '+item.name+' · α '+item.solar_absorptance+', ε '+item.infrared_emittance+'. '+item.conditions+' '+item.source_title+'; '+item.source_url;}
function replaceReference(existing,prefix,note){const rest=(existing||'').split(/\r?\n/).filter(line=>!line.startsWith(prefix)).join('\n').trim(),source=[note,rest].filter(Boolean).join('\n');if(source.length>2000)throw Error('Shorten the property reference before assigning a library preset.');return source;}
function assignMaterial(profile,id){const item=find(materials,id);if(!item)throw Error('Choose a material from the library.');return {...profile,material_name:item.name,specific_heat_j_kg_k:item.specific_heat_j_kg_k,material_source:replaceReference(profile.material_source,bulkPrefix,materialSource(item))};}
function assignSurface(profile,id){const item=find(surfaces,id);if(!item)throw Error('Choose a surface finish from the library.');return {...profile,solar_absorptance:item.solar_absorptance,infrared_emittance:item.infrared_emittance,surface_source:surfaceSource(item)};}
function matchingMaterial(profile){return materials.find(item=>profile?.material_name===item.name&&profile.specific_heat_j_kg_k===item.specific_heat_j_kg_k&&profile.material_source?.split(/\r?\n/).includes(materialSource(item)))||null;}
function matchingSurface(profile){return surfaces.find(item=>profile?.solar_absorptance===item.solar_absorptance&&profile.infrared_emittance===item.infrared_emittance&&profile.surface_source===surfaceSource(item))||null;}
function search(rows,query){const words=String(query||'').trim().toLowerCase().split(/\s+/).filter(Boolean);return rows.filter(item=>words.every(word=>(item.name+' '+item.family+' '+(item.keywords||'')+' '+item.id+' '+item.id.replaceAll('-','')).toLowerCase().includes(word)));}
const api={revision,materials,surfaces,materialSource,surfaceSource,assignMaterial,assignSurface,matchingMaterial,matchingSurface,search};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpaceMaterialLibrary=api;
})(typeof globalThis!=='undefined'?globalThis:this);
