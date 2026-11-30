// Shared vocabulary for Zimbabwe property listings. Keep legacy CSV storage.
export const FACILITY_GROUPS = [
 { name:'Water, power & internet', items:[
  {label:'Borehole',icon:'droplets',aliases:['borehole water']},
  {label:'Water tank',icon:'database',aliases:['water storage tank','water tanks']},
  {label:'Municipal water',icon:'waves',aliases:['council water']},
  {label:'Wi-Fi',icon:'wifi',aliases:['wifi','wi fi','internet','internet connection','wireless internet']},
  {label:'Solar backup',icon:'sun',aliases:['solar','solar power','solar system','solar power backup','back up solar']},
  {label:'Backup power',icon:'battery',aliases:['power backup','generator backup','backup generator','generator']},
  {label:'Good ZESA',icon:'zap',aliases:['reliable zesa','reliable electricity']},
  {label:'Own ZESA meter',icon:'gauge',aliases:['own meter','separate electricity meter','own electricity meter']},
  {label:'Hot water',icon:'thermometer',aliases:['geyser','hot shower']},
 ]},
 {name:'Security & outdoor',items:[
  {label:'Walled',icon:'wall',aliases:['durawall','durawalled','perimeter wall']},
  {label:'Gated',icon:'door',aliases:['secure gate','gated entrance']},
  {label:'Electric fence',icon:'shield',aliases:['electric fencing']},
  {label:'Electric gate',icon:'door',aliases:['automated gate','automatic gate']},
  {label:'24hr security',icon:'guard',aliases:['24 hour security','24-hour security','security guard','security guards']},
  {label:'CCTV',icon:'camera',aliases:['cctv surveillance','security cameras']},
  {label:'Car park',icon:'car',aliases:['parking','car-park','parking bay','off street parking','off-street parking','car parking']},
  {label:'Paved yard',icon:'route',aliases:['paved','paved driveway','paving']},
 ]},
 {name:'Interior & finish',items:[
  {label:'Painted',icon:'paint',aliases:['freshly painted']},
  {label:'Tiled',icon:'grid',aliases:['tiled floors','fully tiled']},
  {label:'Ceiling',icon:'square',aliases:[]},
  {label:'BICs',icon:'archive',aliases:['built in cupboards','built-in cupboards','fitted cupboards','built in wardrobes','built-in wardrobes','bic']},
  {label:'Fitted kitchen',icon:'kitchen',aliases:[]},
  {label:'En-suite bathroom',icon:'bath',aliases:['ensuite','en suite','main en suite']},
 ]},
 {name:'Student & shared living',items:[
  {label:'Bed provided',icon:'bed',aliases:['beds provided','bed included']},
  {label:'Furnished',icon:'sofa',aliases:['fully furnished']},
  {label:'Study desk',icon:'desk',aliases:['study table','desk and chair']},
  {label:'Shared kitchen',icon:'kitchen',aliases:['communal kitchen']},
  {label:'Gas stove',icon:'flame',aliases:['gas cooker','gas cooking']},
  {label:'Fridge',icon:'fridge',aliases:['refrigerator','refrigeration']},
  {label:'Laundry area',icon:'laundry',aliases:['laundry facilities','laundry room']},
  {label:'Cleaning service',icon:'clean',aliases:['maid service','cleaner provided','cleaning services']},
  {label:'Shared lounge',icon:'sofa',aliases:['communal lounge','common lounge']},
 ]},
] as const;
export const FACILITY_OPTIONS=FACILITY_GROUPS.flatMap<FacilityOption>(group=>group.items);
export type FacilityOption={label:string;icon:string;aliases:readonly string[]};
const key=(s:string)=>s.trim().toLowerCase().replace(/[\u2010-\u2015-]+/g,' ').replace(/\s+/g,' ');
const lookup=new Map<string,FacilityOption>();
for(const item of FACILITY_OPTIONS)for(const alias of [item.label,...item.aliases])lookup.set(key(alias),item);
export function optionFor(label:string){return lookup.get(key(label));}
export function facilityKey(label:string){return key(optionFor(label)?.label||label);}
export function parseFacilities(value:unknown):string[]{
 let list:unknown[]=[];
 if(Array.isArray(value))list=value;
 else if(typeof value==='string'){
  const raw=value.trim();
  if(raw.startsWith('[')||raw.startsWith('{')){try{return parseFacilities(JSON.parse(raw));}catch{/* keep legacy text */}}
  list=raw.split(',');
 }else if(value&&typeof value==='object')list=Object.entries(value).filter(([,v])=>v===true||v===1||v==='true').map(([k])=>k);
 const seen=new Set<string>();const out:string[]=[];
 for(const v of list){if(typeof v!=='string'||!v.trim())continue;const label=v.trim();const k=facilityKey(label);if(seen.has(k))continue;seen.add(k);out.push(optionFor(label)?.label||label);}
 return out;
}
export const serializeFacilities=(value:unknown)=>parseFacilities(value).join(', ');
export function matchesFacilities(value:unknown, required:readonly string[]){const actual=new Set(parseFacilities(value).map(facilityKey));return required.every(item=>actual.has(facilityKey(item)));}
export function toggleFacility(value:unknown,label:string){const current=parseFacilities(value),k=facilityKey(label);return current.some(x=>facilityKey(x)===k)?current.filter(x=>facilityKey(x)!==k):parseFacilities([...current,label]);}
export function facilityPreview(value:unknown,limit=3){const current=parseFacilities(value);const keys=new Set(current.map(facilityKey));const top=['Borehole','Wi-Fi','Solar backup','Water tank','Walled','Gated','Car park','BICs','Study desk'];const preferred=top.filter(x=>keys.has(facilityKey(x)));return parseFacilities([...preferred,...current]).slice(0,limit);}
