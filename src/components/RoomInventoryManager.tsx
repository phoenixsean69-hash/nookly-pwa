import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, BedDouble, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { NooklyUser, Property } from '../types';
import { initializeRoomInventory, inventoryPlan, readRoomInventory, validateInventoryPlan, type InventorySummary, type RoomCategoryInput } from '../lib/roomInventoryClient';
import '../room-inventory.css';
import DraftInventoryControls from './DraftInventoryControls';

type DraftRow = {key:number; name:string; capacity:string; roomCount:string; rent:string; deposit:string; genderPolicy:RoomCategoryInput['genderPolicy']};
const initial=(key:number):DraftRow=>({key,name:'',capacity:'4',roomCount:'1',rent:'',deposit:'0',genderPolicy:'mixed'});
const toCents=(value:string)=>/^\d+(?:\.\d{1,2})?$/.test(value.trim())?Math.round(Number(value)*100):NaN;
const toCategory=(row:DraftRow):RoomCategoryInput=>({name:row.name.trim(),capacity:Number(row.capacity),roomCount:Number(row.roomCount),monthlyRentCents:toCents(row.rent),depositCents:toCents(row.deposit),currency:'USD',genderPolicy:row.genderPolicy});
const money=(cents:number)=>new Intl.NumberFormat('en-ZW',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(cents/100);
const message=(e:unknown)=>e instanceof Error?e.message:'Could not load room inventory.';
export default function RoomInventoryManager({property,user,online,onBack}:{property:Property;user:NooklyUser;online:boolean;onBack:()=>void}){
  const [data,setData]=useState<InventorySummary|null>(null);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [version,setVersion]=useState(0);
  const [confirmed,setConfirmed]=useState(false);const [rows,setRows]=useState<DraftRow[]>([initial(1)]);
  const [saving,setSaving]=useState(false);
  const [expanded,setExpanded]=useState<string[]>([]);
  const published=property.inventoryReady===true;
  const paused=property.isAvailable===false;
  const owner=user.userMode==='landlord'&&property.creatorId===user.accountId;
  useEffect(()=>{
    let active=true;
    if(!owner||!online){setBusy(false);return;}
    setBusy(true);setError('');setData(null);
    readRoomInventory(user,property.$id,published).then(result=>{if(active)setData(result)}).catch(e=>{if(active)setError(message(e))}).finally(()=>{if(active)setBusy(false)});
    return()=>{active=false};
  },[user.accountId,property.$id,published,online,owner,version]);
  const categories=rows.map(toCategory);const validation=validateInventoryPlan(categories);
  const plan=inventoryPlan(categories);
  const update=(key:number,patch:Partial<DraftRow>)=>setRows(old=>old.map(row=>row.key===key?{...row,...patch}:row));
  const save=async(e:FormEvent)=>{
    e.preventDefault();if(!owner||!online||!paused||published||!data||data.categories.length||!confirmed||validation||saving||busy)return;
    setSaving(true);setError('');
    try{const result=await initializeRoomInventory(user,property.$id,categories,confirmed);setData(result);setConfirmed(false);setVersion(v=>v+1);}catch(e){setError(message(e));}finally{setSaving(false)}
  };
  if(!owner)return <section className="nw-panel nri-panel"><p>Only the property owner can manage this inventory.</p><button className="btn outline-btn" onClick={onBack}>Back</button></section>;
  return <section className="nri-panel" aria-label="Manage rooms">
    <div className="nri-heading"><button type="button" className="btn outline-btn" onClick={onBack}><ArrowLeft size={16}/> Properties</button><button type="button" className="btn outline-btn" disabled={!online||busy||saving} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16}/> Refresh</button></div>
    <h2>Manage rooms</h2><p className="muted">{property.propertyName||'Property'} · {published?'Published inventory':'Private draft'}</p>
    {!published&&<p className="nw-alert" role="status">Draft only. Keep this listing paused. Existing tenants and reservations must be reconciled before publishing.</p>}
    {!online&&<p className="nw-alert" role="status">Offline. Reconnect to verify current availability. Editing is disabled.</p>}
    {error&&<p className="nw-alert nw-error" role="alert">{error}</p>}
    {busy&&<p role="status">Loading room inventory…</p>}
    {data&&data.categories.length>0&&<>
      <div className="nri-metrics">{[['Rooms',data.totalRooms],['Rooms with vacancies',data.availableRooms],['Total beds',data.totalBeds],['Vacant beds',data.availableBeds],['Occupied beds',data.occupiedBeds],['Reserved beds',data.reservedBeds]].map(([label,value])=><div className="nw-panel" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      {!data.inventoryValid&&<p className="nw-alert nw-error">Some rooms have incomplete inventory. Their vacancies are not counted.</p>}
      <h3>Room categories</h3>
      {data.categories.map(c=><article className="nw-panel nri-category" key={c.id}>
        <div className="nri-category-head"><div><strong>{c.name}</strong><p>{c.capacity} people per room · {c.availableRooms} of {c.totalRooms} rooms have vacancies</p></div><div><strong>{money(c.monthlyRentCents)}</strong><small> / person / month</small></div></div>
        <div className="nri-bar" role="progressbar" aria-label="Available beds" aria-valuemin={0} aria-valuemax={Math.max(1,c.totalBeds)} aria-valuenow={c.availableBeds}><span style={{width:`${c.totalBeds?100*c.availableBeds/c.totalBeds:0}%`}}/></div>
        <p><strong>{c.availableBeds} of {c.totalBeds} beds available</strong> · {c.fullyVacantRooms} completely empty rooms</p><p className="muted">{c.occupiedBeds} occupied · {c.reservedBeds} reserved · {c.genderPolicy||'Mixed'}</p>
        <button type="button" className="btn outline-btn" aria-expanded={expanded.includes(c.id)} onClick={()=>setExpanded(old=>old.includes(c.id)?old.filter(id=>id!==c.id):[...old,c.id])}>{expanded.includes(c.id)?'Hide rooms':'View individual rooms'}</button>
        {expanded.includes(c.id)&&<div className="nri-room-list">{c.rooms.map(r=><div className="nri-room" key={r.id}><BedDouble size={21}/><div><strong>{r.roomNumber}</strong><small>{!r.inventoryValid?'Inventory needs verification':r.status!=='active'?r.status:`${r.availableBeds} of ${r.capacity} beds available`}</small></div><span>{r.occupiedBeds} occupied · {r.reservedBeds} reserved</span></div>)}</div>}
      </article>)}
      {!published&&<DraftInventoryControls key={`${property.$id}-${version}`} user={user} property={property} online={online} onChange={setData}/>}
      {published&&<p className="muted">Published inventory is read-only until the secure allocation workflow is ready.</p>}
    </>}
    {data&&data.categories.length===0&&<article className="nw-panel nri-category"><h3>Set up room inventory</h3><p>Define each room type and Nookly will generate its rooms and individual bed records.</p>
      {!paused||published?<p className="nw-alert">Pause an empty test listing before creating its first inventory.</p>:<form className="nri-form" onSubmit={save}>
        {rows.map((row,i)=><fieldset key={row.key}><legend>Room category {i+1}</legend><label>Category name<input required maxLength={100} value={row.name} onChange={e=>update(row.key,{name:e.target.value})} placeholder="e.g. 4-person shared"/></label><div className="nri-fields"><label>People per room<input required type="number" min="1" max="16" step="1" value={row.capacity} onChange={e=>update(row.key,{capacity:e.target.value})}/></label><label>Number of rooms<input required type="number" min="1" max="80" step="1" value={row.roomCount} onChange={e=>update(row.key,{roomCount:e.target.value})}/></label><label>Rent/person (USD)<input required type="number" min="0.01" max="100000" step="0.01" value={row.rent} onChange={e=>update(row.key,{rent:e.target.value})}/></label><label>Deposit (USD)<input required type="number" min="0" max="100000" step="0.01" value={row.deposit} onChange={e=>update(row.key,{deposit:e.target.value})}/></label></div><label>Room policy<select value={row.genderPolicy} onChange={e=>update(row.key,{genderPolicy:e.target.value as DraftRow['genderPolicy']})}><option value="mixed">Mixed</option><option value="male">Male</option><option value="female">Female</option></select></label>{rows.length>1&&<button type="button" className="btn outline-btn" onClick={()=>setRows(old=>old.filter(x=>x.key!==row.key))}><Trash2 size={15}/> Remove category</button>}</fieldset>)}
        <button type="button" className="btn outline-btn" disabled={rows.length>=20||saving} onClick={()=>setRows(old=>[...old,initial(Math.max(...old.map(x=>x.key))+1)])}><Plus size={16}/> Add room category</button>
        <p>{Number.isFinite(plan.rooms)&&Number.isFinite(plan.beds)?`${plan.rooms} rooms · ${plan.beds} beds · ${plan.operations}/80 database rows`:'Enter valid room counts.'}</p>
        <label className="nri-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> <span>I confirm this is a dedicated empty test listing with no existing tenants, reservations or applications to reconcile.</span></label>
        {validation&&<p className="muted">{validation}</p>}
        <button type="submit" className="btn" disabled={!online||busy||saving||!confirmed||!!validation}>{saving?'Creating draft…':'Create private draft'}</button>
      </form>}
    </article>}
  </section>;
}
