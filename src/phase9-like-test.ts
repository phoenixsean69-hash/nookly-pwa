import { Client, Functions, ExecutionMethod } from 'appwrite';
import { settings } from './lib/appwrite';

export async function testLike(propertyId: string, toggle = false) {
  const client = new Client()
    .setEndpoint(settings.endpoint)
    .setProject(settings.projectId);

  const result = await new Functions(client).createExecution({
    functionId: '6a31d988001bf962fb57',
    xpath: '/accommodation/secure',
    method: ExecutionMethod.POST,
    body: JSON.stringify({
      action: toggle ? 'toggleLike' : 'likeStatus',
      propertyId
    }),
    async: false
  });

  console.log('Status:', result.responseStatusCode);
  console.log(result.responseBody);
}
