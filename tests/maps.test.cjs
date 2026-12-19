'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
function load(file,deps={}){
  const tsText=fs.readFileSync(path.join(root,file),'utf8');
  const result=ts.transpileModule(tsText,{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}});
  assert.equal((result.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0,'TypeScript syntax errors in '+file);
  const mod={exports:{}};
  new Function('require','module','exports',result.outputText)((name)=>{if(!(name in deps))throw new Error('Unexpected import '+name);return deps[name]},mod,mod.exports);
  return mod.exports;
}
const geo=load('src/lib/geo.ts');
// NOOKLY_ZIM_POI_TEST_V2
const idbStore = new Map();
const localStore = new Map();

const idbMock = {
  get: async key => idbStore.get(key),
  set: async (key, value) => {
    idbStore.set(key, value);
  }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: key => localStore.get(key) ?? null,
    setItem: (key, value) => localStore.set(key, String(value)),
    removeItem: key => localStore.delete(key),
    clear: () => localStore.clear()
  }
});

const poi = load('src/lib/poi.ts', {
  './geo': geo,
  'idb-keyval': idbMock
});
const here={latitude:-17.8252,longitude:31.0335};
const nearby={latitude:-17.826,longitude:31.034};
function elm(tags={},lat=nearby.latitude,lon=nearby.longitude,id=1){return {id,type:'node',lat,lon,tags}}

test('missing coordinates are never turned into the Gulf of Guinea',()=>{
  for(const value of [null,undefined,'', ' ', 'NaN','bad']) assert.equal(geo.parseCoordinates(value,31),null);
  assert.equal(geo.parseCoordinates(0,0),null);
  assert.equal(geo.parseCoordinates(-91,31),null);
  assert.equal(geo.parseCoordinates(-17,181),null);
});
test('numeric strings from older Appwrite records are valid',()=>{assert.deepEqual(geo.parseCoordinates('-17.8252','31.0335'),here)});
test('valid zero latitude with nonzero longitude is preserved',()=>{assert.deepEqual(geo.parseCoordinates(0,31),{latitude:0,longitude:31})});
test('property location reads actual lat/lon fields only',()=>{assert.deepEqual(geo.propertyCoordinates({latitude:'-17.8252',longitude:'31.0335'}),here);assert.equal(geo.propertyCoordinates({address:'Harare'}),null)});
test('haversine distance is symmetric, nonnegative, and sensible',()=>{const d=geo.distanceKm(here,nearby);assert.ok(d>0&&d<1);assert.ok(Math.abs(d-geo.distanceKm(nearby,here))<1e-10);assert.equal(geo.distanceKm(here,here),0)});
test('map links point to valid locations, with routing only via external service',()=>{assert.match(geo.openMapsUrl(here),/openstreetmap\.org/);assert.match(geo.directionsUrl(here,nearby),/directions\?engine=/)});
test('categories retain mobile amenity taxonomy',()=>{assert.equal(poi.POI_CATEGORIES.length,9);assert.equal(poi.categoryOf({amenity:'university'}),'universities');assert.equal(poi.categoryOf({highway:'bus_stop'}),'busTerminals');assert.equal(poi.categoryOf({shop:'supermarket'}),'shopping');assert.equal(poi.categoryOf({leisure:'park'}),'parks');assert.equal(poi.categoryOf({amenity:'police'}),'policeStations');assert.equal(poi.categoryOf({amenity:'fuel'}),'fuelStations')});
test('POI parsing handles ways with a center and rejects missing coordinates',()=>{const list=poi.parsePois([{type:'way',id:44,center:{lat:nearby.latitude,lon:nearby.longitude},tags:{amenity:'hospital',name:'Clinic'}} ,{type:'way',id:45,tags:{amenity:'hospital'}}],here,2);assert.equal(list.length,1);assert.equal(list[0].name,'Clinic')});
test('POI parsing filters outside 2km and deduplicates',()=>{const list=poi.parsePois([elm({amenity:'restaurant',name:'Cafe'}),elm({amenity:'restaurant',name:'Cafe'}),elm({amenity:'hospital'},-18,31,2)],here,2);assert.equal(list.length,1)});
test('POI parses untrusted titles as data (never HTML in markers)',()=>{const list=poi.parsePois([elm({amenity:'cafe',name:'<script>alert(1)</script>'})],here,2);assert.equal(list[0].name,'<script>alert(1)</script>')});
test('Zimbabwe tile selection includes the current cell', () => {
  const keys = poi.nearbyTileKeys(here, 2);

  const expected =
    Math.floor(here.latitude * 10) + '_' +
    Math.floor(here.longitude * 10);

  assert.ok(keys.includes(expected));
});

test('Dataset search filters distance and duplicate IDs', () => {
  const rows = [
    ['node/1', 'School', 'schools',
      nearby.latitude, nearby.longitude, ''],
    ['node/1', 'School', 'schools',
      nearby.latitude, nearby.longitude, ''],
    ['node/2', 'Distant school', 'schools',
      -20, 30, '']
  ];

  const result = poi.searchRows(rows, here, 2);

  assert.equal(result.length, 1);
  assert.equal(result[0].category, 'schools');
});

test('Versioned Zimbabwe dataset loads and caches tiles', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: true }
  });

  const version = 'v-12345678901234567890';

  const tile =
    Math.floor(nearby.latitude * 10) + '_' +
    Math.floor(nearby.longitude * 10);

  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push(String(url));

    assert.notEqual(options.method, 'POST');
    assert.ok(String(url).startsWith('/poi-zimbabwe/'));

    if (String(url).endsWith('/manifest.json')) {
      return {
        ok: true,
        json: async () => ({
          schema: 1,
          version,
          tileScale: 10,
          count: 1,
          tiles: [tile],
          builtAt: new Date().toISOString()
        })
      };
    }

    assert.equal(
      String(url),
      `/poi-zimbabwe/${version}/${tile}.json`
    );

    return {
      ok: true,
      json: async () => [
        ['node/1', 'School', 'schools',
          nearby.latitude, nearby.longitude, '']
      ]
    };
  };

  const first = await poi.loadPoisResult(here, 2);

  assert.equal(first.items.length, 1);
  assert.equal(first.items[0].category, 'schools');
  assert.equal(first.source, 'live');
  assert.equal(calls.length, 2);

  const second = await poi.loadPoisResult(here, 2);

  assert.equal(second.items.length, 1);
  assert.equal(calls.length, 2);

  const cached = poi.readCachedPois(here, 2);

  assert.ok(cached);
  assert.equal(cached.source, 'cache');
  assert.equal(cached.items.length, 1);
});

test('Previously loaded amenities remain available offline', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: false }
  });

  globalThis.fetch = async () => {
    throw new Error('Network unavailable');
  };

  const result = await poi.loadPoisResult(here, 2, true);

  assert.equal(result.items.length, 1);
  assert.equal(result.source, 'stale');
});

test('Uncached dataset failure is reported clearly', async () => {
  const fresh = load('src/lib/poi.ts', {
    './geo': geo,
    'idb-keyval': {
      get: async () => undefined,
      set: async () => {}
    }
  });

  globalThis.fetch = async () => {
    throw new Error('Network unavailable');
  };

  await assert.rejects(
    fresh.loadPois({latitude:-16.19,longitude:31.11},2),
    /dataset/i
  );
});

test('Locations outside Zimbabwe coverage are rejected', async () => {
  await assert.rejects(
    poi.loadPois({latitude:51.5,longitude:-0.12},2),
    /outside the Zimbabwe dataset/
  );
});