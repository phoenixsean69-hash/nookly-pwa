import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeft, Building2, Check, CheckCircle2, ImagePlus, MapPin, Plus, RefreshCw, Send, Trash2, X, Eye, Heart, Star, CalendarClock } from 'lucide-react';
import { databases, Query, requireSetting, settings } from '../lib/appwrite';
import { asNumber, createListing, deleteListing, editListing, listLandlordRequests, listingData, messageOf, setListingAvailable, updateRentalRequest, uploadListingImage, uploadListingVideo, validateListing, type ListingDraft, type RentalRequest } from '../lib/propertyWorkflows';
import type { NooklyUser, Property } from '../types';
import RoomInventoryManager from './RoomInventoryManager';
import { FacilityEditor } from './FacilityControls';
import { serializeFacilities } from '../lib/facilities';
// NOOKLY_FACILITIES_ZW_V1
import NewPropertyRooms, { initialRoomCategory } from './NewPropertyRooms';
import { initializeRoomInventory, readRoomInventory, inventoryPlan, validateInventoryPlan, type RoomCategoryInput } from '../lib/roomInventoryClient';
import { createPrivateRoomListing } from '../lib/propertyWorkflows';
// NOOKLY_ROOM_CREATION_V1
// Also conservatively protects older paused zero-slot boarding drafts.
const isRoomDraft=(p:Property)=>p.type==='Boarding' && p.isAvailable===false && p.inventoryReady!==true && asNumber(p.totalSlots)===0;

const EMPTY:ListingDraft={propertyName:'',type:'Boarding',description:'',address:'',price:0,priceThreshold:0,area:0,roomFor:1,bedrooms:1,bathrooms:1,totalSlots:0,availableSlots:0,isAvailable:true,facilities:'',curfew:'',latitude:null,longitude:null};
const types=['Boarding','House','Apartment','Cottage','Duplex','Studio','Luxury'];
const photoFields=['image1','image2','image3'] as const;
const videoFields=['video1','video2','video3'] as const;
function draftOf(p?:Property):ListingDraft {return p ? {
  propertyName:p.propertyName||'',type:p.type||'Boarding',description:p.description||'',address:p.address||'',price:asNumber(p.price),
  priceThreshold:asNumber(p.priceThreshold),area:asNumber(p.area),roomFor:asNumber(p.roomFor),bedrooms:asNumber(p.bedrooms),bathrooms:asNumber(p.bathrooms),
  totalSlots:asNumber(p.totalSlots),availableSlots:asNumber(p.availableSlots),isAvailable:p.isAvailable!==false,facilities:serializeFacilities(p.facilities),curfew:String(p.curfew||''),latitude:p.latitude!==null&&p.latitude!==undefined&&Number.isFinite(Number(p.latitude))?Number(p.latitude):null,longitude:p.longitude!==null&&p.longitude!==undefined&&Number.isFinite(Number(p.longitude))?Number(p.longitude):null,image1:p.image1,image2:p.image2,image3:p.image3,video1:typeof p.video1==='string'?p.video1:undefined,video2:typeof p.video2==='string'?p.video2:undefined,video3:typeof p.video3==='string'?p.video3:undefined,
}: {...EMPTY};}

