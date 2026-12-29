import { isBoardingType } from '../lib/propertyOnboarding';
import { whatsappNumber, rentalWhatsAppUrl, saveRentalHandoff } from '../lib/rentalWhatsApp';
import { InlineNotice } from './feedback/InlineNotice';
import { useLiveRevision } from '../lib/liveEvents';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Heart, Mail, MessageSquare, Phone, Send, Star, Users, Eye } from 'lucide-react';
import { databases, Query, requireSetting, settings } from '../lib/appwrite';
import { isFixedMonthlyRent, advertisedMonthlyRent, asNumber, countLikes, likedByMe, messageOf, postReview, readReviews, recordPropertyView, submitRentalRequest, summarizeReviews, togglePropertyLike, type RequestDraft, type RentalRequest } from '../lib/propertyWorkflows';
import type { NooklyUser, Property } from '../types';
import { isTenant } from '../lib/userModes';

export function PropertyEngagement({property,user,online}:{property:Property;user:NooklyUser|null;online:boolean}){
  const [current,setCurrent]=useState(property);
  const liveRevision = useLiveRevision(
    'likes,properties',
    property.$id
  );
  const [liked,setLiked]=useState(false);
  const [likes,setLikes]=useState(asNumber(property.likes));
  const [savingLike,setSavingLike]=useState(false);
  const [rating,setRating]=useState(5);
  const [review,setReview]=useState('');
  const [savingReview,setSavingReview]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [likesUnavailable,setLikesUnavailable]=useState(false);
  const [likeStateUnavailable,setLikeStateUnavailable]=useState(false);
  const [likeWarning,setLikeWarning]=useState(false);
  const reviews=useMemo(()=>readReviews(current.reviews),[current.reviews]);
  const summary=useMemo(()=>summarizeReviews(current.reviews),[current.reviews]);
  const alreadyReviewed=Boolean(user&&reviews.some(x=>x.userId===user.accountId || x.reviewerId===user.accountId));
  const own=Boolean(user&&(property.creatorId===user.accountId || property.creatorId===user.$id));

  useEffect(()=>{
    setCurrent(property);
    setLikes(asNumber(property.likes));
  },[property]);

  useEffect(()=>{
    setLiked(false);
    setNotice('');
    setError('');
  },[property.$id,user?.accountId]);
  useEffect(()=>{if(!online)return;let active=true;
    void countLikes(property.$id).then(n=>{if(active){setLikes(n);setLikesUnavailable(false)}}).catch(()=>{if(active)setLikesUnavailable(true)});
    if(user&&isTenant(user)&&!own){setLikeStateUnavailable(true);void likedByMe(user,property.$id).then(v=>{if(active){setLiked(v);setLikeStateUnavailable(false)}}).catch(()=>{if(active)setLikeStateUnavailable(true)});}else setLikeStateUnavailable(false);
    return ()=>{active=false};
  },[property.$id,user?.accountId,online,liveRevision,property.likes]);
  useEffect(()=>{if(online&&(!user||isTenant(user)))void recordPropertyView(property.$id,user,property.creatorId);},[property.$id,user?.accountId,online]);

  const like=async()=>{
    if(!user||!isTenant(user)||own||!online||likeStateUnavailable)return;
    setSavingLike(true);setError('');setNotice('');setLikeWarning(false);
    try{const result=await togglePropertyLike(user,property.$id);setLikes(result.total);setLiked(result.liked);if(result.syncWarning){setNotice(result.syncWarning);setLikeWarning(true);setLikesUnavailable(true);}}catch(e){setError(messageOf(e,'like'))}finally{setSavingLike(false)}
  };
  const submitReview=async(e:FormEvent)=>{
    e.preventDefault();if(!user||!isTenant(user)||own||!online)return;
    setSavingReview(true);setError('');setNotice('');setLikeWarning(false);
    try{const next=await postReview(user,property.$id,review,rating);setCurrent(next);setReview('');setNotice('Your review has been published.');}catch(e){setError(messageOf(e,'review'))}finally{setSavingReview(false)}
  };
  return <section className="detail-block nw-engagement" aria-label="Ratings and property activity">
    <div className="nw-heading"><div><h2>Reviews & activity</h2><p>Feedback from Nookly members. Read property details and arrange a viewing before paying.</p></div></div>
    <div className="nw-statrow">
      <span><Star size={17}/><strong>{summary.total?summary.average.toFixed(1):'—'}</strong> {summary.total} review{summary.total===1?'':'s'}</span>
      <span><Heart size={17}/><strong>{likesUnavailable?'—':likes}</strong> like{likes===1?'':'s'}</span>
      <span><Eye size={17}/><strong>{asNumber(current.views)}</strong> recorded views</span>
    </div>
    <div className="nw-inline-actions">
      {user&&isTenant(user)&&!own?<button className={`btn outline-btn ${liked?'nw-liked':''}`} disabled={savingLike||!online||likeStateUnavailable} onClick={()=>void like()} type="button"><Heart size={17} fill={liked?'currentColor':'none'}/>{savingLike?'Saving…':liked?'Unlike':'Like this place'}</button>:!user?<Link className="btn outline-btn" to={`/sign-in?returnTo=${encodeURIComponent('/properties/'+property.$id)}`}><Heart size={17}/>Sign in to like</Link>:null}
    </div>
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {notice&&<InlineNotice tone={likeWarning?'warning':'success'}>{notice}</InlineNotice>}
    {(likesUnavailable||likeStateUnavailable)&&online&&<InlineNotice tone="info">The latest like information is temporarily unavailable. Refresh the property to try again.</InlineNotice>}
    {reviews.length?<div className="nw-review-list">{[...reviews].reverse().slice(0,50).map((r,i)=><article className="nw-review" key={`${r.id}-${i}`}><div className="nw-review-top"><strong>{r.userName}</strong><span>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</span></div>{r.date&&<time>{new Date(r.date).toLocaleDateString('en-ZW')}</time>}<p>{r.review}</p></article>)}</div>:<p className="muted">No reviews yet. Be the first to share a genuine experience.</p>}
    {user&&isTenant(user)&&(!alreadyReviewed&&!own)?<form className="nw-review-form" onSubmit={e=>void submitReview(e)}><h3>Write a review</h3><label>Your rating<select value={rating} onChange={e=>setRating(Number(e.target.value))} disabled={!online}>{[5,4,3,2,1].map(n=><option value={n} key={n}>{n} star{n===1?'':'s'}</option>)}</select></label><label>Experience<textarea required minLength={10} maxLength={1200} value={review} onChange={e=>setReview(e.target.value)} placeholder="Describe the room, landlord communication and what a future tenant should know"/></label><p className="nw-small">Reviews should reflect real experiences. Avoid sharing private contact details.</p><button className="btn" type="submit" disabled={savingReview||!online}><Star size={16}/>{savingReview?'Posting…':'Post review'}</button></form>:user?<p className="nw-small">{own?'This is your listing.':isTenant(user)?'You have already reviewed this property.':'Reviews are available to tenants.'}</p>:<p className="nw-small"><Link to={`/sign-in?returnTo=${encodeURIComponent('/properties/'+property.$id)}`}>Sign in</Link> to leave a review.</p>}
  </section>;
}

