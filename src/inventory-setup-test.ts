import { Client, Functions, ExecutionMethod } from 'appwrite';
import { settings } from './lib/appwrite';

async function execute(body: object) {
  const client = new Client().setEndpoint(settings.endpoint).setProject(settings.projectId);
  const result = await new Functions(client).createExecution({
    functionId: '6a31d988001bf962fb57',
    xpath: '/accommodation/secure',
    method: ExecutionMethod.POST,
    body: JSON.stringify(body),
    async: false
  });
  const response = JSON.parse(result.responseBody);
  console.log('Status:', result.responseStatusCode, response);
  if (Array.isArray(response.data?.categories)) {
    console.table(response.data.categories.map((r: any) => ({
      roomType: r.name, rooms: r.totalRooms, roomsWithVacancies: r.availableRooms,
      totalBeds: r.totalBeds, availableBeds: r.availableBeds, rentUSD: r.monthlyRentCents / 100
    })));
  }
  return response;
}

// Use only on a new, paused, empty test property belonging to your landlord account.
export function createTestDraft(propertyId: string) {
  return execute({action:'initializeRoomInventory', propertyId, confirmEmpty:true, categories:[
    {name:'4-person shared',capacity:4,roomCount:1,monthlyRentCents:6500,depositCents:0,currency:'USD',genderPolicy:'mixed'},
    {name:'3-person shared',capacity:3,roomCount:1,monthlyRentCents:8000,depositCents:0,currency:'USD',genderPolicy:'mixed'}
  ]});
}
export function readDraft(propertyId: string) {
  return execute({action:'getInventoryDraft',propertyId});
}