function PickMapPin({latitude,longitude,onChange}:{latitude:number|null;longitude:number|null;onChange:(lat:number,lng:number)=>void}) {
  const ref=useRef<HTMLDivElement>(null);const map=useRef<L.Map|null>(null);const marker=useRef<L.Marker|null>(null);
  useEffect(()=>{
    if(!ref.current||map.current)return;
    const lat=latitude??-17.8252,lon=longitude??31.0335;
    const m=L.map(ref.current,{zoomControl:true}).setView([lat,lon],latitude===null?10:16);map.current=m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19}).addTo(m);
    const setMarker=(lat:number,lng:number)=>{marker.current?.remove();marker.current=L.marker([lat,lng],{draggable:true,icon:L.divIcon({className:'nw-location-icon',html:'<span class="nw-pin-marker">⌂</span>',iconSize:[34,34],iconAnchor:[17,34]})}).addTo(m);
      marker.current.on('dragend',()=>{const p=marker.current?.getLatLng();if(p)onChange(p.lat,p.lng)});};
    if(latitude!==null&&longitude!==null)setMarker(latitude,longitude);
    m.on('click',(event:L.LeafletMouseEvent)=>{setMarker(event.latlng.lat,event.latlng.lng);onChange(event.latlng.lat,event.latlng.lng)});
    const timer=window.setTimeout(()=>m.invalidateSize(),80);
    return()=>{window.clearTimeout(timer);map.current=null;marker.current=null;m.remove();};
  // Mount on form open. The parent never swaps its identity while editing.
  },[]);
  return <div className="nw-map-picker"><div className="nw-pickmap" ref={ref} aria-label="Choose the property location by clicking or dragging the map pin"/><p className="nw-small"><MapPin size={14}/> {latitude===null||longitude===null?'Click the map to choose an exact location.':'Pin: '+latitude.toFixed(6)+', '+longitude.toFixed(6)}. This does not automatically verify the address.</p></div>;
}

