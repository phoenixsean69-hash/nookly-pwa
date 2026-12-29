
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(filename, globals) {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../src/lib', filename),
    'utf8'
  );

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;

  const module = {exports: {}};

  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    URL,
    Error,
    console,
    ...globals
  });

  return module.exports;
}

function harness(options = {}) {
  const records = [];
  const uploads = [];
  const cache = new Map();
  let signedIn = false;
  let createdAccounts = 0;
  let sequence = 0;

  const settings = {
    endpoint: 'https://example.test/v1',
    projectId: 'project',
    databaseId: 'db',
    usersCollectionId: 'users',
    tenantProfilesCollectionId: 'tenants',
    landlordsCollectionId: 'landlords',
    organizationTenantsCollectionId: 'organization-tenants',
    bucketId: 'bucket'
  };

  const appwrite = {
    settings,
    requireSetting(value) {
      if (!value) throw Error('Missing setting');
      return value;
    },
    ID: {unique: () => 'id-' + ++sequence},
    Query: {
      equal: (key,value) => ({key,value}),
      limit: n => ({limit:n})
    },
    account: {
      async get() {
        if (!signedIn) {
          throw Object.assign(Error('No session'), {code:401});
        }
        return {$id:'account1',email:'owner@example.test'};
      },
      async create() {
        createdAccounts++;
        return {$id:'account1'};
      },
      async createEmailPasswordSession() {
        signedIn = true;
      }
    },
    databases: {
      async listDocuments({collectionId,queries}) {
        const q = queries[0];
        const documents = records.filter(r =>
          r.collectionId === collectionId &&
          r[q.key] === q.value
        );
        return {documents};
      },
      async createDocument({collectionId,documentId,data}) {
        if (collectionId === 'landlords' && options.failSupport) {
          throw Object.assign(Error('Rejected'), {code:400});
        }
        const row = {
          collectionId,
          $id:documentId,
          ...data
        };
        records.push(row);
        return row;
      },
      async updateDocument({collectionId,documentId,data}) {
        if (options.failUpdate) {
          throw Object.assign(Error('Rejected'), {code:400});
        }
        const row = records.find(r =>
          r.collectionId === collectionId &&
          r.$id === documentId
        );
        Object.assign(row,data);
        return row;
      }
    },
    storage: {
      async createFile({file}) {
        if (options.failUpload) {
          throw Object.assign(Error('Rejected'), {code:400});
        }
        uploads.push(file);
        return {$id:'photo1'};
      },
      getFileView() {
        return new URL('https://example.test/photo1');
      }
    }
  };

  const auth = load('auth.ts', {
    navigator:{onLine:true},
    localStorage:{
      getItem:key => cache.get(key) || null,
      setItem:(key,val) => cache.set(key,val),
      removeItem:key => cache.delete(key)
    },
    require(id) {
      if (id === './appwrite') return appwrite;
      if (id === './offline') return {
        setCachedProfile:async()=>{},
        getCachedProfile:async()=>null
      };
      if (id === './errors') return {
        NooklyError:Error,
        reportError(){}
      };
      if (id === './avatarUpload') return {
        isSupportedPhoto:load('avatarUpload.ts',{}).isSupportedPhoto,
        prepareAvatar:async()=>({
          name:'profile.jpg',
          type:'image/jpeg'
        })
      };
      throw Error('Unexpected import: ' + id);
    }
  });

  return {
    auth, records, uploads,
    createdAccounts:()=>createdAccounts
  };
}

const landlord = {
  name:'Account Owner',
  email:'owner@example.test',
  phone:'+263771234567',
  password:'password123',
  confirmPassword:'password123',
  userMode:'landlord'
};

test('landlord registration preserves phone in user profile', async()=>{
  const h = harness();
  const result = await h.auth.createAccount(landlord);
  assert.equal(result.user.phone,landlord.phone);
  const support = h.records.find(r=>r.collectionId==='landlords');
  assert.ok(support);
  assert.equal(support.phone,undefined);
  assert.equal(result.warnings.length,0);
});

test('tenant registration stores text and creates no lease', async()=>{
  const h = harness();
  await h.auth.createAccount({
    ...landlord,
    userMode:'tenant',
    tenantType:'single'
  });
  const row = h.records.find(r=>r.collectionId==='tenants');
  assert.equal(row.previousLandlords,'[]');
  assert.equal(
    h.records.some(r=>r.collectionId==='organization-tenants'),
    false
  );
});

test('repair fills missing support without duplicate accounts', async()=>{
  const h = harness();
  await h.auth.createAccount(landlord);
  const i = h.records.findIndex(r=>r.collectionId==='landlords');
  h.records.splice(i,1);
  await h.auth.repairAccount(landlord);
  await h.auth.repairAccount(landlord);
  assert.equal(h.createdAccounts(),1);
  assert.equal(h.records.filter(r=>r.collectionId==='users').length,1);
  assert.equal(h.records.filter(r=>r.collectionId==='landlords').length,1);
});

test('repair preserves existing landlord record', async()=>{
  const h = harness();
  await h.auth.createAccount(landlord);
  const row = h.records.find(r=>r.collectionId==='landlords');
  row.properties = 8;
  await h.auth.repairAccount(landlord);
  assert.equal(row.properties,8);
});

test('avatar upload saves returned file URL', async()=>{
  const h = harness();
  const result = await h.auth.createAccount({
    ...landlord,
    avatarFile:{type:'image/webp',size:1000}
  });
  assert.equal(h.uploads[0].name,'profile.jpg');
  assert.equal(result.user.avatar,'https://example.test/photo1');
  assert.equal(result.warnings.length,0);
});

test('repair permits profile photo retry', async()=>{
  const h = harness();
  await h.auth.createAccount(landlord);
  const result = await h.auth.repairAccount({
    ...landlord,
    avatarFile:{type:'image/png',size:1000}
  });
  assert.equal(result.user.avatar,'https://example.test/photo1');
  assert.equal(h.createdAccounts(),1);
});

test('upload failure retains main account', async()=>{
  const h = harness({failUpload:true});
  const result = await h.auth.createAccount({
    ...landlord,
    avatarFile:{type:'image/jpeg',size:1000}
  });
  assert.ok(result.user);
  assert.match(result.warnings[0],/could not be uploaded/);
});

test('profile update failure is reported separately', async()=>{
  const h = harness({failUpdate:true});
  const result = await h.auth.createAccount({
    ...landlord,
    avatarFile:{type:'image/jpeg',size:1000}
  });
  assert.equal(h.uploads.length,1);
  assert.match(result.warnings[0],/could not update your profile/);
});

test('avatar normalization produces a JPEG and limits dimensions', async()=>{
  let canvas;
  let revoked = false;

  class ImageStub {
    naturalWidth = 2048;
    naturalHeight = 1536;
    async decode(){}
  }

  const helper = load('avatarUpload.ts', {
    File, Blob,
    Image:ImageStub,
    URL:{
      createObjectURL:()=> 'blob:test',
      revokeObjectURL:()=>{revoked=true}
    },
    document:{
      createElement(){
        canvas = {
          getContext:()=>({
            fillRect(){},
            drawImage(){}
          }),
          toBlob(callback,type){
            callback(new Blob(['encoded'],{type}));
          }
        };
        return canvas;
      }
    }
  });

  const input = new File(['image'],'photo.webp',{
    type:'image/webp'
  });

  const output = await helper.prepareAvatar(input);

  assert.equal(output.name,'profile.jpg');
  assert.equal(output.type,'image/jpeg');
  assert.equal(canvas.width,1024);
  assert.equal(canvas.height,768);
  assert.equal(revoked,true);
});
