import {NooklyError,type ErrorContext} from './codes';
import {knownMessages,fallbacks} from './messages';
import {details,classify} from './classify';
import {reportError} from './diagnostics';
const writes=new Set<ErrorContext>(['register','signOut','favorite','importFavorites','like','review','request','requestUpdate','listingWrite','roomsWrite','matchWrite','matchVisibility']);
export function humanizeError(error:unknown,context:ErrorContext='general'):string{
 if(error instanceof NooklyError)return error.userText;
 const {message}=details(error);
 if(Object.prototype.hasOwnProperty.call(knownMessages,message))return knownMessages[message];
 // Only numeric values from these local validation formats are interpolated.
 const offer=/^This landlord requires a minimum rental offer of \$(\d+(?:\.\d+)?)[.]$/.exec(message);
 if(offer&&Number.isFinite(Number(offer[1])))return 'The landlord accepts offers from $'+offer[1]+' per month. Please adjust your offer.';
 const field=/^(area|roomFor|bedrooms|bathrooms|totalSlots|availableSlots) must be a non-negative whole number[.]$/.exec(message);
 if(field){const labels:Record<string,string>={area:'Area',roomFor:'People per room',bedrooms:'Bedrooms',bathrooms:'Bathrooms',totalSlots:'Total spaces',availableSlots:'Available spaces'};return labels[field[1]]+' must be a whole number of zero or more.';}
 if(/^Missing VITE_[A-Z0-9_]+[.] Check your [.]env file[.]$/.test(message)){reportError(context,'configuration');return 'This part of Nookly is temporarily unavailable.';}
 if(/^Nearby amenities dataset could not be loaded[.]/.test(message)){reportError(context,'unavailable');return fallbacks.amenities;}
 const code=classify(error);reportError(context,code);
 if(code==='credentials'||(code==='session'&&context==='signIn'))return 'Your email or password is incorrect. Please try again.';
 if(code==='existingAccount')return 'You already have an account with this email. Sign in instead.';
 if(code==='session')return 'Your session has expired. Please sign in again.';
 if(code==='forbidden')return 'You don’t have permission to perform this action.';
 if(code==='notFound')return context==='property'?'This property is no longer available or couldn’t be loaded.':'This information is no longer available.';
 if(code==='conflict')return writes.has(context)?fallbacks[context]:'This information has changed. Refresh and try again.';
 if(code==='tooLarge')return 'Your file is too large. Choose a smaller file.';
 if(code==='rateLimit')return 'Too many requests. Please try again shortly.';
 if(code==='configuration')return 'Nookly couldn’t establish a secure connection. Open the official Nookly website and try again.';
 if(code==='storage')return writes.has(context)?fallbacks[context]:'We couldn’t access information saved on this device.';
 if(code==='offline'||code==='network'||code==='timeout'||code==='unavailable'){
   if(writes.has(context))return fallbacks[context];
   if(code==='offline')return 'You’re offline. Reconnect to the internet and try again.';
   if(code==='network')return 'We couldn’t connect to Nookly. Check your connection and try again.';
   if(code==='timeout')return 'This is taking longer than expected. Please try again.';
   return 'Nookly is temporarily unavailable. Please try again shortly.';
 }
 if(code==='validation'&&!writes.has(context))return 'Some information couldn’t be accepted. Check your details and try again.';
 return fallbacks[context];
}
// Backend inventory reasons are untrusted. Expose only known, fixed explanations.
export function inventoryReason(value:unknown):string{
 const s=typeof value==='string'?value:'';
 if(Object.prototype.hasOwnProperty.call(knownMessages,s))return knownMessages[s];
 if(/tenant|reservations?|applications?|occupan|occupied/i.test(s))return 'Room layout changes are restricted while there are existing tenants, reservations or applications.';
 if(/maintenance|blocked beds?|unavailable beds?/i.test(s))return 'Reopen all rooms and beds before changing the room layout.';
 if(/published|already (?:set up|initialized)/i.test(s))return 'This property’s rooms have already been set up.';
 if(/paus/i.test(s))return 'Pause this listing before setting up its rooms.';
 return 'Room setup is temporarily unavailable. Refresh your rooms or try again later.';
}