function ListingEditor({user,existing,onExit,onSaved,onInventorySaved,online}:{user:NooklyUser;existing:Property|null;onExit:()=>void;onSaved:()=>Promise<void>;onInventorySaved:(p:Property)=>void;online:boolean}) {
  const [draft,setDraft]=useState<ListingDraft>(()=>draftOf(existing||undefined));
  const [categories,setCategories]=useState<RoomCategoryInput[]>(()=>[initialRoomCategory()]);
  const [confirmed,setConfirmed]=useState(false);
  const [created,setCreated]=useState<Property|null>(null);
  const [draftId]=useState(()=>globalThis.crypto.randomUUID());
  const roomMode=!existing&&draft.type==='Boarding';
  const protectedEdit=!!existing&&isRoomDraft(existing);
  const plan=inventoryPlan(categories);
  const validation=roomMode?validateInventoryPlan(categories):null;
  const [photos,setPhotos]=useState<(File|null)[]>([null,null,null]);
  const [videos,setVideos]=useState<(File|null)[]>([null,null,null]);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [stage,setStage]=useState('');
  const update=(field:keyof ListingDraft,value:string|number|boolean|null)=>setDraft(p=>({...p,[field]:value}));
  const save=async(e:FormEvent)=>{
    e.preventDefault();setError('');
    if(roomMode&&(validation||!confirmed)){setError(validation||'Confirm the property is empty.');return;}
    // Legacy scalar fields are compatibility placeholders, not inventory counts.
    const prepared:ListingDraft=roomMode?{...draft,price:Math.min(...categories.map(x=>x.monthlyRentCents))/100,priceThreshold:0,bedrooms:plan.rooms,roomFor:0,totalSlots:0,availableSlots:0,isAvailable:false}:protectedEdit?{...draft,isAvailable:false}:draft;
    try{validateListing(prepared)}catch(err){setError(messageOf(err));return;}
    setBusy(true);
    try{
      if(roomMode&&created){
        setStage('Checking saved draft…');
        const current=await readRoomInventory(user,created.$id,false);
        if(!current.categories.length){const initialized=await initializeRoomInventory(user,created.$id,categories,true);if(!initialized.inventoryValid)throw new Error('Inventory was saved but is incomplete. Open Manage rooms.');}
        else if(!current.inventoryValid)throw new Error('Saved inventory is incomplete. Open Manage rooms to inspect it.');
        await onSaved();onInventorySaved(created);return;
      }
      const saved={...prepared};
      for(let i=0;i<photos.length;i++)if(photos[i]){
        setStage(`Uploading photo ${i+1}…`);
        saved[photoFields[i]]=await uploadListingImage(user,photos[i]!);
      }
      for(let i=0;i<videos.length;i++)if(videos[i]){setStage(`Uploading video ${i+1}…`);saved[videoFields[i]]=await uploadListingVideo(user,videos[i]!);}
      setStage(existing?'Updating listing…':roomMode?'Saving property draft…':'Publishing listing…');
      if(roomMode){
        const property=await createPrivateRoomListing(user,saved,draftId);
        setCreated(property);
        setStage('Creating room and bed inventory…');
        const current=await readRoomInventory(user,property.$id,false);
        if(!current.categories.length){const initialized=await initializeRoomInventory(user,property.$id,categories,true);if(!initialized.inventoryValid)throw new Error('Inventory was saved but is incomplete. Open Manage rooms.');}
        else if(!current.inventoryValid)throw new Error('Saved inventory is incomplete. Open Manage rooms to inspect it.');
        await onSaved();onInventorySaved(property);return;
      }
      if(existing)await editListing(user,existing.$id,saved);else await createListing(user,saved);
      await onSaved();onExit();
    }catch(err){setError(messageOf(err))}finally{setBusy(false);setStage('')}
  };
  const numberInput=(label:string,field:keyof ListingDraft,min=0)=><label>{label}<input type="number" min={min} step={1} value={String(draft[field]??'')} onChange={e=>update(field,Math.max(0,Number(e.target.value)))} /></label>;
  return <section className="nw-panel nw-listing-editor"><div className="nw-title-row"><div><span className="section-kicker">LANDLORD LISTINGS</span><h2>{existing?'Edit property':'Add new accommodation'}</h2><p>The same property data used by Nookly Mobile.</p></div><button className="btn outline-btn" onClick={()=>{if(created)onInventorySaved(created);else onExit()}} disabled={busy} type="button"><X size={16}/>Close</button></div>
    <form onSubmit={e=>void save(e)}><fieldset className="nri-property-fields" disabled={busy||!!created}><div className="nw-form-grid">
      <label className="nw-wide">Property name<input required minLength={3} value={draft.propertyName} onChange={e=>update('propertyName',e.target.value)} placeholder="e.g. Greenside Boarding House"/></label>
      <label>Property type<select disabled={protectedEdit} value={draft.type} onChange={e=>update('type',e.target.value)}>{types.map(t=><option key={t}>{t}</option>)}</select></label>
      {!roomMode&&!protectedEdit&&<label>Monthly rent (USD)<input required type="number" min="1" value={draft.price||''} onChange={e=>update('price',Number(e.target.value))}/></label>}
      <label className="nw-wide">Full address<input required minLength={6} value={draft.address} onChange={e=>update('address',e.target.value)} placeholder="House number, road, suburb, city"/></label>
      <label className="nw-wide">Description<textarea required minLength={15} value={draft.description} onChange={e=>update('description',e.target.value)} placeholder="Describe your rooms, bills, rules, deposit and nearby services"/></label>
      <FacilityEditor value={draft.facilities} onChange={v=>update('facilities',v)}/>
      {!roomMode&&!protectedEdit&&numberInput('Bedrooms','bedrooms')}{numberInput('Bathrooms','bathrooms')}
      {!roomMode&&!protectedEdit&&numberInput('Room for (people)','roomFor')}{numberInput('Area (m²)','area')}
      {!roomMode&&!protectedEdit&&<>{numberInput('Total beds / slots (0 for whole unit)','totalSlots')}{numberInput('Available beds / slots','availableSlots')}{numberInput('Minimum rental offer (USD, 0 for none)','priceThreshold')}</>}
      <label>Curfew / rules<input value={draft.curfew} onChange={e=>update('curfew',e.target.value)} placeholder="Optional"/></label>
      {!roomMode&&!protectedEdit&&<label className="nw-wide nw-checkbox"><input type="checkbox" checked={draft.isAvailable} onChange={e=>update('isAvailable',e.target.checked)}/> Publish as available{draft.totalSlots>0&&draft.availableSlots===0?' (will be marked full)':''}</label>}{protectedEdit&&<p className="nw-wide nw-small">Room inventory is managed in Manage rooms. This draft must remain paused.</p>}
    </div>
    {roomMode&&<NewPropertyRooms categories={categories} onChange={setCategories} confirmed={confirmed} onConfirm={setConfirmed}/>}
    <h3>Photos</h3><p className="nw-small">Up to three JPG, PNG or WebP photos, 5 MB each. Uploaded images use your existing Appwrite storage bucket.</p><div className="nw-photo-grid">{photoFields.map((field,i)=><label key={field}><span>Photo {i+1}</span>{draft[field]&&!photos[i]&&<img src={draft[field]} alt={`Current property photo ${i+1}`}/>}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhotos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{photos[i]&&<small>{photos[i]?.name}</small>}</label>)}</div>
    <h3>Video tours (optional)</h3><p className="nw-small">Up to three MP4 or WebM videos, each smaller than 25 MB. Videos are not compressed in the browser.</p>
    <div className="nw-photo-grid">{videoFields.map((field,i)=><label key={field}><span>Video {i+1}</span>{draft[field]&&!videos[i]&&<video controls preload="metadata" src={draft[field]} style={{width:'100%',maxHeight:120}}/>}<input type="file" accept="video/mp4,video/webm" onChange={e=>setVideos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{videos[i]&&<small>{videos[i]?.name}</small>}</label>)}</div>
    <h3>Exact property location</h3><p className="nw-small">Select the pin manually and check the address. Never use a nearby landmark as if it were the property's true location.</p>
    <PickMapPin latitude={draft.latitude} longitude={draft.longitude} onChange={(lat,lng)=>setDraft(d=>({...d,latitude:lat,longitude:lng}))}/>
    </fieldset>
    {created&&<p className="nw-alert">Property saved as a paused draft. If inventory setup failed, retry below or open Manage rooms. Do not create another property.</p>}
    <div className="nw-inline-actions"><button type="button" className="btn outline-btn" disabled={busy||!!created} onClick={()=>setDraft(x=>({...x,latitude:null,longitude:null}))}>Remove pin</button><button type="submit" className="btn" disabled={busy||!online||!!(roomMode&&(validation||!confirmed))}><Check size={16}/>{busy?stage:created?'Retry room setup':existing?'Save changes':roomMode?'Create property & rooms':'Publish property'}</button>{created&&<button type="button" className="btn outline-btn" disabled={busy} onClick={()=>onInventorySaved(created)}>Open Manage rooms</button>}</div>
    {error&&<p className="nw-alert nw-error" role="alert">{error}</p>}
    {!online&&<p className="nw-alert">You're offline. Reconnect to publish or edit listings.</p>}
    </form></section>;
}

export default function LandlordWorkspace({user,online,refresh}:{user:NooklyUser|null;online:boolean;refresh:()=>Promise<void>}) {
  const [list,setList]=useState<Property[]>([]);const [requests,setRequests]=useState<RentalRequest[]>([]);
  const [mode,setMode]=useState<'overview'|'new'|'edit'|'rooms'>('overview');const [edit,setEdit]=useState<Property|null>(null);
  const location=useLocation();const navigate=useNavigate();
  const tab=location.pathname==='/landlord/requests'?'inbox':'listings';
  useEffect(()=>{setMode(location.pathname==='/landlord'&&new URLSearchParams(location.search).get('action')==='new'?'new':'overview');setEdit(null)},[location.pathname,location.search]);const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');const [notice,setNotice]=useState('');const [busyId,setBusyId]=useState('');
  const load=useCallback(async()=>{
    if(!user||user.userMode!=='landlord'||!online)return;
    setLoading(true);setError('');
    try{
      const result=await databases.listDocuments({databaseId:requireSetting(settings.databaseId,'VITE_APPWRITE_DATABASE_ID'),collectionId:requireSetting(settings.propertiesCollectionId,'VITE_APPWRITE_PROPERTIES_COLLECTION_ID'),queries:[Query.equal('creatorId',user.accountId),Query.orderDesc('$createdAt'),Query.limit(100)]});
      const owned=result.documents as unknown as Property[];
      setList(owned);
      // Some deployments permit owner listing reads but not request reads.
      try{setRequests(await listLandlordRequests(user,owned))}catch(e){setRequests([]);setError('Listings loaded, but rental requests could not be read: '+messageOf(e))}
    }catch(e){setError(messageOf(e))}finally{setLoading(false)}
  },[user?.accountId,user?.userMode,online]);
  useEffect(()=>{void load()},[load]);
  if(!user)return <section className="container page-inner"><h1>Landlord workspace</h1><Link className="btn" to="/sign-in?returnTo=%2Flandlord">Sign in as a landlord</Link></section>;
  if(user.userMode!=='landlord')return <section className="container page-inner"><h1>Landlord access only</h1><p>Sign in with a landlord account to manage listings.</p></section>;
  const act=async(id:string,fn:()=>Promise<unknown>,success:string)=>{setBusyId(id);setError('');setNotice('');try{await fn();setNotice(success);await load();await refresh()}catch(e){setError(messageOf(e))}finally{setBusyId('')}};
  const saved=async()=>{setNotice('Listing saved successfully.');await load();await refresh()};
  const respond=async(req:RentalRequest,next:'approved'|'rejected')=>{
    setBusyId(req.$id);setError('');setNotice('');
    try{
      const result=await updateRentalRequest(user,req,list,next);
      setNotice(result.warning||`Request ${next}.`);
      await load();await refresh();
    }catch(e){setError(messageOf(e))}finally{setBusyId('')}
  };
  return <section className="container page-inner nw-landlord"><div className="nw-title-row"><div><span className="section-kicker">YOUR NOOKLY BUSINESS</span><h1>{tab==='inbox'?'Rental requests':'My properties'}</h1><p>{tab==='inbox'?'Review applications for your properties.':'Manage your properties and availability.'}</p></div><div className="nw-inline-actions"><button className="btn outline-btn" type="button" onClick={()=>void load()} disabled={loading||!online}><RefreshCw size={16}/>Refresh</button><button className="btn" onClick={()=>{setMode('new');setEdit(null)}}><Plus size={16}/>Add property</button></div></div>
    {error&&<p className="nw-alert nw-error" role="alert">{error}</p>}{notice&&<p className="nw-alert nw-success" role="status">{notice}</p>}
    {mode==='rooms'&&edit?<RoomInventoryManager key={user.accountId+':'+edit.$id} user={user} property={edit} online={online} onBack={()=>{setMode('overview');setEdit(null);if(location.search)navigate('/landlord',{replace:true})}}/>:mode!=='overview'?<ListingEditor key={edit?.$id||'new'} user={user} existing={edit} online={online} onSaved={saved} onInventorySaved={p=>{setEdit(p);setMode('rooms');void load()}} onExit={()=>{setMode('overview');if(location.search)navigate('/landlord',{replace:true})}}/>:<>
      <div className="nw-statrow nw-landlord-stats"><span><Building2 size={18}/> <strong>{list.length}</strong> listings</span><span><CheckCircle2 size={18}/> <strong>{list.filter(p=>p.isAvailable!==false).length}</strong> available</span><span><CalendarClock size={18}/> <strong>{requests.filter(x=>x.status==='pending').length}</strong> pending requests</span></div>
      <div className="nw-tabs" role="tablist" aria-label="Landlord sections"><button className={tab==='listings'?'selected':''} onClick={()=>navigate('/landlord')} role="tab" aria-selected={tab==='listings'}>Properties</button><button className={tab==='inbox'?'selected':''} onClick={()=>navigate('/landlord/requests')} role="tab" aria-selected={tab==='inbox'}>Rental requests ({requests.length})</button></div>
      {loading&&<p>Loading your Nookly data…</p>}
      {tab==='listings'?list.length?<div className="nw-listing-grid">{list.map(p=><article className="nw-panel nw-listing-card" key={p.$id}><div className="nw-listing-top">{p.image1&&<img src={p.image1} alt={p.propertyName||'Listing'}/>}<div><strong>{p.propertyName||'Property'}</strong><p>{p.address||'Address not provided'}</p><small>${asNumber(p.price).toLocaleString('en-ZW')} per month · {p.type||'Accommodation'}</small></div></div><div className="nw-statrow"><span><Eye size={14}/>{asNumber(p.views)} {asNumber(p.views)===1?'view':'views'}</span><span><Heart size={14}/>{asNumber(p.likes)} {asNumber(p.likes)===1?'like':'likes'}</span><span><Star size={14}/>{p.rating||'—'}</span></div><p className="nw-small">{p.isAvailable===false?'Paused / unavailable':`Available ${asNumber(p.totalSlots)>0?`${asNumber(p.availableSlots)} / ${asNumber(p.totalSlots)} beds`:'for enquiries'}`}</p><div className="nw-inline-actions"><Link className="btn outline-btn" to={`/properties/${p.$id}`}>View</Link><button type="button" className="btn outline-btn" onClick={()=>{setEdit(p);setMode('rooms')}}>Manage rooms</button><button className="btn outline-btn" onClick={()=>{setEdit(p);setMode('edit')}} type="button">Edit</button><button className="btn outline-btn" type="button" disabled={busyId===p.$id||!online||isRoomDraft(p)} title={isRoomDraft(p)?'Room draft publishing is not yet enabled':undefined} onClick={()=>void act(p.$id,()=>setListingAvailable(user,p.$id,p.isAvailable===false),'Availability updated.')}>{isRoomDraft(p)?'Private draft':p.isAvailable===false?'Make available':'Pause'}</button><button className="nw-danger-btn" type="button" disabled={busyId===p.$id||!online||isRoomDraft(p)} title={isRoomDraft(p)?'Inventory-aware deletion is not yet enabled':undefined} onClick={()=>{if(window.prompt(`Type DELETE to permanently remove “${p.propertyName||'this property'}”`)!=='DELETE')return;void act(p.$id,()=>deleteListing(user,p.$id),'Property deleted.')}}><Trash2 size={15}/>Delete</button></div></article>)}</div>:!loading?<div className="nw-panel nw-empty"><Building2 size={32}/><h2>No listings yet</h2><p>Publish the first property you own to start getting rental enquiries.</p><button className="btn" onClick={()=>setMode('new')}>Add property</button></div>:null
      :requests.length?<div className="nw-request-list">{requests.map(r=><article className="nw-panel nw-request-card" key={r.$id}><div className="nw-title-row"><div><strong>{r.tenantName||'Tenant'}</strong><p>{r.propertyName} · ${asNumber(r.proposedPrice)} proposed / month</p></div><span className={`nw-status nw-${r.status}`}>{r.status}</span></div>{r.message&&<p>{r.message}</p>}<p className="nw-small">{r.moveInDate?`Move-in: ${r.moveInDate} · `:''}{r.leaseDuration?`Duration: ${r.leaseDuration} · `:''}{r.$createdAt?new Date(r.$createdAt).toLocaleDateString('en-ZW'):''}</p><div className="nw-inline-actions">{r.tenantPhone&&<a className="btn outline-btn" href={`tel:${r.tenantPhone.replace(/[^\d+]/g,'')}`}>Call tenant</a>}{r.tenantEmail&&<a className="btn outline-btn" href={`mailto:${encodeURIComponent(r.tenantEmail)}`}>Email</a>}{r.status==='pending'&&<><button className="btn" disabled={busyId===r.$id||!online} onClick={()=>void respond(r,'approved')}>Approve</button><button className="btn outline-btn" disabled={busyId===r.$id||!online} onClick={()=>void respond(r,'rejected')}>Decline</button></>}</div></article>)}</div>:!loading?<div className="nw-panel nw-empty"><Send size={30}/><h2>No rental requests</h2><p>When tenants send applications, they will appear here if the Appwrite requests collection permits owner access.</p></div>:null}
    </>}
  </section>;
}
