"""Build an ODbL-licensed, versioned Zimbabwe POI dataset for Nookly."""
import argparse, collections, datetime, hashlib, json, math, os, pathlib, shutil, tempfile, urllib.request

URL = 'https://download.geofabrik.de/africa/zimbabwe-latest.osm.pbf'
LICENSE = 'https://www.openstreetmap.org/copyright'
SCALE = 10
LABELS = {'schools':'School','universities':'University / college','hospitals':'Health service','shopping':'Shop','busTerminals':'Public transport','policeStations':'Police','restaurants':'Food outlet','parks':'Park','fuelStations':'Fuel station'}

def category(t):
    a,s,l=t.get('amenity',''),t.get('shop',''),t.get('leisure','')
    if a in ('school','kindergarten'): return 'schools'
    if a in ('university','college'): return 'universities'
    if a in ('hospital','clinic','doctors','pharmacy','dentist') or t.get('healthcare') in ('hospital','clinic','doctor','doctors','pharmacy','dentist'): return 'hospitals'
    if a=='fuel': return 'fuelStations'
    if a in ('restaurant','cafe','fast_food','food_court'): return 'restaurants'
    if a=='police': return 'policeStations'
    if a in ('bus_station','taxi') or t.get('highway')=='bus_stop' or t.get('public_transport') in ('platform','stop_position','station') or t.get('railway') in ('station','halt'): return 'busTerminals'
    if l in ('park','garden','playground') and t.get('access') not in ('private','no'): return 'parks'
    if s and s not in ('no','vacant','closed','disused','abandoned') or a in ('marketplace','supermarket'): return 'shopping'
    return None

def record(kind, ident, tags, lat, lon):
    cat=category(tags)
    if not cat or not (-90<=lat<=90 and -180<=lon<=180): return None
    if tags.get('disused')=='yes' or tags.get('abandoned')=='yes': return None
    name=(tags.get('name') or tags.get('name:en') or tags.get('brand') or LABELS[cat]+' (unnamed)')[:130]
    address=' '.join(tags.get(k,'') for k in ('addr:housenumber','addr:street','addr:suburb','addr:city')).strip()[:180]
    return [f'{kind}/{ident}',name,cat,round(lat,6),round(lon,6),address]

def tile(lat,lon): return f'{math.floor(lat*SCALE)}_{math.floor(lon*SCALE)}'
def dump(p,obj): p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf-8')

def download(p):
    p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix('.part'); print('Downloading Zimbabwe OSM extract:', URL,flush=True)
    try:
        req=urllib.request.Request(URL,headers={'User-Agent':'Nookly-POI-DatasetBuilder/1.0'})
        with urllib.request.urlopen(req,timeout=90) as response, tmp.open('wb') as out:
            shutil.copyfileobj(response,out,1024*1024)
            modified=response.headers.get('Last-Modified')
        if tmp.stat().st_size < 1024*1024: raise RuntimeError('Unexpectedly small source extract')
        os.replace(tmp,p); return modified
    finally: tmp.unlink(missing_ok=True)

def extract(p):
    import osmium
    class Reader(osmium.SimpleHandler):
        def __init__(self): super().__init__(); self.rows={}
        def add(self,kind,ident,tags,lat,lon):
            row=record(kind,ident,tags,lat,lon)
            if row: self.rows[row[0]]=row
        def node(self,n):
            if category(n.tags) and n.location.valid(): self.add('node',n.id,n.tags,n.location.lat,n.location.lon)
        def way(self,w):
            if not category(w.tags): return
            coords=[(n.lat,n.lon) for n in w.nodes if n.location.valid()]
            if coords: self.add('way',w.id,w.tags,(min(x[0] for x in coords)+max(x[0] for x in coords))/2,(min(x[1] for x in coords)+max(x[1] for x in coords))/2)
        def area(self,a):
            if not category(a.tags): return
            coords=[(n.lat,n.lon) for ring in a.outer_rings() for n in ring if n.location.valid()]
            if coords: self.add('way' if a.from_way() else 'relation',a.orig_id(),a.tags,(min(x[0] for x in coords)+max(x[0] for x in coords))/2,(min(x[1] for x in coords)+max(x[1] for x in coords))/2)
    h=Reader(); print('Extracting tagged nodes, ways and polygon relations...',flush=True)
    h.apply_file(str(p),locations=True,idx='flex_mem'); return list(h.rows.values())

