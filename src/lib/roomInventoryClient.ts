import { NooklyError, humanizeError, inventoryReason } from './errors';
import { Client, Functions, ExecutionMethod } from 'appwrite';
import { settings } from './appwrite';
import { assertSession } from './propertyWorkflows';
import type { NooklyUser } from '../types';

// nookly-listing-parity-v1
export type RoomCategoryInput = {hasEnsuite?:boolean;name:string; capacity:number; roomCount:number; monthlyRentCents:number; depositCents:number; currency:'USD'; genderPolicy:'mixed'|'male'|'female'};
export type InventoryRoom = {id:string; roomNumber:string; capacity:number; occupiedBeds:number; reservedBeds:number; availableBeds:number; status:string; inventoryValid:boolean};
export type InventoryCategory = {hasEnsuite?:boolean;id:string; name:string; capacity:number; monthlyRentCents:number; depositCents:number; currency:string; genderPolicy:string; totalRooms:number; availableRooms:number; fullyVacantRooms:number; totalBeds:number; occupiedBeds:number; reservedBeds:number; availableBeds:number; inventoryValid:boolean; rooms:InventoryRoom[]};
export type InventoryBed = {id:string;roomId:string;bedNumber:number;status:string;editable:boolean};
export type InventoryEdit = {kind:"pricing";roomTypeId:string;monthlyRentCents:number;depositCents:number}|{kind:"roomStatus";roomId:string;status:"active"|"maintenance"}|{kind:"bedStatus";bedId:string;status:"vacant"|"unavailable"}|{kind:"categoryDetails";roomTypeId:string;name:string;hasEnsuite?:boolean;genderPolicy:RoomCategoryInput["genderPolicy"]}|{kind:"roomLabel";roomId:string;roomNumber:string}|{kind:"replaceLayout";categories:RoomCategoryInput[];confirmEmpty:true};
export type InventorySummary = {propertyPaused?:boolean;setupBlockedReason?:string|null;beds?:InventoryBed[];layoutEditable?:boolean;propertyId:string; mode:'draft'|'inventory'|'legacy'; inventoryReady:boolean; totalRooms:number; availableRooms:number; totalBeds:number; occupiedBeds:number; reservedBeds:number; availableBeds:number; inventoryValid:boolean; categories:InventoryCategory[]};
export function inventoryPlan(categories:RoomCategoryInput[]) {
  const rooms=categories.reduce((sum,c)=>sum+c.roomCount,0);
  const beds=categories.reduce((sum,c)=>sum+c.capacity*c.roomCount,0);
  return {rooms,beds,operations:categories.length+rooms+beds};
}
export function validateInventoryPlan(categories:RoomCategoryInput[]):string | null {
  if(!categories.length || categories.length>20)return "Add between 1 and 20 room categories.";
  const names=new Set<string>();
  for(const c of categories){
    const name=c.name.trim().toLowerCase();
    if(!name||name.length>100||names.has(name))return "Give each room category a different name of 1–100 characters.";
    names.add(name);
    if(!Number.isSafeInteger(c.capacity)||c.capacity<1||c.capacity>16)return "Each room must accommodate between 1 and 16 people.";
    if(!Number.isSafeInteger(c.roomCount)||c.roomCount<1||c.roomCount>80)return 'Enter a whole number of rooms from 1 to 80.';
    if(!Number.isSafeInteger(c.monthlyRentCents)||c.monthlyRentCents<1||c.monthlyRentCents>10000000)return "Enter a monthly rent greater than $0 and no more than $100,000.";
    if(!Number.isSafeInteger(c.depositCents)||c.depositCents<0||c.depositCents>10000000)return "Enter a deposit between $0 and $100,000.";
    if(c.currency!=='USD'||!['male','female','mixed'].includes(c.genderPolicy))return "Select USD and choose who the rooms are available to.";
  }
  if(categories.some(c=>c.hasEnsuite!==undefined&&typeof c.hasEnsuite!=='boolean'))return "Confirm whether the room has a private bathroom.";
  if(inventoryPlan(categories).operations+1>80)return "This room layout is too large to create at once. Reduce the number of rooms or beds.";
  return null;
}
async function execute(user:NooklyUser, propertyId:string, body:object):Promise<InventorySummary>{
  if(user.userMode!=='landlord')throw new Error('Landlord access required.');
  await assertSession(user);
  const client=new Client().setEndpoint(settings.endpoint).setProject(settings.projectId);
  const result=await new Functions(client).createExecution({functionId:'6a31d988001bf962fb57',xpath:'/accommodation/secure',method:ExecutionMethod.POST,body:JSON.stringify({...body,propertyId}),async:false});
  let response;
  try{response=JSON.parse(result.responseBody);}catch{throw new Error('Inventory service returned an invalid response.');}
  if(result.responseStatusCode!==200||response?.ok!==true){
    const action=(body as {action?:string}).action||'';
    const context=action.startsWith('get')?'roomsRead':'roomsWrite';
    const status=result.responseStatusCode;
    const message=typeof response?.error==='string'?response.error:'';
    throw new NooklyError(humanizeError({code:status,message},context));
  } // NOOKLY_ROOM_ERROR_AUDIT_V2
  const data=response.data;
  if(data?.propertyId!==propertyId||!Array.isArray(data.categories)||!['draft','inventory'].includes(data.mode))throw new Error('Inventory data is incomplete. Refresh the listing and try again.');
  return data as InventorySummary;
}
export function readRoomInventory(user:NooklyUser,propertyId:string,published:boolean){return execute(user,propertyId,{action:published?'getRoomInventory':'getInventoryDraft'});}
export function initializeRoomInventory(user:NooklyUser,propertyId:string,categories:RoomCategoryInput[],confirmed:boolean,sharedBathrooms?:number){
  if(!confirmed)throw new NooklyError('Confirm that the property has no existing tenants, reservations or applications.');
  const error=validateInventoryPlan(categories);if(error)throw new NooklyError(error);
  return execute(user,propertyId,{action:'initializeRoomInventory',confirmEmpty:true,categories,sharedBathrooms});
}

export function readEditableInventory(user:NooklyUser,propertyId:string){return execute(user,propertyId,{action:"getEditableInventory"});}
export function editInventoryDraft(user:NooklyUser,propertyId:string,edit:InventoryEdit){return execute(user,propertyId,{...edit,action:"editInventoryDraft"});}

export function prepareRoomInventory(user:NooklyUser,propertyId:string){return execute(user,propertyId,{action:"prepareRoomInventory",confirmEmpty:true});}
