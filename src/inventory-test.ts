import {
  Client,
  Functions,
  ExecutionMethod
} from 'appwrite';

import { settings } from './lib/appwrite';

export async function testInventory(propertyId: string) {
  const client = new Client()
    .setEndpoint(settings.endpoint)
    .setProject(settings.projectId);

  const result = await new Functions(client).createExecution({
    functionId: '6a31d988001bf962fb57',
    xpath: '/accommodation/secure',
    method: ExecutionMethod.POST,
    body: JSON.stringify({
      action: 'getRoomInventory',
      propertyId
    }),
    async: false
  });

  console.log('Status:', result.responseStatusCode);

  const response = JSON.parse(result.responseBody);
  console.log(response);

  if (response.data?.categories) {
    console.table(response.data.categories.map((r: any) => ({
      roomType: r.name,
      capacity: r.capacity,
      totalRooms: r.totalRooms,
      availableRooms: r.availableRooms,
      totalBeds: r.totalBeds,
      availableBeds: r.availableBeds,
      monthlyRent: r.monthlyRentCents / 100
    })));
  }

  return response;
}