export function PropertyEnquiry({property,user,online}:{property:Property;user:NooklyUser|null;online:boolean}){
  const [open,setOpen]=useState(false);
  const [whatsappMode,setWhatsappMode]=useState(false);
  const [savedRequest,setSavedRequest]=useState<RentalRequest|null>(null);
  const submitting=useRef(false);
  const formRef=useRef<HTMLFormElement>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [contacts,setContacts]=useState<{name:string;phone:string;email:string}>({name:property.creatorName||'',phone:property.creatorPhone||'',email:property.creatorEmail||''});
  const fixedRent=isFixedMonthlyRent(property);
  const currentRent=advertisedMonthlyRent(property);

  const [draft,setDraft]=useState<RequestDraft>({proposedPrice:currentRent,message:'',moveInDate:'',leaseDuration:'',questions:[]});
  const own=Boolean(user&&(property.creatorId===user.accountId||property.creatorId===user.$id));
  useEffect(()=>{setOpen(false);setNotice('');setError('');setDraft({proposedPrice:currentRent,message:'',moveInDate:'',leaseDuration:'',questions:[]});setContacts({name:property.creatorName||'',phone:property.creatorPhone||'',email:property.creatorEmail||''});},[property.$id]);
  useEffect(()=>{if(!user||!isTenant(user)||!online||own||(!property.creatorId&&!property.agent))return;let active=true;
    // Mobile resolves creatorId (account ID) from users. Only do so for authenticated renters.
    void (async()=>{
      try{
        const owner=property.creatorId;
        if(!owner)return;
        const rows=await databases.listDocuments({databaseId:requireSetting(settings.databaseId,'VITE_APPWRITE_DATABASE_ID'),collectionId:requireSetting(settings.usersCollectionId,'VITE_APPWRITE_USERS_COLLECTION_ID'),queries:[Query.equal('accountId',owner),Query.limit(1)]});
        const row=rows.documents[0];
        if(active&&row)setContacts(previous=>({name:previous.name||String(row.name||''),phone:previous.phone||String(row.phone||''),email:previous.email||String(row.email||'')}));
      }catch{/* Creator lookup may be private. */}
    })();return()=>{active=false};
  },[property.$id,property.creatorId,user?.accountId,online,own]);
  const unavailable=property.isAvailable===false||(asNumber(property.totalSlots)>0&&asNumber(property.availableSlots)<=0);
  const canWhatsApp=Boolean(whatsappNumber(contacts.phone));
  const savedWhatsApp=savedRequest?rentalWhatsAppUrl(contacts.phone,savedRequest,isBoardingType(property.type)):null;
  const openForm=(viaWhatsApp:boolean)=>{
    if(busy||!online||unavailable||savedRequest)return;
    setWhatsappMode(viaWhatsApp);
    setOpen(true);
    requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'}));
  };
  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(!user||!isTenant(user)||own||!online||unavailable||savedRequest||submitting.current)return;
    const viaWhatsApp=whatsappMode;
    if(viaWhatsApp&&!canWhatsApp){setError('A WhatsApp contact number is unavailable. Send your request in Nookly instead.');return;}
    submitting.current=true;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await saveRentalHandoff(
        ()=>submitRentalRequest(user,property.$id,fixedRent?{...draft,proposedPrice:currentRent}:draft),
        contacts.phone,isBoardingType(property.type)
      );
      setSavedRequest(result.request);
      setNotice(viaWhatsApp?'Your rental request is saved. Review and send the message in WhatsApp.':'Your rental request was saved. Follow its progress in My Requests.');
      setOpen(false);
      // Same-tab navigation avoids opening a popup after an asynchronous write.
      // A separate WhatsApp failure must never be reported as a failed request.
      if(viaWhatsApp&&result.whatsappUrl){
        try{window.location.assign(result.whatsappUrl);}
        catch{setNotice('Your rental request is saved. Use the WhatsApp link below to continue.');}
      }
    }catch(err){setError(messageOf(err,'request'));}
    finally{setBusy(false);submitting.current=false;}
  };
  if(user&&!isTenant(user))return <p className="booking-note">Rental requests are available to tenant accounts.</p>;
  return <div className="nw-enquiry">
    {unavailable&&<p className="nw-alert">This listing is currently marked unavailable. Contact the landlord to confirm future vacancies.</p>}
    {user && !own && (contacts.phone||contacts.email)&&<div className="nw-owner">
      <p className="nw-small">Property owner{contacts.name?' - '+contacts.name:''}</p>
      <div className="nw-contact-actions">
        {contacts.phone&&<a href={`tel:${contacts.phone.replace(/[^0-9+]/g,'')}`} className="btn outline-btn"><Phone size={16}/>Call</a>}
        {contacts.email&&<a href={`mailto:${encodeURIComponent(contacts.email)}?subject=${encodeURIComponent('Nookly enquiry: '+(property.propertyName||'Property'))}`} className="btn outline-btn"><Mail size={16}/>Email</a>}
        {canWhatsApp&&(savedWhatsApp?<a href={savedWhatsApp} className="btn outline-btn"><MessageSquare size={16}/>WhatsApp</a>:<button type="button" className="btn outline-btn" disabled={!online||unavailable||busy||!!savedRequest} onClick={()=>openForm(true)}><MessageSquare size={16}/>WhatsApp</button>)}
      </div>
    </div>}
    {!user?<><p className="booking-note">Browse freely. Sign in to contact the owner and submit a rental request.</p><Link className="btn btn-wide" to={`/sign-in?returnTo=${encodeURIComponent('/properties/'+property.$id)}`}><Send size={17}/> Sign in to enquire</Link></>:own?<p className="booking-note">This is your listing. Manage rental applications in your landlord workspace.</p>:<>{!savedRequest&&<button className="btn btn-wide" disabled={!online||unavailable||busy} onClick={()=>{if(open)setOpen(false);else openForm(false);}} type="button"><MessageSquare size={17}/>{open?'Close form':'Request to rent / arrange viewing'}</button>}
    {open&&!savedRequest&&<form ref={formRef} className="nw-request-form" onSubmit={e=>void submit(e)}><label>{fixedRent?'Monthly rent (USD)':isBoardingType(property.type)?'Proposed monthly rent per person (USD)':'Your monthly rental offer (USD)'}
    <input
      type="number"
      min={fixedRent?currentRent:Math.max(1,asNumber(property.priceThreshold))}
      required
      readOnly={fixedRent}
      value={fixedRent?currentRent:draft.proposedPrice}
      onChange={e=>setDraft(x=>({...x,proposedPrice:Number(e.target.value)}))}
    />
  </label>
  {fixedRent?<p className="nw-small">Fixed rent.</p>:null}<label>Preferred move-in date<input type="date" value={draft.moveInDate} onChange={e=>setDraft(x=>({...x,moveInDate:e.target.value}))}/></label><label>Lease duration<select value={draft.leaseDuration} onChange={e=>setDraft(x=>({...x,leaseDuration:e.target.value}))}><option value="">Not decided</option><option value="1 month">1 month</option><option value="3 months">3 months</option><option value="6 months">6 months</option><option value="12 months">12 months</option><option value="Flexible">Flexible</option></select></label><label>Message to landlord<textarea minLength={10} maxLength={1500} required value={draft.message} onChange={e=>setDraft(x=>({...x,message:e.target.value}))} placeholder="Introduce yourself, ask about viewing times, and confirm deposits or house rules"/></label>{canWhatsApp&&<label className="nw-whatsapp-choice"><input type="checkbox" checked={whatsappMode} disabled={busy} onChange={e=>setWhatsappMode(e.target.checked)}/> Also send via WhatsApp</label>}
    {whatsappMode&&<p className="nw-small">Your request will be saved in Nookly first. WhatsApp opens with these details so you can review and tap Send.</p>}
    <button type="submit" className="btn" disabled={busy||!online||unavailable}>{busy?'Saving request...':whatsappMode?'Save & open WhatsApp':'Send rental request'}<ArrowRight size={16}/></button></form>}
    {savedRequest&&<div className="nw-request-saved"><strong>Rental request saved</strong><p className="nw-small">Your landlord can view it in Nookly.</p>{savedWhatsApp&&<a href={savedWhatsApp} className="btn outline-btn">Open WhatsApp</a>}</div>}
    <Link className="nw-small nw-my-requests" to="/my-requests"><CalendarDays size={14}/> My rental requests</Link></>}
    {notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    <p className="nw-small">Never pay before verifying the property and agreeing with the real owner. Nookly does not hold deposits.</p>
  </div>;
}
