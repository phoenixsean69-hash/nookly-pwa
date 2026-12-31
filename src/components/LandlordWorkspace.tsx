import { ListingStatsSkeleton, ListingsSkeleton, RequestsSkeleton } from './Skeletons';
import { InlineNotice } from './feedback/InlineNotice';
import { PropertyRulesEditor, PropertyRulesList } from './PropertyRules';
import { propertySteps, validatePropertyStep, propertyTypes, propertyPolicy, isBoardingType, newPropertyType, normalizeNewProperty, monthlyRentLabel, accommodationSummary } from '../lib/propertyOnboarding';
import '../property-onboarding.css';
import { useLiveRevision } from '../lib/liveEvents';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
// nookly-listing-parity-v1
import PropertyLocationEditor from './PropertyLocationEditor';
// NOOKLY_NEARBY_MEDIA_V3
import { validateVerificationMedia } from '../lib/verificationMedia';
import { preparePropertyPhoto, photoAccept } from '../lib/avatarUpload';
import { fitVerificationVideo } from '../lib/videoFit';
import { ArrowLeft, Building2, Check, CheckCircle2, ImagePlus, Plus, RefreshCw, Send, Trash2, X, Eye, Heart, Star, CalendarClock } from 'lucide-react';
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
// nookly-room-setup-v3
const isRoomDraft=(p:Property)=>/^(boarding(?: house)?|hostel)$/i.test(String(p.type||'').trim()) && p.isAvailable===false && p.inventoryReady!==true;

const EMPTY:ListingDraft={propertyName:'',type:'Boarding',description:'',address:'',price:0,priceThreshold:0,area:0,roomFor:0,bedrooms:0,bathrooms:1,totalSlots:0,availableSlots:0,isAvailable:true,facilities:'',curfew:'',latitude:null,longitude:null};
const types=propertyTypes;
const photoFields=['image1','image2','image3'] as const;
const videoFields=['video1','video2','video3'] as const;
function draftOf(p?:Property):ListingDraft {return p ? {
  propertyName:p.propertyName||'',type:p.type||'Boarding',description:p.description||'',address:p.address||'',price:asNumber(p.price),
  priceThreshold:asNumber(p.priceThreshold),area:asNumber(p.area),roomFor:asNumber(p.roomFor),bedrooms:asNumber(p.bedrooms),bathrooms:asNumber(p.bathrooms),
  totalSlots:asNumber(p.totalSlots),availableSlots:asNumber(p.availableSlots),isAvailable:p.isAvailable!==false,facilities:serializeFacilities(p.facilities),curfew:String(p.curfew||''),latitude:p.latitude!==null&&p.latitude!==undefined&&Number.isFinite(Number(p.latitude))?Number(p.latitude):null,longitude:p.longitude!==null&&p.longitude!==undefined&&Number.isFinite(Number(p.longitude))?Number(p.longitude):null,image1:p.image1,image2:p.image2,image3:p.image3,video1:typeof p.video1==='string'?p.video1:undefined,video2:typeof p.video2==='string'?p.video2:undefined,video3:typeof p.video3==='string'?p.video3:undefined,
}: {...EMPTY};}

