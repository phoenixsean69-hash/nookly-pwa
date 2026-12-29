import { InlineNotice } from './feedback/InlineNotice';
import { useEffect,useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Eye, Heart, Star, ClipboardList, BedDouble, Plus, RefreshCw, ChevronRight, House, Clock, ArrowRight } from 'lucide-react';
import { databases,Query,requireSetting,settings } from '../lib/appwrite';
import { assertSession, messageOf, type RentalRequest } from '../lib/propertyWorkflows';
import { portfolioStats } from '../lib/landlordStats';
import { isLandlord } from '../lib/userModes';
import type { NooklyUser,Property } from '../types';
import '../landlord-dashboard.css';

const PAGE=100, MAX_PAGES=100;
async function allRows(databaseId:string,collectionId:string,filters:string[]) {
  const rows:Awaited<ReturnType<typeof databases.listDocuments>>['documents']=[];
  for(let page=0;page<MAX_PAGES;page++){
    const result=await databases.listDocuments({databaseId,collectionId,queries:[...filters,Query.orderAsc('$id'),Query.limit(PAGE),Query.offset(page*PAGE)]});
    rows.push(...result.documents);
    if(result.documents.length<PAGE||rows.length>=result.total)return rows;
  }
  throw new Error('Too many records to show an accurate dashboard.');
}
type Data={properties:Property[];requests:RentalRequest[]|null;warning:string};
const number=(value:number)=>value.toLocaleString('en-ZW');
export default function LandlordDashboard({user,online}:{user:NooklyUser|null;online:boolean}){
  const [snapshot,setSnapshot]=useState<{accountId:string;data:Data}|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    if(!user||!isLandlord(user)||!online){setLoading(false);return;}
    const owner=user;
    setLoading(true);setError('');
    void (async()=>{
      try{
        await assertSession(owner);
        const db=requireSetting(settings.databaseId,'VITE_APPWRITE_DATABASE_ID');
        const propsId=requireSetting(settings.propertiesCollectionId,'VITE_APPWRITE_PROPERTIES_COLLECTION_ID');
        const raw=await allRows(db,propsId,[Query.equal('creatorId',owner.accountId)]);
        const properties=(raw as unknown as Property[]).filter(p=>p.creatorId===owner.accountId);
        let requests:RentalRequest[]|null=[];let warning='';
        try{
          if(properties.length){
            const reqId=requireSetting(settings.requestsCollectionId,'VITE_APPWRITE_REQUESTS_COLLECTION_ID');
            const ids=properties.map(p=>p.$id), allowed=new Set(ids);
            const unique=new Map<string,RentalRequest>();
            for(let i=0;i<ids.length;i+=20){
              const batch=await allRows(db,reqId,[Query.equal('propertyId',ids.slice(i,i+20))]);
              for(const r of batch as unknown as RentalRequest[])if(allowed.has(r.propertyId))unique.set(r.$id,r);
            }
            requests=[...unique.values()];
          }
        }catch(e){requests=null;warning='Rental application totals are temporarily unavailable.';}
        await assertSession(owner);
        if(active)setSnapshot({accountId:owner.accountId,data:{properties,requests,warning}});
      }catch(e){if(active){setSnapshot(null);setError(messageOf(e,'dashboard'));}}
      finally{if(active)setLoading(false);}
    })();
    return()=>{active=false;};
  },[user?.accountId,user?.userMode,online,revision]);
  if(!user||!isLandlord(user))return null;
  const data=snapshot?.accountId===user.accountId?snapshot.data:null;
  const stats=data?portfolioStats(data.properties,data.requests):null;
  return <section className="container page-inner nd-dashboard">
    <div className="nd-heading"><div><span className="section-kicker">YOUR NOOKLY BUSINESS</span><h1>Business overview</h1><p>Welcome, {user.name?.split(' ')[0]||'landlord'}.</p></div><button className="btn outline-btn" type="button" disabled={loading||!online} onClick={()=>setRevision(x=>x+1)}><RefreshCw size={16}/>Refresh</button></div>
    <div className="nd-actions"><Link className="btn" to="/landlord?action=new"><Plus size={17}/>Add property</Link><Link className="btn outline-btn" to="/landlord">My properties <ArrowRight size={16}/></Link></div>
    {!online&&<p className="nw-alert" role="status">Offline. {data?'Showing the last loaded figures from this session.':'Connect to load your business data.'}</p>}
    {error&&<InlineNotice tone="error">{error}</InlineNotice>}
    {data?.warning&&<p className="nw-alert" role="status">{data.warning}</p>}
    {loading&&<p className="muted" role="status">{data?'Refreshing business data…':'Loading your business data…'}</p>}
    {stats&&<>
      <div className="nd-metrics">
        <Link to="/landlord" className="nd-metric"><span><Building2 size={17}/>Properties</span><strong>{number(stats.listings)}</strong><small>{number(stats.active)} marked available</small></Link>
        <Link to="/landlord/requests" className="nd-metric"><span><ClipboardList size={17}/>Pending requests</span><strong>{stats.pending===null?'—':number(stats.pending)}</strong><small>{stats.accepted===null?'Status unavailable':`${number(stats.accepted)} accepted`}</small></Link>
        <div className="nd-metric"><span><Eye size={17}/>Recorded views</span><strong>{number(stats.views)}</strong><small>All your listings</small></div>
        <div className="nd-metric"><span><Heart size={17}/>Likes</span><strong>{number(stats.likes)}</strong><small>All your listings</small></div>
        <div className="nd-metric"><span><Star size={17}/>Average rating</span><strong>{stats.averageRating===null?'—':`${stats.averageRating.toFixed(1)}/5`}</strong><small>{number(stats.reviewCount)} valid reviews</small></div>
        <div className="nd-metric"><span><BedDouble size={17}/>Occupancy</span><strong>{stats.occupancy===null?'—':`${stats.occupancy.toFixed(0)}%`}</strong><small>{stats.trackedProperties?`${stats.occupiedBeds} of ${stats.trackedBeds} tracked beds`:'Bed data not configured'}</small></div>
      </div>
      <div className="nd-columns">
        <section className="nw-panel nd-section"><div className="nd-section-head"><h2>Bed availability</h2><Link to="/landlord">Properties <ChevronRight size={15}/></Link></div>
          {stats.occupancy!==null?<><div className="nd-progress" role="progressbar" aria-label="Recorded bed occupancy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(stats.occupancy)}><div style={{width:`${stats.occupancy}%`}}/></div><p>{stats.occupiedBeds} occupied / {stats.trackedBeds} tracked beds</p></>:<p>No verified legacy bed totals yet.</p>}
          {stats.availabilityProperties>0&&<p><strong>{stats.availableBeds}</strong> advertised vacancies across {stats.availabilityProperties} listings with usable counters.</p>}
          <p className="muted">Based on recorded legacy bed counters in {stats.trackedProperties} of {stats.listings} listings. Excludes new room inventory until its live integration is complete.</p>
        </section>
        <section className="nw-panel nd-section"><div className="nd-section-head"><h2>Top performing</h2><span className="muted">By likes, then views</span></div>
          {stats.top?<Link className="nd-top" to={`/properties/${encodeURIComponent(stats.top.$id)}`}><div className="nd-photo">{stats.top.image1&&/^https?:\/\//.test(stats.top.image1)?<img src={stats.top.image1} alt=""/>:<House size={25}/>}</div><div><strong>{stats.top.propertyName||'Property'}</strong><small>{stats.top.address||'Address not provided'}</small><small>{number(Number(stats.top.likes)||0)} likes · {number(Number(stats.top.views)||0)} views</small></div><ChevronRight size={18}/></Link>:<p>No engagement recorded yet.</p>}
        </section>
      </div>
      <section className="nw-panel nd-section"><div className="nd-section-head"><h2>Recent activity</h2><Clock size={17}/></div>{stats.activity.length?<div className="nd-activity">{stats.activity.map(a=><Link key={a.id} to={a.kind==='request'?'/landlord/requests':`/properties/${encodeURIComponent(a.propertyId)}`}><span className="nd-activity-icon">{a.kind==='review'?<Star size={18}/>:a.kind==='request'?<ClipboardList size={18}/>:<Building2 size={18}/>}</span><span><strong>{a.title}</strong><small>{new Date(a.date).toLocaleString('en-ZW',{dateStyle:'medium',timeStyle:'short'})}</small></span><ChevronRight size={15}/></Link>)}</div>:<p>No dated activity yet.</p>}<p className="muted">Property creation, submitted applications and recorded reviews. Notification inbox will be added separately.</p></section>
    </>}
  </section>;
}
