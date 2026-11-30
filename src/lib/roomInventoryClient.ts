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
  if(!categories.length || categories.length>20)return 'Add 1–20 room categories.';
  const names=new Set<string>();
  for(const c of categories){
    const name=c.name.trim().toLowerCase();
    if(!name||name.length>100||names.has(name))return 'Each category needs a different name (1–100 characters).';
    names.add(name);
    if(!Number.isSafeInteger(c.capacity)||c.capacity<1||c.capacity>16)return 'Capacity must be 1–16 people.';
    if(!Number.isSafeInteger(c.roomCount)||c.roomCount<1||c.roomCount>80)return 'Enter a whole number of rooms from 1 to 80.';
    if(!Number.isSafeInteger(c.monthlyRentCents)||c.monthlyRentCents<1||c.monthlyRentCents>10000000)return 'Enter a positive monthly rent up to $100,000.';
    if(!Number.isSafeInteger(c.depositCents)||c.depositCents<0||c.depositCents>10000000)return 'Enter a deposit from $0 to $100,000.';
    if(c.currency!=='USD'||!['male','female','mixed'].includes(c.genderPolicy))return 'Choose a supported currency and gender policy.';
  }
  if(categories.some(c=>c.hasEnsuite!==undefined&&typeof c.hasEnsuite!=='boolean'))return 'Invalid en-suite setting.';
  if(inventoryPlan(categories).operations+1>80)return 'The initial draft exceeds 80 database rows. Reduce the room count.';
  return null;
}
async function execute(user:NooklyUser, propertyId:string, body:object):Promise<InventorySummary>{
  if(user.userMode!=='landlord')throw new Error('Landlord access required.');
  await assertSession(user);
  const client=new Client().setEndpoint(settings.endpoint).setProject(settings.projectId);
  const result=await new Functions(client).createExecution({functionId:'6a31d988001bf962fb57',xpath:'/accommodation/secure',method:ExecutionMethod.POST,body:JSON.stringify({...body,propertyId}),async:false});
  let response;
  try{response=JSON.parse(result.responseBody);}catch{throw new Error('Inventory service returned an invalid response.');}
  if(result.responseStatusCode!==200||response?.ok!==true)throw new Error((typeof response?.error==='string'?response.error:'Inventory request failed.')+(typeof response?.reference==='string'?' (Reference: '+response.reference+')':'')); // NOOKLY_ROOM_ERROR_AUDIT_V2
  const data=response.data;
  if(data?.propertyId!==propertyId||!Array.isArray(data.categories)||!['draft','inventory'].includes(data.mode))throw new Error('Inventory data is incomplete. Refresh the listing and try again.');
  return data as InventorySummary;
}
export function readRoomInventory(user:NooklyUser,propertyId:string,published:boolean){return execute(user,propertyId,{action:published?'getRoomInventory':'getInventoryDraft'});}
export function initializeRoomInventory(user:NooklyUser,propertyId:string,categories:RoomCategoryInput[],confirmed:boolean,sharedBathrooms?:number){
  if(!confirmed)throw new Error('Confirm that the test property is empty.');
  const error=validateInventoryPlan(categories);if(error)throw new Error(error);
  return execute(user,propertyId,{action:'initializeRoomInventory',confirmEmpty:true,categories,sharedBathrooms});
}

export function readEditableInventory(user:NooklyUser,propertyId:string){return execute(user,propertyId,{action:"getEditableInventory"});}
export function editInventoryDraft(user:NooklyUser,propertyId:string,edit:InventoryEdit){return execute(user,propertyId,{...edit,action:"editInventoryDraft"});}

export function prepareRoomInventory(user:NooklyUser,propertyId:string){return execute(user,propertyId,{action:"prepareRoomInventory",confirmEmpty:true});}
