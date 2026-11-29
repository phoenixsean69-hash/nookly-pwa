import type { Property } from '../types';
import type { RentalRequest } from './propertyWorkflows';

type Activity = { id:string; kind:'request'|'review'|'listing'; propertyId:string; title:string; date:string };
const nonnegative=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const count=(v:unknown)=>nonnegative(v)??0;
const validDate=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function portfolioStats(properties:Property[],requests:RentalRequest[]|null) {
  const activity:Activity[]=[];
  let reviewCount=0, ratingSum=0, trackedBeds=0, occupiedBeds=0, trackedProperties=0;
  let availableBeds=0, availabilityProperties=0;
  for(const p of properties){
    const name=p.propertyName||'Property';
    if(validDate(p.$createdAt))activity.push({id:`listing:${p.$id}`,kind:'listing',propertyId:p.$id,title:`${name} was listed`,date:p.$createdAt});
    let reviews:unknown=[];
    try{reviews=typeof p.reviews==='string'?JSON.parse(p.reviews):p.reviews;}catch{/* invalid legacy reviews */}
    if(Array.isArray(reviews))reviews.forEach((r,i)=>{
      if(!r||typeof r!=='object')return;
      const rating=Number(r.rating);
      if(!Number.isInteger(rating)||rating<1||rating>5)return;
      ratingSum+=rating;reviewCount++;
      if(validDate(r.date))activity.push({id:`review:${p.$id}:${i}`,kind:'review',propertyId:p.$id,title:`${rating}-star review · ${name}`,date:r.date});
    });
    // New inventory uses allocation rows; never count a legacy counter for an inventory-ready listing.
    if(p.inventoryReady===true)continue;
    const total=nonnegative(p.totalSlots), occupied=nonnegative(p.occupiedSlots), free=nonnegative(p.availableSlots);
    if(total!==null&&total>0&&occupied!==null&&occupied<=total){
      trackedBeds+=total;occupiedBeds+=occupied;trackedProperties++;
      // A paused property is not advertising beds. Do not infer vacancies from occupancy.
      if(free!==null&&free<=total-occupied){availableBeds+=p.isAvailable===false?0:free;availabilityProperties++;}
    }
  }
  if(requests)for(const r of requests)if(validDate(r.$createdAt))activity.push({id:`request:${r.$id}`,kind:'request',propertyId:r.propertyId,title:`Rental application · ${r.propertyName||'Property'}`,date:r.$createdAt});
  const ranked=[...properties].filter(p=>count(p.likes)>0||count(p.views)>0).sort((a,b)=>count(b.likes)-count(a.likes)||count(b.views)-count(a.views)||a.$id.localeCompare(b.$id));
  return {
    listings:properties.length, active:properties.filter(p=>p.isAvailable===true).length,
    views:properties.reduce((s,p)=>s+count(p.views),0),likes:properties.reduce((s,p)=>s+count(p.likes),0),
    reviewCount,averageRating:reviewCount?ratingSum/reviewCount:null,
    pending:requests===null?null:requests.filter(r=>r.status==='pending').length,
    accepted:requests===null?null:requests.filter(r=>['accepted','approved'].includes(r.status)).length,
    trackedBeds,occupiedBeds,trackedProperties,availableBeds,availabilityProperties,
    occupancy:trackedBeds?occupiedBeds/trackedBeds*100:null,
    top:ranked[0]??null,
    activity:activity.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,8)
  };
}
