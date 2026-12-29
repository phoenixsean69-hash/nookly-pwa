import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, LocateFixed, MapPin, Maximize2, Search, X } from 'lucide-react';
import { defaultPin, lookupPlace, parsePlaces, reverseUrl, searchUrl, suggestedAddress, validPin, type Pin, type Place } from '../lib/locationPicker';
import '../location-parity.css';

const HYBRID_NATIVE_ZOOM = 16;

type Layers = {
  street: L.TileLayer;
  hybrid: L.LayerGroup;
};

function watchHybridErrors(
  map: L.Map,
  layers: Layers,
  fallback: () => void
) {
  layers.hybrid.eachLayer(layer => {
    layer.on('tileerror', () => {
      if (map.hasLayer(layers.hybrid)) fallback();
    });
  });
}
function createLayers(): Layers {
  return {
    street: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }),
    hybrid: L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: HYBRID_NATIVE_ZOOM, attribution: '&copy; Esri' }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: HYBRID_NATIVE_ZOOM, attribution: '&copy; Esri' })
    ])
  };
}
function applyLayer(map: L.Map, layers: Layers, hybrid: boolean) {
  map.removeLayer(hybrid ? layers.street : layers.hybrid);
  const layer = hybrid ? layers.hybrid : layers.street;
  if (!map.hasLayer(layer)) layer.addTo(map);
}
const markerIcon = () => L.divIcon({ className: 'nlp-preview-marker', html: '<span></span>', iconSize: [20,20], iconAnchor: [10,10] });

function MapPreview({ pin, hybrid, onOpen }: { pin: Pin | null; hybrid: boolean; onOpen: () => void }) {
  const element = useRef<HTMLDivElement>(null);
  const lat = pin?.lat, lng = pin?.lng;
  useEffect(() => {
    const host = element.current;
    if (!host) return;
    let map: L.Map | null = null;
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      if (!map) {
        const point = validPin(lat,lng);
        map = L.map(host, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, maxZoom: 19 }).setView(point ? [point.lat,point.lng] : [defaultPin.lat,defaultPin.lng], point ? 16 : 6);
        const layers = createLayers();
        const currentMap = map;

        watchHybridErrors(currentMap,layers,()=>{
          applyLayer(currentMap,layers,false);
        });

        applyLayer(currentMap,layers,hybrid);
        if (point) L.marker([point.lat,point.lng], { icon: markerIcon(), interactive: false, keyboard: false }).addTo(map);
      } else map.invalidateSize({ pan: false });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    return () => { observer.disconnect(); map?.remove(); };
  }, [lat,lng,hybrid]);
  return <div className="nlp-preview">
    <div ref={element} className="nlp-preview-map" aria-label="Property map preview" />
    <button type="button" className="nlp-preview-open" onClick={onOpen} aria-label={pin ? 'Change property location on full screen map' : 'Choose property location on full screen map'}>
      <span className="nlp-preview-action"><Maximize2 size={17}/> {pin ? 'Change location' : 'Choose location'}</span>
    </button>
  </div>;
}

