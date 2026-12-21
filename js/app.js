/* Etappe – Roadtrip-Planer
   Karte: MapLibre + OpenFreeMap (OpenStreetMap) · Suche: Photon · Routen: OSRM · In der Nähe: Overpass
   Abgleich: privater GitHub-Gist */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const ico = n => `<svg class="i"><use href="#i-${n}"/></svg>`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------- Kategorien für „In der Nähe“ (OpenStreetMap über Overpass) ---------- */
const NEAR = {
  sight:  {l:'Sehenswürdigkeiten', c:'#B3470A', k:'S', r:15000, q:'nwr["tourism"~"^(attraction|museum)$"]["name"];nwr["historic"~"^(castle|monument|ruins|monastery)$"]["name"];'},
  view:   {l:'Aussichtspunkte',    c:'#6D3FD1', k:'A', r:15000, q:'nwr["tourism"="viewpoint"];'},
  nature: {l:'Natur & Parks',      c:'#1E7B3A', k:'N', r:30000, q:'nwr["boundary"="national_park"]["name"];nwr["leisure"="nature_reserve"]["name"];nwr["natural"="waterfall"]["name"];'},
  hike:   {l:'Gipfel & Hütten',    c:'#0B6E84', k:'W', r:20000, q:'node["natural"="peak"]["name"];nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];'},
  camp:   {l:'Campingplätze',      c:'#2F6B2F', k:'C', r:20000, q:'nwr["tourism"="camp_site"];'},
  rv:     {l:'Wohnmobil-Stellplätze', c:'#4B5D9E', k:'M', r:20000, q:'nwr["tourism"="caravan_site"];'},
  fuel:   {l:'Tankstellen',        c:'#555B66', k:'T', r:8000,  q:'nwr["amenity"="fuel"];'},
  ev:     {l:'Ladesäulen',         c:'#0A7D5A', k:'L', r:8000,  q:'nwr["amenity"="charging_station"];'},
  food:   {l:'Restaurants & Cafés', c:'#A3366B', k:'R', r:5000, q:'nwr["amenity"~"^(restaurant|cafe)$"]["name"];'},
  rest:   {l:'Rastplätze',         c:'#7A6A2F', k:'P', r:15000, q:'nwr["highway"~"^(rest_area|services)$"];'},
  shop:   {l:'Supermärkte',        c:'#8A4B2A', k:'E', r:6000,  q:'nwr["shop"="supermarket"];'}
};
/* Alte Kategorien der eingebauten Highlights weiter anzeigen */
const COL = Object.assign({}, CATS, NEAR);
const catDot = c => { const k = COL[c]; return k ? `<span class="dot" style="background:${k.c}" aria-hidden="true">${k.k}</span>` : `<span class="dot" style="background:var(--fill);color:var(--label2)" aria-hidden="true"><svg class="i" style="width:14px;height:14px"><use href="#i-loc"/></svg></span>`; };
const ALL = [...PLACES, ...POIS];
const byName = n => ALL.find(p => p.name === n);
const mk = (p, extra = {}) => ({id:uid(), name:p.name, lat:+p.lat, lng:+p.lng, kind:'stop', nights:0, note:'', hl:[], leg:{}, ...extra});
const pick = n => { const p = byName(n); return {name:p.name, lat:p.lat, lng:p.lng, cat:p.cat || ''}; };

/* ---------- Zustand ---------- */
const KEY = 'etappe-v1';
let S = lsGet(KEY, null);
if (!S || !Array.isArray(S.trips) || !S.trips.length) S = seed();
function seed() {
  const st = ['Würzburg','Rothenburg ob der Tauber','Dinkelsbühl','Nördlingen','Augsburg','Landsberg am Lech','Füssen'].map(n => mk(byName(n)));
  Object.assign(st[0], {date:'2027-05-14', nights:1, section:'Franken', note:'Residenz am Vormittag, abends Weinprobe am Main.', hl:[pick('Residenz Würzburg')]});
  Object.assign(st[1], {nights:1, note:'Nachtwächter-Führung um 20 Uhr.'});
  Object.assign(st[3], {nights:1, section:'Schwaben', note:'Einmal über die komplette Stadtmauer laufen.'});
  Object.assign(st[4], {nights:1});
  Object.assign(st[5], {section:'Allgäu'});
  Object.assign(st[6], {nights:2, time:'15:00', note:'Tickets für Neuschwanstein vorab online buchen.', hl:[pick('Schloss Neuschwanstein'), pick('Lechfall')]});
  const t = {id:uid(), name:'Romantische Straße im Mai', sample:true, stops:st};
  return {rev:0, cur:t.id, trips:[t], lists:['Favoriten','Für später'], places:[{id:uid(), ...pick('Eibsee'), list:'Favoriten'}, {id:uid(), ...pick('Königssee'), list:'Favoriten'}]};
}
function valid(st) { return st && Array.isArray(st.trips) && st.trips.length && st.trips.every(t => t && Array.isArray(t.stops)); }
function normalize() { if (!Array.isArray(S.places)) S.places = []; if (!Array.isArray(S.lists) || !S.lists.length) S.lists = ['Favoriten']; }
normalize();
const ui = {tab:'route', sel:null, detail:false, near:null, legOpen:null, q:'', pop:null, drag:null, res:[]};
const trip = () => S.trips.find(t => t.id === S.cur) || S.trips[0];
function save() { S.rev = Date.now(); lsSet(KEY, S); Sync.schedule(); }
const hist = [];
function mut(msg, fn) { hist.push(JSON.stringify(S)); if (hist.length > 40) hist.shift(); fn(); save(); const b = $('#body'), y = b ? b.scrollTop : 0, sameView = ui._v === ui.tab + ui.detail + ui.sel; render(); if (b && sameView) b.scrollTop = y; if (msg) toast(msg, true); }
function undo() { if (!hist.length) return; S = JSON.parse(hist.pop()); normalize(); if (!trip().stops.some(s => s.id === ui.sel)) { ui.sel = null; ui.detail = false; } save(); render(); toast('Rückgängig gemacht'); }
let tt; function toast(m, u) { const el = $('#toast'); el.innerHTML = `<span>${esc(m)}</span>${u ? '<button id="undoB">Widerrufen</button>' : ''}`; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => el.hidden = true, 5000); }
$('#toast').addEventListener('click', e => { if (e.target.id === 'undoB') { undo(); $('#toast').hidden = true; } });

/* ---------- Rechnen ---------- */
const hav = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dg = (b.lng - a.lng) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dg / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const fKm = k => Math.round(k).toLocaleString('de-DE') + '\u00a0km';
const fH = h => { const m = Math.round(h * 60); return m < 60 ? m + '\u00a0min' : `${m / 60 | 0}\u00a0h${m % 60 ? '\u00a0' + String(m % 60).padStart(2, '0') + '\u00a0min' : ''}`; };
const pd = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fD = d => d.toLocaleDateString('de-DE', {weekday:'short', day:'numeric', month:'short'});
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
const fDL = d => d.toLocaleDateString('de-DE', {weekday:'short', day:'numeric', month:'short', year:'numeric'});
/* Anreise = eigenes Datum oder Abreise des vorherigen Stopps; Abreise = Anreise + Nächte */
function dates(t) { let cur = null; const out = {}; for (const s of t.stops) { if (s.kind === 'via') continue; let auto = true; if (s.date) { cur = pd(s.date); auto = false; } if (cur) { const arr = new Date(cur), dep = addD(arr, +s.nights || 0); out[s.id] = {arr, dep, auto}; cur = dep; } } return out; }
const nN = n => `${n} ${n == 1 ? 'Nacht' : 'Nächte'}`;
const fRange = (d, n) => +n ? `${fD(d.arr)} → ${fD(d.dep)}` : fD(d.arr);
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase();

