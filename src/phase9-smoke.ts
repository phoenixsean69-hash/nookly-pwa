import { Client, Account, Functions, ExecutionMethod } from 'appwrite';
import { databases, settings, Query } from './lib/appwrite';

export async function test() {
  const client = new Client()
    .setEndpoint(settings.endpoint)
    .setProject(settings.projectId);

  await new Account(client).get();
  console.log('Authentication OK');

  const functions = new Functions(client);

  const health = await functions.createExecution({
    functionId: '6a31d988001bf962fb57',
    xpath: '/health',
    method: ExecutionMethod.GET,
    async: false
  });

  console.log('Health:', health.responseStatusCode);
  console.log(health.responseBody);

  const properties = await databases.listDocuments({
    databaseId: settings.databaseId,
    collectionId: settings.propertiesCollectionId,
    queries: [Query.limit(1)]
  });

  if (!properties.documents.length)
    throw new Error('No properties found');

  const result = await functions.createExecution({
    functionId: '6a31d988001bf962fb57',
    xpath: '/accommodation/secure',
    method: ExecutionMethod.POST,
    body: JSON.stringify({
      action: 'likeStatus',
      propertyId: properties.documents[0].$id
    }),
    async: false
  });

  console.log('Secure API:', result.responseStatusCode);
  console.log(result.responseBody);
}