function LocationPicker({ initial, initialHybrid, onClose, onConfirm }: { initial: Pin | null; initialHybrid: boolean; onClose: () => void; onConfirm: (pin: Pin, address: string, hybrid: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<Layers | null>(null);
  const alive = useRef(false);
  const interacted = useRef(Boolean(initial));
  const request = useRef<AbortController | null>(null);
  const [candidate,setCandidate] = useState<Pin | null>(initial);
  const [zoomLevel,setZoomLevel] = useState(initial ? (initialHybrid ? HYBRID_NATIVE_ZOOM : 17) : 6);
  const [hybrid,setHybrid] = useState(initialHybrid);
  const [query,setQuery] = useState('');
  const [results,setResults] = useState<Place[]>([]);
  const [busy,setBusy] = useState<'search'|'gps'|'confirm'|null>(null);
  const [notice,setNotice] = useState('');
  useEffect(() => {
    const d = dialog.current, el = host.current;
    if (!d || !el) return;
    alive.current = true;
    interacted.current = Boolean(initial);
    d.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const start = initial || defaultPin;
    const m = L.map(el, { zoomControl: false, maxZoom: 19, scrollWheelZoom: true }).setView([start.lat,start.lng],initial ? (initialHybrid ? HYBRID_NATIVE_ZOOM : 17) : 6);
    map.current = m;
    layers.current = createLayers();
    const activeLayers = layers.current;

    const useStreet = (message:string) => {
      if (!alive.current) return;

      applyLayer(m,activeLayers,false);
      setHybrid(false);
      setNotice(message);
    };

    watchHybridErrors(m,activeLayers,()=>{
      useStreet('Satellite imagery is unavailable here. Showing the street map.');
    });

    applyLayer(m,activeLayers,initialHybrid);

    m.on('zoomend',()=>{
      if (
        m.getZoom()>HYBRID_NATIVE_ZOOM &&
        m.hasLayer(activeLayers.hybrid)
      ) {
        useStreet('Street view provides closer location selection.');
      }
    });
    L.control.zoom({position:'bottomright'}).addTo(m);
    m.on('dragstart zoomstart', () => { interacted.current = true; });
    m.on('moveend', () => {
      setZoomLevel(m.getZoom());
      if (!interacted.current) return;
      const c = m.getCenter();
      setCandidate(validPin(c.lat,c.lng));
    });
    m.on('click', (event: L.LeafletMouseEvent) => {
      interacted.current = true;
      m.setView(event.latlng,m.getZoom(),{animate:false});
      setCandidate(validPin(event.latlng.lat,event.latlng.lng));
    });
    const observer = new ResizeObserver(() => m.invalidateSize({pan:false}));
    observer.observe(el);
    m.invalidateSize({pan:false});
    return () => {
      alive.current = false;
      request.current?.abort();
      observer.disconnect();
      m.remove(); map.current = null; layers.current = null;
      if (d.open) d.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [initial?.lat,initial?.lng,initialHybrid]);
  const moveTo = (p: Pin, zoom = 17) => {
    interacted.current = true;
    map.current?.setView([p.lat,p.lng],zoom,{animate:false});
    setCandidate(p);
  };
  const switchLayer = (next: boolean) => {
    const m=map.current;
    const currentLayers=layers.current;

    if (!m || !currentLayers) return;

    if (next && m.getZoom()>HYBRID_NATIVE_ZOOM) {
      m.setZoom(HYBRID_NATIVE_ZOOM,{animate:false});
    }

    applyLayer(m,currentLayers,next);
    setHybrid(next);
    setNotice(next
      ? 'Satellite view. Zoom in further for the street map.'
      : '');

  };
  const runLookup = async (url: string) => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const timer = window.setTimeout(() => controller.abort(),8000);
    try { return await lookupPlace(url,controller.signal); }
    finally { window.clearTimeout(timer); }
  };
  const search = async () => {
    if (!query.trim() || busy) return;
    setBusy('search'); setNotice(''); setResults([]);
    try {
      const places = parsePlaces(await runLookup(searchUrl(query)));
      if (!alive.current) return;
      setResults(places);
      if (!places.length) setNotice('No places found. Try a nearby town, suburb or street.');
    } catch { if (alive.current) setNotice('Search is unavailable. Try again or move the map manually.'); }
    finally { if (alive.current) setBusy(null); }
  };
  const locate = () => {
    if (busy) return;
    if (!navigator.geolocation) { setNotice('Location access is unavailable. Search or move the map.'); return; }
    setBusy('gps'); setNotice(''); setResults([]);
    navigator.geolocation.getCurrentPosition(position => {
      if (!alive.current) return;
      const p = validPin(position.coords.latitude,position.coords.longitude);
      if (p) { moveTo(p); setNotice('Check the exact property location before confirming.'); }
      else setNotice('Could not determine your location.');
      setBusy(null);
    }, error => {
      if (!alive.current) return;
      setBusy(null); setNotice(error.code === 1 ? 'Location permission denied. Search or move the map instead.' : 'Could not find your location. Try again or search.');
    }, {enableHighAccuracy:true,timeout:12000,maximumAge:0});
  };
  const confirm = async () => {
    if (!candidate || busy || !map.current || map.current.getZoom() < 15) return;
    map.current.stop();
    const c = map.current.getCenter();
    const pin = validPin(c.lat,c.lng);
    if (!pin) return;
    setBusy('confirm'); setResults([]); setNotice('');
    // Capture the exact point before reverse lookup; do not silently save an approximate search result.
    map.current.dragging.disable(); map.current.touchZoom.disable();
    map.current.scrollWheelZoom.disable(); map.current.doubleClickZoom.disable(); map.current.boxZoom.disable(); map.current.keyboard.disable();
    let suggestion = '';
    try { suggestion = suggestedAddress(await runLookup(reverseUrl(pin))); } catch { /* Manual address remains available. */ }
    if (alive.current) onConfirm(pin,suggestion,hybrid);
  };
  return <dialog ref={dialog} className="nlp-fullscreen" aria-labelledby="nlp-picker-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header className="nlp-picker-header">
      <div className="nlp-picker-title"><h2 id="nlp-picker-title">Choose property location</h2><button type="button" className="btn outline-btn nlp-icon-btn" aria-label="Close map" onClick={onClose} autoFocus><X size={20}/></button></div>
      <div className="nlp-search-row"><input aria-label="Search for a place in Zimbabwe" placeholder="Search town, suburb or street" value={query} disabled={!!busy} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();void search();}}}/><button type="button" className="btn nlp-icon-btn" aria-label="Search places" disabled={!!busy||!query.trim()} onClick={()=>void search()}><Search size={20}/></button></div>
      <div className="nlp-picker-tools"><button type="button" className="btn outline-btn" disabled={!!busy} onClick={locate}><LocateFixed size={17}/>{busy==='gps'?'Locating...':'My location'}</button><div className="nlp-layer-toggle" role="group" aria-label="Map type"><button type="button" aria-pressed={!hybrid} disabled={busy==='confirm'} onClick={()=>switchLayer(false)}>Street</button><button type="button" aria-pressed={hybrid} disabled={busy==='confirm'} onClick={()=>switchLayer(true)}>Hybrid</button></div></div>
      {busy==='search'&&<p className="nlp-status" role="status">Searching...</p>}
      {results.length>0&&<div className="nlp-results" aria-label="Search results">{results.map((p,i)=><button type="button" key={p.label+i} onClick={()=>{moveTo(p,16);setResults([]);setNotice('Search locations are approximate. Move the pin to the property.');}}><MapPin size={17}/><span>{p.label}</span></button>)}</div>}
      {notice&&<p className="nlp-status" role="status">{notice}</p>}
    </header>
    <div className="nlp-map-area"><div ref={host} className="nlp-picker-map" aria-label="Interactive property location map"/><div className="nlp-centre-pin" aria-hidden="true"><MapPin size={42} strokeWidth={2.2}/></div>{busy==='confirm'&&<div className="nlp-map-lock"/>}</div>
    <footer className="nlp-picker-footer"><p>{zoomLevel<15?'Zoom in to the property or search for a nearby place.':'Move the map or tap a place to position the pin.'}</p><button type="button" className="btn" disabled={!candidate||!!busy||zoomLevel<15} onClick={()=>void confirm()}><Check size={19}/>{busy==='confirm'?'Confirming location...':'Confirm location'}</button></footer>
  </dialog>;
}