/* ---------- Routen über OSRM (mit Schätzung als Rückfall) ---------- */
const RKEY = 'etappe-routes';
const Routes = (() => {
  const mem = new Map(Object.entries(lsGet(RKEY, {})));
  const failed = new Set(); const queue = []; let running = false, renderT = 0;
  const ex = o => [o.avoidHw && 'motorway', o.avoidToll && 'toll', o.avoidFerry && 'ferry'].filter(Boolean).join(',');
  const keyOf = (a, b, o) => `${(+a.lng).toFixed(5)},${(+a.lat).toFixed(5)};${(+b.lng).toFixed(5)},${(+b.lat).toFixed(5)}|${ex(o)}`;
  function persist() { const o = {}; let n = 0; for (const [k, v] of [...mem].reverse()) { if (n++ > 250) break; o[k] = v; } lsSet(RKEY, o); }
  function thin(c) { const step = Math.max(1, Math.ceil(c.length / 600)); const out = c.filter((_, i) => i % step === 0); if (out[out.length - 1] !== c[c.length - 1]) out.push(c[c.length - 1]); return out.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]); }
  async function fetchLeg(k, a, b, o) {
    const e = ex(o);
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson${e ? '&exclude=' + e : ''}`;
    let r = await fetch(url).catch(() => null);
    let j = r && r.ok ? await r.json().catch(() => null) : null;
    let note = '';
    if ((!j || j.code !== 'Ok') && e) { // Ausschluss nicht unterstützt → ohne versuchen
      r = await fetch(url.replace(/&exclude=[^&]*/, '')).catch(() => null);
      j = r && r.ok ? await r.json().catch(() => null) : null; note = 'ohne Ausschluss';
    }
    if (!j || j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('route');
    const rt = j.routes[0];
    mem.set(k, {km: rt.distance / 1000, h: rt.duration / 3600, g: thin(rt.geometry.coordinates), note});
  }
  async function run() {
    if (running) return; running = true;
    while (queue.length) {
      const job = queue.shift();
      if (mem.has(job.k) || failed.has(job.k)) continue;
      try { await fetchLeg(job.k, job.a, job.b, job.o); persist(); } catch (e) { failed.add(job.k); }
      clearTimeout(renderT); renderT = setTimeout(() => { renderHead(); if (ui.tab === 'route' && !ui.detail || ui.tab === 'journal') renderBody(true); Map_.draw(); }, 150);
      await sleep(350);
    }
    running = false;
  }
  return {
    leg(a, b) {
      const o = b.leg || {}; const k = keyOf(a, b, o); const c = mem.get(k);
      if (c) return {km:c.km, h:c.h, g:c.g, real:true, note:c.note};
      const d = hav(a, b) * 1.28 * (o.avoidToll ? 1.06 : 1) * (o.avoidHw ? 1.08 : 1);
      if (!failed.has(k) && !queue.some(j => j.k === k)) { queue.push({k, a:{lat:a.lat, lng:a.lng}, b:{lat:b.lat, lng:b.lng}, o:{...o}}); setTimeout(run, 0); }
      return {km:d, h:d / (o.avoidHw ? 58 : 78), real:false};
    }
  };
})();
const legOf = (a, b) => Routes.leg(a, b);
function totals(t) { let km = 0, h = 0, est = false; for (let i = 1; i < t.stops.length; i++) { const l = legOf(t.stops[i - 1], t.stops[i]); km += l.km; h += l.h; if (!l.real) est = true; } return {km, h, est, n:t.stops.filter(s => s.kind !== 'via').length, nights:t.stops.reduce((a, s) => a + (+s.nights || 0), 0)}; }
const approx = est => est ? '≈\u00a0' : '';

/* ---------- Abgleich über privaten GitHub-Gist ---------- */
const FILE = 'etappe-daten.json';
const Sync = (() => {
  const cfg = lsGet('etappe-sync', {});  // {token, gistId, login, last}
  let st = 'local', busy = false, again = false, t = 0, lastPull = 0;
  const SYNC = {wait:['#8E8E93','Wird abgeglichen …'], ok:['#34C759','Auf allen deinen Geräten gespeichert'], local:['#FF9F0A','Nur auf diesem Gerät gespeichert'], off:['#FF9F0A','Abgleich gerade nicht erreichbar – Änderungen bleiben auf diesem Gerät'], auth:['#FF3B30','GitHub-Schlüssel ungültig – unter „Mehr“ neu verbinden']};
  function set(s) { st = s; const [c, txt] = SYNC[s]; const el = $('#sync'); if (el) el.innerHTML = `<i style="background:${c}"></i>${txt}`; if (ui.tab === 'more') renderBody(true); }
  const saveCfg = () => lsSet('etappe-sync', cfg);
  async function gh(path, opt = {}) {
    const r = await fetch('https://api.github.com' + path, {cache:'no-store', ...opt, headers:{'Accept':'application/vnd.github+json', 'Authorization':'Bearer ' + cfg.token, 'X-GitHub-Api-Version':'2022-11-28', ...(opt.body ? {'Content-Type':'application/json'} : {})}});
    if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }
  const payload = () => JSON.stringify({app:'etappe', v:1, rev:S.rev || 0, state:S});
  async function findGist() { for (let p = 1; p <= 5; p++) { const l = await gh(`/gists?per_page=100&page=${p}`); const g = l.find(x => x.files && x.files[FILE]); if (g) return g.id; if (l.length < 100) break; } return null; }
  async function createGist() { const g = await gh('/gists', {method:'POST', body:JSON.stringify({description:'Etappe – Roadtrip-Planer (Daten, privat)', public:false, files:{[FILE]:{content:payload()}}})}); cfg.gistId = g.id; cfg.last = Date.now(); saveCfg(); }
  async function pull() { const g = await gh('/gists/' + cfg.gistId); const f = g.files && g.files[FILE]; if (!f) return null; let txt = f.content; if (f.truncated) txt = await (await fetch(f.raw_url, {cache:'no-store'})).text(); return JSON.parse(txt); }
  function fail(e) { if (e && e.status === 401) set('auth'); else set('off'); }
  async function push() {
    if (!cfg.token || !cfg.gistId) return; if (busy) { again = true; return; } busy = true;
    try { await gh('/gists/' + cfg.gistId, {method:'PATCH', body:JSON.stringify({files:{[FILE]:{content:payload()}}})}); cfg.last = Date.now(); saveCfg(); set('ok'); }
    catch (e) { if (e.status === 404) { try { cfg.gistId = null; await createGist(); set('ok'); } catch (e2) { fail(e2); } } else fail(e); }
    busy = false; if (again) { again = false; push(); }
  }
  function adopt(st2) { S = JSON.parse(JSON.stringify(st2)); normalize(); lsSet(KEY, S); if (!trip().stops.some(x => x.id === ui.sel)) { ui.sel = null; ui.detail = false; } const a = document.activeElement; if (a && a.closest && a.closest('#body') && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) a.addEventListener('blur', () => render(), {once:true}); else render(); Map_.fit(); }
  async function now() {
    if (!cfg.token || !cfg.gistId) return; lastPull = Date.now(); if (st !== 'ok') set('wait');
    try { const d = await pull(); if (!d) { await push(); return; } const r = +d.rev || 0;
      if (r > (+S.rev || 0) && valid(d.state)) adopt(d.state); else if (r < (+S.rev || 0)) await push();
      cfg.last = Date.now(); saveCfg(); set('ok'); }
    catch (e) { if (e.status === 404) { cfg.gistId = null; saveCfg(); try { cfg.gistId = await findGist(); if (!cfg.gistId) await createGist(); saveCfg(); set('ok'); } catch (e2) { fail(e2); } } else fail(e); }
  }
  async function connect(token) {
    cfg.token = token.trim(); set('wait');
    try { const u = await gh('/user'); cfg.login = u.login; cfg.gistId = await findGist(); saveCfg(); if (cfg.gistId) await now(); else { await createGist(); set('ok'); } return true; }
    catch (e) { const s = e.status; cfg.token = null; cfg.gistId = null; saveCfg(); set('local'); throw new Error(s === 401 ? 'Der Schlüssel wurde von GitHub abgelehnt.' : s === 403 || s === 404 ? 'Dem Schlüssel fehlt die Berechtigung „gist“.' : 'GitHub ist gerade nicht erreichbar.'); }
  }
  function disconnect() { delete cfg.token; delete cfg.gistId; delete cfg.login; delete cfg.last; saveCfg(); set('local'); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastPull > 15000) now(); });
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastPull > 60000) now(); }, 20000);
  return {
    init() { if (cfg.token && cfg.gistId) now(); else if (cfg.token) connect(cfg.token).catch(() => {}); else set('local'); },
    schedule() { if (!cfg.token || !cfg.gistId) return; clearTimeout(t); t = setTimeout(push, 1500); },
    connect, disconnect, now, get state() { return st; }, get cfg() { return cfg; }
  };
})();

/* ---------- Online-Dienste: Suche (Photon), Ortsname (Photon reverse), In der Nähe (Overpass) ---------- */
const cityOf = p => [p.city || p.town || p.village || p.county, p.state, p.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
const labelOf = p => p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.city || 'Ort';
let searchCtl = null;
async function photon(q) {
  if (searchCtl) searchCtl.abort(); searchCtl = new AbortController();
  const c = Map_.center();
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=de&limit=8${c ? `&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&location_bias_scale=0.3` : ''}`;
  const r = await fetch(url, {signal:searchCtl.signal}); if (!r.ok) throw new Error('photon');
  const j = await r.json();
  return (j.features || []).map(f => ({name:String(labelOf(f.properties)).slice(0, 80), lat:f.geometry.coordinates[1], lng:f.geometry.coordinates[0], sub:cityOf(f.properties)}));
}
async function reverseName(p) {
  try { const r = await fetch(`https://photon.komoot.io/reverse?lat=${p.lat}&lon=${p.lng}&lang=de&limit=1`); const j = await r.json(); const f = j.features && j.features[0]; if (!f) return null;
    const pr = f.properties; return {name:String(pr.name || pr.city || pr.town || pr.village || pr.county || 'Ort').slice(0, 80), sub:cityOf(pr)}; } catch (e) { return null; }
}
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const nearCache = new Map();
async function overpass(cat, c) {
  const def = NEAR[cat], key = `${cat}|${c.lat.toFixed(3)},${c.lng.toFixed(3)}`;
  if (nearCache.has(key)) return nearCache.get(key);
  const body = '[out:json][timeout:25];(' + def.q.split(';').filter(Boolean).map(x => `${x}(around:${def.r},${c.lat},${c.lng});`).join('') + ');out center tags 120;';
  let j = null;
  for (const ep of OVERPASS) { try { const r = await fetch(ep, {method:'POST', body:'data=' + encodeURIComponent(body), headers:{'Content-Type':'application/x-www-form-urlencoded'}}); if (r.ok) { j = await r.json(); break; } } catch (e) {} }
  if (!j) throw new Error('overpass');
  const seen = new Set();
  const out = (j.elements || []).map(e => { const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon, t = e.tags || {}; if (lat == null) return null;
    const name = t.name || t.brand || t.operator || def.l.replace(/s$|n$/, '');
    const extra = [t.opening_hours && 'Öffnungszeiten: ' + t.opening_hours, t.ele && t.ele + ' m', t.fee === 'no' && 'kostenlos', t['capacity:caravans'] && t['capacity:caravans'] + ' Stellplätze', t.socket && 'Ladepunkt'].filter(Boolean)[0] || '';
    return {name:String(name).slice(0, 80), lat, lng, cat, d:hav(c, {lat, lng}), extra:String(extra).slice(0, 80), web:/^https:\/\//.test(t.website || '') ? t.website : ''}; })
    .filter(Boolean).filter(p => { const k = p.name + p.lat.toFixed(3) + p.lng.toFixed(3); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.d - b.d).slice(0, 40);
  nearCache.set(key, out); return out;
}
async function runNear(cat) {
  if (ui.near && ui.near.cat === cat) { ui.near = null; render(); return; }
  const s = ui.detail && trip().stops.find(x => x.id === ui.sel);
  const c = s ? {lat:s.lat, lng:s.lng} : Map_.center();
  if (!c) return;
  if (!s && Map_.zoom() < 8) { toast('Zoome näher heran oder öffne einen Stopp, um in der Nähe zu suchen'); return; }
  ui.near = {cat, c, items:null, around:s ? s.name : 'Kartenmitte'}; render();
  try { const items = await overpass(cat, c); if (ui.near && ui.near.cat === cat) { ui.near.items = items; render(); if (items.length) Map_.fit(items.slice(0, 15).concat([c])); } }
  catch (e) { if (ui.near && ui.near.cat === cat) { ui.near.items = []; ui.near.err = true; render(); } }
}

/* ---------- Aktionen ---------- */
function addStop(p, mode, kind) {
  mut(`„${p.name}“ hinzugefügt`, () => {
    const t = trip(), s = mk(p, {kind:kind || 'stop'}); let at = t.stops.length;
    if (mode === 'smart' && t.stops.length > 1) { let best = hav(t.stops[at - 1], s); for (let i = 1; i < t.stops.length; i++) { const a = t.stops[i - 1], b = t.stops[i], c = hav(a, s) + hav(s, b) - hav(a, b); if (c < best) { best = c; at = i; } } }
    t.stops.splice(at, 0, s); ui.sel = s.id; ui.pop = null; ui.q = ''; ui.res = []; ui.tab = 'route'; ui.detail = false; $('#q').value = ''; delete t.sample;
  });
  Map_.focus(trip().stops.find(x => x.id === ui.sel));
}
function addHl(p) { const s = trip().stops.find(x => x.id === ui.sel); if (!s) return; mut(`Highlight bei ${s.name} gesichert`, () => { s.hl.push({name:p.name, lat:p.lat, lng:p.lng, cat:p.cat || ''}); ui.pop = null; }); }
function star(p) { mut(`„${p.name}“ gemerkt`, () => { S.places.push({id:uid(), name:p.name, lat:p.lat, lng:p.lng, cat:p.cat || '', list:S.lists[0]}); ui.pop = null; ui.q = ''; ui.res = []; $('#q').value = ''; }); }
const gmDir = stops => { const c = s => `${(+s.lat).toFixed(5)},${(+s.lng).toFixed(5)}`; const o = stops[0], d = stops[stops.length - 1], w = stops.slice(1, -1).slice(0, 9); return `https://www.google.com/maps/dir/?api=1&origin=${c(o)}&destination=${c(d)}${w.length ? '&waypoints=' + encodeURIComponent(w.map(c).join('|')) : ''}&travelmode=driving`; };
const A = (href, txt) => `<a class="cell" href="${href}" target="_blank" rel="noopener"><span class="tx">${txt}</span><svg class="i ch"><use href="#i-chev"/></svg></a>`;
const navLinks = (a, b) => A(gmDir([a, b]), 'Google Maps') + A(`https://maps.apple.com/?saddr=${a.lat},${a.lng}&daddr=${b.lat},${b.lng}&dirflg=d`, 'Apple Karten') + A(`https://waze.com/ul?ll=${b.lat},${b.lng}&navigate=yes`, 'Waze');
const gh = (t, s) => `<div class="gh"><h3>${t}</h3>${s ? `<small>${s}</small>` : ''}</div>`;

/* ---------- Darstellung ---------- */
function renderHead() {
  const t = trip(), T = totals(t), D = dates(t), ds = Object.values(D);
  $('#tripSel').innerHTML = S.trips.map(x => `<option value="${esc(x.id)}"${x.id === t.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  $('#tname').textContent = t.name;
  let span = ''; if (ds.length) span = `<span><b>${fD(ds[0].arr)} – ${fD(ds[ds.length - 1].dep)}</b></span>`;
  $('#stats').innerHTML = `<span><b>${T.n}</b> Stopps</span><span><b>${approx(T.est)}${fKm(T.km)}</b></span><span><b>${approx(T.est)}${fH(T.h)}</b></span><span><b>${T.nights}</b> Nächte</span>${span}`;
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === ui.tab));
}
const legTxt = l => `<span class="${l.real ? '' : 'est'}">${approx(!l.real)}${fKm(l.km)} · ${fH(l.h)}</span>`;
function tripCard(t, D) {
  const real = t.stops.filter(s => s.kind !== 'via'); if (!real.length) return '';
  const a = D[real[0].id], z = D[real[real.length - 1].id], nights = real.reduce((x, s) => x + (+s.nights || 0), 0);
  return `<div class="trip"><button class="tc" data-a="dpstart" aria-label="Anreise wählen"><small>Anreise</small><b>${a ? esc(fD(a.arr)) : 'Datum wählen'}</b><span>${a ? a.arr.getFullYear() : '&nbsp;'}</span></button><button class="tc" data-a="dpend" aria-label="Abreise wählen"${a ? '' : ' disabled'}><small>Abreise</small><b>${z ? esc(fD(z.dep)) : '–'}</b><span>${z ? z.dep.getFullYear() : '&nbsp;'}</span></button><div class="tc"><small>Dauer</small><b>${a && z ? dayDiff(a.arr, z.dep) + 1 + ' Tage' : nights + ' Nächte'}</b><span>${nN(nights)}</span></div></div>`;
}
function renderRoute() {
  const t = trip(), D = dates(t); let h = '';
  if (!t.stops.length) return `<div class="empty">Noch keine Stopps.<br>Suche oben nach einem Ort oder tippe auf die Karte.</div>`;
  if (t.sample) h += `<p class="note">Beispielroute zum Ausprobieren – alles lässt sich ändern oder löschen.</p>`;
  h += tripCard(t, D);
  let n = 0, open = false;
  t.stops.forEach((s, i) => {
    if (i === 0 || s.section) { if (open) h += '</div>'; let km = 0, hh = 0, est = false; for (let j = i + 1; j < t.stops.length && !t.stops[j].section; j++) { const l = legOf(t.stops[j - 1], t.stops[j]); km += l.km; hh += l.h; est = est || !l.real; }
      h += s.section ? gh(esc(s.section), `${approx(est)}${fKm(km)} · ${fH(hh)}`) : '<div style="height:8px"></div>'; h += '<div class="grp">'; open = true; }
    if (i > 0) { const l = legOf(t.stops[i - 1], s), o = s.leg || {};
      h += `<div class="legw"><div class="leg">${legTxt(l)}${o.avoidHw ? '<em>ohne Autobahn</em>' : ''}${o.avoidToll ? '<em>ohne Maut</em>' : ''}${o.avoidFerry ? '<em>ohne Fähre</em>' : ''}<button class="lk" data-a="legopt" data-id="${s.id}" aria-expanded="${ui.legOpen === s.id}">${ui.legOpen === s.id ? 'Fertig' : 'Anpassen'}</button></div>`;
      if (ui.legOpen === s.id) h += [['avoidHw','Autobahnen meiden'], ['avoidToll','Maut meiden'], ['avoidFerry','Fähren meiden']].map(([k, lb]) => `<label class="sw"><span>${lb}</span><input type="checkbox" role="switch" data-leg="${k}" data-id="${s.id}"${o[k] ? ' checked' : ''}></label>`).join('') + (l.note ? `<p class="gf" style="margin:0 14px 8px">Dieser Routendienst konnte die Ausnahme nicht berücksichtigen.</p>` : '');
      h += '</div>'; }
    const via = s.kind === 'via'; if (!via) n++; const d = D[s.id];
    const when = via ? '' : d ? fRange(d, s.nights) : '';
    const sub = via ? 'Via-Punkt' : [s.nights ? nN(s.nights) : 'Durchfahrt', s.time ? 'an ' + s.time : '', s.hl.length ? `${s.hl.length} Highlight${s.hl.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    h += `<div class="cell stop${ui.sel === s.id ? ' sel' : ''}" role="button" tabindex="0" draggable="true" data-a="open" data-id="${s.id}" aria-label="${esc(s.name)} – Details"><span class="badge${via ? ' via' : ''}">${via ? '' : n}</span><span class="tx"><b>${esc(s.name)}</b>${when ? `<span class="when">${esc(when)}</span>` : ''}<small>${esc(sub)}</small></span><svg class="i ch"><use href="#i-chev"/></svg></div>`;
  });
  if (open) h += '</div>';
  if (t.stops.length > 1) h += `<div style="margin-top:16px"><a class="btn pri wide" href="${gmDir(t.stops)}" target="_blank" rel="noopener">${ico('nav')}Route in Google Maps starten</a></div>${t.stops.length > 11 ? '<p class="note">Google Maps übernimmt höchstens 9 Zwischenziele. Starte längere Routen abschnittsweise über die einzelnen Stopps.</p>' : ''}`;
  if (totals(t).est) h += `<p class="note">Werte mit ≈ sind geschätzt, bis die Straßenroute geladen ist.</p>`;
  return h;
}
function renderRes() {
  const q = ui.q.trim(), el = $('#res'); $('#qx').hidden = !q;
  if (q.length < 2) { el.innerHTML = ''; return; }
  const r = ui.res;
  el.innerHTML = r.length ? `<div class="grp">${r.map((p, i) => `<div class="cell">${catDot(p.cat)}<span class="tx"><b>${esc(p.name)}</b><small>${esc(p.sub || '')}</small></span><button class="cbtn" data-a="rshow" data-i="${i}" aria-label="${esc(p.name)} auf der Karte zeigen" title="Auf der Karte zeigen">${ico('loc')}</button><button class="cbtn" data-a="rsmart" data-i="${i}" aria-label="${esc(p.name)} zur Route hinzufügen" title="Zur Route (kleinster Umweg)">${ico('plus')}</button><button class="cbtn" data-a="rstar" data-i="${i}" aria-label="${esc(p.name)} merken">${ico('star')}</button></div>`).join('')}</div>`
    : `<p class="note">${ui.searching ? 'Suche …' : ui.searchErr ? 'Die Ortssuche ist gerade nicht erreichbar. Du kannst Koordinaten eingeben oder auf die Karte tippen.' : 'Kein Treffer.'}</p>`;
}
let qT = 0;
function doSearch() {
  const q = ui.q.trim(); clearTimeout(qT);
  const m = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (m) { const p = {lat:+m[1].replace(',', '.'), lng:+m[2].replace(',', '.')}; ui.res = [{name:`Punkt ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`, ...p, sub:'Koordinaten'}]; ui.searching = false; renderRes(); reverseName(p).then(n => { if (n && ui.res[0] && ui.res[0].lat === p.lat) { ui.res[0].name = n.name; ui.res[0].sub = n.sub; renderRes(); } }); return; }
  if (q.length < 2) { ui.res = []; renderRes(); return; }
  const nq = norm(q); const local = ALL.filter(p => norm(p.name).includes(nq)).slice(0, 3).map(p => ({...p, sub:p.cat ? COL[p.cat].l : (CN2[p.cc] || p.cc)}));
  ui.res = local; ui.searching = true; ui.searchErr = false; renderRes();
  qT = setTimeout(async () => {
    try { const r = await photon(q); if (ui.q.trim() !== q) return; const seen = new Set(local.map(p => norm(p.name)));
      ui.res = local.concat(r.filter(p => !seen.has(norm(p.name)) || hav(p, local.find(l => norm(l.name) === norm(p.name))) > 5)).slice(0, 9); }
    catch (e) { if (e.name === 'AbortError') return; ui.searchErr = true; }
    ui.searching = false; renderRes();
  }, 280);
}
function nearList() {
  const n = ui.near; if (!n) return '';
  if (!n.items) return `<div class="cell"><span class="tx"><small>Suche ${esc(NEAR[n.cat].l)} …</small></span></div>`;
  if (n.err) return `<div class="cell"><span class="tx"><small>Die OpenStreetMap-Suche ist gerade nicht erreichbar. Versuche es gleich noch einmal.</small></span></div>`;
  if (!n.items.length) return `<div class="cell"><span class="tx"><small>Keine ${esc(NEAR[n.cat].l)} im Umkreis von ${NEAR[n.cat].r / 1000} km gefunden.</small></span></div>`;
  return n.items.slice(0, 15).map((p, i) => `<div class="cell">${catDot(p.cat)}<span class="tx"><b>${esc(p.name)}</b><small>${fKm(p.d)} entfernt${p.extra ? ' · ' + esc(p.extra) : ''}</small></span>${ui.detail ? `<button class="btn" data-a="nhl" data-i="${i}">Highlight</button>` : ''}<button class="cbtn" data-a="nstop" data-i="${i}" aria-label="${esc(p.name)} zur Route hinzufügen">${ico('plus')}</button></div>`).join('') + (n.items.length > 15 ? `<div class="cell"><span class="tx"><small>Weitere ${n.items.length - 15} auf der Karte</small></span></div>` : '');
}
const nearChips = () => `<div class="seg" role="group" aria-label="In der Nähe suchen">${Object.entries(NEAR).map(([k, c]) => `<button class="chip" data-a="near" data-c="${k}" aria-pressed="${ui.near?.cat === k}"><span class="lt" style="background:${c.c}">${c.k}</span>${c.l}</button>`).join('')}</div>`;
function renderDetail() {
  const t = trip(), i = t.stops.findIndex(s => s.id === ui.sel), s = t.stops[i]; if (!s) { ui.detail = false; return renderRoute(); }
  const prev = t.stops[i - 1], D = dates(t), via = s.kind === 'via';
  let h = `<div class="navbar"><button data-a="back">${ico('back')}Route</button><h2>${esc(s.name)}</h2></div>`;
  h += `<div class="grp" style="margin-top:4px"><label class="fld full"><span>Name</span><input data-f="name" value="${esc(s.name)}"></label>`;
  const d = D[s.id];
  if (!via) h += `<button class="fld dpb" data-a="dparr"><span>Anreise${d && d.auto ? '<em>automatisch</em>' : ''}</span><b>${d ? esc(fDL(d.arr)) : 'Datum wählen'}</b></button><button class="fld dpb" data-a="dpdep"${d ? '' : ' disabled'}><span>Abreise</span><b>${d ? esc(fDL(d.dep)) : '–'}</b></button><label class="fld"><span>Ankunftszeit</span><input type="time" data-f="time" value="${esc(s.time || '')}"></label>
    <div class="fld"><span>Nächte</span><div class="step"><button data-a="nm" aria-label="Eine Nacht weniger">${ico('minus')}</button><output aria-live="polite">${+s.nights || 0}</output><button data-a="np" aria-label="Eine Nacht mehr">${ico('plus')}</button></div></div>`;
  h += `<label class="sw"><span>Via-Punkt<br><small style="color:var(--label2);font-size:13px">Lenkt die Strecke, ohne Stopp</small></span><input type="checkbox" role="switch" data-kind${via ? ' checked' : ''}></label></div>`;
  if (!via) h += `<p class="gf">${d && d.auto ? 'Die Anreise übernimmt automatisch die Abreise des vorherigen Stopps.' : d ? 'Eigenes Anreisedatum – die folgenden Stopps richten sich danach.' : 'Lege eine Anreise fest, dann rechnet die App alle weiteren Daten selbst aus.'}${s.date && i > 0 ? ' <button class="lk" data-a="dpauto" style="min-height:32px;padding:0">Wieder automatisch</button>' : ''}</p>`;
  if (!via) h += gh('Notizen') + `<div class="grp"><label class="fld"><textarea data-f="note" aria-label="Notizen" placeholder="Reservierungen, Tipps, Erinnerungen">${esc(s.note || '')}</textarea></label></div>`;
  h += gh('Abschnitt') + `<div class="grp"><label class="fld full"><span>Ab hier</span><input data-f="section" value="${esc(s.section || '')}" placeholder="z. B. Woche 1"></label></div>`;
  h += gh('Highlights', s.hl.length ? String(s.hl.length) : '') + `<div class="grp">${s.hl.map((p, k) => `<div class="cell">${catDot(p.cat)}<span class="tx">${esc(p.name)}</span><button class="cbtn" data-a="hldel" data-k="${k}" aria-label="${esc(p.name)} entfernen">${ico('x')}</button></div>`).join('') || '<div class="cell"><span class="tx"><small>Noch keine – such unten in der Nähe oder tippe auf die Karte.</small></span></div>'}</div>`;
  h += gh('In der Nähe') + `<div class="grp">${nearChips()}${nearList()}</div><p class="gf">Daten aus OpenStreetMap rund um ${esc(s.name)}.</p>`;
  if (prev) h += gh(`Navigation ab ${esc(prev.name)}`) + `<div class="grp">${navLinks(prev, s)}</div>`;
  h += gh('Reihenfolge') + `<div class="grp"><button class="cell" data-a="up" ${i ? '' : 'disabled'}>${ico('up')}<span class="tx">Nach oben</span></button><button class="cell" data-a="down" ${i < t.stops.length - 1 ? '' : 'disabled'}>${ico('down')}<span class="tx">Nach unten</span></button></div>`;
  h += `<div class="grp" style="margin-top:20px"><button class="cell" data-a="sstar">${ico('star')}<span class="tx">Ort merken</span></button><button class="cell dest" data-a="del">Stopp löschen</button></div>`;
  return h;
}
function renderJournal() {
  const t = trip(), D = dates(t); let day = 0;
  if (!t.stops.some(s => s.kind !== 'via')) return '<div class="empty">Das Tagebuch füllt sich mit deinen Stopps.</div>';
  let h = `<div style="margin-top:8px"><button class="btn wide" data-a="cptext">${ico('copy')}Reiseplan als Text kopieren</button></div><div class="grp" style="margin-top:14px">`;
  t.stops.forEach((s, i) => { if (s.kind === 'via') return; day++; const dd = D[s.id], d = dd && dd.arr;
    let lg = ''; if (i > 0) { let km = 0, hh = 0, est = false, j = i; do { const l = legOf(t.stops[j - 1], t.stops[j]); km += l.km; hh += l.h; est = est || !l.real; j--; } while (j > 0 && t.stops[j].kind === 'via'); lg = `<div class="jleg">${approx(est)}${fKm(km)} · ${fH(hh)} Fahrt</div>`; }
    h += `<div class="jday"><div class="jdate">${d ? `<b>${d.getDate()}</b><span>${d.toLocaleDateString('de-DE', {month:'short'})}<br>${d.toLocaleDateString('de-DE', {weekday:'short'})}</span>` : `<b>${day}</b><span>Stopp</span>`}</div><div>${lg}<h3>${esc(s.name)}</h3>
    <div class="jmeta">${[s.time ? `Ankunft ${esc(s.time)}` : '', s.nights ? nN(s.nights) + (dd ? ', Abreise ' + fD(dd.dep) : '') : 'Durchfahrt'].filter(Boolean).join(' · ')}</div>
    ${s.note ? `<p>${esc(s.note)}</p>` : ''}${s.hl.map(p => `<div class="hl">${catDot(p.cat)}<span>${esc(p.name)}</span></div>`).join('')}</div></div>`; });
  return h + '</div>';
}
function tripText(t) { const D = dates(t); return `${t.name}\n` + t.stops.filter(s => s.kind !== 'via').map((s, i) => `${i + 1}. ${s.name}${D[s.id] ? ' – ' + fRange(D[s.id], s.nights) : ''}${s.nights ? ` (${s.nights} N.)` : ''}${s.note ? '\n   ' + s.note : ''}${s.hl.length ? '\n   Highlights: ' + s.hl.map(h => h.name).join(', ') : ''}`).join('\n') + (t.stops.length > 1 ? `\n\nRoute: ${gmDir(t.stops)}` : ''); }
function mini(stops) {
  const ps = stops.map(byName).filter(Boolean); const xs = ps.map(p => p.lng), ys = ps.map(p => -Math.log(Math.tan(Math.PI / 4 + p.lat * Math.PI / 360)) * 57.3);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const s = Math.min(260 / (x1 - x0 || 1), 76 / (y1 - y0 || 1)); const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pt = ps.map((p, i) => [160 + (xs[i] - cx) * s, 58 + (ys[i] - cy) * s]), pl = pt.map(p => p.join(',')).join(' ');
  return `<svg viewBox="0 0 320 116" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="116" fill="var(--land)" opacity=".6"/><polyline points="${pl}" fill="none" stroke="var(--cell)" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${pl}" fill="none" stroke="var(--tint)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>${pt.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${i === 0 || i === pt.length - 1 ? 6 : 4}" fill="${i === 0 || i === pt.length - 1 ? 'var(--tint)' : 'var(--cell)'}" stroke="var(--tint)" stroke-width="2"/>`).join('')}</svg>`;
}
function renderDiscover() {
  return `<p class="note">Fertige Routen zum Übernehmen. Kopiere eine in deine Routen und passe sie an.</p>` + DISCOVER.map((d, i) => { const ps = d.stops.map(byName); let km = 0; for (let j = 1; j < ps.length; j++) km += hav(ps[j - 1], ps[j]) * 1.28;
    return `<div class="dcard">${mini(d.stops)}<div><div class="jmeta">${esc(d.region)} · ${d.stops.length} Stopps · ca. ${fKm(km)}</div><h3>${esc(d.name)}</h3><p>${esc(d.blurb)}</p><div class="acts"><button class="btn pri" data-a="copyd" data-i="${i}">${ico('copy')}Route übernehmen</button><button class="btn" data-a="peekd" data-i="${i}">Auf Karte ansehen</button></div></div></div>`; }).join('');
}
function renderPlaces() {
  let h = `<p class="note">Gemerkte Orte, sortiert in Listen. Merken geht über den Stern in der Suche, auf der Karte oder in einem Stopp.</p>`;
  h += S.lists.map(l => { const ps = S.places.filter(p => p.list === l); return gh(esc(l), `${ps.length} ${ps.length === 1 ? 'Ort' : 'Orte'}`) + `<div class="grp">${ps.map(p => `<div class="cell">${catDot(p.cat)}<span class="tx"><b>${esc(p.name)}</b><select data-a="mv" data-id="${esc(p.id)}" aria-label="Liste für ${esc(p.name)}" style="border:0;background:none;color:var(--label2);font-size:15px;padding:0;min-height:28px">${S.lists.map(x => `<option${x === l ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></span><button class="cbtn" data-a="pshow" data-id="${esc(p.id)}" aria-label="${esc(p.name)} auf der Karte zeigen">${ico('loc')}</button><button class="cbtn" data-a="padd" data-id="${esc(p.id)}" aria-label="${esc(p.name)} zur Route hinzufügen">${ico('plus')}</button><button class="cbtn" data-a="pdel" data-id="${esc(p.id)}" aria-label="${esc(p.name)} entfernen">${ico('x')}</button></div>`).join('') || '<div class="cell"><span class="tx"><small>Noch leer</small></span></div>'}</div>`; }).join('');
  h += `<form id="nlf" class="grp" style="margin-top:20px;display:flex;align-items:center;padding-right:6px"><label class="fld full" style="flex:1"><input id="nl" placeholder="Neue Liste, z. B. Stellplätze" aria-label="Name der neuen Liste"></label><button class="btn">Anlegen</button></form>`;
  return h;
}
function gpx(t) { const x = s => esc(s); return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Etappe" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${x(t.name)}</name></metadata>\n` + t.stops.map(s => `<wpt lat="${s.lat}" lon="${s.lng}"><name>${x(s.name)}</name>${s.note ? `<desc>${x(s.note)}</desc>` : ''}<type>${s.kind}</type></wpt>`).join('\n') + `\n<rte><name>${x(t.name)}</name>\n` + t.stops.map(s => `<rtept lat="${s.lat}" lon="${s.lng}"><name>${x(s.name)}</name></rtept>`).join('\n') + `\n</rte>\n</gpx>`; }
function renderMore() {
  const t = trip(), c = Sync.cfg; let h = '';
  h += gh('Abgleich zwischen Geräten');
  if (c.token && c.gistId) {
    h += `<div class="grp"><div class="cell">${ico('cloud')}<span class="tx"><b>Mit GitHub verbunden${c.login ? ' als ' + esc(c.login) : ''}</b><small>${c.last ? 'Zuletzt abgeglichen ' + new Date(c.last).toLocaleString('de-DE', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'}) : 'Noch nicht abgeglichen'}</small></span></div><button class="cell" data-a="syncnow">${ico('cloud')}<span class="tx">Jetzt abgleichen</span></button><a class="cell" href="https://gist.github.com/${esc(c.login || '')}/${esc(c.gistId)}" target="_blank" rel="noopener"><span class="tx">Daten bei GitHub ansehen</span><svg class="i ch"><use href="#i-chev"/></svg></a><button class="cell dest" data-a="syncoff">Auf diesem Gerät trennen</button></div>
    <p class="gf">Deine Routen liegen in einem geheimen Gist in deinem GitHub-Konto. Die App gleicht beim Öffnen und nach jeder Änderung ab.</p>`;
  } else {
    h += `<div class="grp"><ol class="steps"><li><a href="https://github.com/settings/tokens/new?scopes=gist&description=Etappe%20Roadtrip-Planer" target="_blank" rel="noopener">Schlüssel bei GitHub erstellen</a> – „gist“ ist schon angehakt. Bei „Expiration“ „No expiration“ wählen, dann unten „Generate token“.</li><li>Den Schlüssel (beginnt mit „ghp_“) kopieren und hier einfügen.</li><li>Auf jedem weiteren Gerät denselben Schlüssel einfügen.</li></ol>
    <form class="sk" id="skf"><input id="tok" type="password" autocomplete="off" placeholder="ghp_…" aria-label="GitHub-Schlüssel"><button class="btn pri wide" id="tokb">Mit GitHub verbinden</button><small id="tokmsg" class="muted" role="status"></small></form></div>
    <p class="gf">Der Schlüssel bleibt nur in diesem Browser gespeichert und darf ausschließlich Gists lesen und schreiben. Deine Routen landen in einem geheimen Gist, den nur du siehst.</p>`;
  }
  h += gh('Navigation') + `<div class="grp">${t.stops.length > 1 ? A(gmDir(t.stops), 'Ganze Route in Google Maps') : '<div class="cell"><span class="tx"><small>Füge mindestens zwei Stopps hinzu.</small></span></div>'}</div><p class="gf">Einzelne Etappen öffnest du auch in Apple Karten oder Waze – in den Details eines Stopps.</p>`;
  h += gh('Reiseplan') + `<div class="grp"><button class="cell" data-a="cptext">${ico('copy')}<span class="tx">Als Text kopieren</span></button></div>`;
  h += gh('GPX') + `<div class="grp"><button class="cell" data-a="dlgpx">${ico('share')}<span class="tx">GPX-Datei herunterladen</span></button><button class="cell" data-a="cpgpx">${ico('copy')}<span class="tx">GPX kopieren</span></button><label class="cell" style="cursor:pointer">${ico('plus')}<span class="tx">GPX-Datei importieren</span><input type="file" id="gpxi" accept=".gpx,application/gpx+xml,text/xml" hidden></label></div><p class="gf">Für Navis, Komoot oder OsmAnd. Beim Import wird eine neue Route angelegt.</p>`;
  h += gh('Sicherung') + `<div class="grp"><button class="cell" data-a="dljson">${ico('share')}<span class="tx">Alle Daten sichern</span></button><label class="cell" style="cursor:pointer">${ico('plus')}<span class="tx">Sicherung einspielen</span><input type="file" id="jsoni" accept=".json,application/json" hidden></label></div><p class="gf">Eine Sicherung ersetzt alle Routen und Orte auf diesem Gerät. Mit „Widerrufen“ holst du sie zurück.</p>`;
  h += gh('Über diese App') + `<div class="grp"><div class="cell"><span class="tx"><small>Karte © <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, Daten © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>. Suche: Photon (komoot). Routen: OSRM. In der Nähe: Overpass API. Alle Dienste sind kostenlos und für den privaten Gebrauch gedacht.</small></span></div></div>`;
  return h;
}
function renderBody(keepScroll) {
  const b = $('#body'), y = b.scrollTop;
  const a = document.activeElement; if (keepScroll && a && b.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; if (keepScroll && document.querySelector('.dp')) return;
  b.innerHTML = ui.tab === 'route' ? (ui.detail ? renderDetail() : renderRoute()) : ui.tab === 'journal' ? renderJournal() : ui.tab === 'discover' ? renderDiscover() : ui.tab === 'places' ? renderPlaces() : renderMore();
  if (keepScroll) b.scrollTop = y;
}
function render() { ui._v = ui.tab + ui.detail + ui.sel; DP.close(); renderHead(); renderBody(); renderRes(); renderCats(); renderPop(); Map_.draw(); }
function renderCats() { $('#cats').innerHTML = Object.entries(NEAR).map(([k, c]) => `<button class="chip glass" data-a="near" data-c="${k}" aria-pressed="${ui.near?.cat === k}"><span class="lt" style="background:${c.c}">${c.k}</span>${c.l}</button>`).join(''); }
function renderPop() {
  const el = $('#pop'), p = ui.pop; if (!p) { el.hidden = true; return; } el.hidden = false; const sel = trip().stops.find(s => s.id === ui.sel); const last = trip().stops.slice(-1)[0];
  el.innerHTML = `<button class="cbtn x" data-a="pclose" aria-label="Schließen">${ico('x')}</button><div class="jmeta">${p.cat && COL[p.cat] ? esc(COL[p.cat].l) : esc(p.sub || 'Ort')}</div><h3>${esc(p.name)}</h3><div class="jmeta">${(+p.lat).toFixed(4)}, ${(+p.lng).toFixed(4)}${last ? ` · ca. ${fKm(hav(last, p) * 1.28)} vom letzten Stopp` : ''}${p.extra ? ' · ' + esc(p.extra) : ''}</div>
  <div class="row"><button class="btn pri" data-a="psmart">${ico('plus')}Zur Route</button><button class="btn" data-a="pend">Ans Ende</button><button class="btn" data-a="pvia">Via-Punkt</button>${sel ? `<button class="btn" data-a="phl">Highlight bei ${esc(sel.name)}</button>` : ''}<button class="cbtn" data-a="pstar" aria-label="Merken">${ico('star')}</button>${p.web ? `<a class="btn" href="${esc(p.web)}" target="_blank" rel="noopener">Website</a>` : ''}</div>`;
}

/* ---------- Eigener Kalender: schließt erst nach Auswahl oder Tipp daneben ---------- */
const DP = (() => {
  let el = null, anchor = null, view = null, opt = null;
  const WD = ['Mo','Di','Mi','Do','Fr','Sa','So'];
  function close() { if (!el) return; el.remove(); el = null; anchor = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true); removeEventListener('resize', place); document.removeEventListener('scroll', place, true); }
  function outside(e) { if (el && !el.contains(e.target) && !(anchor && anchor.contains(e.target))) close(); }
  function key(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
  function place() { if (!el || !anchor || !anchor.isConnected) return; const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; let left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8); let top = r.bottom + 6; if (top + h > innerHeight - 8) top = r.top - h - 6; if (top < 8) top = Math.max(8, (innerHeight - h) / 2); el.style.left = left + 'px'; el.style.top = top + 'px'; }
  function draw() {
    const y = view.getFullYear(), m = view.getMonth(), off = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), today = iso(new Date());
    let cells = ''; for (let i = 0; i < off; i++) cells += '<span></span>';
    for (let d = 1; d <= n; d++) { const dt = new Date(y, m, d), v = iso(dt), dis = opt.min && dt < opt.min;
      cells += `<button type="button" data-d="${v}" class="${v === opt.sel ? 'sel' : ''}${v === today ? ' today' : ''}${opt.mark && v === opt.mark ? ' rng' : ''}"${dis ? ' disabled' : ''} aria-label="${dt.toLocaleDateString('de-DE', {weekday:'long', day:'numeric', month:'long', year:'numeric'})}">${d}</button>`; }
    el.innerHTML = `<div class="dpt">${esc(opt.title)}</div><div class="dph"><button type="button" data-nav="-1" aria-label="Vorheriger Monat">‹</button><b>${view.toLocaleDateString('de-DE', {month:'long', year:'numeric'})}</b><button type="button" data-nav="1" aria-label="Nächster Monat">›</button></div><div class="dpw">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="dpg">${cells}</div>${opt.extra ? `<div class="dpf"><button type="button" data-x>${esc(opt.extra.label)}</button></div>` : ''}`;
    place();
  }
  function open(btn, o) {
    if (el && anchor === btn) { close(); return; } close();
    opt = o; anchor = btn; const base = o.sel ? pd(o.sel) : (o.min || new Date()); view = new Date(base.getFullYear(), base.getMonth(), 1);
    el = document.createElement('div'); el.className = 'dp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', o.title); document.body.appendChild(el);
    el.addEventListener('click', e => { e.stopPropagation(); const nav = e.target.closest('[data-nav]'); if (nav) { view = new Date(view.getFullYear(), view.getMonth() + +nav.dataset.nav, 1); draw(); return; }
      const d = e.target.closest('[data-d]'); if (d && !d.disabled) { const v = d.dataset.d, f = opt.pick; close(); f(v); return; }
      if (e.target.closest('[data-x]')) { const f = opt.extra.fn; close(); f(); } });
    draw(); document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', key, true); addEventListener('resize', place); document.addEventListener('scroll', place, true);
    setTimeout(() => el && el.querySelector('.sel,[data-d]:not([disabled])')?.focus(), 30);
  }
  return {open, close};
})();
function pickArrival(btn, s, first) {
  const D = dates(trip()), d = D[s.id];
  DP.open(btn, {title:'Anreise ' + s.name, sel:d ? iso(d.arr) : null, pick:v => mut(`Anreise ${fD(pd(v))}`, () => { s.date = v; delete trip().sample; }),
    extra:!first && s.date ? {label:'Wieder automatisch', fn:() => mut('Anreise wieder automatisch', () => { delete s.date; })} : null});
}
function pickDeparture(btn, s) {
  const d = dates(trip())[s.id]; if (!d) return toast('Lege zuerst die Anreise fest');
  DP.open(btn, {title:'Abreise ' + s.name, sel:iso(d.dep), min:d.arr, mark:iso(d.arr), pick:v => mut(`Abreise ${fD(pd(v))}`, () => { s.nights = Math.max(0, dayDiff(d.arr, pd(v))); delete trip().sample; })});
}

/* ---------- Action Sheets ---------- */
function sheet(html) {
  const bg = document.createElement('div'); bg.className = 'sheetbg'; bg.innerHTML = `<div class="asheet" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(bg);
  const close = () => bg.remove(); bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  const k = e => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } }; document.addEventListener('keydown', k);
  setTimeout(() => bg.querySelector('input,button')?.focus(), 30); return {bg, close};
}
$('#tmenu').addEventListener('click', () => {
  const t = trip(); const s = sheet(`<div class="grp"><div class="ttl"><b>${esc(t.name)}</b>${t.stops.length} Einträge</div><button class="cell" data-s="new">Neue Route</button><button class="cell" data-s="dup">Duplizieren</button><button class="cell" data-s="ren">Umbenennen</button><button class="cell dest" data-s="del">Route löschen</button></div><div class="grp"><button class="cell cancel" data-close>Abbrechen</button></div>`);
  s.bg.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; s.close(); const a = b.dataset.s;
    if (a === 'new') mut('Neue Route angelegt', () => { const n = {id:uid(), name:'Neue Route', stops:[]}; S.trips.push(n); S.cur = n.id; ui.sel = null; ui.detail = false; ui.tab = 'route'; });
    if (a === 'dup') mut('Route dupliziert', () => { const n = JSON.parse(JSON.stringify(t)); n.id = uid(); n.name += ' (Kopie)'; n.stops.forEach(x => x.id = uid()); S.trips.push(n); S.cur = n.id; ui.detail = false; });
    if (a === 'ren') { const r = sheet(`<form class="grp"><div class="ttl"><b>Route umbenennen</b></div><input id="rn" value="${esc(t.name)}" aria-label="Neuer Name"><button class="cell" style="border-top:.5px solid var(--sep);font-weight:600">Sichern</button></form><div class="grp"><button class="cell cancel" data-close type="button">Abbrechen</button></div>`);
      r.bg.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = r.bg.querySelector('#rn').value.trim(); r.close(); if (v) mut(null, () => { t.name = v.slice(0, 80); delete t.sample; }); }); }
    if (a === 'del') { const c = sheet(`<div class="grp"><div class="ttl"><b>„${esc(t.name)}“ löschen?</b>Stopps, Notizen und Highlights dieser Route gehen verloren.</div><button class="cell dest" data-s2="ok">Route löschen</button></div><div class="grp"><button class="cell cancel" data-close>Abbrechen</button></div>`);
      c.bg.addEventListener('click', e => { if (!e.target.closest('[data-s2]')) return; c.close(); mut('Route gelöscht', () => { S.trips = S.trips.filter(x => x.id !== t.id); if (!S.trips.length) S.trips.push({id:uid(), name:'Neue Route', stops:[]}); S.cur = S.trips[0].id; ui.sel = null; ui.detail = false; }); Map_.fit(); }); }
    Map_.fit(); });
});

/* ---------- Ereignisse ---------- */
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (ui.tab === b.dataset.t && ui.tab === 'route') ui.detail = false; ui.tab = b.dataset.t; render(); $('#body').scrollTop = 0; Sheet.ensure(); });
$('#tripSel').addEventListener('change', e => { S.cur = e.target.value; ui.sel = null; ui.detail = false; ui.near = null; save(); render(); Map_.fit(); });
$('#q').addEventListener('input', e => { ui.q = e.target.value; doSearch(); Sheet.ensure(2); });
$('#q').addEventListener('focus', () => Sheet.ensure(2));
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && ui.res[0]) { e.preventDefault(); Map_.show(ui.res[0]); } });
$('#qx').addEventListener('click', () => { ui.q = ''; ui.res = []; $('#q').value = ''; renderRes(); $('#q').focus(); });

const body = $('#body');
body.addEventListener('input', e => { const el = e.target; if (!el.dataset.f) return; const s = trip().stops.find(x => x.id === ui.sel); if (!s) return; s[el.dataset.f] = el.value; delete trip().sample; save();
  clearTimeout(body._t); body._t = setTimeout(() => { renderHead(); Map_.draw(); if (el.dataset.f === 'name') { const h2 = body.querySelector('.navbar h2'); if (h2) h2.textContent = el.value; } if (el.dataset.f === 'date') { const y = body.scrollTop; renderBody(); body.scrollTop = y; } }, 250); });
body.addEventListener('change', e => { const el = e.target;
  if (el.dataset.leg !== undefined) { const y = body.scrollTop; mut(null, () => { const s = trip().stops.find(x => x.id === el.dataset.id); s.leg = {...s.leg, [el.dataset.leg]:el.checked}; }); body.scrollTop = y; }
  if (el.hasAttribute('data-kind')) { const y = body.scrollTop; mut(null, () => { const s = trip().stops.find(x => x.id === ui.sel); s.kind = el.checked ? 'via' : 'stop'; }); body.scrollTop = y; }
  if (el.dataset.a === 'mv') mut(null, () => { S.places.find(p => p.id === el.dataset.id).list = el.value; });
  if (el.id === 'gpxi' && el.files[0]) el.files[0].text().then(importGpx);
  if (el.id === 'jsoni' && el.files[0]) el.files[0].text().then(importJson); });
body.addEventListener('submit', async e => { e.preventDefault();
  if (e.target.id === 'nlf') { const v = $('#nl').value.trim(); if (v && !S.lists.includes(v)) mut(`Liste „${v}“ angelegt`, () => S.lists.push(v)); }
  if (e.target.id === 'skf') { const v = $('#tok').value.trim(), m = $('#tokmsg'); if (!v) { m.textContent = 'Bitte den Schlüssel einfügen.'; return; } e.target.classList.add('busy'); m.textContent = 'Verbinde …';
    try { await Sync.connect(v); toast('Mit GitHub verbunden'); renderBody(); } catch (err) { e.target.classList.remove('busy'); m.textContent = err.message; } } });
body.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.a === 'open') { e.preventDefault(); e.target.click(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.closest('.sheetbg') || b.tagName === 'SELECT') return; const a = b.dataset.a, t = trip(), i = t.stops.findIndex(s => s.id === ui.sel), s = t.stops[i];
  const keep = () => { const y = body.scrollTop; return () => body.scrollTop = y; };
  const NI = () => ui.near && ui.near.items && ui.near.items[+b.dataset.i];
  switch (a) {
    case 'open': ui.sel = b.dataset.id; ui.detail = true; ui.legOpen = null; if (ui.near) ui.near = null; render(); body.scrollTop = 0; Sheet.ensure(1); Map_.focus(t.stops.find(x => x.id === ui.sel)); break;
    case 'back': ui.detail = false; ui.near = null; render(); document.querySelector('.stop.sel')?.scrollIntoView({block:'center'}); break;
    case 'legopt': { const k = keep(); ui.legOpen = ui.legOpen === b.dataset.id ? null : b.dataset.id; renderBody(); k(); break; }
    case 'rshow': Map_.show(ui.res[+b.dataset.i]); break;
    case 'rsmart': addStop(ui.res[+b.dataset.i], 'smart'); break; case 'rstar': star(ui.res[+b.dataset.i]); break;
    case 'up': case 'down': { const k = keep(); mut(null, () => { const j = a === 'up' ? i - 1 : i + 1; [t.stops[i], t.stops[j]] = [t.stops[j], t.stops[i]]; }); k(); break; }
    case 'nm': case 'np': { const k = keep(); mut(null, () => { s.nights = Math.max(0, Math.min(60, (+s.nights || 0) + (a === 'np' ? 1 : -1))); delete t.sample; }); k(); break; }
    case 'del': mut(`„${s.name}“ gelöscht`, () => { t.stops.splice(i, 1); ui.sel = null; ui.detail = false; ui.near = null; }); break;
    case 'sstar': star(s); break;
    case 'dparr': pickArrival(b, s, t.stops.filter(x => x.kind !== 'via')[0] === s); break;
    case 'dpdep': pickDeparture(b, s); break;
    case 'dpauto': mut('Anreise wieder automatisch', () => { delete s.date; }); break;
    case 'dpstart': { const r = t.stops.filter(x => x.kind !== 'via'); if (r[0]) pickArrival(b, r[0], true); break; }
    case 'dpend': { const r = t.stops.filter(x => x.kind !== 'via'); if (r.length) pickDeparture(b, r[r.length - 1]); break; }
    case 'hldel': { const k = keep(); mut('Highlight entfernt', () => s.hl.splice(+b.dataset.k, 1)); k(); break; }
    case 'near': { const k = keep(); runNear(b.dataset.c).then(k); k(); break; }
    case 'nhl': { const p = NI(); if (p) { const k = keep(); addHl(p); k(); } break; }
    case 'nstop': { const p = NI(); if (p) addStop(p, 'smart'); break; }
    case 'copyd': { const d = DISCOVER[b.dataset.i]; mut(`„${d.name}“ übernommen`, () => { const nt = {id:uid(), name:d.name, stops:d.stops.map(n => mk(byName(n)))}; S.trips.push(nt); S.cur = nt.id; ui.tab = 'route'; ui.sel = null; ui.detail = false; }); body.scrollTop = 0; Map_.fit(); break; }
    case 'peekd': { const ps = DISCOVER[b.dataset.i].stops.map(byName); Sheet.ensure(0, true); Map_.preview(ps); setTimeout(() => Map_.fit(ps), 380); break; }
    case 'pshow': { const p = S.places.find(x => x.id === b.dataset.id); if (p) Map_.show(p); break; }
    case 'padd': addStop(S.places.find(x => x.id === b.dataset.id), 'smart'); break;
    case 'pdel': { const k = keep(); mut('Ort entfernt', () => S.places = S.places.filter(x => x.id !== b.dataset.id)); k(); break; }
    case 'cpgpx': copy(gpx(t), 'GPX kopiert'); break; case 'cptext': copy(tripText(t), 'Reiseplan kopiert'); break;
    case 'dlgpx': download(gpx(t), (t.name || 'route').replace(/[^\p{L}\p{N} _-]/gu, '').trim() + '.gpx', 'application/gpx+xml'); break;
    case 'dljson': download(JSON.stringify({app:'etappe', v:1, rev:S.rev, state:S}, null, 1), 'Etappe Sicherung ' + new Date().toISOString().slice(0, 10) + '.json', 'application/json'); break;
    case 'syncnow': Sync.now().then(() => renderBody(true)); break;
    case 'syncoff': Sync.disconnect(); renderBody(); toast('Auf diesem Gerät getrennt – deine Daten bleiben bei GitHub'); break;
    case 'pclose': ui.pop = null; renderPop(); Map_.draw(); break;
    case 'psmart': addStop(ui.pop, 'smart'); break; case 'pend': addStop(ui.pop, 'end'); break; case 'pvia': addStop(ui.pop, 'smart', 'via'); break;
    case 'phl': addHl(ui.pop); break; case 'pstar': star(ui.pop); break;
  }
});
function copy(txt, msg) { try { navigator.clipboard.writeText(txt).then(() => toast(msg), () => toast('Kopieren nicht erlaubt')); } catch (e) { toast('Kopieren nicht erlaubt'); } }
function download(txt, name, type) { const u = URL.createObjectURL(new Blob([txt], {type})); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
function importGpx(txt) {
  try { const x = new DOMParser().parseFromString(txt, 'application/xml'); let pts = [...x.querySelectorAll('wpt')]; if (!pts.length) pts = [...x.querySelectorAll('rtept')]; if (!pts.length) { const tr = [...x.querySelectorAll('trkpt')]; const st = Math.max(1, Math.ceil(tr.length / 30)); pts = tr.filter((_, i) => i % st === 0 || i === tr.length - 1); }
    if (!pts.length) return toast('In der Datei sind keine Punkte');
    const nm = x.querySelector('metadata>name,trk>name,rte>name')?.textContent || 'Importierte Route';
    mut(`${pts.length} Punkte importiert`, () => { const nt = {id:uid(), name:nm.slice(0, 80), stops:pts.map((p, k) => { const q = {lat:+p.getAttribute('lat'), lng:+p.getAttribute('lon')}; return mk({name:(p.querySelector('name')?.textContent || `Punkt ${k + 1}`).slice(0, 80), ...q}, {note:(p.querySelector('desc')?.textContent || '').slice(0, 2000)}); })}; S.trips.push(nt); S.cur = nt.id; ui.tab = 'route'; ui.detail = false; }); Map_.fit();
  } catch (e) { toast('Die Datei ist keine lesbare GPX-Datei'); }
}
function importJson(txt) {
  try { const d = JSON.parse(txt); const st = d.state || d; if (!valid(st)) throw 0; mut('Sicherung eingespielt', () => { S = JSON.parse(JSON.stringify(st)); normalize(); ui.sel = null; ui.detail = false; ui.tab = 'route'; }); Map_.fit(); }
  catch (e) { toast('Die Datei ist keine Etappe-Sicherung'); }
}
body.addEventListener('dragstart', e => { const r = e.target.closest('.stop'); if (!r) return; ui.drag = r.dataset.id; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
body.addEventListener('dragover', e => { const r = e.target.closest('.stop'); if (!r || !ui.drag) return; e.preventDefault(); body.querySelectorAll('.over').forEach(x => x.classList.remove('over')); r.classList.add('over'); });
body.addEventListener('drop', e => { const r = e.target.closest('.stop'); if (!r || !ui.drag) return; e.preventDefault(); const from = ui.drag, to = r.dataset.id; ui.drag = null; if (from === to) return render();
  const y = body.scrollTop; mut(null, () => { const st = trip().stops, a = st.findIndex(s => s.id === from); const [m] = st.splice(a, 1); st.splice(st.findIndex(s => s.id === to), 0, m); }); body.scrollTop = y; });
body.addEventListener('dragend', () => { ui.drag = null; body.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); undo(); } });

/* ---------- Bottom Sheet mit Rastpunkten (iPhone-Breite) ---------- */
const Sheet = (() => {
  const P = $('#panel'), D = [.2, .5, .9]; let det = 1; const phone = () => innerWidth < 700;
  const pad = () => parseFloat(getComputedStyle(P).paddingBottom) || 0;
  const set = i => { det = i; if (phone()) P.style.height = Math.round(D[i] * innerHeight + pad()) + 'px'; else P.style.height = ''; setTimeout(() => Map_.resize(), 380); };
  let y0 = null, h0 = 0, moved = false;
  const down = e => { if (!phone() || e.target.closest('button,input,select,label,a')) return; y0 = e.clientY; h0 = P.offsetHeight; moved = false; P.classList.add('dragging'); try { e.target.setPointerCapture(e.pointerId); } catch (_) {} };
  const move = e => { if (y0 === null) return; const dy = e.clientY - y0; if (Math.abs(dy) > 4) moved = true; P.style.height = Math.max(120, Math.min(innerHeight * .94, h0 - dy)) + 'px'; };
  const up = () => { if (y0 === null) return; y0 = null; P.classList.remove('dragging'); if (!moved) { set(det === 2 ? 0 : det + 1); return; } const f = P.offsetHeight / innerHeight; let b = 0; D.forEach((d, i) => { if (Math.abs(d - f) < Math.abs(D[b] - f)) b = i; }); set(b); };
  for (const el of [$('#grab'), $('#head')]) { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
  $('#grab').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(det === 2 ? 0 : det + 1); } });
  addEventListener('resize', () => set(det)); set(1);
  return {
    ensure(min = 1, exact) { if (!phone()) return; if (exact) set(min); else if (det < min) set(min); },
    padding() { if (!phone()) { const r = P.getBoundingClientRect(); return {left:r.right + 30, top:70, right:70, bottom:40}; } return {left:30, top:80, right:70, bottom:P.offsetHeight + 30}; }
  };
})();

/* ---------- Karte: MapLibre + OpenFreeMap ---------- */
const STYLES = [['Standard','https://tiles.openfreemap.org/styles/liberty'], ['Hell','https://tiles.openfreemap.org/styles/positron'], ['Kräftig','https://tiles.openfreemap.org/styles/bright']];
const Map_ = (() => {
  let map = null, ready = false, styleI = Math.min(+(lsGet('etappe-style', 0)) || 0, STYLES.length - 1), markers = [], sig = '', preview = null, me = null, pinM = null;
  const msg = $('#mapmsg');
  const routeFC = () => { const t = trip(), f = []; for (let i = 1; i < t.stops.length; i++) { const a = t.stops[i - 1], b = t.stops[i], l = legOf(a, b); f.push({type:'Feature', properties:{real:l.real ? 1 : 0}, geometry:{type:'LineString', coordinates:l.g || [[a.lng, a.lat], [b.lng, b.lat]]}}); } return {type:'FeatureCollection', features:f}; };
  const previewFC = () => ({type:'FeatureCollection', features:preview ? [{type:'Feature', properties:{}, geometry:{type:'LineString', coordinates:preview.map(p => [p.lng, p.lat])}}] : []});
  function localize() {
    for (const l of map.getStyle().layers || []) { if (l.type !== 'symbol') continue; const tf = map.getLayoutProperty(l.id, 'text-field'); if (!tf) continue; const s = JSON.stringify(tf); if (!/name/.test(s) || /\bref\b/.test(s)) continue;
      try { map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:de'], ['get', 'name_int'], ['get', 'name']]); } catch (e) {} }
  }
  function addLayers() {
    try { localize(); } catch (e) {}
    if (!map.getSource('route')) map.addSource('route', {type:'geojson', data:routeFC()});
    if (!map.getSource('preview')) map.addSource('preview', {type:'geojson', data:previewFC()});
    if (!map.getLayer('route-case')) map.addLayer({id:'route-case', type:'line', source:'route', layout:{'line-cap':'round', 'line-join':'round'}, paint:{'line-color':'#ffffff', 'line-width':['interpolate', ['linear'], ['zoom'], 4, 5, 12, 10], 'line-opacity':.9}});
    const W = ['interpolate', ['linear'], ['zoom'], 4, 3, 12, 6];
    if (!map.getLayer('route-line')) map.addLayer({id:'route-line', type:'line', source:'route', filter:['==', ['get', 'real'], 1], layout:{'line-cap':'round', 'line-join':'round'}, paint:{'line-color':'#C8341B', 'line-width':W}});
    if (!map.getLayer('route-est')) map.addLayer({id:'route-est', type:'line', source:'route', filter:['!=', ['get', 'real'], 1], layout:{'line-join':'round'}, paint:{'line-color':'#C8341B', 'line-width':W, 'line-dasharray':[1.5, 1.5]}});
    if (!map.getLayer('preview-line')) map.addLayer({id:'preview-line', type:'line', source:'preview', layout:{'line-cap':'round'}, paint:{'line-color':'#C8341B', 'line-width':3, 'line-opacity':.55, 'line-dasharray':[2, 2]}});
  }
  function el(cls, html, title) { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; if (title) d.title = title; return d; }
  function draw() {
    if (!ready) return;
    try { map.getSource('route')?.setData(routeFC()); map.getSource('preview')?.setData(previewFC()); } catch (e) {}
    const t = trip(); const list = [];
    let n = 0; t.stops.forEach(s => { const via = s.kind === 'via'; if (!via) n++; list.push({k:'stop', id:s.id, lat:s.lat, lng:s.lng, n:via ? 0 : n, via, sel:s.id === ui.sel, name:s.name}); });
    t.stops.forEach(s => s.hl.forEach(p => list.push({k:'hl', lat:p.lat, lng:p.lng, cat:p.cat, name:p.name})));
    S.places.forEach(p => list.push({k:'star', lat:p.lat, lng:p.lng, name:p.name, id:p.id}));
    if (ui.near && ui.near.items) ui.near.items.forEach((p, i) => list.push({k:'near', i, lat:p.lat, lng:p.lng, cat:p.cat, name:p.name}));
    const nsig = JSON.stringify(list); if (nsig === sig) return; sig = nsig;
    markers.forEach(m => m.remove()); markers = [];
    for (const it of list) {
      let d;
      if (it.k === 'stop') { d = el('mk' + (it.via ? ' via' : '') + (it.sel ? ' sel' : ''), `${it.via ? '' : it.n}<span class="mk-lbl">${esc(it.name)}</span>`, it.name); d.addEventListener('click', ev => { ev.stopPropagation(); ui.sel = it.id; ui.tab = 'route'; ui.detail = true; ui.pop = null; ui.near = null; render(); $('#body').scrollTop = 0; Sheet.ensure(1); }); }
      else if (it.k === 'star') { d = el('star', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="#F5B700" stroke="#5c4300" stroke-width="1.2"/></svg>', it.name + ' (gemerkt)'); d.addEventListener('click', ev => { ev.stopPropagation(); const p = S.places.find(x => x.id === it.id); if (p) openPop({...p, sub:'Gemerkter Ort'}); }); }
      else { const c = COL[it.cat]; d = el('pm' + (it.k === 'hl' ? ' hl' : ''), c ? c.k : '', it.name); d.style.background = c ? c.c : '#666'; d.addEventListener('click', ev => { ev.stopPropagation(); const src = it.k === 'near' ? ui.near.items[it.i] : it; openPop({...src}); }); }
      markers.push(new maplibregl.Marker({element:d}).setLngLat([it.lng, it.lat]).addTo(map));
    }
  }
  function openPop(p) { ui.pop = p; renderPop(); setPin(p); }
  function setPin(p) { if (pinM) { pinM.remove(); pinM = null; } if (!p || !ready) return; pinM = new maplibregl.Marker({element:el('pin', '<svg viewBox="0 0 26 34" width="26" height="34"><path d="M13 33s11-11.5 11-19.5A11 11 0 002 13.5C2 21.5 13 33 13 33z" fill="#1d1d1f"/><circle cx="13" cy="13" r="4.5" fill="#fff"/></svg>'), anchor:'bottom'}).setLngLat([p.lng, p.lat]).addTo(map); }
  function fit(ps) {
    if (!ready) return; const list = (ps || trip().stops).filter(p => p && isFinite(p.lat)); if (!list.length) return;
    const pad = Sheet.padding();
    if (list.length === 1) { map.easeTo({center:[list[0].lng, list[0].lat], zoom:Math.max(map.getZoom(), 10), padding:pad, duration:600}); return; }
    const b = new maplibregl.LngLatBounds(); list.forEach(p => b.extend([p.lng, p.lat]));
    map.fitBounds(b, {padding:pad, maxZoom:13, duration:700});
  }
  function init() {
    if (!window.maplibregl) { msg.textContent = 'Die Karte konnte nicht geladen werden – die Routenliste funktioniert trotzdem.'; return; }
    map = new maplibregl.Map({container:'map', style:STYLES[styleI][1], center:[10.4, 49.5], zoom:5, attributionControl:{compact:true}, dragRotate:false, pitchWithRotate:false, cooperativeGestures:false});
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({compact:true}), 'top-right');
    map.on('style.load', () => { addLayers(); sig = ''; draw(); });
    map.on('load', () => { ready = true; msg.hidden = true; addLayers(); draw(); fit(); });
    map.on('error', e => { if (!ready && e && e.error && /style|Failed to fetch/i.test(String(e.error.message || ''))) msg.textContent = 'Die Karte ist gerade nicht erreichbar.'; });
    map.on('click', async e => {
      if (e.originalEvent && e.originalEvent.target && e.originalEvent.target.closest && e.originalEvent.target.closest('.maplibregl-marker')) return;
      const p = {lat:e.lngLat.lat, lng:e.lngLat.lng}; let nm = null;
      const f = map.queryRenderedFeatures(e.point).find(x => x.properties && (x.properties['name:de'] || x.properties.name) && x.layer.type === 'symbol');
      if (f) nm = {name:String(f.properties['name:de'] || f.properties.name).slice(0, 80), sub:''};
      openPop({...p, name:nm ? nm.name : 'Ausgewählter Punkt', sub:nm ? (f.properties.class || f.layer['source-layer'] || '').replace(/_/g, ' ') : 'Ort wird ermittelt …'});
      if (!nm || !ui.pop.sub) { const r = await reverseName(p); if (r && ui.pop && ui.pop.lat === p.lat) { if (!nm) ui.pop.name = r.name; ui.pop.sub = r.sub; renderPop(); } }
    });
  }
  const wait = (n = 0) => { if (window.maplibregl) init(); else if (n < 60) setTimeout(() => wait(n + 1), 250); else init(); };
  $('#zin').onclick = () => map && map.zoomIn(); $('#zout').onclick = () => map && map.zoomOut(); $('#zfit').onclick = () => { preview = null; fit(); draw(); };
  $('#zstyle').onclick = () => { if (!map) return; styleI = (styleI + 1) % STYLES.length; lsSet('etappe-style', styleI); map.setStyle(STYLES[styleI][1]); toast('Kartenstil: ' + STYLES[styleI][0]); };
  $('#zme').onclick = () => {
    if (!navigator.geolocation) return toast('Standort wird von diesem Browser nicht unterstützt');
    navigator.geolocation.getCurrentPosition(pos => { const p = {lat:pos.coords.latitude, lng:pos.coords.longitude}; if (me) me.remove(); me = new maplibregl.Marker({element:el('me', '')}).setLngLat([p.lng, p.lat]).addTo(map); map.easeTo({center:[p.lng, p.lat], zoom:Math.max(map.getZoom(), 12), padding:Sheet.padding()}); openPop({...p, name:'Mein Standort', sub:''}); reverseName(p).then(r => { if (r && ui.pop && ui.pop.lat === p.lat) { ui.pop.sub = r.name + (r.sub ? ', ' + r.sub : ''); renderPop(); } }); },
      () => toast('Standort nicht verfügbar – bitte die Freigabe im Browser erlauben'), {enableHighAccuracy:true, timeout:10000});
  };
  wait();
  return {
    draw() { draw(); if (!ui.pop) setPin(null); },
    fit, resize() { map && map.resize(); },
    focus(s) { if (!s || !ready) return; map.easeTo({center:[s.lng, s.lat], zoom:Math.max(map.getZoom(), 9), padding:Sheet.padding(), duration:600}); },
    show(p) { if (!p) return; openPop({...p}); if (ready) map.easeTo({center:[p.lng, p.lat], zoom:Math.max(map.getZoom(), 12), padding:Sheet.padding(), duration:600}); Sheet.ensure(0, true); },
    preview(ps) { preview = ps; draw(); setTimeout(() => { preview = null; draw(); }, 8000); },
    center() { if (!ready) return null; const c = map.getCenter(); return {lat:c.lat, lng:c.lng}; },
    zoom() { return ready ? map.getZoom() : 0; }
  };
})();

render();
Sync.init();
})();
