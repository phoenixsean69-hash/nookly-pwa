import type { ListingDraft } from './propertyWorkflows';

export const propertyTypes=['Boarding','House','Apartment','Cottage','Duplex','Studio','Luxury'] as const;
export type PropertyType=typeof propertyTypes[number];
const policies:Record<PropertyType,{title:string;noun:string;description:string;bedrooms:boolean;facilities:string[]}>= {
 Boarding:{title:'Set up your rooms',noun:'boarding house',description:'Describe your room categories and shared bathrooms.',bedrooms:false,facilities:['Wi-Fi','Bed provided','Study desk','Shared kitchen','Laundry area','Borehole','Solar backup','Gated']},
 House:{title:'Describe your house',noun:'house',description:'Tell tenants about the rooms in the entire house.',bedrooms:true,facilities:['Fitted kitchen','BICs','Walled','Gated','Car park','Borehole','Own ZESA meter','Solar backup']},
 Apartment:{title:'Describe your apartment',noun:'apartment',description:'Describe the self-contained apartment.',bedrooms:true,facilities:['Car park','24hr security','Fitted kitchen','Wi-Fi','Backup power','Hot water','BICs']},
 Cottage:{title:'Describe your cottage',noun:'cottage',description:'Describe the independent living space.',bedrooms:true,facilities:['Fitted kitchen','Own ZESA meter','Borehole','Municipal water','Car park','Gated','Hot water']},
 Duplex:{title:'Describe your duplex',noun:'duplex',description:'Describe the living space across both levels.',bedrooms:true,facilities:['Fitted kitchen','En-suite bathroom','Car park','Walled','Gated','BICs','Solar backup']},
 Studio:{title:'Describe your studio',noun:'studio',description:'Describe the open-plan space and bathroom.',bedrooms:false,facilities:['Furnished','Fitted kitchen','Wi-Fi','Hot water','Fridge','BICs','Backup power']},
 Luxury:{title:'Describe your luxury property',noun:'property',description:'Describe the premium accommodation and living spaces.',bedrooms:true,facilities:['Furnished','En-suite bathroom','Fitted kitchen','24hr security','CCTV','Backup power','Cleaning service','Car park']}
};
export function isBoardingType(type?:string){return ['boarding','boarding house','boardinghouse','hostel'].includes((type||'').trim().toLowerCase());}
export function propertyPolicy(type?:string){
 const canonical=isBoardingType(type)?'Boarding':propertyTypes.find(t=>t.toLowerCase()===(type||'').trim().toLowerCase())||'House';
 return {...policies[canonical],type:canonical,boarding:canonical==='Boarding'};
}
export function suggestedFacilities(type?:string):readonly string[]{return type?propertyPolicy(type).facilities:[];}
export function newPropertyType(draft:ListingDraft,type:string):ListingDraft{
 const previous=propertyPolicy(draft.type),next=propertyPolicy(type);
 const changedRental=previous.boarding!==next.boarding;
 return {...draft,type,roomFor:0,totalSlots:0,availableSlots:0,
   bedrooms:next.bedrooms?(previous.bedrooms?draft.bedrooms:1):0,
   ...(changedRental?{price:0,priceThreshold:0}:{}),
 };
}
export function normalizeNewProperty(draft:ListingDraft):ListingDraft{
 if(isBoardingType(draft.type))return {...draft};
 return {...draft,roomFor:0,totalSlots:0,availableSlots:0,bedrooms:propertyPolicy(draft.type).bedrooms?draft.bedrooms:0};
}
export function monthlyRentLabel(type?:string){return isBoardingType(type)?'per person/month':'per month';}
export function monthlyRentSuffix(type?:string){return isBoardingType(type)?'/person/month':'/month';}
export function accommodationSummary(draft:ListingDraft){
 const p=propertyPolicy(draft.type);
 return [p.bedrooms?draft.bedrooms+' bedroom'+(draft.bedrooms===1?'':'s'):p.type==='Studio'?'Open-plan studio':'',draft.bathrooms+' bathroom'+(draft.bathrooms===1?'':'s'),draft.area>0?draft.area+' m²':''].filter(Boolean).join(' | ');
}

export const propertySteps = [
  {label:'PROPERTY DETAILS',title:'Tell us about your property',description:'Start with the name and type of accommodation.'},
  {label:'LOCATION',title:'Where is your property?',description:'Confirm the location and check the address.'},
  {label:'ACCOMMODATION',title:'Describe your accommodation',description:'Tell tenants about the rooms and living spaces.'},
  {label:'FACILITIES',title:'What does your property offer?',description:'Describe the facilities, amenities and rules.'},
  {label:'PRICING',title:'Set your rental price',description:'Enter the rental amounts in USD.'},
  {label:'PHOTOS AND VIDEOS',title:'Showcase your property',description:'Add at least one real property photo. Videos are optional.'},
  {label:'REVIEW',title:'Review your property',description:'Check your information before saving.'}
] as const;
type Input={draft:ListingDraft;roomMode:boolean;confirmed:boolean;photos:(File|null)[];videos:(File|null)[];roomLayoutError:string|null;roomPriceError:string|null};
const whole=(v:number)=>Number.isSafeInteger(v)&&v>=0;
export function validatePropertyStep(step:number,input:Input):string|null{
  const {draft:d,roomMode,confirmed,photos,videos}=input;
  switch(step){
    case 0:
      if(d.propertyName.trim().length<3)return 'Enter a property name of at least 3 characters.';
      if(!['Boarding','House','Apartment','Cottage','Duplex','Studio','Luxury'].includes(d.type))return 'Choose a property type.';
      break;
    case 1:
      if(d.latitude===null||d.longitude===null||!Number.isFinite(d.latitude)||!Number.isFinite(d.longitude)||Math.abs(d.latitude)>90||Math.abs(d.longitude)>180)return 'Confirm the exact property location on the map.';
      if(d.address.trim().length<6)return 'Enter the complete property address.';
      break;
    case 2:
      if(!whole(d.area)||!whole(d.bathrooms))return 'Enter valid whole numbers for area and bathrooms.';
      if(roomMode)return input.roomLayoutError;
      if(propertyPolicy(d.type).bedrooms&&!whole(d.bedrooms))return 'Enter a valid bedroom count.';
      if(d.totalSlots!==0||d.availableSlots!==0)return 'Whole-unit rentals cannot include separate bed availability.';
      break;
    case 3:
      if(d.description.trim().length<15)return 'Describe the property in at least 15 characters.';
      break;
    case 4:
      if(roomMode)return input.roomPriceError;
      if(!Number.isFinite(d.price)||d.price<=0)return 'Enter a monthly rent greater than zero.';
      if(!Number.isFinite(d.priceThreshold)||d.priceThreshold<0)return 'Enter a valid minimum rental offer.';
      break;
    case 5:
      if(!photos.some(Boolean))return 'Upload at least one property photo.';
      if(photos.filter(Boolean).length>3||videos.filter(Boolean).length>3)return 'Add up to three photos and three videos.';
      if(photos.some(f=>f&&(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size<=0||f.size>5*1024*1024)))return 'Choose JPG, PNG or WebP photos up to 5 MB each.';
      if(videos.some(f=>f&&!['video/mp4','video/webm'].includes(f.type)))return 'Choose MP4 or WebM videos.';
      break;
    case 6:
      if(roomMode&&!confirmed)return 'Confirm the property has no existing tenants, reservations or applications.';
      break;
    default:return 'Choose a valid property setup step.';
  }
  return null;
}
