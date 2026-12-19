import { get as idbGet, set as idbSet } from 'idb-keyval';
import { distanceKm, parseCoordinates, type Coordinates } from './geo';

export const POI_CATEGORIES = [
  { id: 'schools', label: 'Schools', color: '#2563eb', glyph: '🎓' },
  { id: 'universities', label: 'Universities', color: '#7c3aed', glyph: '🏛️' },
  { id: 'hospitals', label: 'Health services', color: '#dc2626', glyph: '✚' },
  { id: 'shopping', label: 'Shopping', color: '#d97706', glyph: '🛒' },
  { id: 'busTerminals', label: 'Public transport', color: '#059669', glyph: '🚌' },
  { id: 'policeStations', label: 'Police', color: '#475569', glyph: '🛡' },
  { id: 'restaurants', label: 'Food & restaurants', color: '#ea580c', glyph: '☕' },
  { id: 'parks', label: 'Parks', color: '#65a30d', glyph: '🌳' },
  { id: 'fuelStations', label: 'Fuel stations', color: '#0891b2', glyph: '⛽' },
] as const;
export type PoiCategory = typeof POI_CATEGORIES[number]['id'];
export type Poi = { id: string; name: string; category: PoiCategory; coordinates: Coordinates; distanceKm: number; address: string };

type Element = { type: 'node'|'way'|'relation'; id: number; lat?:number; lon?:number; center?:{lat:number;lon:number}; tags?:Record<string,string> };
export function categoryOf(tags: Record<string,string>): PoiCategory | null {
  const a = tags.amenity, s = tags.shop, l = tags.leisure;
  if (a === 'school' || a === 'kindergarten') return 'schools';
  if (a === 'university' || a === 'college') return 'universities';
  if (['hospital','clinic','doctors','pharmacy','dentist'].includes(a)) return 'hospitals';
  if (s || ['marketplace','supermarket'].includes(a)) return 'shopping';
  if (a === 'bus_station' || tags.highway === 'bus_stop' || tags.public_transport) return 'busTerminals';
  if (a === 'police') return 'policeStations';
  if (['restaurant','cafe','fast_food','food_court'].includes(a)) return 'restaurants';
  if (['park','garden','playground'].includes(l)) return 'parks';
  if (a === 'fuel') return 'fuelStations';
  return null;
}

export function parsePois(elements: Element[], center: Coordinates, radiusKm: number): Poi[] {
  const items = new Map<string,Poi>();
  for (const item of elements) {
    const cat = categoryOf(item.tags || {});
    if (!cat) continue;
    const coords = parseCoordinates(item.lat ?? item.center?.lat, item.lon ?? item.center?.lon);
    if (!coords) continue;
    const distance = distanceKm(center, coords);
    if (distance > radiusKm + 0.02) continue;
    const id = `${item.type}/${item.id}`;
    const tags = item.tags || {};
    items.set(id, { id, name: (tags.name || tags.brand || POI_CATEGORIES.find(p => p.id === cat)?.label || 'Mapped place').slice(0,130), category:cat, coordinates:coords, distanceKm:distance, address:[tags['addr:housenumber'],tags['addr:street'],tags['addr:suburb']].filter(Boolean).join(' ').slice(0,180) });
  }
  return [...items.values()].sort((a,b)=>a.distanceKm-b.distanceKm).slice(0,250);
}