export default function PropertyLocationEditor({latitude,longitude,address,onAddress,onChange}:{latitude:number|null;longitude:number|null;address:string;onAddress:(v:string)=>void;onChange:(lat:number|null,lng:number|null)=>void}) {
  const pin = validPin(latitude,longitude);
  const [open,setOpen] = useState(false);
  const [hybrid,setHybrid] = useState(false);
  const [suggestion,setSuggestion] = useState('');
  const confirmed = (p: Pin, proposed: string, nextHybrid: boolean) => {
    onChange(p.lat,p.lng); setHybrid(nextHybrid); setOpen(false);
    if (proposed && !address.trim()) { onAddress(proposed); setSuggestion(''); }
    else setSuggestion(proposed && proposed !== address ? proposed : '');
  };
  return <section className="nw-wide nlp-location nlp-location-v2">
    <MapPreview pin={pin} hybrid={hybrid} onOpen={()=>setOpen(true)}/>
    <div className="nlp-confirm-state" role="status">{pin ? <><Check size={16}/> Location confirmed</> : <><MapPin size={16}/> Tap the map to choose the exact location.</>}</div>
    <label className="nlp-address-field">Property address<textarea rows={2} value={address} onChange={e=>onAddress(e.target.value)} placeholder="House number, street, suburb and town"/></label>
    {suggestion&&<div className="nlp-address-suggestion"><p>Suggested address: {suggestion}</p><button type="button" className="btn outline-btn" onClick={()=>{onAddress(suggestion);setSuggestion('');}}>Use suggested address</button></div>}
    <p className="nlp-status">Check the address before continuing. You can edit it without changing the map pin.</p>
    {open&&<LocationPicker initial={pin} initialHybrid={hybrid} onClose={()=>setOpen(false)} onConfirm={confirmed}/>}
  </section>;
}
