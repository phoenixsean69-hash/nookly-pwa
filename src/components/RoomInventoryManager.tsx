import { FieldError } from './feedback/FieldError';
import { InlineNotice } from './feedback/InlineNotice';
import { humanizeError, inventoryReason } from '../lib/errors';
// nookly-listing-parity-v1
import MoneyInput from './MoneyInput';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, BedDouble, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { NooklyUser, Property } from '../types';
import { prepareRoomInventory, initializeRoomInventory, inventoryPlan, readRoomInventory, validateInventoryPlan, type InventorySummary, type RoomCategoryInput } from '../lib/roomInventoryClient';
import '../room-inventory.css';
import DraftInventoryControls from './DraftInventoryControls';

type DraftRow = {key:number; name:string; capacity:string; roomCount:string; rent:string; deposit:string; hasEnsuite?:boolean; genderPolicy:RoomCategoryInput['genderPolicy']};
const initial=(key:number):DraftRow=>({key,name:'',capacity:'4',roomCount:'1',rent:'',deposit:'0',genderPolicy:'mixed'});
const toCents=(value:string)=>/^\d+(?:\.\d{1,2})?$/.test(value.trim())?Math.round(Number(value)*100):NaN;
const toCategory=(row:DraftRow):RoomCategoryInput=>({name:row.name.trim(),capacity:Number(row.capacity),roomCount:Number(row.roomCount),monthlyRentCents:toCents(row.rent),depositCents:toCents(row.deposit),hasEnsuite:row.hasEnsuite===true,currency:'USD',genderPolicy:row.genderPolicy});
const money=(cents:number)=>new Intl.NumberFormat('en-ZW',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(cents/100);
const message=(e:unknown, writing=false)=>humanizeError(e,writing?'roomsWrite':'roomsRead');
export default function RoomInventoryManager({property,user,online,onBack}:{property:Property;user:NooklyUser;online:boolean;onBack:()=>void}){
  const [data,setData]=useState<InventorySummary|null>(null);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [version,setVersion]=useState(0);
  const [confirmed,setConfirmed]=useState(false);const [rows,setRows]=useState<DraftRow[]>([initial(1)]);
  const [saving,setSaving]=useState(false);const [sharedBathrooms,setSharedBathrooms]=useState(String(property.bathrooms??0));
  const [expanded,setExpanded]=useState<string[]>([]);
  const published=property.inventoryReady===true;
  // nookly-room-setup-v3
  const paused=data?.propertyPaused??(property.isAvailable===false);
  const blocked=data?.setupBlockedReason;
  const setupStatusVerified=typeof data?.propertyPaused==='boolean'&&Object.prototype.hasOwnProperty.call(data,'setupBlockedReason');
  const [preparing,setPreparing]=useState(false);
  const prepare=async()=>{if(!owner||!online||!data||!setupStatusVerified||blocked||published||busy||saving||preparing||!confirmed)return;setPreparing(true);setError('');try{const result=await prepareRoomInventory(user,property.$id);setData(result);}catch(e){setError(message(e,true));}finally{setPreparing(false)}};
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
    e.preventDefault();if(!owner||!online||!paused||published||!data||!setupStatusVerified||!!blocked||preparing||data.categories.length||!confirmed||validation||saving||busy)return;
    setSaving(true);setError('');
    try{const result=await initializeRoomInventory(user,property.$id,categories,confirmed,Number(sharedBathrooms));setData(result);setConfirmed(false);setVersion(v=>v+1);}catch(e){setError(message(e,true));}finally{setSaving(false)}
  };
  if(!owner)return <section className="nw-panel nri-panel"><p>Only the property owner can manage this inventory.</p><button className="btn outline-btn" onClick={onBack}>Back</button></section>;
  return <section className="nri-panel" aria-label="Manage rooms">
    <div className="nri-heading"><button type="button" className="btn outline-btn" onClick={onBack}><ArrowLeft size={16}/> Properties</button><button type="button" className="btn outline-btn" disabled={!online||busy||saving||preparing} onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16}/> Refresh</button></div>
    <h2>Manage rooms</h2><p className="muted">{property.propertyName||'Property'} · {published?'Published inventory':data?.categories.length?'Room inventory draft':paused?'Paused listing':'Available listing'}</p>
    {!published&&<p className="nw-alert" role="status">Room setup and editing are available for eligible paused listings. Publishing and live tenant allocation are not enabled here.</p>}
    {!online&&<p className="nw-alert" role="status">Offline. Reconnect to verify current availability. Editing is disabled.</p>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {busy&&<p role="status">Loading room inventory…</p>}
    {data&&data.categories.length>0&&<>
      <div className="nri-metrics">{[['Rooms',data.totalRooms],['Rooms with vacancies',data.availableRooms],['Total beds',data.totalBeds],['Vacant beds',data.availableBeds],['Occupied beds',data.occupiedBeds],['Reserved beds',data.reservedBeds]].map(([label,value])=><div className="nw-panel" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      {!data.inventoryValid&&<p className="nw-alert nw-error">Some rooms are missing details. Their spaces won’t be counted as available.</p>}
      <h3>Room categories</h3>
      {data.categories.map(c=><article className="nw-panel nri-category" key={c.id}>
        <div className="nri-category-head"><div><strong>{c.name}</strong><p>{c.capacity} people per room · {c.availableRooms} of {c.totalRooms} rooms have vacancies</p></div><div><strong>{money(c.monthlyRentCents)}</strong><small> / person / month</small></div></div>
        <div className="nri-bar" role="progressbar" aria-label="Available beds" aria-valuemin={0} aria-valuemax={Math.max(1,c.totalBeds)} aria-valuenow={c.availableBeds}><span style={{width:`${c.totalBeds?100*c.availableBeds/c.totalBeds:0}%`}}/></div>
        <p><strong>{c.availableBeds} of {c.totalBeds} beds available</strong> · {c.fullyVacantRooms} completely empty rooms</p><p className="muted">{c.occupiedBeds} occupied · {c.reservedBeds} reserved · {c.genderPolicy||'Mixed'} · {c.hasEnsuite?'En-suite':'Shared bathroom'}</p>
        <button type="button" className="btn outline-btn" aria-expanded={expanded.includes(c.id)} onClick={()=>setExpanded(old=>old.includes(c.id)?old.filter(id=>id!==c.id):[...old,c.id])}>{expanded.includes(c.id)?'Hide rooms':'View individual rooms'}</button>
        {expanded.includes(c.id)&&<div className="nri-room-list">{c.rooms.map(r=><div className="nri-room" key={r.id}><BedDouble size={21}/><div><strong>{r.roomNumber}</strong><small>{!r.inventoryValid?'Inventory needs verification':r.status!=='active'?r.status:`${r.availableBeds} of ${r.capacity} beds available`}</small></div><span>{r.occupiedBeds} occupied · {r.reservedBeds} reserved</span></div>)}</div>}
      </article>)}
      {!published&&paused&&<DraftInventoryControls key={`${property.$id}-${version}`} user={user} property={{...property,isAvailable:false}} online={online} onChange={setData}/>}
      {published&&<p className="muted">Published inventory is read-only until the secure allocation workflow is ready.</p>}{!published&&!paused&&<p className="nw-alert">This listing is available. Return to Properties and pause it before editing its room inventory.</p>}
    </>}
    {data&&data.categories.length===0&&<article className="nw-panel nri-category"><h3>Set up room inventory</h3><p>Define each room type and Nookly will generate its rooms and individual bed records.</p>
      {published?<p className="nw-alert">This property’s rooms have already been set up.</p>:!setupStatusVerified?<p className="nw-alert">Room setup is temporarily unavailable. Please try again later.</p>:blocked?<p className="nw-alert nw-error" role="alert">{inventoryReason(blocked)}</p>:!paused?<div className="nri-form"><p>Pause this listing to prevent new enquiries while you configure rooms. Existing records will not be deleted.</p><label className="nri-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I confirm there are no existing tenants, reservations or applications.</span></label><button type="button" className="btn" disabled={!online||busy||saving||preparing||!confirmed} onClick={()=>void prepare()}>{preparing?'Pausing listing…':'Pause & set up rooms'}</button></div>:<form className="nri-form" onSubmit={save}><label>Shared bathrooms (exclude en-suite bathrooms)<input type="number" required min={0} step={1} value={sharedBathrooms} onChange={e=>setSharedBathrooms(e.target.value)}/></label><p>Total bathrooms after setup: {Number(sharedBathrooms)+categories.reduce((n,c)=>n+(c.hasEnsuite?c.roomCount:0),0)}</p>
        {rows.map((row,i)=><fieldset key={row.key}><legend>Room category {i+1}</legend><label>Category name<input required maxLength={100} value={row.name} onChange={e=>update(row.key,{name:e.target.value})} placeholder="e.g. 4-person shared"/></label><div className="nri-fields"><label>People per room<input required type="number" min="1" max="16" step="1" value={row.capacity} onChange={e=>update(row.key,{capacity:e.target.value})}/></label><label>Number of rooms<input required type="number" min="1" max="80" step="1" value={row.roomCount} onChange={e=>update(row.key,{roomCount:e.target.value})}/></label><label>Rent/person (USD)<MoneyInput min={0.01} value={row.rent} onChange={v=>update(row.key,{rent:v})}/></label><label>Deposit (USD)<MoneyInput value={row.deposit} onChange={v=>update(row.key,{deposit:v})}/></label></div><label className="nw-checkbox"><input type="checkbox" checked={row.hasEnsuite===true} onChange={e=>update(row.key,{hasEnsuite:e.target.checked})}/> Has en-suite bathroom?</label><label>Room policy<select value={row.genderPolicy} onChange={e=>update(row.key,{genderPolicy:e.target.value as DraftRow['genderPolicy']})}><option value="mixed">Mixed</option><option value="male">Male</option><option value="female">Female</option></select></label>{rows.length>1&&<button type="button" className="btn outline-btn" onClick={()=>setRows(old=>old.filter(x=>x.key!==row.key))}><Trash2 size={15}/> Remove category</button>}</fieldset>)}
        <button type="button" className="btn outline-btn" disabled={rows.length>=20||saving} onClick={()=>setRows(old=>[...old,initial(Math.max(...old.map(x=>x.key))+1)])}><Plus size={16}/> Add room category</button>
        <p>{Number.isFinite(plan.rooms)&&Number.isFinite(plan.beds)?`${plan.rooms} rooms · ${plan.beds} beds`:'Enter valid room counts.'}</p>
        <label className="nri-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> <span>I confirm this property has no existing tenants, reservations or applications to reconcile.</span></label>
        {validation&&<FieldError message={validation}/>}
        <button type="submit" className="btn" disabled={!online||busy||saving||!confirmed||!!validation}>{saving?'Creating rooms…':'Create room inventory'}</button>
      </form>}
    </article>}
  </section>;
}