function ListingEditor({user,existing,onExit,onSaved,onInventorySaved,online}:{user:NooklyUser;existing:Property|null;onExit:()=>void;onSaved:()=>Promise<void>;onInventorySaved:(p:Property)=>void;online:boolean}) {
  const [draft,setDraft]=useState<ListingDraft>(()=>draftOf(existing||undefined));
  const [negotiationEnabled,setNegotiationEnabled]=useState(
    ()=>asNumber(existing?.priceThreshold)>0
  );

  const [categories,setCategories]=useState<RoomCategoryInput[]>(()=>[initialRoomCategory()]);
  const [confirmed,setConfirmed]=useState(false);
  const [created,setCreated]=useState<Property|null>(null);
  const [draftId]=useState(()=>globalThis.crypto.randomUUID());
  const roomMode=!existing&&draft.type==='Boarding';
  const protectedEdit=!!existing&&isRoomDraft(existing);
  const policy=propertyPolicy(draft.type);
  const inventoryManaged=!!existing&&(protectedEdit||existing.inventoryReady===true);
  const legacyBoardingEdit=!!existing&&isBoardingType(draft.type)&&!inventoryManaged;
  const plan=inventoryPlan(categories);
  const validation=roomMode?validateInventoryPlan(categories):null;
  const [photos,setPhotos]=useState<(File|null)[]>([null,null,null]);
  const [videos,setVideos]=useState<(File|null)[]>([null,null,null]);
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [stage,setStage]=useState('');
  const update=(field:keyof ListingDraft,value:string|number|boolean|null)=>{
    if(field==='type'){
      if(existing||typeof value!=='string'||value===draft.type)return;
      if(isBoardingType(draft.type)!==isBoardingType(value)){
        setCategories([initialRoomCategory()]);
        setNegotiationEnabled(false);
      }
      setConfirmed(false);
      setDraft(p=>newPropertyType(p,value));
      return;
    }
    setDraft(p=>({...p,[field]:value}));
  };
  const negotiationError=()=>{
    if(policy.boarding||inventoryManaged)return null;

    if(!Number.isSafeInteger(draft.price)||draft.price<=0){
      return 'Enter a positive whole-dollar monthly rent.';
    }

    if(negotiationEnabled&&(
      !Number.isSafeInteger(draft.priceThreshold)||
      draft.priceThreshold<=0||
      draft.priceThreshold>draft.price
    )){
      return 'Enter the lowest acceptable monthly rent, no greater than the listed rent.';
    }

    return null;
  };

  const negotiationControl=()=>(
    <div className="nw-wide nw-negotiation">
      <label className="nw-checkbox">
        <input
          type="checkbox"
          checked={negotiationEnabled}
          onChange={e=>{
            setNegotiationEnabled(e.target.checked);
            if(!e.target.checked)update('priceThreshold',0);
          }}
        />
        Allow rent negotiation
      </label>
      {negotiationEnabled?<>
        <label>
          Lowest acceptable monthly rent (USD)
          <input
            type="number"
            min={1}
            max={draft.price}
            step={1}
            required
            value={draft.priceThreshold||''}
            onChange={e=>update('priceThreshold',Number(e.target.value))}
          />
        </label>
        <p className="nw-small">
          Rental offers below this amount will not be accepted.
        </p>
      </>:<p className="nw-small">
        Tenants can request this property at the listed rent.
      </p>}
    </div>
  );

  const [wizardStep,setWizardStep]=useState(0);
  const [checkingStep,setCheckingStep]=useState(false);
  const [locationVisited,setLocationVisited]=useState(false);
  const wizardLock=useRef(false);
  const wizardHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(existing)return;
    wizardHeading.current?.focus({preventScroll:true});
    window.scrollTo(0,0);
    // Leaflet recalculates its size after the location page becomes visible.
    if(wizardStep===1){const id=requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));return()=>cancelAnimationFrame(id);}
  },[wizardStep,existing]);
  useEffect(()=>{
    if(existing||created||(!draft.propertyName.trim()&&wizardStep===0))return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[existing,created,draft.propertyName,wizardStep]);
  const save=async(e:FormEvent)=>{
    e.preventDefault();if(busy)return;setError('');

    const pricingProblem=negotiationError();
    if(pricingProblem){setError(pricingProblem);return;}
    if(roomMode&&(validation||!confirmed)){setError(validation||'Confirm the property is empty.');return;}
    // Legacy scalar fields are compatibility placeholders, not inventory counts.
    const prepared:ListingDraft=roomMode?{...draft,price:Math.min(...categories.map(x=>x.monthlyRentCents))/100,priceThreshold:0,bedrooms:plan.rooms,roomFor:0,totalSlots:0,availableSlots:0,isAvailable:false}:protectedEdit?{...draft,isAvailable:false}:existing?draft:normalizeNewProperty(draft);
    try{validateListing(prepared)}catch(err){setError(messageOf(err,'listingWrite'));return;}
    setBusy(true);
    let failureStage='property';
    let photoIndex=0;
    try{
      if(roomMode&&created){
        setStage('Checking saved draft…');
        const current=await readRoomInventory(user,created.$id,false);
        if(!current.categories.length){const initialized=await initializeRoomInventory(user,created.$id,categories,true,prepared.bathrooms);if(!initialized.inventoryValid)throw new Error('Inventory was saved but is incomplete. Open Manage rooms.');}
        else if(!current.inventoryValid)throw new Error('Saved inventory is incomplete. Open Manage rooms to inspect it.');
        await onSaved();onInventorySaved(created);return;
      }
      if(prepared.latitude===null||prepared.longitude===null)throw new Error('Confirm the property location on the map.');
      await validateVerificationMedia(photos,videos,prepared,!existing);
      // Decode and normalize all photos before sending any media.
      const preparedPhotos:(File|null)[]=[...photos];
      for(let i=0;i<photos.length;i++){
        const original=photos[i];if(!original)continue;
        photoIndex=i+1;failureStage='photo-prepare';setStage('Preparing photo '+photoIndex+'...');
        preparedPhotos[i]=await preparePropertyPhoto(original);
      }
      failureStage='video-prepare';
      // Finish all local compression before uploading any new media.
      const fittedVideos:(File|null)[]=[...videos];
      for(let i=0;i<videos.length;i++){const original=videos[i];if(original){setStage(`Preparing video ${i+1}…`);fittedVideos[i]=await fitVerificationVideo(original,m=>setStage(`Video ${i+1}: ${m}`));}}
      const saved={...prepared};
      for(let i=0;i<photos.length;i++)if(photos[i]){
        setStage(`Uploading photo ${i+1}…`);
        photoIndex=i+1;failureStage='photo-upload';
        saved[photoFields[i]]=await uploadListingImage(user,preparedPhotos[i]!);
      }
      failureStage='video-upload';
      for(let i=0;i<videos.length;i++)if(videos[i]){setStage(`Uploading video ${i+1}…`);saved[videoFields[i]]=await uploadListingVideo(user,fittedVideos[i]!);}
      failureStage='property';
      setStage(existing?'Updating listing…':roomMode?'Saving property draft…':'Publishing listing…');
      if(roomMode){
        const property=await createPrivateRoomListing(user,saved,draftId);
        setCreated(property);
        setStage('Creating room and bed inventory…');
        const current=await readRoomInventory(user,property.$id,false);
        if(!current.categories.length){const initialized=await initializeRoomInventory(user,property.$id,categories,true,prepared.bathrooms);if(!initialized.inventoryValid)throw new Error('Inventory was saved but is incomplete. Open Manage rooms.');}
        else if(!current.inventoryValid)throw new Error('Saved inventory is incomplete. Open Manage rooms to inspect it.');
        await onSaved();onInventorySaved(property);return;
      }
      if(existing)await editListing(user,existing.$id,saved);else await createListing(user,saved);
      await onSaved();onExit();
    }catch(err){
      const status=Number((err as {code?:unknown})?.code);
      console.warn('[NOOKLY LISTING]',{stage:failureStage,status:Number.isInteger(status)?status:0});
      if(failureStage==='photo-prepare')setError('Photo '+photoIndex+' could not be opened or prepared. Choose another image.');
      else if(failureStage==='photo-upload')setError('Photo '+photoIndex+' could not be uploaded. Check your connection and try again. Your property details were not saved in this attempt.');
      else setError(messageOf(err,'listingWrite'));
    }finally{setBusy(false);setStage('')}
  };
  const numberInput=(label:string,field:keyof ListingDraft,min=0)=><label>{label}<input type="number" min={min} step={1} value={String(draft[field]??'')} onChange={e=>update(field,Math.max(0,Number(e.target.value)))} /></label>;
  const countInput=(label:string,field:'bedrooms'|'bathrooms')=><div className="nw-adaptive-count"><label htmlFor={'nw-count-'+field}>{label}</label><div className="nw-adaptive-stepper"><button type="button" aria-label={'Decrease '+label.toLowerCase()} disabled={draft[field]<=0} onClick={()=>update(field,Math.max(0,draft[field]-1))}>−</button><input id={'nw-count-'+field} type="number" min={0} step={1} value={draft[field]} onChange={e=>update(field,e.target.value===''?0:Number(e.target.value))}/><button type="button" aria-label={'Increase '+label.toLowerCase()} onClick={()=>update(field,draft[field]+1)}>+</button></div></div>;
  const areaInput=<label>Property area (m², optional)<input type="number" min={0} step={1} value={draft.area||''} placeholder="Enter area if known" onChange={e=>update('area',e.target.value===''?0:Number(e.target.value))}/></label>;
  const goToStep=(next:number)=>{if(next===1)setLocationVisited(true);setError('');setWizardStep(next);};
  const stepError=(index:number)=>{
    if(index===4){
      const problem=negotiationError();
      if(problem)return problem;
    }

    return validatePropertyStep(index,{
    draft,roomMode,confirmed,photos,videos,
    roomLayoutError:roomMode?validateInventoryPlan(categories.map(c=>({...c,monthlyRentCents:1,depositCents:0}))):null,
    roomPriceError:validation
    });
  };
  const advance=async(e:FormEvent)=>{
    e.preventDefault();
    if(wizardLock.current||busy||checkingStep)return;
    wizardLock.current=true;
    setError('');
    try{
      if(created){await save(e);return;}
      const last=wizardStep===6;
      const indexes=last?[0,1,2,3,4,5,6]:[wizardStep];
      for(const index of indexes){
        const problem=stepError(index);
        if(problem){goToStep(index);setError(problem);return;}
      }
      if(wizardStep===5){
        setCheckingStep(true);
        try{await validateVerificationMedia(photos,videos,draft,true);}
        catch(err){setError(messageOf(err,'listingWrite'));return;}
      }
      if(last){await save(e);return;}
      goToStep(wizardStep+1);
    }finally{setCheckingStep(false);wizardLock.current=false;}
  };
  const page=(index:number,content:React.ReactNode)=>
    <fieldset key={index} className="nw-onboarding-step" hidden={wizardStep!==index} disabled={busy||checkingStep||!!created||wizardStep!==index}>{content}</fieldset>;
  const moneyLabel=(value:number)=>'$'+value.toLocaleString('en-ZW',{maximumFractionDigits:2});
  if(!existing)return <section className="nw-onboarding" aria-label="Add property">
    <header className="nw-onboarding-top"><span className="nw-onboarding-brand">nookly<span>.</span></span><span className="nw-onboarding-count">Step {wizardStep+1} of {propertySteps.length}</span><button type="button" className="btn outline-btn" disabled={busy||checkingStep} onClick={()=>{if(created){onInventorySaved(created);return;}if(window.confirm('Leave property setup? Information entered here will be lost.'))onExit();}}>Close</button></header>
    <div className="nw-onboarding-progress" role="progressbar" aria-label="Property setup progress" aria-valuemin={0} aria-valuemax={7} aria-valuenow={wizardStep+1}>{propertySteps.map((item,i)=><span key={item.title} className={i<=wizardStep?'filled':''}/>)}</div>
    <div className="nw-onboarding-heading"><span className="section-kicker">{propertySteps[wizardStep].label}</span><h1 ref={wizardHeading} tabIndex={-1}>{wizardStep===2?policy.title:wizardStep===4?(roomMode?'Set room prices':'Set the rent for your '+policy.noun):propertySteps[wizardStep].title}</h1><p>{wizardStep===2?policy.description:wizardStep===4?(roomMode?'Enter the monthly rent and deposit per person.':'Enter the monthly rent for the entire '+policy.noun+'.'):propertySteps[wizardStep].description}</p></div>
    <form noValidate onSubmit={e=>void advance(e)}>
      {page(0,<div className="nw-form-grid"><label className="nw-wide">Property name<input required minLength={3} value={draft.propertyName} onChange={e=>update('propertyName',e.target.value)} placeholder="Enter property name"/></label>
      <label>Property type<select disabled={protectedEdit} value={draft.type} onChange={e=>update('type',e.target.value)}>{types.map(t=><option key={t}>{t}</option>)}</select></label></div>)}
      {page(1,<div className="nw-form-grid">{locationVisited&&<PropertyLocationEditor latitude={draft.latitude} longitude={draft.longitude} address={draft.address} onAddress={v=>update('address',v)} onChange={(lat,lng)=>setDraft(d=>({...d,latitude:lat,longitude:lng}))}/>}</div>)}
      {page(2,<><div className="nw-form-grid">
        {!roomMode&&policy.bedrooms&&countInput('Bedrooms','bedrooms')}
        {countInput(roomMode?'Shared bathrooms':'Bathrooms','bathrooms')}
        {roomMode&&<p className="nw-small nw-wide">Total bathrooms: {draft.bathrooms+categories.reduce((n,c)=>n+(c.hasEnsuite===true&&Number.isFinite(c.roomCount)?c.roomCount:0),0)} (shared + en-suite)</p>}
        {areaInput}
      </div>{roomMode&&<NewPropertyRooms phase="layout" categories={categories} onChange={next=>{setCategories(next);setConfirmed(false);}} confirmed={confirmed} onConfirm={setConfirmed}/>}</>)}
      {page(3,<div className="nw-form-grid"><label className="nw-wide">Description<textarea required minLength={15} value={draft.description} onChange={e=>update('description',e.target.value)} placeholder={policy.boarding?'Describe rooms, shared facilities, bills and rules':'Describe the living space, bills, deposit and nearby services'}/></label>
      <FacilityEditor propertyType={draft.type} value={draft.facilities} onChange={v=>update('facilities',v)}/>
<PropertyRulesEditor
    value={draft.curfew}
    onChange={value=>update('curfew',value)}
  /></div>)}
      {page(4,<>{roomMode?<NewPropertyRooms phase="pricing" categories={categories} onChange={setCategories} confirmed={confirmed} onConfirm={setConfirmed}/>:<div className="nw-form-grid">{!roomMode&&!protectedEdit&&<label>Monthly rent for the entire {policy.noun} (USD)<input required type="number" min="1" value={draft.price||''} onChange={e=>update('price',Number(e.target.value))}/></label>}{negotiationControl()}</div>}</>)}
      {page(5,<div className="nw-onboarding-media"><h3>Property photos (required)</h3><p className="nw-small">Add at least one and up to three JPG, JFIF, PNG or WebP photos, 5 MB each.</p><div className="nw-photo-grid">{photoFields.map((field,i)=><label key={field}><span>Photo {i+1}</span>{draft[field]&&!photos[i]&&<img src={draft[field]} alt={`Current property photo ${i+1}`}/>}<input type="file" accept={photoAccept} onChange={e=>setPhotos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{photos[i]&&<small>{photos[i]?.name}</small>}</label>)}</div>
    <h3>Property videos (optional)</h3><p className="nw-small">You may add up to three videos of your property. Each video must be 90 seconds or shorter. Videos at or above 25 MB are compressed automatically before upload. Keep this tab open during compression. Upload actual footage of the property, not a photo slideshow.</p>
    <div className="nw-photo-grid">{videoFields.map((field,i)=><label key={field}><span>Video {i+1}</span>{draft[field]&&!videos[i]&&<video controls preload="metadata" src={draft[field]} style={{width:'100%',maxHeight:120}}/>}<input type="file" accept="video/mp4,video/webm" onChange={e=>setVideos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{videos[i]&&<small>{videos[i]?.name}</small>}</label>)}</div></div>)}
      {page(6,<div className="nw-onboarding-review">
        {[['Property',draft.propertyName+' | '+draft.type],['Location',draft.address],['Accommodation',roomMode?plan.rooms+' rooms, '+plan.beds+' beds | '+categories.map(c=>c.name+' ('+c.roomCount+' rooms, '+c.capacity+' people per room)').join('; '):accommodationSummary(draft)],['Facilities and description',[draft.description,draft.facilities&&'Facilities: '+draft.facilities].filter(Boolean).join(' | ')],['Pricing',roomMode?categories.map(c=>c.name+': '+moneyLabel(c.monthlyRentCents/100)+' per person/month, '+moneyLabel(c.depositCents/100)+' deposit').join(' | '):moneyLabel(draft.price)+' per month for the entire '+policy.noun+(negotiationEnabled?' | Negotiable from '+moneyLabel(draft.priceThreshold):' | Fixed rent')],['Photos and videos',[photos.filter(Boolean).length+' photos, '+videos.filter(Boolean).length+' videos',...photos.flatMap(f=>f?[f.name]:[]),...videos.flatMap(f=>f?[f.name]:[])].join(' | ')]].map(([label,value],i)=><div className="nw-onboarding-review-row" key={label}><div><strong>{label}</strong><p>{value}</p>
    {i===3&&draft.curfew.trim()&&<>
      <h4>Property rules</h4>
      <PropertyRulesList value={draft.curfew}/>
    </>}</div><button type="button" className="btn outline-btn" onClick={()=>goToStep(i)}>Edit</button></div>)}
        {roomMode?<><p className="nw-small">Your property and rooms will be saved as a paused listing.</p><label className="nw-checkbox"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm this property has no existing tenants, reservations or applications to reconcile.</label></>:<div className="nw-form-grid">{!roomMode&&!protectedEdit&&<label className="nw-wide nw-checkbox"><input type="checkbox" checked={draft.isAvailable} onChange={e=>update('isAvailable',e.target.checked)}/> Publish as available{draft.totalSlots>0&&draft.availableSlots===0?' (will be marked full)':''}</label>}{protectedEdit&&<p className="nw-wide nw-small">Room inventory is managed in Manage rooms. This draft must remain paused.</p>}</div>}
      </div>)}
      {created&&<p className="nw-alert">Your property is saved. Retry room setup or open Manage rooms. Do not create another property.</p>}
      {error&&<InlineNotice tone="error">{error}</InlineNotice>}
      {!online&&<p className="nw-alert">You can continue entering details offline. Reconnect to save your property.</p>}
      <div className="nw-onboarding-actions"><button type="button" className="btn outline-btn" disabled={wizardStep===0||busy||checkingStep||!!created} onClick={()=>goToStep(wizardStep-1)}>Back</button><button type="submit" className="btn" disabled={busy||checkingStep||(wizardStep===6&&!online)}>{busy?stage:checkingStep?'Checking media...':created?'Retry room setup':wizardStep<6?'Continue':roomMode?'Create property & rooms':draft.isAvailable?'Publish property':'Save property'}{!busy&&!checkingStep&&wizardStep<6&&<span aria-hidden="true">→</span>}</button>{created&&<button type="button" className="btn outline-btn" disabled={busy} onClick={()=>onInventorySaved(created)}>Manage rooms</button>}</div>
    </form>
  </section>;
  return <section className="nw-panel nw-listing-editor"><div className="nw-title-row"><div><span className="section-kicker">LANDLORD LISTINGS</span><h2>{existing?'Edit property':'Add new accommodation'}</h2><p>Add and manage your accommodation listings.</p></div><button className="btn outline-btn" onClick={()=>{if(created)onInventorySaved(created);else onExit()}} disabled={busy} type="button"><X size={16}/>Close</button></div>
    <form onSubmit={e=>void save(e)}><fieldset className="nri-property-fields" disabled={busy||!!created}><div className="nw-form-grid">
      <label className="nw-wide">Property name<input required minLength={3} value={draft.propertyName} onChange={e=>update('propertyName',e.target.value)} placeholder="Enter property name"/></label>
      <label>Property type<input readOnly value={draft.type}/></label>
      {!inventoryManaged&&<label>{policy.boarding?'Monthly rent per person (USD)':'Monthly rent for the entire '+policy.noun+' (USD)'}<input required type="number" min="1" value={draft.price||''} onChange={e=>update('price',Number(e.target.value))}/></label>}
      <PropertyLocationEditor latitude={draft.latitude} longitude={draft.longitude} address={draft.address} onAddress={v=>update('address',v)} onChange={(lat,lng)=>setDraft(d=>({...d,latitude:lat,longitude:lng}))}/>
      <label className="nw-wide">Description<textarea required minLength={15} value={draft.description} onChange={e=>update('description',e.target.value)} placeholder={policy.boarding?'Describe rooms, shared facilities, bills and rules':'Describe the living space, bills, deposit and nearby services'}/></label>
      <FacilityEditor propertyType={draft.type} value={draft.facilities} onChange={v=>update('facilities',v)}/>
      {!inventoryManaged&&(policy.bedrooms||legacyBoardingEdit)&&numberInput(policy.boarding?'Rooms':'Bedrooms','bedrooms')}
      {!inventoryManaged&&numberInput('Bathrooms','bathrooms')}
      {inventoryManaged&&<p className="nw-small">Room and bathroom details are managed in Manage rooms.</p>}
      {legacyBoardingEdit&&numberInput('People per room','roomFor')}
      {areaInput}
      {legacyBoardingEdit&&<>{numberInput('Total beds','totalSlots')}{numberInput('Available beds','availableSlots')}</>}
      {!policy.boarding&&draft.totalSlots>0&&<p className="nw-small nw-wide">Existing bed allocations are preserved. Contact support before changing how this property is rented.</p>}
      {!inventoryManaged&&(policy.boarding
    ?numberInput('Minimum monthly rental offer (USD, optional)','priceThreshold')
    :negotiationControl())}
      <PropertyRulesEditor
    value={draft.curfew}
    onChange={value=>update('curfew',value)}
  />
      {!inventoryManaged&&<label className="nw-wide nw-checkbox"><input type="checkbox" checked={draft.isAvailable} onChange={e=>update('isAvailable',e.target.checked)}/> Publish as available{draft.totalSlots>0&&draft.availableSlots===0?' (will be marked full)':''}</label>}{protectedEdit&&<p className="nw-wide nw-small">This property must remain paused.</p>}
    </div>
    {roomMode&&<NewPropertyRooms categories={categories} onChange={setCategories} confirmed={confirmed} onConfirm={setConfirmed}/>}
    <h3>Property photos (required)</h3><p className="nw-small">Add at least one and up to three JPG, JFIF, PNG or WebP photos, 5 MB each.</p><div className="nw-photo-grid">{photoFields.map((field,i)=><label key={field}><span>Photo {i+1}</span>{draft[field]&&!photos[i]&&<img src={draft[field]} alt={`Current property photo ${i+1}`}/>}<input type="file" accept={photoAccept} onChange={e=>setPhotos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{photos[i]&&<small>{photos[i]?.name}</small>}</label>)}</div>
    <h3>Property videos (optional)</h3><p className="nw-small">You may add up to three videos of your property. Each video must be 90 seconds or shorter. Videos at or above 25 MB are compressed automatically before upload. Keep this tab open during compression. Upload actual footage of the property, not a photo slideshow.</p>
    <div className="nw-photo-grid">{videoFields.map((field,i)=><label key={field}><span>Video {i+1}</span>{draft[field]&&!videos[i]&&<video controls preload="metadata" src={draft[field]} style={{width:'100%',maxHeight:120}}/>}<input type="file" accept="video/mp4,video/webm" onChange={e=>setVideos(x=>x.map((v,n)=>n===i?(e.target.files?.[0]||null):v))}/>{videos[i]&&<small>{videos[i]?.name}</small>}</label>)}</div>
    </fieldset>
    {created&&<p className="nw-alert">Property saved as a paused draft. If inventory setup failed, retry below or open Manage rooms. Do not create another property.</p>}
    <div className="nw-inline-actions"><button type="submit" className="btn" disabled={busy||!online||!!(roomMode&&(validation||!confirmed))}><Check size={16}/>{busy?stage:created?'Retry room setup':existing?'Save changes':roomMode?'Create property & rooms':'Publish property'}</button>{created&&<button type="button" className="btn outline-btn" disabled={busy} onClick={()=>onInventorySaved(created)}>Open Manage rooms</button>}</div>
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {!online&&<p className="nw-alert">You're offline. Reconnect to publish or edit listings.</p>}
    </form></section>;
}

export default function LandlordWorkspace({user,online,refresh}:{user:NooklyUser|null;online:boolean;refresh:()=>Promise<void>}) {
  const [list,setList]=useState<Property[]>([]);const [requests,setRequests]=useState<RentalRequest[]>([]);
  const [mode,setMode]=useState<'overview'|'new'|'edit'|'rooms'>('overview');const [edit,setEdit]=useState<Property|null>(null);
  const location=useLocation();const navigate=useNavigate();
  const tab=location.pathname==='/landlord/requests'?'inbox':'listings';
  useEffect(()=>{setMode(location.pathname==='/landlord'&&new URLSearchParams(location.search).get('action')==='new'?'new':'overview');setEdit(null)},[location.pathname,location.search]);const [loading,setLoading]=useState(online);
  const [error,setError]=useState('');const [notice,setNotice]=useState('');const [noticeWarning,setNoticeWarning]=useState(false);const [busyId,setBusyId]=useState('');
  const load=useCallback(async()=>{
    if(!user||user.userMode!=='landlord'||!online){setLoading(false);return;}
    setLoading(true);setError('');
    try{
      const result=await databases.listDocuments({databaseId:requireSetting(settings.databaseId,'VITE_APPWRITE_DATABASE_ID'),collectionId:requireSetting(settings.propertiesCollectionId,'VITE_APPWRITE_PROPERTIES_COLLECTION_ID'),queries:[Query.equal('creatorId',user.accountId),Query.orderDesc('$createdAt'),Query.limit(100)]});
      const owned=result.documents as unknown as Property[];
      setList(owned);
      // Some deployments permit owner listing reads but not request reads.
      try{setRequests(await listLandlordRequests(user,owned))}catch(e){setRequests([]);setError('Your properties have loaded, but rental requests are temporarily unavailable.')}
    }catch(e){setError(messageOf(e,'listingRead'))}finally{setLoading(false)}
  },[user?.accountId,user?.userMode,online]);
  const liveRevision = useLiveRevision('requests,properties');

  useEffect(()=>{void load()},[load]);

  useEffect(()=>{
    if(liveRevision && mode === 'overview' && !busyId){
      void load();
    }
  },[liveRevision,load,mode,busyId]);
  if(!user)return <section className="container page-inner"><h1>Landlord workspace</h1><Link className="btn" to="/sign-in?returnTo=%2Flandlord">Sign in as a landlord</Link></section>;
  if(user.userMode!=='landlord')return <section className="container page-inner"><h1>Landlord access only</h1><p>Sign in with a landlord account to manage listings.</p></section>;
  const act=async(id:string,fn:()=>Promise<unknown>,success:string)=>{setBusyId(id);setError('');setNotice('');setNoticeWarning(false);try{await fn();setNotice(success);await load();await refresh()}catch(e){setError(messageOf(e,'listingWrite'))}finally{setBusyId('')}};
  const saved=async()=>{setNoticeWarning(false);setNotice('Listing saved successfully.');await load();await refresh()};
  const respond=async(req:RentalRequest,next:'approved'|'rejected')=>{
    setBusyId(req.$id);setError('');setNotice('');
    try{
      const result=await updateRentalRequest(user,req,list,next);
      setNoticeWarning(Boolean(result.warning));setNotice(result.warning||`Request ${next}.`);
      await load();await refresh();
    }catch(e){setError(messageOf(e,'requestUpdate'))}finally{setBusyId('')}
  };
  return <section className="container page-inner nw-landlord"><div className="nw-title-row"><div><span className="section-kicker">YOUR NOOKLY BUSINESS</span><h1>{tab==='inbox'?'Rental requests':'My properties'}</h1><p>{tab==='inbox'?'Review applications for your properties.':'Manage your properties and availability.'}</p></div><div className="nw-inline-actions"><button className="btn outline-btn" type="button" onClick={()=>void load()} disabled={loading||!online}><RefreshCw size={16}/>Refresh</button><button className="btn" onClick={()=>{setMode('new');setEdit(null)}}><Plus size={16}/>Add property</button></div></div>
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}{notice&&<InlineNotice tone={noticeWarning?'warning':'success'}>{notice}</InlineNotice>}
    {mode==='rooms'&&edit?<RoomInventoryManager key={user.accountId+':'+edit.$id} user={user} property={edit} online={online} onBack={()=>{setMode('overview');setEdit(null);void load();if(location.search)navigate('/landlord',{replace:true})}}/>:mode!=='overview'?<ListingEditor key={edit?.$id||'new'} user={user} existing={edit} online={online} onSaved={saved} onInventorySaved={p=>{setEdit(p);setMode('rooms');void load()}} onExit={()=>{setMode('overview');if(location.search)navigate('/landlord',{replace:true})}}/>:<>
      {loading&&!list.length&&!requests.length?<ListingStatsSkeleton/>:<div className="nw-statrow nw-landlord-stats"><span><Building2 size={18}/> <strong>{list.length}</strong> listings</span><span><CheckCircle2 size={18}/> <strong>{list.filter(p=>p.isAvailable!==false).length}</strong> available</span><span><CalendarClock size={18}/> <strong>{requests.filter(x=>x.status==='pending').length}</strong> pending requests</span></div>}
      <nav className="nw-tabs nw-landlord-nav" aria-label="Landlord sections"><Link className={tab==='listings'?'selected':''} to="/landlord" aria-current={tab==='listings'?'page':undefined}><Building2 size={17}/> Properties</Link><Link className={tab==='inbox'?'selected':''} to="/landlord/requests" aria-current={tab==='inbox'?'page':undefined}><CalendarClock size={17}/> Rental requests{requests.some(r=>r.status==='pending')&&<span className="nw-request-count" aria-label={requests.filter(r=>r.status==='pending').length+' pending requests'}>{requests.filter(r=>r.status==='pending').length}</span>}</Link></nav>
      {!online&&<p className="nw-alert" role="status">Connect to load your properties and rental requests.</p>}
      {loading&&(tab==='listings'?list.length?null:<ListingsSkeleton/>:requests.length?null:<RequestsSkeleton/>)}
      {loading&&(tab==='listings'?list.length>0:requests.length>0)&&<p className="muted" role="status">Refreshing…</p>}
      {tab==='listings'?list.length?<div className="nw-listing-grid">{list.map(p=><article className="nw-panel nw-listing-card" key={p.$id}><div className="nw-listing-top">{p.image1&&<img src={p.image1} alt={p.propertyName||'Listing'}/>}<div><strong>{p.propertyName||'Property'}</strong><p>{p.address||'Address not provided'}</p><small>${asNumber(p.price).toLocaleString('en-ZW')} {monthlyRentLabel(p.type)} · {p.type||'Accommodation'}</small></div></div><div className="nw-statrow"><span><Eye size={14}/>{asNumber(p.views)} {asNumber(p.views)===1?'view':'views'}</span><span><Heart size={14}/>{asNumber(p.likes)} {asNumber(p.likes)===1?'like':'likes'}</span><span><Star size={14}/>{p.rating||'—'}</span></div><p className="nw-small">{p.isAvailable===false?'Paused / unavailable':`Available ${asNumber(p.totalSlots)>0?`${asNumber(p.availableSlots)} / ${asNumber(p.totalSlots)} beds`:'for enquiries'}`}</p><div className="nw-inline-actions"><Link className="btn outline-btn" to={`/properties/${p.$id}`}>View</Link>{(isBoardingType(p.type)||p.inventoryReady===true||asNumber(p.totalSlots)>0)&&<button type="button" className="btn outline-btn" onClick={()=>{setEdit(p);setMode('rooms')}}>Manage rooms</button>}<button className="btn outline-btn" onClick={()=>{setEdit(p);setMode('edit')}} type="button">Edit</button><button className="btn outline-btn" type="button" disabled={busyId===p.$id||!online||isRoomDraft(p)} title={isRoomDraft(p)?'Publishing is currently unavailable for this property.':undefined} onClick={()=>void act(p.$id,()=>setListingAvailable(user,p.$id,p.isAvailable===false),'Availability updated.')}>{isRoomDraft(p)?'Paused':p.isAvailable===false?'Make available':'Pause'}</button><button className="nw-danger-btn" type="button" disabled={busyId===p.$id||!online||isRoomDraft(p)} title={isRoomDraft(p)?'This property cannot currently be deleted.':undefined} onClick={()=>{if(window.prompt(`Type DELETE to permanently remove “${p.propertyName||'this property'}”`)!=='DELETE')return;void act(p.$id,()=>deleteListing(user,p.$id),'Property deleted.')}}><Trash2 size={15}/>Delete</button></div></article>)}</div> :!loading&&!error&&online?<div className="nw-panel nw-empty"><Building2 size={32}/><h2>No listings yet</h2><p>Publish the first property you own to start getting rental enquiries.</p><button className="btn" onClick={()=>setMode('new')}>Add property</button></div>:null
      :requests.length?<div className="nw-request-list">{requests.map(r=><article className="nw-panel nw-request-card" key={r.$id}><div className="nw-title-row"><div><strong>{r.tenantName||'Tenant'}</strong><p>{r.propertyName} · ${asNumber(r.proposedPrice)} proposed / month</p></div><span className={`nw-status nw-${r.status}`}>{r.status}</span></div>{r.message&&<p>{r.message}</p>}<p className="nw-small">{r.moveInDate?`Move-in: ${r.moveInDate} · `:''}{r.leaseDuration?`Duration: ${r.leaseDuration} · `:''}{r.$createdAt?new Date(r.$createdAt).toLocaleDateString('en-ZW'):''}</p><div className="nw-inline-actions">{r.tenantPhone&&<a className="btn outline-btn" href={`tel:${r.tenantPhone.replace(/[^\d+]/g,'')}`}>Call tenant</a>}{r.tenantEmail&&<a className="btn outline-btn" href={`mailto:${encodeURIComponent(r.tenantEmail)}`}>Email</a>}{r.status==='pending'&&<><button className="btn" disabled={busyId===r.$id||!online} onClick={()=>void respond(r,'approved')}>Approve</button><button className="btn outline-btn" disabled={busyId===r.$id||!online} onClick={()=>void respond(r,'rejected')}>Decline</button></>}</div></article>)}</div> :!loading&&!error&&online?<div className="nw-panel nw-empty"><Send size={30}/><h2>No rental requests</h2><p>New rental requests from tenants will appear here.</p></div>:null}
    </>}
  </section>;
}