// NOOKLY_ZIM_POI_V1 — same-origin, versioned OSM tiles; no Overpass calls.
const DATA_PATH='/poi-zimbabwe';
const STORE='nookly:zim-poi:v1:';
const FRESH_MS=24*60*60_000;
const MAX_RESULTS=20;
const validCategories=new Set<string>(POI_CATEGORIES.map(c=>c.id));
type Row=[string,string,PoiCategory,number,number,string];
type Manifest={schema:1;version:string;tileScale:10;count:number;tiles:string[];builtAt:string};
type Snapshot={manifest:Manifest;checkedAt:number};
export type PoiResult={items:Poi[];source:'live'|'cache'|'stale';savedAt:number};
type Saved={result:PoiResult;checkedAt:number};
const pendingResults=new Map<string,Promise<PoiResult>>();
const pendingTiles=new Map<string,Promise<Row[]>>();
const memTiles=new Map<string,Row[]>();
let snapshot:Snapshot|undefined;
let manifestPending:Promise<{manifest:Manifest;stale:boolean}>|undefined;
const radiusOf=(r:number)=>Number.isFinite(r)?Math.max(.5,Math.min(5,r)):2;
const keyOf=(c:Coordinates,r:number)=>`${c.latitude}:${c.longitude}:${radiusOf(r)}`;
const resultKey=STORE+'results';
function isManifest(x:unknown):x is Manifest{
  const m=x as Manifest|undefined;
  return !!m&&m.schema===1&&typeof m.version==='string'&&/^v-[a-f0-9]{20}$/.test(m.version)&&m.tileScale===10&&Number.isSafeInteger(m.count)&&m.count>0&&typeof m.builtAt==='string'&&Number.isFinite(Date.parse(m.builtAt))&&Array.isArray(m.tiles)&&m.tiles.length>0&&m.tiles.every(t=>typeof t==='string'&&/^-?\d+_-?\d+$/.test(t));
}
function isRow(x:unknown):x is Row{
  return Array.isArray(x)&&x.length===6&&typeof x[0]==='string'&&typeof x[1]==='string'&&validCategories.has(x[2])&&typeof x[3]==='number'&&Math.abs(x[3])<=90&&typeof x[4]==='number'&&Math.abs(x[4])<=180&&typeof x[5]==='string';
}
function savedResults():Record<string,Saved>{try{const x=JSON.parse(localStorage.getItem(resultKey)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch{return {};}}
function validSaved(s:Saved|undefined):s is Saved{
  return !!s&&Number.isFinite(s.checkedAt)&&!!s.result&&Number.isFinite(s.result.savedAt)&&Array.isArray(s.result.items)&&s.result.items.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&validCategories.has(p.category)&&p.coordinates&&Number.isFinite(p.coordinates.latitude)&&Number.isFinite(p.coordinates.longitude)&&Number.isFinite(p.distanceKm));
}
function saveResult(key:string,result:PoiResult){try{const x=savedResults();x[key]={result,checkedAt:Date.now()};const entries=Object.entries(x).filter(([,v])=>validSaved(v)).sort((a,b)=>b[1].checkedAt-a[1].checkedAt).slice(0,MAX_RESULTS);localStorage.setItem(resultKey,JSON.stringify(Object.fromEntries(entries)));}catch{/* private mode or quota */}}
export function readCachedPois(center:Coordinates,radiusKm=2):PoiResult|null{
  const s=savedResults()[keyOf(center,radiusKm)];return validSaved(s)?{...s.result,source:s.result.source==='stale'||Date.now()-s.checkedAt>=FRESH_MS?'stale':'cache'}:null;
}
async function cached<T>(key:string):Promise<T|undefined>{try{return await idbGet<T>(STORE+key);}catch{return undefined;}}
async function remember(key:string,value:unknown){try{await idbSet(STORE+key,value);}catch{/* in-memory data still works */}}
async function json(url:string,immutable=false):Promise<unknown>{
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
  try{const res=await fetch(url,{signal:controller.signal,cache:immutable?'default':'no-cache'});if(!res.ok)throw new Error(`Dataset server returned ${res.status}.`);return await res.json();}finally{clearTimeout(timer);}
}
async function getManifest(force:boolean):Promise<{manifest:Manifest;stale:boolean}>{
  if(manifestPending)return manifestPending;
  const task=(async()=>{
    if(!snapshot){const s=await cached<Snapshot>('manifest');if(s&&isManifest(s.manifest)&&Number.isFinite(s.checkedAt))snapshot=s;}
    if(snapshot&&!force&&Date.now()-snapshot.checkedAt<FRESH_MS)return {manifest:snapshot.manifest,stale:false};
    try{const m=await json(DATA_PATH+'/manifest.json');if(!isManifest(m))throw new Error('Invalid Zimbabwe dataset manifest.');snapshot={manifest:m,checkedAt:Date.now()};await remember('manifest',snapshot);return {manifest:m,stale:false};}
    catch{if(snapshot)return {manifest:snapshot.manifest,stale:true};throw new Error('Zimbabwe amenities dataset is not available on this device yet. Connect to Nookly and retry.');}
  })();manifestPending=task;try{return await task;}finally{manifestPending=undefined;}
}
export function nearbyTileKeys(center:Coordinates,radius:number):string[]{
  // 0.1° cells. Conservative bounds include candidates on either side of cell boundaries.
  const dlat=radius/110,dlon=radius/(110*Math.max(.1,Math.cos((Math.abs(center.latitude)+dlat)*Math.PI/180)));
  const out:string[]=[];for(let a=Math.floor((center.latitude-dlat)*10);a<=Math.floor((center.latitude+dlat)*10);a++)for(let b=Math.floor((center.longitude-dlon)*10);b<=Math.floor((center.longitude+dlon)*10);b++)out.push(`${a}_${b}`);return out;
}
async function loadTile(m:Manifest,key:string):Promise<Row[]>{
  const id=m.version+'/'+key;
  const mem=memTiles.get(id);if(mem)return mem;
  const pending=pendingTiles.get(id);if(pending)return pending;
  const task=(async()=>{
    let rows=await cached<Row[]>('tile/'+id);
    if(!Array.isArray(rows)||!rows.every(isRow)){
      const x=await json(`${DATA_PATH}/${m.version}/${key}.json`,true);
      if(!Array.isArray(x)||!x.every(isRow)||x.length===0)throw new Error('Incomplete Zimbabwe amenities tile.');
      rows=x;await remember('tile/'+id,rows);
    }
    memTiles.set(id,rows);while(memTiles.size>100)memTiles.delete(memTiles.keys().next().value!);return rows;
  })();pendingTiles.set(id,task);try{return await task;}finally{pendingTiles.delete(id);}
}
export function searchRows(rows:Row[],center:Coordinates,radius:number):Poi[]{
  const items=new Map<string,Poi>();for(const [id,name,category,latitude,longitude,address] of rows){const coordinates={latitude,longitude};const d=distanceKm(center,coordinates);if(d<=radius)items.set(id,{id,name,category,coordinates,distanceKm:d,address});}
  return [...items.values()].sort((a,b)=>a.distanceKm-b.distanceKm);
}
export async function loadPoisResult(center:Coordinates,radiusKm=2,force=false):Promise<PoiResult>{
  const radius=radiusOf(radiusKm),key=keyOf(center,radius),fallback=readCachedPois(center,radius);
  if(!parseCoordinates(center.latitude,center.longitude)||center.latitude< -23||center.latitude> -15||center.longitude<25||center.longitude>34)throw new Error('This location is outside the Zimbabwe dataset coverage area.');
  const existing=pendingResults.get(key);if(existing)return existing;
  const task=(async()=>{try{
    const {manifest,stale}=await getManifest(force);const available=new Set(manifest.tiles);const keys=nearbyTileKeys(center,radius).filter(k=>available.has(k));
    const rows=(await Promise.all(keys.map(k=>loadTile(manifest,k)))).flat();
    const result:PoiResult={items:searchRows(rows,center,radius),source:stale?'stale':'live',savedAt:Date.parse(manifest.builtAt)};
    saveResult(key,result);return result;
  }catch(e){if(fallback)return {...fallback,source:'stale' as const};throw new Error(`Nearby amenities dataset could not be loaded. ${e instanceof Error?e.message:'Retry when connected.'}`);}})();
  pendingResults.set(key,task);try{return await task;}finally{pendingResults.delete(key);}
}
export async function loadPois(center:Coordinates,radiusKm=2):Promise<Poi[]>{return (await loadPoisResult(center,radiusKm)).items;}