def publish(rows,out,source_hash,modified):
    if not rows: raise RuntimeError('No POIs extracted; refusing to replace dataset')
    out.mkdir(parents=True,exist_ok=True)
    groups=collections.defaultdict(list); counts=collections.Counter()
    for row in sorted(rows,key=lambda r:r[0]): groups[tile(row[3],row[4])].append(row); counts[row[2]]+=1
    version='v-'+hashlib.sha256(json.dumps(rows,ensure_ascii=False,sort_keys=True).encode()).hexdigest()[:20]
    built_at=datetime.datetime.now(datetime.timezone.utc).isoformat()
    manifest={'schema':1,'version':version,'tileScale':SCALE,'count':len(rows),'tiles':sorted(groups),'categories':dict(counts),'builtAt':built_at,'sourceModified':modified,'sourceSha256':source_hash,'source':URL,'attribution':'© OpenStreetMap contributors','license':'ODbL-1.0','licenseUrl':LICENSE}
    temp=pathlib.Path(tempfile.mkdtemp(prefix='.poi-build-',dir=out))
    try:
        for key,items in groups.items(): dump(temp/(key+'.json'),items)
        final=out/version
        if not final.exists(): os.replace(temp,final)
        else:
            for key in groups:
                if not (final/(key+'.json')).is_file(): raise RuntimeError('Existing dataset version incomplete: '+key)
        dump(out/'manifest.next',manifest); os.replace(out/'manifest.next',out/'manifest.json')
        (out/'LICENSE.txt').write_text('© OpenStreetMap contributors\nData under ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/\nhttps://www.openstreetmap.org/copyright\nSource: '+URL+'\nThe JSON tiles and manifest are the downloadable derived database.\n',encoding='utf-8')
    finally:
        if temp.exists(): shutil.rmtree(temp)
    print(json.dumps({'version':version,'pois':len(rows),'tiles':len(groups),'categories':dict(counts)},indent=2)); print('Dataset ready:',out)

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--pbf',type=pathlib.Path); parser.add_argument('--self-test',action='store_true'); args=parser.parse_args()
    if args.self_test:
        assert category({'amenity':'school'})=='schools'; assert category({'healthcare':'clinic'})=='hospitals'; assert category({'shop':'vacant'}) is None
        assert tile(-17.01,31.09)=='-171_310'; assert record('node',1,{'amenity':'fuel'},-17,31)[2]=='fuelStations'
        with tempfile.TemporaryDirectory() as d:
            out=pathlib.Path(d); publish([record('node',1,{'amenity':'school','name':'Synthetic test'},-17,31)],out,'fixture',None)
            m=json.loads((out/'manifest.json').read_text()); assert m['count']==1 and (out/m['version']/'-170_310.json').exists()
        print('Builder self-test passed (synthetic records only).'); return
    root=pathlib.Path(__file__).resolve().parents[1]; p=args.pbf or root.parent/'nookly-osm-source'/'zimbabwe-latest.osm.pbf'
    modified=download(p) if args.pbf is None else None
    with p.open('rb') as f: sha=hashlib.file_digest(f,'sha256').hexdigest()
    rows=extract(p)
    if not args.pbf and len(rows)<1000: raise RuntimeError('Unexpectedly few POIs; refusing to publish an incomplete country extract')
    publish(rows,root/'public'/'poi-zimbabwe',sha,modified)
if __name__=='__main__': main()
