import type { ListingDraft } from './propertyWorkflows';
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
      if(![d.bedrooms,d.roomFor,d.totalSlots,d.availableSlots].every(whole))return 'Enter valid whole numbers for rooms and beds.';
      if(d.availableSlots>d.totalSlots)return 'Available beds cannot exceed total beds.';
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
