/* Carte des pensions et repères — Julien et Élodie.
   Données : data/pensions.json (recherche), Supabase (notes, suivi, repères) ou, à défaut, le navigateur. */
(() => {
'use strict';

const CFG = window.CARTE_CONFIG || {};
const REMOTE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const API = REMOTE ? (() => { try { return new URL(String(CFG.supabaseUrl).trim()).origin + '/rest/v1'; } catch (e) { return String(CFG.supabaseUrl).replace(/\/+$/, '') + '/rest/v1'; } })() : null; // tolère une adresse copiée avec /rest/v1

const REGIONS = {
  '01': 'Auvergne-Rhône-Alpes', '38': 'Auvergne-Rhône-Alpes', '74': 'Auvergne-Rhône-Alpes',
  '43': 'Auvergne-Rhône-Alpes', '15': 'Auvergne-Rhône-Alpes',
  '19': 'Nouvelle-Aquitaine', '23': 'Nouvelle-Aquitaine',
  '12': 'Occitanie', '48': 'Occitanie',
  '58': 'Bourgogne-Franche-Comté', '36': 'Centre-Val de Loire', '52': 'Grand Est',
  '25': 'Bourgogne-Franche-Comté', '39': 'Bourgogne-Franche-Comté', '90': 'Bourgogne-Franche-Comté'
};
const STATUTS = ['À contacter', 'Contactée', 'Visitée', 'Retenue', 'Écartée'];
const ICON = {
  logement: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  travail: '<path d="M9 6V4h6v2h5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/>',
  terrain: '<path d="M5 21V4h11l-2 4 2 4H7v9z"/>',
  pension: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-3v8a3 3 0 0 1-6 0V4z"/>',
  autre: '<circle cx="12" cy="12" r="6"/>'
};
const RTYPES = {
  logement: { label: 'Logement', color: '#2f6db5' },
  travail: { label: 'Travail', color: '#7a4bb3' },
  terrain: { label: 'Terrain', color: '#2e7d4f' },
  pension: { label: 'Pension ajoutée', color: '#b5562f' },
  autre: { label: 'Autre', color: '#5b5b5b' }
};
const SUIVI_COLS = ['pension_id', 'note', 'commentaire', 'statut', 'foin', 'anes', 'tarif_constate', 'lat', 'lng', 'updated_at'];
const REP_COLS = ['id', 'type', 'nom', 'description', 'lien', 'lat', 'lng', 'created_at', 'updated_at'];

/* ---------- petits outils ---------- */
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) ? u.trim() : null;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// chiffres d'un texte, avec +33 / 0033 ramenés à 0 (pour comparer des numéros écrits n'importe comment)
const digitsOf = (t) => String(t || '').replace(/(?:\+\s?33|\b0033)\s*(?:\(0\))?\s*(?=[1-9])/g, '0').replace(/\D/g, '');
const telQuery = (q) => { let d = digitsOf(q); if (d.length === 11 && d.startsWith('33')) d = '0' + d.slice(2); return d; };
const isTelQuery = (q) => !q.includes('@') && /^[\d\s.+()\/-]+$/.test(q) && telQuery(q).length >= 4;
const firstPhone = (t) => { const m = String(t || '').match(/(?:(?:\+|00)33\s?(?:\(0\))?\s?|0)[1-9](?:[\s.-]?\d{2}){4}/); return m ? m[0] : ''; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (o, keys) => { const r = {}; keys.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const store = {
  get(k, d) { try { const v = localStorage.getItem('carte.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('carte.' + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
};
const STAR = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
const DEF_FILTERS = { region: '', dept: '', zones: [], noteMin: 0, keepUnrated: false, confirmed: false, box: false, anes: false, foin: false, statut: '', showReperes: true, q: '' };

/* ---------- état ---------- */
const S = {
  meta: {}, pensions: [], byId: {}, deps: null,
  suivi: store.get('suivi', {}),
  reperes: store.get('reperes', []),
  photos: store.get('photos', []), photosErr: null, uploading: null, phNote: null,
  contactCol: null, contactsLocal: store.get('contactsLocal', {}),
  queue: store.get('queue', []),
  geo: store.get('geo', {}),
  filters: Object.assign({}, DEF_FILTERS, store.get('filters', {})),
  sel: null, mode: null, lastSync: store.get('lastSync', null), syncErr: null, geoMsg: '', current: null
};

/* ---------- carte ---------- */
const ign = (layer, fmt) => 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=' + layer +
  '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=' + fmt + '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const BASES = {
  'Carte simple (routes et villages)': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, attribution: '© contributeurs OpenStreetMap' }),
  'Plan IGN (lieux-dits)': L.tileLayer(ign('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'),
    { maxZoom: 19, maxNativeZoom: 18, attribution: '© IGN Géoplateforme' }),
  'Photo aérienne': L.tileLayer(ign('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'),
    { maxZoom: 19, maxNativeZoom: 19, attribution: '© IGN Géoplateforme' }),
  'Relief': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    { subdomains: 'abc', maxZoom: 19, maxNativeZoom: 17, attribution: '© OpenStreetMap, SRTM, © OpenTopoMap' })
};
const map = L.map('map', { zoomControl: true, attributionControl: true, minZoom: 5 });
map.zoomControl.setPosition('bottomleft');
const baseName = BASES[store.get('base', '')] ? store.get('base', '') : 'Carte simple (routes et villages)';
BASES[baseName].addTo(map);
map.on('baselayerchange', e => store.set('base', e.name));
map.on('overlayremove', e => { if (e.layer === depLayer) map.removeLayer(depLabels); });
map.on('overlayadd', e => { if (e.layer === depLayer) depLabels.addTo(map); });
const depLayer = L.geoJSON(null, {
  style: { color: '#24412d', weight: 2, dashArray: '6 5', fillColor: '#d9a441', fillOpacity: 0.06 },
  interactive: false
}).addTo(map);
const depLabels = L.layerGroup().addTo(map);
L.control.layers(BASES, { 'Départements ciblés': depLayer }, { position: 'topright' }).addTo(map);
const cluster = L.markerClusterGroup({
  disableClusteringAtZoom: 11, showCoverageOnHover: false, maxClusterRadius: 45, spiderfyOnMaxZoom: true,
  iconCreateFunction: c => L.divIcon({ html: '<div>' + c.getChildCount() + '</div>', className: 'marker-cluster', iconSize: [40, 40] })
}).addTo(map);
const repLayer = L.layerGroup().addTo(map);
let meMarker = null;

map.on('zoomend moveend', () => {
  depLabels.eachLayer(m => m.setOpacity(map.getZoom() <= 9 ? 1 : 0));
  store.set('view', { c: map.getCenter(), z: map.getZoom() });
});
map.on('click', e => {
  if (!S.mode) return;
  const m = S.mode; endMode();
  if (m.kind === 'add') openRepereForm({ type: m.type, lat: e.latlng.lat, lng: e.latlng.lng });
  else if (m.kind === 'move') applyMove(m, e.latlng);
});
map.on('contextmenu', e => { if (!S.mode) chooseType(e.latlng); });

/* ---------- positions ---------- */
function pPos(p) {
  const s = S.suivi[p.id];
  if (s && s.lat != null && s.lng != null) return { lat: s.lat, lng: s.lng, prec: 'corrigee' };
  if (p.precision === 'adresse-source') return { lat: p.lat, lng: p.lng, prec: 'adresse-source' };
  const g = S.geo[p.id];
  if (g && g.k === p.adresse && g.lat != null) return { lat: g.lat, lng: g.lng, prec: g.prec };
  return { lat: p.lat, lng: p.lng, prec: 'commune' };
}
const PREC = {
  'corrigee': 'Corrigée à la main',
  'adresse-source': 'Coordonnées de l’office de tourisme',
  'adresse': 'Adresse trouvée (géocodage IGN)',
  'lieu-dit': 'Lieu-dit (géocodage IGN)',
  'commune': 'Approximative : centre de la commune'
};

async function geocodeAll() {
  const todo = S.pensions.filter(p => p.precision !== 'adresse-source' && !(S.geo[p.id] && S.geo[p.id].k === p.adresse));
  for (let i = 0; i < todo.length; i++) {
    const p = todo[i];
    S.geoMsg = 'Placement des adresses ' + (i + 1) + '/' + todo.length; updateStatus();
    const q = p.adresse.replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
    try {
      const r = await fetch('https://data.geopf.fr/geocodage/search?limit=5&q=' + encodeURIComponent(q));
      if (!r.ok) throw new Error('geo ' + r.status);
      const j = await r.json();
      const f = (j.features || []).find(x => (!p.insee && !p.cp) || x.properties.citycode === p.insee || (p.cp && x.properties.postcode === p.cp));
      let rec = { k: p.adresse, prec: 'commune' };
      if (f && f.properties.score >= 0.45) {
        const t = f.properties.type;
        const prec = (t === 'housenumber' || t === 'street') ? 'adresse' : (t === 'locality' ? 'lieu-dit' : 'commune');
        if (prec !== 'commune') rec = { k: p.adresse, prec, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
      }
      S.geo[p.id] = rec;
    } catch (e) { break; } // hors connexion : on réessaiera au prochain chargement
    await sleep(120);
  }
  S.geoMsg = ''; store.set('geo', S.geo); updateStatus(); renderMarkers();
}

/* ---------- valeurs d'une pension (données + suivi) ---------- */
const val = (p, k) => { const s = S.suivi[p.id] || {}; return s[k] || p[k] || null; };
const YN = { oui: 'Oui', non: 'Non' };
function ynText(v) { return v ? (YN[v] || esc(v)) : '<span class="unk">Non renseigné</span>'; }

function passes(p) {
  const f = S.filters, s = S.suivi[p.id] || {};
  if (f.region && REGIONS[p.dept] !== f.region) return false;
  if (f.dept && p.dept !== f.dept) return false;
  if (f.zones.length && !f.zones.includes(p.zone)) return false;
  if (f.noteMin > 0) { if (!s.note) { if (!f.keepUnrated) return false; } else if (s.note < f.noteMin) return false; }
  if (f.confirmed && p.pension !== 'oui') return false;
  if (f.box && p.box_paddock !== 'oui') return false;
  if (f.anes && val(p, 'anes') !== 'oui') return false;
  if (f.foin && val(p, 'foin') !== 'oui') return false;
  if (f.statut && (s.statut || 'À contacter') !== f.statut) return false;
  if (f.q) {
    const q = f.q.trim();
    if (isTelQuery(q)) { if (!digitsOf([p.tel, s.contact, s.commentaire].join(' ')).includes(telQuery(q))) return false; }
    else if (!norm([p.nom, p.commune, p.adresse, p.zone, p.email, s.contact, s.commentaire].join(' ')).includes(norm(q))) return false;
  }
  return true;
}
function repPasses(r) {
  const f = S.filters;
  if (!f.showReperes) return false;
  if (f.q && !norm([r.nom, r.description, (RTYPES[r.type] || {}).label].join(' ')).includes(norm(f.q))) return false;
  if (f.noteMin > 0 && r.type === 'pension') { const s = S.suivi['r:' + r.id] || {}; if ((s.note || 0) < f.noteMin && !(f.keepUnrated && !s.note)) return false; }
  return true;
}

/* ---------- rendu des marqueurs ---------- */
function pIcon(p) {
  const s = S.suivi[p.id] || {}, n = s.note || 0, pos = pPos(p);
  const cls = ['pm', 'n' + n];
  if (pos.prec === 'commune') cls.push('approx');
  if (s.statut === 'Écartée') cls.push('out');
  if (S.sel && S.sel.kind === 'p' && S.sel.id === p.id) cls.push('sel');
  return L.divIcon({ className: '', html: '<div class="' + cls.join(' ') + '">' + (n || '') + '</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
}
function rIcon(r) {
  const t = RTYPES[r.type] || RTYPES.autre;
  const sel = S.sel && S.sel.kind === 'r' && S.sel.id === r.id;
  return L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17],
    html: '<div class="rm" style="background:' + t.color + (sel ? ';outline:3px solid #d9a441;outline-offset:2px' : '') + '"><svg viewBox="0 0 24 24" fill="#fff">' + (ICON[r.type] || ICON.autre) + '</svg></div>' });
}
function renderMarkers() {
  const shown = S.pensions.filter(passes);
  const ms = shown.map(p => {
    const pos = pPos(p);
    const m = L.marker([pos.lat, pos.lng], { icon: pIcon(p), title: p.nom, keyboard: true });
    m.on('click', () => { if (S.mode) { map.fire('click', { latlng: m.getLatLng() }); return; } openPension(p.id); });
    return m;
  });
  cluster.clearLayers(); cluster.addLayers(ms);
  repLayer.clearLayers();
  const reps = S.reperes.filter(repPasses);
  reps.forEach(r => {
    const m = L.marker([r.lat, r.lng], { icon: rIcon(r), title: r.nom, zIndexOffset: 500 });
    m.on('click', () => { if (S.mode) { map.fire('click', { latlng: m.getLatLng() }); return; } openRepere(r.id); });
    repLayer.addLayer(m);
  });
  $('count').textContent = shown.length;
  return { shown, reps };
}

/* ---------- feuillet (fiche, liste, filtres, données) ---------- */
function openSheet(title, sub, html, view) {
  $('sheetTitle').innerHTML = esc(title) + (sub ? '<span class="sub">' + esc(sub) + '</span>' : '');
  $('sheetBody').innerHTML = html;
  $('sheetBody').scrollTop = 0;
  $('sheet').classList.add('open'); document.body.classList.add('sheet-open');
  S.current = view;
}
function closeSheet() {
  $('sheet').classList.remove('open'); document.body.classList.remove('sheet-open');
  S.current = null;
  if (S.sel) { S.sel = null; renderMarkers(); }
}
$('sheetClose').onclick = closeSheet;
function refreshSheet() {
  if (!S.current) return;
  const a = document.activeElement;
  if (a && $('sheet').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; // ne pas effacer une saisie
  const v = S.current, y = $('sheetBody').scrollTop;
  if (v.kind === 'p') openPension(v.id, true);
  else if (v.kind === 'r') { if (S.reperes.some(r => r.id === v.id)) openRepere(v.id, true); else closeSheet(); }
  else if (v.kind === 'list') openList(true);
  else if (v.kind === 'data') openData();
  if (S.current) $('sheetBody').scrollTop = y;
}
function focusOn(lat, lng, zoom) {
  map.setView([lat, lng], Math.max(map.getZoom(), zoom || 13), { animate: true });
  if (window.innerWidth < 900) {
    const h = $('sheet').getBoundingClientRect().height || window.innerHeight * 0.5;
    setTimeout(() => map.panBy([0, Math.min(h / 2, window.innerHeight * 0.35)], { animate: true }), 260);
  } else setTimeout(() => map.panBy([210, 0], { animate: true }), 260);
}

function starsHTML(note) {
  let h = '<div class="stars" role="group" aria-label="Note sur 5">';
  for (let i = 1; i <= 5; i++) h += '<button class="star' + (note >= i ? ' on' : '') + '" data-star="' + i + '" aria-label="' + i + ' sur 5">' + STAR + '</button>';
  return h + '</div>';
}
function segHTML(name, cur) {
  return '<div class="seg" data-seg="' + name + '">' + [['oui', 'Oui'], ['non', 'Non'], ['', 'Je ne sais pas']]
    .map(([v, l]) => '<button data-v="' + v + '" class="' + ((cur || '') === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
}
function noteBoxHTML(sid, s, withVerif) {
  return '<div class="note-box"><h3>Note d’Élodie</h3>' + starsHTML(s.note || 0) +
    (s.note ? '<button class="btn" data-clearnote style="min-height:36px;margin-top:4px">Effacer la note</button>' : '') +
    '<div class="field"><label for="f-statut">Où on en est</label><select id="f-statut">' +
    STATUTS.map(x => '<option' + ((s.statut || 'À contacter') === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>' +
    (withVerif ? '<div class="field"><span class="flabel">Fait son foin sur place ?</span>' + segHTML('foin', s.foin) + '</div>' +
      '<div class="field"><span class="flabel">Accepte les ânes ?</span>' + segHTML('anes', s.anes) + '</div>' +
      '<div class="field"><label for="f-tarif">Tarif annoncé au téléphone ou sur place</label><input type="text" id="f-tarif" placeholder="ex. 380 €/mois box + paddock, foin compris"></div>' : '') +
    '<div class="field"><label for="f-contact">Contacts trouvés (téléphone, email, page Facebook…)</label><input type="text" id="f-contact" autocomplete="off" placeholder="ex. 06 12 34 56 78 · ecurie@mail.fr">' +
    '<div class="small" id="contactState">' + esc(contactStateText(sid)) + '</div></div>' +
    '<div class="actions" style="margin-top:12px"><button class="btn hay" id="f-reply">Coller une réponse reçue</button></div>' +
    '<div class="field"><label for="f-com">Commentaire</label><textarea id="f-com" placeholder="Impressions, contact, disponibilité…"></textarea></div>' +
    '<div class="actions"><button class="btn pri" id="f-save">Enregistrer</button></div>' +
    '<div class="save-state" id="saveState">' + saveStateText(sid) + '</div></div>';
}
function contactStateText(sid) {
  const s = S.suivi[sid] || {};
  if (REMOTE && s.contact && S.contactsLocal[sid] !== undefined) return 'Gardé sur ce téléphone seulement : lance supabase-contact.sql dans Supabase pour le partager.';
  return '';
}
function saveStateText(sid) {
  const s = S.suivi[sid];
  if (!s || !s.updated_at) return 'Pas encore de note.';
  const pending = S.queue.some(o => o.op === 'suivi' && o.row.pension_id === sid);
  const d = new Date(s.updated_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  if (!REMOTE) return 'Enregistré sur ce téléphone le ' + d + '.';
  return pending ? 'Enregistré sur ce téléphone, envoi en attente de connexion.' : 'Enregistré et partagé le ' + d + '.';
}
function bindNoteBox(sid) {
  const body = $('sheetBody'), s = S.suivi[sid] || {};
  const com = $('f-com'); if (com) com.value = s.commentaire || '';
  const tar = $('f-tarif'); if (tar) tar.value = s.tarif_constate || '';
  const con = $('f-contact'); if (con) con.value = s.contact || '';
  body.querySelectorAll('[data-star]').forEach(b => b.onclick = () => saveSuivi(sid, { note: +b.dataset.star }, true));
  const cl = body.querySelector('[data-clearnote]'); if (cl) cl.onclick = () => saveSuivi(sid, { note: null }, true);
  $('f-statut').onchange = e => saveSuivi(sid, { statut: e.target.value }, true);
  body.querySelectorAll('[data-seg]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () =>
    saveSuivi(sid, { [seg.dataset.seg]: b.dataset.v || null }, true)));
  const saveTexts = (rerender) => {
    const cur = S.suivi[sid] || {};
    const patch = { commentaire: com.value.trim() || null };
    if (tar) patch.tarif_constate = tar.value.trim() || null;
    const cv = con ? (con.value.trim() || null) : (cur.contact || null);
    const cChanged = (cur.contact || null) !== cv;
    const tChanged = (cur.commentaire || null) !== patch.commentaire || (tar && (cur.tarif_constate || null) !== patch.tarif_constate);
    if (!cChanged && !tChanged) { if (rerender) toast('Rien de nouveau à enregistrer'); return false; }
    if (cChanged) saveContact(sid, cv, rerender && !tChanged);
    if (tChanged) saveSuivi(sid, patch, rerender);
    return true;
  };
  $('f-save').onclick = () => { document.activeElement && document.activeElement.blur(); if (saveTexts(true)) toast('Enregistré'); };
  com.onblur = () => saveTexts(false);
  if (tar) tar.onblur = () => saveTexts(false);
  if (con) con.onblur = () => saveTexts(false);
  $('f-reply').onclick = () => { saveTexts(false); openReply(sid); };
}

function openPension(id, keep) {
  const p = S.byId[id]; if (!p) return;
  const s = S.suivi[id] || {}, pos = pPos(p);
  if (!keep) { S.sel = { kind: 'p', id }; renderMarkers(); }
  const tel = p.tel ? p.tel.replace(/[^\d+]/g, '') : '';
  const site = safeUrl(p.site);
  const tags = [
    p.pension === 'oui' ? '<span class="tag ok">Pension confirmée</span>' : '<span class="tag warn">Pension à confirmer</span>',
    p.box_paddock === 'oui' ? '<span class="tag ok">Box + paddock confirmé</span>' : '<span class="tag warn">Box + paddock à confirmer</span>'
  ].concat(p.types.map(t => '<span class="tag">' + esc(t) + '</span>')).join('');
  const look = 'https://www.google.com/search?q=' + encodeURIComponent(p.nom + ' ' + p.commune + ' téléphone');
  const ctel = firstPhone(s.contact);
  const html =
    '<div class="tags">' + tags + '</div>' +
    '<div class="sec"><h3>Fiche</h3><dl class="kv">' +
    '<dt>Adresse</dt><dd>' + esc(p.adresse) + '</dd>' +
    '<dt>Téléphone</dt><dd>' + (p.tel ? '<a href="tel:' + esc(tel) + '">' + esc(p.tel) + '</a> · <button class="lnk" data-copy="' + esc(p.tel) + '">copier</button>' : '<span class="unk">Non trouvé</span> · <a href="' + esc(look) + '" target="_blank" rel="noopener">le chercher</a>') + '</dd>' +
    (p.email ? '<dt>E-mail</dt><dd><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a> · <button class="lnk" data-copy="' + esc(p.email) + '">copier</button></dd>' : '') +
    (s.contact ? '<dt>Contacts trouvés</dt><dd>' + esc(s.contact) + ' · <button class="lnk" data-copy="' + esc(s.contact) + '">copier</button></dd>' : '') +
    '<dt>Site</dt><dd>' + (site ? '<a href="' + esc(site) + '" target="_blank" rel="noopener">' + esc(site.replace(/^https?:\/\//, '').replace(/\/$/, '')) + '</a>' : '<span class="unk">Non trouvé</span>') + '</dd>' +
    '<dt>Tarifs publiés</dt><dd>' + (p.tarifs ? p.tarifs.split(' · ').map(esc).join('<br>') + (p.tarifs_source === 'annuaire' ? '<br><span class="small">Déclarés par la pension sur un annuaire, parfois il y a plusieurs années : à reconfirmer.</span>' : '') : '<span class="unk">Non publiés</span>') + '</dd>' +
    (s.tarif_constate ? '<dt>Tarif annoncé</dt><dd>' + esc(s.tarif_constate) + '</dd>' : '') +
    '<dt>Foin sur place</dt><dd>' + ynText(val(p, 'foin')) + '</dd>' +
    '<dt>Ânes acceptés</dt><dd>' + ynText(val(p, 'anes')) + '</dd>' +
    '<dt>Département</dt><dd>' + esc(depName(p.dept)) + ' (' + esc(p.dept) + ')</dd>' +
    '<dt>Position</dt><dd>' + esc(PREC[pos.prec] || '') + '</dd>' +
    travelLineHTML() +
    '</dl></div>' +
    (p.infos ? '<div class="sec"><h3>Ce qu’on sait</h3><p style="margin:0">' + esc(p.infos) + '</p></div>' : '') +
    '<div class="actions">' +
    '<button class="btn hay" id="a-route">Itinéraire</button>' +
    (p.tel ? '<a class="btn" href="tel:' + esc(tel) + '">Appeler</a>' : ctel ? '<a class="btn" href="tel:' + esc(ctel.replace(/[^\d+]/g, '')) + '">Appeler</a>' : '<a class="btn" href="' + esc(look) + '" target="_blank" rel="noopener">Chercher le numéro</a>') +
    '<button class="btn" id="a-move">Déplacer le point</button>' +
    (pos.prec === 'corrigee' ? '<button class="btn" id="a-reset">Position d’origine</button>' : '') +
    '</div>' +
    photosHTML(id) +
    noteBoxHTML(id, s, true) +
    '<div class="sec"><h3>Sources</h3><ul class="srcs">' +
    p.sources.map(x => { const u = safeUrl(x.u); return '<li>' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(x.t) + '</a>' : esc(x.t)) + '</li>'; }).join('') +
    '</ul><p class="small">Fiche vérifiée en ' + esc(fmtMonth(p.verifie)) + '. Ce qui n’est pas publié est marqué « non renseigné » : à demander par téléphone.</p></div>';
  openSheet(p.nom, p.commune + ' · ' + p.zone, html, { kind: 'p', id });
  bindNoteBox(id); bindPhotos(id); bindCopy();
  $('a-move').onclick = () => startMode({ kind: 'move', target: 'p', id }, 'Touchez la nouvelle position de « ' + p.nom + ' »');
  $('a-route').onclick = () => openRoute({ nom: p.nom, lat: pos.lat, lng: pos.lng, back: { kind: 'p', id } });
  fillTravelLine({ lat: pos.lat, lng: pos.lng });
  const rs = $('a-reset'); if (rs) rs.onclick = () => saveSuivi(id, { lat: null, lng: null }, true);
  if (!keep) focusOn(pos.lat, pos.lng, 12);
}

function openRepere(id, keep) {
  const r = S.reperes.find(x => x.id === id); if (!r) return;
  const t = RTYPES[r.type] || RTYPES.autre, link = safeUrl(r.lien);
  if (!keep) { S.sel = { kind: 'r', id }; renderMarkers(); }
  const st = getStart(), isStart = st && st.src === 'rep' && st.id === r.id;
  const html = '<div class="tags"><span class="tag" style="background:' + t.color + ';color:#fff;border-color:transparent">' + esc(t.label) + '</span></div>' +
    (r.description ? '<p style="white-space:pre-wrap">' + esc(r.description) + '</p>' : '<p class="unk">Pas de description.</p>') +
    (link ? '<p><a href="' + esc(link) + '" target="_blank" rel="noopener">Ouvrir le lien</a></p>' : '') +
    (r.type === 'pension' ? noteBoxHTML('r:' + r.id, S.suivi['r:' + r.id] || {}, true) : '') +
    photosHTML('r:' + r.id) +
    (isStart ? '<p class="small">C’est le point de départ des trajets affichés dans les fiches.</p>' : (st && st.src !== 'gps' ? '<dl class="kv">' + travelLineHTML() + '</dl>' : '')) +
    '<div class="actions"><button class="btn hay" id="r-route">Itinéraire</button>' +
    (isStart ? '' : '<button class="btn" id="r-start">Point de départ</button>') +
    '<button class="btn" id="r-edit">Modifier</button><button class="btn" id="r-move">Déplacer</button><button class="btn danger" id="r-del">Supprimer</button></div>' +
    '<p class="small">Ajouté le ' + esc(new Date(r.created_at).toLocaleDateString('fr-FR')) + '.</p>';
  openSheet(r.nom, t.label, html, { kind: 'r', id });
  if (r.type === 'pension') bindNoteBox('r:' + r.id);
  bindPhotos('r:' + r.id);
  $('r-edit').onclick = () => openRepereForm(Object.assign({}, r));
  $('r-route').onclick = () => openRoute({ nom: r.nom, lat: +r.lat, lng: +r.lng, back: { kind: 'r', id: r.id } });
  const rsb = $('r-start'); if (rsb) rsb.onclick = () => { setStart({ src: 'rep', id: r.id, nom: r.nom }); toast('Point de départ : ' + r.nom); openRepere(r.id, true); };
  if (!isStart) fillTravelLine({ lat: +r.lat, lng: +r.lng });
  $('r-move').onclick = () => startMode({ kind: 'move', target: 'r', id }, 'Touchez la nouvelle position de « ' + r.nom + ' »');
  $('r-del').onclick = async () => { if (await confirmBox('Supprimer « ' + r.nom + ' » ?', 'Supprimer')) deleteRepere(r.id); };
  if (!keep) focusOn(r.lat, r.lng, 12);
}

function openRepereForm(d) {
  const isNew = !d.id;
  const html = '<div class="field"><span class="flabel">Type</span><div class="chips" id="rf-type">' +
    Object.entries(RTYPES).map(([k, t]) => '<button class="chip' + (d.type === k ? ' on' : '') + '" data-t="' + k + '">' + esc(t.label) + '</button>').join('') + '</div></div>' +
    '<div class="field"><label for="rf-nom">Nom</label><input type="text" id="rf-nom" maxlength="120" placeholder="ex. Maison à louer, route de…"></div>' +
    '<div class="field"><label for="rf-desc">Description</label><textarea id="rf-desc" placeholder="Loyer, surface, terrain, contact…"></textarea></div>' +
    '<div class="field"><label for="rf-lien">Lien (annonce, site)</label><input type="url" id="rf-lien" placeholder="https://…"></div>' +
    '<p class="small">Position : ' + (+d.lat).toFixed(5) + ', ' + (+d.lng).toFixed(5) + '</p>' +
    '<div class="actions"><button class="btn pri" id="rf-save">' + (isNew ? 'Ajouter sur la carte' : 'Enregistrer') + '</button><button class="btn" id="rf-cancel">Annuler</button></div>';
  openSheet(isNew ? 'Nouveau repère' : 'Modifier le repère', '', html, { kind: 'form' });
  $('rf-nom').value = d.nom || ''; $('rf-desc').value = d.description || ''; $('rf-lien').value = d.lien || '';
  let type = d.type || 'autre';
  $('rf-type').querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    type = b.dataset.t; $('rf-type').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
  });
  $('rf-cancel').onclick = () => isNew ? closeSheet() : openRepere(d.id);
  $('rf-save').onclick = () => {
    const nom = $('rf-nom').value.trim();
    if (!nom) { toast('Donne un nom au repère'); $('rf-nom').focus(); return; }
    const lien = $('rf-lien').value.trim();
    if (lien && !safeUrl(lien)) { toast('Le lien doit commencer par https://'); return; }
    const now = new Date().toISOString();
    const row = { id: d.id || uuid(), type, nom, description: $('rf-desc').value.trim() || null, lien: lien || null,
      lat: +d.lat, lng: +d.lng, created_at: d.created_at || now, updated_at: now };
    saveRepere(row);
    if (d.fromPlace) { clearPlace(); $('q').value = ''; $('qClear').hidden = true; }
    toast(isNew ? 'Repère ajouté' : 'Repère enregistré');
    openRepere(row.id);
  };
  if (isNew) setTimeout(() => $('rf-nom').focus(), 300);
}

function openList(keep) {
  const { shown, reps } = renderMarkers();
  const rows = shown.slice().sort((a, b) => ((S.suivi[b.id] || {}).note || 0) - ((S.suivi[a.id] || {}).note || 0) || a.nom.localeCompare(b.nom, 'fr'));
  const html = '<div class="field" style="margin-top:0"><input type="search" id="l-q" placeholder="Chercher un nom, une commune…" aria-label="Recherche"></div>' +
    (rows.length ? '<ul class="list">' + rows.map(p => {
      const s = S.suivi[p.id] || {};
      return '<li><button data-p="' + esc(p.id) + '"><span class="n">' + esc(p.nom) + '</span><span class="m">' + esc(p.commune) + ' (' + esc(p.dept) + ') · ' + esc(s.statut || 'À contacter') +
        (p.pension === 'oui' ? '' : ' · pension à confirmer') + (photosOf(p.id).length ? ' · ' + photosOf(p.id).length + ' photo(s)' : '') + '</span><span class="s">' + (s.note ? s.note + ' / 5' : '') + '</span></button></li>';
    }).join('') + '</ul>' : '<p class="empty">Aucune pension avec ces filtres.</p>') +
    (reps.length ? '<div class="sec"><h3>Vos repères</h3><ul class="list">' + reps.map(r => '<li><button data-r="' + esc(r.id) + '"><span class="n">' + esc(r.nom) + '</span><span class="m">' + esc((RTYPES[r.type] || RTYPES.autre).label) + '</span></button></li>').join('') + '</ul></div>' : '');
  openSheet(rows.length + ' pension' + (rows.length > 1 ? 's' : ''), filterSummary(), html, { kind: 'list' });
  const q = $('l-q'); q.value = S.filters.q;
  q.oninput = () => { S.filters.q = q.value; store.set('filters', S.filters); clearTimeout(q._t); q._t = setTimeout(() => { openList(true); const n = $('l-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  $('sheetBody').querySelectorAll('[data-p]').forEach(b => b.onclick = () => openPension(b.dataset.p));
  $('sheetBody').querySelectorAll('[data-r]').forEach(b => b.onclick = () => openRepere(b.dataset.r));
}
function filterSummary() {
  const f = S.filters, out = [];
  if (f.region) out.push(f.region);
  if (f.dept) out.push(depName(f.dept));
  if (f.zones.length) out.push(f.zones.join(', '));
  if (f.noteMin) out.push('note ≥ ' + f.noteMin);
  if (f.statut) out.push(f.statut);
  if (f.confirmed) out.push('pension confirmée');
  if (f.box) out.push('box + paddock');
  if (f.anes) out.push('ânes');
  if (f.foin) out.push('foin');
  if (f.q) out.push('« ' + f.q + ' »');
  return out.length ? 'Filtres : ' + out.join(' · ') : 'Aucun filtre';
}

function openFilters() {
  const f = S.filters;
  const regions = [...new Set(depFeatures().map(x => REGIONS[x.properties.code]).filter(Boolean))].sort();
  const deps = depFeatures().filter(x => !f.region || REGIONS[x.properties.code] === f.region).sort((a, b) => a.properties.code.localeCompare(b.properties.code));
  const zones = [...new Set(S.pensions.map(p => p.zone))];
  // zones frontalières de la Suisse romande : celles des pensions ajoutées pour la frontière, plus le Chablais
  const fz = [...new Set(S.pensions.filter(p => p.dist_suisse_km != null).map(p => p.zone).concat(zones.includes('Chablais') ? ['Chablais'] : []))];
  const fzOn = fz.length && fz.every(z => f.zones.includes(z)) && f.zones.length === fz.length;
  const sw = (k, label) => '<label class="switch">' + label + '<input type="checkbox" data-sw="' + k + '"' + (f[k] ? ' checked' : '') + '></label>';
  const html =
    '<div class="field" style="margin-top:0"><label for="ff-region">Région</label><select id="ff-region"><option value="">Toutes les régions</option>' +
    regions.map(r => '<option' + (f.region === r ? ' selected' : '') + '>' + esc(r) + '</option>').join('') + '</select></div>' +
    '<div class="field"><label for="ff-dept">Département</label><select id="ff-dept"><option value="">Tous les départements</option>' +
    deps.map(d => '<option value="' + esc(d.properties.code) + '"' + (f.dept === d.properties.code ? ' selected' : '') + '>' + esc(d.properties.code + ' · ' + d.properties.nom) + '</option>').join('') + '</select></div>' +
    '<div class="field"><span class="flabel">Zones de recherche</span><div class="chips">' +
    (fz.length ? '<button class="chip' + (fzOn ? ' on' : '') + '" id="ff-fz">Toutes les zones frontalières (Suisse)</button>' : '') +
    zones.map(z => '<button class="chip' + (f.zones.includes(z) ? ' on' : '') + '" data-z="' + esc(z) + '">' + esc(z) + '</button>').join('') + '</div></div>' +
    '<div class="field"><span class="flabel">Note minimale d’Élodie</span><div class="seg" id="ff-note">' +
    [0, 1, 2, 3, 4, 5].map(n => '<button data-n="' + n + '" class="' + (f.noteMin === n ? 'on' : '') + '">' + (n ? n + '+' : 'Toutes') + '</button>').join('') + '</div></div>' +
    (f.noteMin ? sw('keepUnrated', 'Garder aussi les pensions pas encore notées') : '') +
    '<div class="field"><label for="ff-statut">Où on en est</label><select id="ff-statut"><option value="">Tous</option>' +
    STATUTS.map(x => '<option' + (f.statut === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>' +
    '<div class="sec">' + sw('confirmed', 'Pension confirmée seulement') + sw('box', 'Box + paddock confirmé') +
    sw('anes', 'Accepte les ânes') + sw('foin', 'Fait son foin sur place') + sw('showReperes', 'Afficher vos repères') + '</div>' +
    '<p class="small">' + S.pensions.filter(passes).length + ' pensions sur ' + S.pensions.length + ' correspondent.</p>' +
    '<div class="actions"><button class="btn pri" id="ff-see">Voir sur la carte</button><button class="btn" id="ff-list">Voir la liste</button><button class="btn" id="ff-reset">Tout réinitialiser</button></div>';
  openSheet('Filtres', '', html, { kind: 'filters' });
  const apply = (zoom) => { store.set('filters', S.filters); renderMarkers(); openFilters(); if (zoom) zoomToFilter(); };
  $('ff-region').onchange = e => { f.region = e.target.value; if (f.dept && REGIONS[f.dept] !== f.region) f.dept = ''; apply(true); };
  $('ff-dept').onchange = e => { f.dept = e.target.value; apply(true); };
  $('ff-statut').onchange = e => { f.statut = e.target.value; apply(); };
  $('sheetBody').querySelectorAll('[data-z]').forEach(b => b.onclick = () => {
    const z = b.dataset.z; f.zones = f.zones.includes(z) ? f.zones.filter(x => x !== z) : f.zones.concat(z); apply(true);
  });
  const fzb = $('ff-fz'); if (fzb) fzb.onclick = () => { f.zones = fzOn ? [] : fz.slice(); apply(true); };
  $('ff-note').querySelectorAll('[data-n]').forEach(b => b.onclick = () => { f.noteMin = +b.dataset.n; apply(); });
  $('sheetBody').querySelectorAll('[data-sw]').forEach(c => c.onchange = () => { f[c.dataset.sw] = c.checked; apply(); });
  $('ff-see').onclick = () => { closeSheet(); zoomToFilter(); };
  $('ff-list').onclick = () => openList();
  $('ff-reset').onclick = () => { S.filters = Object.assign({}, DEF_FILTERS); store.set('filters', S.filters); renderMarkers(); openFilters(); fitAll(); };
}
function zoomToFilter() {
  const f = S.filters;
  if (f.dept || f.region) {
    const feats = depFeatures().filter(x => f.dept ? x.properties.code === f.dept : REGIONS[x.properties.code] === f.region);
    if (feats.length) { map.fitBounds(L.geoJSON({ type: 'FeatureCollection', features: feats }).getBounds(), { padding: [20, 20] }); return; }
  }
  const pts = S.pensions.filter(passes).map(p => { const q = pPos(p); return [q.lat, q.lng]; });
  if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 12 });
}

function openData() {
  const pend = S.queue.length;
  const last = S.lastSync ? new Date(S.lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais';
  const legend = [['n0', '', 'Pas encore notée'], ['n2', '2', 'Note 1 ou 2'], ['n3', '3', 'Note 3'], ['n5', '5', 'Note 4 ou 5'], ['n0 approx', '', 'Pointillés : position approximative'], ['n3 out', '', 'Grisée : écartée']];
  const html =
    '<div class="sec" style="margin-top:0"><h3>Enregistrement</h3><p style="margin:0">' +
    (REMOTE ? 'Les notes et les repères sont partagés entre vos téléphones. Dernière synchronisation : ' + esc(last) + '.' +
      (pend ? ' <strong>' + pend + ' modification(s) en attente</strong> : elles partiront dès que la connexion revient.' : '') +
      (S.syncErr ? '<br><span style="color:var(--red)">Problème : ' + esc(S.syncErr) + '</span>' : '')
      : '<strong>Mode local</strong> : les notes restent sur ce téléphone. Pour les partager, il faut renseigner Supabase dans config.js (voir le guide).') +
    '</p>' + (REMOTE ? '<div class="actions"><button class="btn pri" id="d-sync">Synchroniser maintenant</button></div>' : '') + '</div>' +
    '<div class="sec"><h3>Fichier de sauvegarde</h3><p style="margin:0">Télécharge toutes les notes et tous les repères dans un fichier. Tu peux le réimporter plus tard, ici ou sur un autre téléphone.</p>' +
    '<div class="actions"><button class="btn hay" id="d-exp">Exporter une sauvegarde</button><button class="btn" id="d-imp">Importer une sauvegarde</button></div></div>' +
    '<div class="sec"><h3>Données</h3><p style="margin:0">' + esc(S.meta.lot || '') + ' : ' + S.pensions.length + ' pensions, recherche du ' + esc(fmtDate(S.meta.maj)) +
    '. ' + Object.values(S.suivi).filter(s => s.note).length + ' notée(s), ' + S.reperes.length + ' repère(s), ' + S.photos.length + ' photo(s).</p></div>' +
    '<div class="sec"><h3>Légende</h3><ul class="list">' + legend.map(([c, t, l]) => '<li style="display:flex;gap:12px;align-items:center;padding:6px 0"><span class="pm ' + c + '" style="flex:none">' + t + '</span>' + l + '</li>').join('') +
    Object.values(RTYPES).map(t => '<li style="display:flex;gap:12px;align-items:center;padding:6px 0"><span class="rm" style="background:' + t.color + ';width:26px;height:26px;flex:none;margin:2px"></span>' + esc(t.label) + '</li>').join('') + '</ul>' +
    '<p class="small">Appui long sur la carte : ajouter un repère à cet endroit. Le bouton en haut à droite de la carte change le fond (carte simple, plan IGN, photo aérienne, relief).</p></div>';
  openSheet('Données et sauvegarde', '', html, { kind: 'data' });
  const sy = $('d-sync'); if (sy) sy.onclick = async () => { sy.disabled = true; await pull(); toast(S.syncErr ? 'Synchronisation impossible' : 'Synchronisé'); openData(); };
  $('d-exp').onclick = exportData;
  $('d-imp').onclick = () => $('importFile').click();
}

/* ---------- enregistrement ---------- */
function enqueue(op) {
  if (op.op === 'suivi' || op.op === 'contact') S.queue = S.queue.filter(o => !(o.op === op.op && o.row.pension_id === op.row.pension_id));
  if (op.op === 'repere' || op.op === 'delRepere') S.queue = S.queue.filter(o => !((o.op === 'repere' && o.row.id === (op.row ? op.row.id : op.id)) || (o.op === 'delRepere' && o.id === (op.row ? op.row.id : op.id))));
  if (!REMOTE) return;
  S.queue.push(op); store.set('queue', S.queue); updateStatus(); flush();
}
function saveSuivi(sid, patch, rerender) {
  const row = Object.assign({}, S.suivi[sid] || {}, patch, { pension_id: sid, updated_at: new Date().toISOString() });
  S.suivi[sid] = row; store.set('suivi', S.suivi);
  enqueue({ op: 'suivi', row: pick(row, SUIVI_COLS) });
  renderMarkers();
  if (rerender) refreshSheetForce(); else { const st = $('saveState'); if (st) st.textContent = saveStateText(sid); }
}
function saveContact(sid, v, rerender) {
  const at = new Date().toISOString();
  S.suivi[sid] = Object.assign({}, S.suivi[sid] || {}, { pension_id: sid, contact: v, updated_at: at });
  store.set('suivi', S.suivi);
  if (!REMOTE) { if (rerender) refreshSheetForce(); return; }
  enqueue({ op: 'contact', row: { pension_id: sid, contact: v, updated_at: at } });
  if (rerender) refreshSheetForce(); else { const st = $('contactState'); if (st) st.textContent = contactStateText(sid); }
}
const CANAUX = ['SMS', 'Email', 'Facebook', 'Instagram', 'WhatsApp', 'Appel', 'Autre'];
function openReply(sid) {
  const p = S.byId[sid], r = !p && sid.startsWith('r:') ? S.reperes.find(x => 'r:' + x.id === sid) : null;
  const nom = p ? p.nom + ' (' + p.commune + ')' : r ? r.nom : '';
  let canal = store.get('lastCanal', 'SMS');
  modal('<h2>Réponse reçue</h2><p class="small" style="margin-top:-6px">' + esc(nom) + '</p>' +
    '<div class="field"><span class="flabel">Reçue par</span><div class="chips" id="rp-canal">' +
    CANAUX.map(c => '<button class="chip' + (c === canal ? ' on' : '') + '" data-c="' + c + '">' + c + '</button>').join('') + '</div></div>' +
    '<div class="field"><label for="rp-txt">Texte de la réponse</label><textarea id="rp-txt" rows="6" placeholder="Colle ici la réponse (appui long > Coller), ou touche le bouton « Coller »"></textarea></div>' +
    '<div class="actions"><button class="btn" id="rp-paste">Coller</button><button class="btn pri" id="rp-ok">Ajouter au commentaire</button><button class="btn" data-close>Annuler</button></div>' +
    '<p class="small">La réponse est ajoutée, datée, à la fin du commentaire. Une fiche « À contacter » passe en « Contactée ».</p>', (root, close) => {
    const ta = root.querySelector('#rp-txt');
    root.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { canal = b.dataset.c; root.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
    root.querySelector('#rp-paste').onclick = async () => {
      try { const t = (await navigator.clipboard.readText() || '').trim(); if (t) ta.value = ta.value ? ta.value.trim() + '\n' + t : t; else toast('Le presse-papiers est vide'); }
      catch (e) { ta.focus(); toast('Fais un appui long dans la zone de texte, puis « Coller »'); }
    };
    root.querySelector('#rp-ok').onclick = () => {
      const txt = ta.value.trim(); if (!txt) { toast('Rien à ajouter'); return; }
      store.set('lastCanal', canal);
      const cur = S.suivi[sid] || {};
      const d = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
      const patch = { commentaire: (cur.commentaire ? cur.commentaire.trim() + '\n\n' : '') + '— ' + d + ' · ' + canal + ' : ' + txt };
      const passe = !cur.statut || cur.statut === 'À contacter';
      if (passe) patch.statut = 'Contactée';
      close(); saveSuivi(sid, patch, true);
      toast(passe ? 'Réponse ajoutée, fiche passée en « Contactée »' : 'Réponse ajoutée au commentaire');
    };
    setTimeout(() => ta.focus(), 60);
  });
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copié : ' + t); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Copié : ' + t); } catch (e2) { toast('Copie impossible'); }
    ta.remove();
  }
}
function bindCopy() { $('sheetBody').querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copyText(b.dataset.copy)); }
function refreshSheetForce() { const a = document.activeElement; if (a && a.blur) a.blur(); refreshSheet(); }
function saveRepere(row) {
  const i = S.reperes.findIndex(r => r.id === row.id);
  if (i >= 0) S.reperes[i] = row; else S.reperes.push(row);
  store.set('reperes', S.reperes);
  enqueue({ op: 'repere', row: pick(row, REP_COLS) });
  renderMarkers();
}
function deleteRepere(id) {
  deletePhotosOf('r:' + id);
  S.reperes = S.reperes.filter(r => r.id !== id); store.set('reperes', S.reperes);
  if (S.suivi['r:' + id]) { delete S.suivi['r:' + id]; store.set('suivi', S.suivi); }
  enqueue({ op: 'delRepere', id });
  closeSheet(); renderMarkers(); toast('Repère supprimé');
}

let flushing = false;
async function rest(path, o) {
  o = o || {};
  const h = { apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' };
  if (/^eyJ/.test(CFG.supabaseAnonKey)) h.Authorization = 'Bearer ' + CFG.supabaseAnonKey; // ancienne clé « anon » (JWT) ; la clé « publishable » passe seule
  if (o.prefer) h.Prefer = o.prefer;
  const r = await fetch(API + path, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined });
  if (!r.ok) { let t = ''; try { t = await r.text(); } catch (e) { /* rien */ } throw new Error('Supabase ' + r.status + ' ' + t.slice(0, 160)); }
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
function keepContactLocal(row) { S.contactsLocal[row.pension_id] = row.contact; store.set('contactsLocal', S.contactsLocal); }
async function flush() {
  if (!REMOTE || flushing || !navigator.onLine && navigator.onLine !== undefined) return;
  flushing = true;
  try {
    while (S.queue.length) {
      const o = S.queue[0];
      if (o.op === 'suivi') await rest('/suivi?on_conflict=pension_id', { method: 'POST', body: [o.row], prefer: 'resolution=merge-duplicates,return=minimal' });
      else if (o.op === 'repere') await rest('/reperes?on_conflict=id', { method: 'POST', body: [o.row], prefer: 'resolution=merge-duplicates,return=minimal' });
      else if (o.op === 'contact') {
        if (S.contactCol === false) keepContactLocal(o.row);
        else {
          try { await rest('/suivi?on_conflict=pension_id', { method: 'POST', body: [o.row], prefer: 'resolution=merge-duplicates,return=minimal' }); S.contactCol = true; }
          catch (e) { if (/\b40[04]\b/.test(e.message) && /contact/i.test(e.message)) { S.contactCol = false; keepContactLocal(o.row); } else throw e; }
        }
      }
      else if (o.op === 'delRepere') {
        await rest('/reperes?id=eq.' + encodeURIComponent(o.id), { method: 'DELETE', prefer: 'return=minimal' });
        await rest('/suivi?pension_id=eq.' + encodeURIComponent('r:' + o.id), { method: 'DELETE', prefer: 'return=minimal' });
      }
      S.queue.shift(); store.set('queue', S.queue);
    }
    S.syncErr = null;
  } catch (e) { S.syncErr = e.message; }
  finally {
    flushing = false; updateStatus();
    const v = S.current, sid = v && (v.kind === 'p' ? v.id : v.kind === 'r' ? 'r:' + v.id : null);
    const st = $('saveState'); if (st && v && v.kind === 'p') st.textContent = saveStateText(v.id);
    const cs = $('contactState'); if (cs && sid) cs.textContent = contactStateText(sid);
  }
}
async function pull() {
  if (!REMOTE) return;
  await flush();
  if (S.queue.length) return;
  try {
    const [su, re] = await Promise.all([rest('/suivi?select=*'), rest('/reperes?select=*&order=created_at.asc')]);
    const m = {}; (su || []).forEach(r => { m[r.pension_id] = r; });
    if ((su || []).length) S.contactCol = su.some(r => Object.prototype.hasOwnProperty.call(r, 'contact'));
    const loc = Object.entries(S.contactsLocal);
    if (S.contactCol === true && loc.length) {
      // la colonne existe désormais : on partage ce qui était resté sur ce téléphone
      loc.forEach(([sid, v]) => { m[sid] = Object.assign(m[sid] || { pension_id: sid }, { contact: v }); S.queue.push({ op: 'contact', row: { pension_id: sid, contact: v, updated_at: new Date().toISOString() } }); });
      S.contactsLocal = {}; store.set('contactsLocal', {}); store.set('queue', S.queue); setTimeout(flush, 0);
    } else loc.forEach(([sid, v]) => { m[sid] = Object.assign(m[sid] || { pension_id: sid }, { contact: v }); });
    S.suivi = m; S.reperes = re || [];
    store.set('suivi', S.suivi); store.set('reperes', S.reperes);
    S.lastSync = new Date().toISOString(); store.set('lastSync', S.lastSync); S.syncErr = null;
    await pullPhotos();
    renderMarkers(); refreshSheet();
  } catch (e) { S.syncErr = e.message; }
  updateStatus();
}
async function pullPhotos() {
  try {
    const ph = await rest('/photos?select=*&order=created_at.asc');
    S.photos = ph || []; store.set('photos', S.photos); S.photosErr = null;
  } catch (e) { S.photosErr = /\b404\b|PGRST205|42P01/.test(e.message) ? 'absent' : 'reseau'; }
}
function updateStatus() {
  const dot = $('dot'), tx = $('statusText');
  let cls = 'ok', t;
  if (!REMOTE) { cls = 'wait'; t = 'Mode local (ce téléphone)'; }
  else if (S.queue.length) { cls = 'wait'; t = S.queue.length + ' envoi(s) en attente'; }
  else if (S.syncErr) { cls = 'err'; t = 'Hors connexion'; }
  else t = 'Partagé · ' + (S.lastSync ? new Date(S.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '…');
  if (S.geoMsg) t += ' · ' + S.geoMsg;
  dot.className = 'dot ' + cls; tx.textContent = t;
}

/* ---------- export / import ---------- */
function exportData() {
  const data = { app: 'carte-pensions', version: 1, exporte_le: new Date().toISOString(), suivi: Object.values(S.suivi), reperes: S.reperes,
    photos: S.photos.map(x => ({ cible: x.cible, legende: x.legende, url: REMOTE ? pubUrl(x.path) : null, created_at: x.created_at })) };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'sauvegarde-carte-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('Sauvegarde téléchargée');
}
$('importFile').onchange = async (e) => {
  const file = e.target.files && e.target.files[0]; e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch (err) { toast('Ce fichier n’est pas une sauvegarde lisible'); return; }
  if (!data || data.app !== 'carte-pensions' || !Array.isArray(data.suivi) || !Array.isArray(data.reperes)) { toast('Ce fichier n’est pas une sauvegarde de la carte'); return; }
  const ok = await confirmBox('Importer ' + data.suivi.length + ' fiche(s) de suivi et ' + data.reperes.length + ' repère(s) ? Les éléments déjà présents avec le même identifiant seront remplacés.', 'Importer');
  if (!ok) return;
  data.suivi.forEach(r => {
    if (!r || typeof r.pension_id !== 'string') return;
    const row = pick(r, SUIVI_COLS);
    if (row.note != null) row.note = Math.max(1, Math.min(5, Math.round(+row.note))) || null;
    S.suivi[row.pension_id] = row; enqueue({ op: 'suivi', row });
  });
  data.reperes.forEach(r => {
    if (!r || typeof r.id !== 'string' || !isFinite(+r.lat) || !isFinite(+r.lng) || !r.nom) return;
    const row = pick(r, REP_COLS); row.lat = +row.lat; row.lng = +row.lng; if (!RTYPES[row.type]) row.type = 'autre';
    const i = S.reperes.findIndex(x => x.id === row.id); if (i >= 0) S.reperes[i] = row; else S.reperes.push(row);
    enqueue({ op: 'repere', row });
  });
  store.set('suivi', S.suivi); store.set('reperes', S.reperes);
  renderMarkers(); refreshSheet(); toast('Sauvegarde importée');
};

/* ---------- modes (ajout, déplacement) ---------- */
function chooseType(latlng, nom) {
  const card = '<h2>Ajouter un repère</h2><p class="small" style="margin-top:0">' + (latlng ? 'À l’endroit appuyé.' : 'Choisis le type, puis touche la carte.') + '</p><div class="chips" style="gap:8px">' +
    Object.entries(RTYPES).map(([k, t]) => '<button class="chip" data-t="' + k + '" style="min-height:48px;font-size:15px">' + esc(t.label) + '</button>').join('') +
    '</div><div class="actions"><button class="btn" data-close>Annuler</button></div>';
  modal(card, (root, close) => {
    root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
      close();
      if (latlng) openRepereForm({ type: b.dataset.t, lat: latlng.lat, lng: latlng.lng, nom: nom || '', fromPlace: !!nom });
      else startMode({ kind: 'add', type: b.dataset.t }, 'Touchez la carte pour placer : ' + RTYPES[b.dataset.t].label);
    });
  });
}
function startMode(m, text) {
  S.mode = m; $('bannerText').textContent = text; $('banner').classList.add('on'); document.body.classList.add('moding'); closeSugg();
  map.getContainer().style.cursor = 'crosshair';
  if (window.innerWidth < 900) { $('sheet').classList.remove('open'); document.body.classList.remove('sheet-open'); }
}
function endMode() { S.mode = null; $('banner').classList.remove('on'); document.body.classList.remove('moding'); map.getContainer().style.cursor = ''; }
$('bannerCancel').onclick = () => { const m = S.mode; endMode(); if (m && m.kind === 'move') { if (m.target === 'p') openPension(m.id, true); else openRepere(m.id, true); } };
function applyMove(m, ll) {
  if (m.target === 'p') { saveSuivi(m.id, { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }); openPension(m.id, true); }
  else { const r = S.reperes.find(x => x.id === m.id); if (r) { saveRepere(Object.assign({}, r, { lat: ll.lat, lng: ll.lng, updated_at: new Date().toISOString() })); openRepere(r.id, true); } }
  $('sheet').classList.add('open'); document.body.classList.add('sheet-open');
  toast('Position enregistrée');
}

/* ---------- boîtes de dialogue, toast ---------- */
function modal(html, bind) {
  const m = $('modal'), c = $('modalCard');
  c.innerHTML = html; m.classList.add('on');
  const close = () => { m.classList.remove('on'); c.innerHTML = ''; m.onclick = null; };
  m.onclick = e => { if (e.target === m) close(); };
  c.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  bind && bind(c, close);
  return close;
}
function confirmBox(text, okLabel) {
  return new Promise(res => {
    modal('<h2>Confirmer</h2><p>' + esc(text) + '</p><div class="actions"><button class="btn pri" data-ok>' + esc(okLabel || 'OK') + '</button><button class="btn" data-no>Annuler</button></div>',
      (root, close) => {
        root.querySelector('[data-ok]').onclick = () => { close(); res(true); };
        root.querySelector('[data-no]').onclick = () => { close(); res(false); };
        $('modal').onclick = e => { if (e.target === $('modal')) { close(); res(false); } };
      });
  });
}
function toast(t) {
  const el = $('toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2200);
}

/* ---------- photos (Supabase Storage) ---------- */
const BUCKET = 'photos';
const ORIGIN = REMOTE ? API.replace(/\/rest\/v1$/, '') : null;
const pubUrl = (path) => ORIGIN + '/storage/v1/object/public/' + BUCKET + '/' + path.split('/').map(encodeURIComponent).join('/');
const cibleKey = (c) => String(c).replace(/[^A-Za-z0-9_-]/g, '_');
const photosOf = (cible) => S.photos.filter(x => x.cible === cible).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
function sHeaders(extra) {
  const h = Object.assign({ apikey: CFG.supabaseAnonKey }, extra || {});
  if (/^eyJ/.test(CFG.supabaseAnonKey)) h.Authorization = 'Bearer ' + CFG.supabaseAnonKey;
  return h;
}
async function upObject(path, blob) {
  const r = await fetch(ORIGIN + '/storage/v1/object/' + BUCKET + '/' + path, {
    method: 'POST', body: blob,
    headers: sHeaders({ 'Content-Type': 'image/jpeg', 'cache-control': 'max-age=31536000', 'x-upsert': 'false' })
  });
  if (!r.ok) { let t = ''; try { t = await r.text(); } catch (e) { /* rien */ } throw new Error('envoi refusé (' + r.status + ') ' + t.slice(0, 120)); }
}
async function delObjects(paths) {
  const r = await fetch(ORIGIN + '/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: sHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) throw new Error('suppression refusée (' + r.status + ')');
  let j = null; try { j = await r.json(); } catch (e) { /* rien */ }
  return Array.isArray(j) ? j.length : null;
}
async function loadImage(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* on essaie autrement */ } }
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(u); res(img); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('format de photo illisible (HEIC ?)')); };
    img.src = u;
  });
}
function toJpeg(src, max, q) {
  const w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height;
  const k = Math.min(1, max / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(src, 0, 0, w, h);
  return new Promise((res, rej) => c.toBlob(b => b ? res({ blob: b, w, h }) : rej(new Error('conversion impossible')), 'image/jpeg', q));
}
function phStateText(cible) {
  const u = S.uploading;
  if (u && u.cible === cible) return 'Envoi ' + Math.min(u.done + 1, u.total) + ' / ' + u.total + '… garde la page ouverte.';
  if (S.phNote && S.phNote.cible === cible) return S.phNote.text;
  return '';
}
function photosHTML(cible) {
  let h = '<div class="sec" id="ph-sec"><h3>Photos';
  if (!REMOTE) return h + '</h3><p class="small" style="margin:0">Les photos ont besoin de la base partagée (Supabase, dans config.js).</p></div>';
  if (S.photosErr === 'absent') return h + '</h3><p class="small" style="margin:0">Photos pas encore activées : il faut lancer le script <b>supabase-photos.sql</b> dans Supabase (voir le guide).</p></div>';
  const list = photosOf(cible);
  h += (list.length ? ' (' + list.length + ')' : '') + '</h3>';
  if (list.length) h += '<div class="ph-grid">' + list.map((x, i) => '<button class="ph" data-ph="' + i + '" aria-label="Voir la photo ' + (i + 1) + (x.legende ? ' : ' + esc(x.legende) : '') + '"><img loading="lazy" decoding="async" src="' + esc(pubUrl(x.thumb)) + '" alt=""></button>').join('') + '</div>';
  else h += '<p class="small" style="margin:0">Pas encore de photo.</p>';
  h += '<div class="actions" style="margin-top:10px"><button class="btn" id="ph-add"' + (S.uploading ? ' disabled' : '') + '>' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>Ajouter des photos</button></div>' +
    '<div class="small" id="ph-state" aria-live="polite">' + esc(phStateText(cible)) + '</div></div>';
  return h;
}
function bindPhotos(cible) {
  const sec = $('ph-sec'); if (!sec) return;
  sec.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => openViewer(cible, +b.dataset.ph));
  const add = $('ph-add');
  if (add) add.onclick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.hidden = true;
    inp.onchange = () => { const f = Array.from(inp.files || []); inp.remove(); if (f.length) addPhotos(cible, f); };
    document.body.appendChild(inp); inp.click();
  };
}
function renderPhotos(cible) {
  const sec = $('ph-sec');
  const v = S.current;
  const cur = v && (v.kind === 'p' ? v.id : v.kind === 'r' ? 'r:' + v.id : null);
  if (!sec || cur !== cible) return;
  sec.outerHTML = photosHTML(cible);
  bindPhotos(cible);
}
async function addPhotos(cible, files) {
  if (S.uploading) { toast('Un envoi est déjà en cours'); return; }
  if (navigator.onLine === false) { toast('Pas de connexion : les photos ne peuvent pas être envoyées maintenant'); return; }
  S.phNote = null;
  S.uploading = { cible, done: 0, total: files.length, fail: 0, err: '' };
  renderPhotos(cible);
  for (const f of files) {
    try {
      if (f.type && !/^image\//.test(f.type)) throw new Error('ce n’est pas une image');
      const img = await loadImage(f);
      const full = await toJpeg(img, 1600, 0.8), th = await toJpeg(img, 420, 0.72);
      if (img.close) img.close();
      const id = uuid(), base = cibleKey(cible) + '/' + id, now = new Date().toISOString();
      const row = { id, cible, path: base + '.jpg', thumb: base + '-t.jpg', legende: null, w: full.w, h: full.h, created_at: now, updated_at: now };
      await upObject(row.path, full.blob);
      try {
        await upObject(row.thumb, th.blob);
        await rest('/photos', { method: 'POST', body: [row], prefer: 'return=minimal' });
      } catch (e) { delObjects([row.path, row.thumb]).catch(() => {}); throw e; }
      S.photos.push(row); store.set('photos', S.photos);
    } catch (e) { S.uploading.fail++; S.uploading.err = e.message; }
    S.uploading.done++;
    const st = $('ph-state'); if (st) st.textContent = phStateText(cible);
  }
  const u = S.uploading; S.uploading = null;
  const ok = u.total - u.fail;
  if (u.fail) S.phNote = { cible, text: (ok ? ok + ' photo(s) ajoutée(s), ' : '') + u.fail + ' non envoyée(s) : ' + u.err };
  toast(u.fail ? (ok ? ok + ' ajoutée(s), ' + u.fail + ' en échec' : 'Envoi impossible') : (ok > 1 ? ok + ' photos ajoutées' : 'Photo ajoutée'));
  renderPhotos(cible); renderMarkers();
}
async function deletePhoto(x) {
  let warn = false;
  try { const n = await delObjects([x.path, x.thumb]); if (n === 0) warn = true; } catch (e) { warn = true; }
  await rest('/photos?id=eq.' + encodeURIComponent(x.id), { method: 'DELETE', prefer: 'return=minimal' });
  S.photos = S.photos.filter(p => p.id !== x.id); store.set('photos', S.photos);
  return warn;
}
async function deletePhotosOf(cible) {
  const list = photosOf(cible); if (!list.length || !REMOTE) return;
  try {
    await delObjects(list.flatMap(x => [x.path, x.thumb])).catch(() => {});
    await rest('/photos?cible=eq.' + encodeURIComponent(cible), { method: 'DELETE', prefer: 'return=minimal' });
    S.photos = S.photos.filter(p => p.cible !== cible); store.set('photos', S.photos);
  } catch (e) { /* elles resteront rattachées à un repère disparu ; sans conséquence visible */ }
}
async function setLegende(x, legende) {
  const now = new Date().toISOString();
  await rest('/photos?id=eq.' + encodeURIComponent(x.id), { method: 'PATCH', body: { legende, updated_at: now }, prefer: 'return=minimal' });
  x.legende = legende; x.updated_at = now; store.set('photos', S.photos);
}

/* visionneuse plein écran */
const V = { cible: null, i: 0, hist: false };
function openViewer(cible, i) {
  V.cible = cible; V.i = i;
  $('viewer').classList.add('on'); $('viewer').setAttribute('aria-hidden', 'false');
  if (!V.hist) { try { history.pushState({ viewer: 1 }, ''); V.hist = true; } catch (e) { /* rien */ } }
  showPhoto();
}
function closeViewer(fromPop) {
  if (!$('viewer').classList.contains('on')) return;
  $('viewer').classList.remove('on'); $('viewer').setAttribute('aria-hidden', 'true'); $('vImg').removeAttribute('src');
  if (V.hist) { V.hist = false; if (!fromPop) { try { history.back(); } catch (e) { /* rien */ } } }
  renderPhotos(V.cible);
}
window.addEventListener('popstate', () => { if ($('viewer').classList.contains('on')) closeViewer(true); });
function showPhoto() {
  const list = photosOf(V.cible);
  if (!list.length) { closeViewer(); return; }
  V.i = (V.i + list.length) % list.length;
  const x = list[V.i], img = $('vImg');
  $('vCount').textContent = (V.i + 1) + ' / ' + list.length;
  $('vCap').textContent = x.legende || '';
  $('vOpen').href = pubUrl(x.path);
  $('vPrev').hidden = $('vNext').hidden = list.length < 2;
  $('vLoad').hidden = false;
  img.src = pubUrl(x.thumb);
  const full = new Image();
  full.onload = () => { if (photosOf(V.cible)[V.i] === x) { img.src = full.src; $('vLoad').hidden = true; } };
  full.onerror = () => { $('vLoad').textContent = 'Photo indisponible'; };
  $('vLoad').textContent = 'Chargement…';
  full.src = pubUrl(x.path);
}
$('vClose').onclick = () => closeViewer();
$('vPrev').onclick = () => { V.i--; showPhoto(); };
$('vNext').onclick = () => { V.i++; showPhoto(); };
(() => {
  let x0 = null, y0 = 0;
  const st = $('vStage');
  st.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
  st.addEventListener('pointerup', e => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { V.i += dx < 0 ? 1 : -1; showPhoto(); }
  });
  st.addEventListener('pointercancel', () => { x0 = null; });
})();
document.addEventListener('keydown', e => {
  if (!$('viewer').classList.contains('on') || $('modal').classList.contains('on')) return;
  if (e.key === 'ArrowLeft') { V.i--; showPhoto(); } else if (e.key === 'ArrowRight') { V.i++; showPhoto(); }
});
$('vEdit').onclick = () => {
  const x = photosOf(V.cible)[V.i]; if (!x) return;
  modal('<h2>Légende</h2><div class="field" style="margin-top:0"><input type="text" id="vl-in" maxlength="200" placeholder="ex. Les box, côté manège"></div>' +
    '<div class="actions"><button class="btn pri" id="vl-ok">Enregistrer</button><button class="btn" data-close>Annuler</button></div>', (root, close) => {
    const inp = root.querySelector('#vl-in'); inp.value = x.legende || ''; setTimeout(() => inp.focus(), 50);
    const ok = async () => {
      const v = inp.value.trim() || null; close();
      try { await setLegende(x, v); showPhoto(); toast('Légende enregistrée'); } catch (e) { toast('Légende non enregistrée (connexion ?)'); }
    };
    root.querySelector('#vl-ok').onclick = ok;
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
};
$('vDel').onclick = async () => {
  const x = photosOf(V.cible)[V.i]; if (!x) return;
  if (!await confirmBox('Supprimer cette photo pour vous deux ?', 'Supprimer')) return;
  try {
    const warn = await deletePhoto(x);
    toast(warn ? 'Photo retirée (le fichier n’a pas pu être effacé de Supabase)' : 'Photo supprimée');
    renderMarkers(); showPhoto();
  } catch (e) { toast('Suppression impossible (connexion ?)'); }
};

/* ---------- recherche d'adresse ---------- */
// Si index.html n'a pas encore été mis à jour, on ajoute les éléments manquants pour que rien ne plante.
if (!$('q')) document.body.insertAdjacentHTML('beforeend', '<div class="search" id="search" hidden><div class="box"><input type="search" id="q"><button class="x" id="qClear" hidden>×</button></div><div class="sugg" id="sugg"></div></div>');
if (!$('routeChip')) document.body.insertAdjacentHTML('beforeend', '<div class="routechip" id="routeChip" hidden><button id="routeChipOpen"></button><button id="routeChipClose">×</button></div>');
const GEOPF = 'https://data.geopf.fr';
let searchMarker = null, sTimer = null, sAbort = null;
const pinIcon = L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [30, 30], iconAnchor: [15, 30] });
async function addrSearch(q, signal) {
  const u = GEOPF + '/geocodage/completion/?text=' + encodeURIComponent(q) + '&maximumResponses=8';
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), seen = new Set(), out = [];
  (j.results || []).forEach(x => {
    if (typeof x.x !== 'number' || typeof x.y !== 'number' || !x.fulltext) return;
    const k = norm(x.fulltext.split(',')[0]) + '|' + (x.zipcode || '');
    if (seen.has(k)) return; seen.add(k);
    out.push({ nom: x.fulltext, kind: x.kind || '', lat: x.y, lng: x.x });
  });
  return out.slice(0, 6);
}
function localSearch(q) {
  const out = [], seen = new Set();
  const push = (t, id, nom, sub) => { if (!seen.has(t + id)) { seen.add(t + id); out.push({ t, id, nom, sub }); } };
  const sOf = (sid) => S.suivi[sid] || {};
  const rlab = (r) => (RTYPES[r.type] || RTYPES.autre).label;
  if (isTelQuery(q)) {
    const qd = telQuery(q);
    S.pensions.forEach(p => {
      const s = sOf(p.id);
      if (p.tel && digitsOf(p.tel).includes(qd)) push('p', p.id, p.nom, '☎ ' + p.tel + ' · ' + p.commune);
      else if (s.contact && digitsOf(s.contact).includes(qd)) push('p', p.id, p.nom, '☎ contact trouvé · ' + p.commune);
      else if (s.commentaire && digitsOf(s.commentaire).includes(qd)) push('p', p.id, p.nom, 'numéro cité dans le commentaire · ' + p.commune);
    });
    S.reperes.forEach(r => { const s = sOf('r:' + r.id); if (digitsOf([s.contact, s.commentaire, r.description].join(' ')).includes(qd)) push('r', r.id, r.nom, '☎ ' + rlab(r)); });
    return out.slice(0, 8);
  }
  if (q.includes('@')) {
    const ql = q.toLowerCase();
    S.pensions.forEach(p => {
      const s = sOf(p.id);
      if (p.email && p.email.toLowerCase().includes(ql)) push('p', p.id, p.nom, '✉ ' + p.email + ' · ' + p.commune);
      else if (s.contact && s.contact.toLowerCase().includes(ql)) push('p', p.id, p.nom, '✉ contact trouvé · ' + p.commune);
      else if (s.commentaire && s.commentaire.toLowerCase().includes(ql)) push('p', p.id, p.nom, 'email cité dans le commentaire · ' + p.commune);
    });
    S.reperes.forEach(r => { const s = sOf('r:' + r.id); if ([s.contact, s.commentaire, r.description].join(' ').toLowerCase().includes(ql)) push('r', r.id, r.nom, '✉ ' + rlab(r)); });
    return out.slice(0, 8);
  }
  const toks = norm(q).split(/[\s,;]+/).filter(Boolean);
  const has = (txt) => { const n = norm(txt); return toks.every(t => n.includes(t)); };
  S.pensions.forEach(p => { if (has(p.nom + ' ' + p.commune)) push('p', p.id, p.nom, p.commune + ' · ' + p.zone); });
  S.reperes.forEach(r => { if (has(r.nom)) push('r', r.id, r.nom, rlab(r)); });
  if (q.length >= 3) {
    S.pensions.forEach(p => {
      const s = sOf(p.id);
      if (s.contact && has(s.contact)) push('p', p.id, p.nom, 'dans les contacts trouvés · ' + p.commune);
      else if (s.commentaire && has(s.commentaire)) push('p', p.id, p.nom, 'dans le commentaire · ' + p.commune);
    });
  }
  return out.slice(0, 8);
}
function closeSugg() { $('sugg').classList.remove('on'); $('sugg').innerHTML = ''; }
function renderSugg(local, addr, msg) {
  S.sugg = local.concat(addr || []);
  let h = '';
  if (local.length) h += '<h4>Sur la carte</h4>' + local.map((x, i) => '<button data-i="' + i + '">' + esc(x.nom) + '<small>' + esc(x.sub) + '</small></button>').join('');
  if (addr && addr.length) h += '<h4>Adresses et lieux</h4>' + addr.map((x, i) => '<button data-i="' + (local.length + i) + '">' + esc(x.nom) + '</button>').join('');
  if (msg) h += '<div class="msg">' + esc(msg) + '</div>';
  $('sugg').innerHTML = h; $('sugg').classList.toggle('on', !!h);
  $('sugg').querySelectorAll('[data-i]').forEach(b => b.onclick = () => pickSugg(S.sugg[+b.dataset.i]));
}
function runSearch() {
  const q = $('q').value.trim();
  $('qClear').hidden = !q;
  clearTimeout(sTimer); if (sAbort) sAbort.abort();
  if (q.length < 2) { closeSugg(); return; }
  const local = localSearch(q);
  if (isTelQuery(q) || q.includes('@')) {
    const tel = isTelQuery(q);
    renderSugg(local, [], local.length ? '' : tel
      ? (telQuery(q).length < 6 ? 'Continue à taper le numéro…' : 'Aucune fiche avec ce numéro. S’il vient de « Chercher le numéro », note-le dans « Contacts trouvés » sur la fiche : la prochaine fois, la recherche le trouvera.')
      : 'Aucune fiche avec cet email. Tu peux le noter dans « Contacts trouvés » sur la bonne fiche.');
    return;
  }
  if (/^[\d\s.+()\/-]+$/.test(q)) { renderSugg(local, [], local.length ? '' : 'Continue à taper le numéro…'); return; }
  if (q.length < 3) { renderSugg(local, [], local.length ? '' : 'Continue à taper…'); return; }
  renderSugg(local, [], 'Recherche des adresses…');
  sTimer = setTimeout(async () => {
    sAbort = new AbortController();
    try { const a = await addrSearch(q, sAbort.signal); renderSugg(local, a, a.length || local.length ? '' : 'Aucun résultat.'); }
    catch (e) { if (e.name !== 'AbortError') renderSugg(local, [], 'Recherche d’adresse indisponible (pas de connexion ?).'); }
  }, 300);
}
$('q').addEventListener('input', runSearch);
$('q').addEventListener('focus', () => { if ($('q').value.trim().length >= 2) runSearch(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && S.sugg && S.sugg.length) { e.preventDefault(); pickSugg(S.sugg[0]); } });
$('qClear').onclick = () => { $('q').value = ''; $('qClear').hidden = true; closeSugg(); clearPlace(); };
document.addEventListener('pointerdown', e => { if (!$('search').contains(e.target)) closeSugg(); });
function pickSugg(x) {
  if (!x) return;
  closeSugg(); $('q').blur();
  if (x.t === 'p') { clearPlace(); openPension(x.id); return; }
  if (x.t === 'r') { clearPlace(); openRepere(x.id); return; }
  showPlace(x);
}
function showPlace(pl) {
  S.place = pl;
  if (searchMarker) searchMarker.setLatLng([pl.lat, pl.lng]);
  else { searchMarker = L.marker([pl.lat, pl.lng], { icon: pinIcon, zIndexOffset: 800, title: pl.nom }).addTo(map); searchMarker.on('click', () => S.place && openPlace(S.place)); }
  const z = pl.kind === 'housenumber' ? 17 : pl.kind === 'street' ? 16 : /commune|administratif|municipality/.test(pl.kind) ? 13 : 15;
  map.setView([pl.lat, pl.lng], z);
  openPlace(pl);
}
function clearPlace() { if (searchMarker) { map.removeLayer(searchMarker); searchMarker = null; } S.place = null; }
function openPlace(pl) {
  const html = '<p style="margin-top:0">' + esc(pl.nom) + '</p>' +
    '<div class="actions"><button class="btn pri" id="pl-add">Ajouter comme repère</button>' +
    '<button class="btn hay" id="pl-route">Itinéraire jusqu’ici</button>' +
    '<button class="btn" id="pl-start">Choisir comme point de départ</button>' +
    '<button class="btn" id="pl-clear">Retirer le point</button></div>' +
    '<p class="small">Point de départ : chaque fiche de pension affichera le temps de trajet depuis cette adresse.</p>';
  openSheet('Adresse trouvée', '', html, { kind: 'place' });
  $('pl-add').onclick = () => chooseType({ lat: pl.lat, lng: pl.lng }, pl.nom);
  $('pl-route').onclick = () => openRoute({ nom: pl.nom, lat: pl.lat, lng: pl.lng, back: { kind: 'place' } });
  $('pl-start').onclick = () => { setStart({ src: 'addr', nom: pl.nom, lat: pl.lat, lng: pl.lng }); toast('Point de départ enregistré'); };
  $('pl-clear').onclick = () => { clearPlace(); $('q').value = ''; $('qClear').hidden = true; closeSheet(); };
}

/* ---------- itinéraire ---------- */
const routeLayer = L.layerGroup().addTo(map);
const RCACHE = {};
const PROFILES = { car: { label: 'Voiture', gm: 'driving', txt: 'en voiture' }, pedestrian: { label: 'À pied', gm: 'walking', txt: 'à pied' } };
const fmtKm = km => (km < 10 ? km.toFixed(1) : String(Math.round(km))).replace('.', ',') + ' km';
const fmtMin = m => { m = Math.max(1, Math.round(m)); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : ''); };
const ll6 = p => (+p.lng).toFixed(6) + ',' + (+p.lat).toFixed(6);
async function computeRoute(a, b, profile) {
  const key = ll6(a) + '>' + ll6(b) + '>' + profile;
  if (RCACHE[key]) return RCACHE[key];
  const u = GEOPF + '/navigation/itineraire?resource=bdtopo-osrm&profile=' + profile + '&optimization=fastest' +
    '&start=' + ll6(a) + '&end=' + ll6(b) + '&geometryFormat=geojson&getSteps=false&distanceUnit=kilometer&timeUnit=minute';
  const r = await fetch(u);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.geometry || !Array.isArray(j.geometry.coordinates) || typeof j.distance !== 'number') throw new Error('réponse sans trajet');
  return (RCACHE[key] = { km: j.distance, min: j.duration, coords: j.geometry.coordinates });
}
function getStart() {
  const s = store.get('routeStart', null);
  if (!s) return null;
  if (s.src === 'rep') { const r = S.reperes.find(x => x.id === s.id); return r ? { src: 'rep', id: r.id, nom: r.nom, lat: +r.lat, lng: +r.lng } : null; }
  return s;
}
function setStart(s) { store.set('routeStart', s.src === 'rep' ? { src: 'rep', id: s.id, nom: s.nom } : s); }
function profile() { return PROFILES[store.get('routeProfile', 'car')] ? store.get('routeProfile', 'car') : 'car'; }
function gmapsLink(a, b, prof) {
  return 'https://www.google.com/maps/dir/?api=1' + (a && a.src !== 'gps' ? '&origin=' + (+a.lat).toFixed(6) + ',' + (+a.lng).toFixed(6) : '') +
    '&destination=' + (+b.lat).toFixed(6) + ',' + (+b.lng).toFixed(6) + '&travelmode=' + PROFILES[prof].gm;
}
function drawRoute(res, a, b, prof) {
  routeLayer.clearLayers();
  const ll = res.coords.map(c => [c[1], c[0]]);
  L.polyline(ll, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(routeLayer);
  L.polyline(ll, { color: '#1f5fb4', weight: 5, opacity: .95, interactive: false }).addTo(routeLayer);
  L.circleMarker([a.lat, a.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#1f5fb4', fillOpacity: 1 }).bindTooltip('Départ : ' + a.nom).addTo(routeLayer);
  S.route = { a, b, prof, res };
  $('routeChipOpen').textContent = (prof === 'car' ? '🚗 ' : '🚶 ') + fmtMin(res.min) + ' · ' + fmtKm(res.km);
  $('routeChip').classList.add('on');
  const bounds = L.latLngBounds(ll);
  if (window.innerWidth < 900) {
    const h = $('sheet').classList.contains('open') ? $('sheet').getBoundingClientRect().height : 0;
    map.fitBounds(bounds, { paddingTopLeft: [24, 120], paddingBottomRight: [24, h + 24], maxZoom: 15 });
  } else map.fitBounds(bounds, { paddingTopLeft: [40, 110], paddingBottomRight: [460, 40], maxZoom: 15 });
}
let RGEN = 0; // chaque calcul a un numéro : un calcul arrivé après « Effacer » est ignoré
function clearRoute(forget) {
  RGEN++;
  routeLayer.clearLayers(); S.route = null; $('routeChip').classList.remove('on');
  if (forget) store.set('routeStart', null);
}
function forgetTrips() {
  clearRoute(true);
  const v = S.current;
  if (v && (v.kind === 'p' || v.kind === 'r')) refreshSheetForce();
  toast('Trajet effacé');
}
$('routeChipClose').onclick = forgetTrips;
$('routeChipOpen').onclick = () => { if (S.route) openRoute(S.route.b); };
function locateMe() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('géolocalisation absente'));
    navigator.geolocation.getCurrentPosition(p => res({ src: 'gps', nom: 'Ma position', lat: p.coords.latitude, lng: p.coords.longitude }),
      () => rej(new Error('position refusée ou indisponible')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
function openRoute(dest) {
  const st = getStart(), prof = profile();
  const reps = S.reperes.filter(r => !(Math.abs(r.lat - dest.lat) < 1e-6 && Math.abs(r.lng - dest.lng) < 1e-6))
    .sort((x, y) => (x.type === 'logement' ? 0 : x.type === 'travail' ? 1 : 2) - (y.type === 'logement' ? 0 : y.type === 'travail' ? 1 : 2) || x.nom.localeCompare(y.nom, 'fr'));
  const isOn = (src, id) => st && st.src === src && (src !== 'rep' || st.id === id);
  const chips = '<button class="chip' + (isOn('gps') ? ' on' : '') + '" data-s="gps">Ma position</button>' +
    reps.map(r => '<button class="chip' + (isOn('rep', r.id) ? ' on' : '') + '" data-s="rep" data-id="' + esc(r.id) + '">' + esc(r.nom) + '</button>').join('') +
    (st && st.src === 'addr' ? '<button class="chip on" data-s="addr-cur">' + esc(st.nom.length > 40 ? st.nom.slice(0, 38) + '…' : st.nom) + '</button>' : '') +
    '<button class="chip" data-s="addr">Une autre adresse…</button>';
  const html = '<div class="field" style="margin-top:0"><span class="flabel">Départ</span><div class="chips" id="rt-start">' + chips + '</div></div>' +
    '<div class="field" id="rt-addr" hidden><label for="rt-q">Adresse de départ</label><input type="search" id="rt-q" placeholder="ex. 12 rue de la Gare, Vizille" autocomplete="off"><div class="sugg" id="rt-sugg" style="box-shadow:none"></div></div>' +
    '<div class="field"><span class="flabel">Moyen</span><div class="seg" id="rt-prof">' +
    Object.entries(PROFILES).map(([k, v]) => '<button data-p="' + k + '" class="' + (k === prof ? 'on' : '') + '">' + v.label + '</button>').join('') + '</div></div>' +
    '<div class="rt-res" id="rt-res">' + (st ? 'Calcul…' : 'Choisis un point de départ.') + '</div>' +
    '<div class="actions"><a class="btn hay" id="rt-gps" target="_blank" rel="noopener">Ouvrir dans Google Maps</a>' +
    '<button class="btn" id="rt-clear">Effacer le trajet</button>' +
    (dest.back ? '<button class="btn" id="rt-back">Retour à la fiche</button>' : '') + '</div>' +
    '<p class="small">Trajet calculé par l’IGN (Géoplateforme), sans les bouchons. Le point de départ choisi est gardé : chaque fiche affiche le temps de trajet depuis ce point, jusqu’à ce que tu touches « Effacer le trajet ».</p>';
  openSheet('Itinéraire', 'Vers : ' + dest.nom, html, { kind: 'route', dest });
  const body = $('sheetBody');
  const setGps = (a) => { $('rt-gps').href = gmapsLink(a, dest, profile()); };
  setGps(st);
  const run = async (a) => {
    const g = ++RGEN;
    $('rt-res').textContent = 'Calcul…'; setGps(a);
    try {
      const res = await computeRoute(a, dest, profile());
      if (g !== RGEN || !S.current || S.current.kind !== 'route' || S.current.dest !== dest) return;
      $('rt-res').innerHTML = '<b>' + fmtMin(res.min) + '</b> · ' + fmtKm(res.km) + ' ' + PROFILES[profile()].txt + '<br><span class="small">Depuis : ' + esc(a.nom) + '</span>';
      drawRoute(res, a, dest, profile());
    } catch (e) { $('rt-res').textContent = 'Trajet impossible à calculer (' + e.message + '). Essaie « Ouvrir dans Google Maps ».'; }
  };
  const choose = async (b) => {
    body.querySelectorAll('#rt-start .chip').forEach(c => c.classList.toggle('on', c === b));
    $('rt-addr').hidden = b.dataset.s !== 'addr';
    if (b.dataset.s === 'addr') { setTimeout(() => $('rt-q').focus(), 50); return; }
    if (b.dataset.s === 'gps') {
      $('rt-res').textContent = 'Recherche de ta position…';
      const g = ++RGEN;
      try { const a = await locateMe(); if (g !== RGEN) return; setStart(a); run(a); } catch (e) { $('rt-res').textContent = 'Position introuvable (' + e.message + '). Choisis un autre départ.'; }
      return;
    }
    if (b.dataset.s === 'rep') { const r = S.reperes.find(x => x.id === b.dataset.id); if (r) { const a = { src: 'rep', id: r.id, nom: r.nom, lat: +r.lat, lng: +r.lng }; setStart(a); run(a); } return; }
    const cur = getStart(); if (cur) run(cur);
  };
  body.querySelectorAll('#rt-start .chip').forEach(b => b.onclick = () => choose(b));
  body.querySelectorAll('#rt-prof [data-p]').forEach(b => b.onclick = () => {
    store.set('routeProfile', b.dataset.p);
    body.querySelectorAll('#rt-prof [data-p]').forEach(x => x.classList.toggle('on', x === b));
    const a = S.route && S.route.b === dest ? S.route.a : getStart();
    if (a && a.src !== 'gps') run(a); else if (a) choose(body.querySelector('#rt-start [data-s="gps"]'));
    else setGps(null);
  });
  let t = null, ab = null;
  $('rt-q').addEventListener('input', () => {
    const q = $('rt-q').value.trim(); clearTimeout(t); if (ab) ab.abort();
    const box = $('rt-sugg');
    if (q.length < 3) { box.classList.remove('on'); box.innerHTML = ''; return; }
    t = setTimeout(async () => {
      ab = new AbortController();
      try {
        const list = await addrSearch(q, ab.signal);
        box.innerHTML = list.length ? list.map((x, i) => '<button data-i="' + i + '">' + esc(x.nom) + '</button>').join('') : '<div class="msg">Aucun résultat.</div>';
        box.classList.add('on');
        box.querySelectorAll('[data-i]').forEach(btn => btn.onclick = () => {
          const x = list[+btn.dataset.i], a = { src: 'addr', nom: x.nom, lat: x.lat, lng: x.lng };
          setStart(a); $('rt-q').blur(); box.classList.remove('on'); $('rt-addr').hidden = true; run(a);
        });
      } catch (e) { if (e.name !== 'AbortError') { box.innerHTML = '<div class="msg">Recherche indisponible.</div>'; box.classList.add('on'); } }
    }, 300);
  });
  $('rt-clear').onclick = () => {
    clearRoute(true);
    body.querySelectorAll('#rt-start .chip').forEach(c => c.classList.remove('on'));
    const cur = body.querySelector('#rt-start [data-s="addr-cur"]'); if (cur) cur.remove();
    $('rt-addr').hidden = true; setGps(null);
    $('rt-res').textContent = 'Trajet effacé. Les fiches n’affichent plus de temps de trajet. Choisis un départ pour en recalculer un.';
  };
  const bk = $('rt-back');
  if (bk) bk.onclick = () => { const v = dest.back; if (v.kind === 'p') openPension(v.id, true); else if (v.kind === 'r') openRepere(v.id, true); else if (S.place) openPlace(S.place); else closeSheet(); };
  if (st && st.src === 'gps') choose(body.querySelector('#rt-start [data-s="gps"]'));
  else if (st) run(st);
}
// ligne « temps de trajet » dans les fiches, depuis le point de départ mémorisé (repère ou adresse)
function travelLineHTML() {
  const st = getStart();
  if (!st || st.src === 'gps') return '';
  return '<dt>Trajet</dt><dd id="rt-line"><span class="unk">Calcul depuis « ' + esc(st.nom) + ' »…</span></dd>';
}
async function fillTravelLine(dest) {
  const st = getStart(), el = $('rt-line');
  if (!st || st.src === 'gps' || !el) return;
  const prof = profile();
  try {
    const res = await computeRoute(st, dest, prof);
    const e2 = $('rt-line'); if (!e2) return;
    e2.innerHTML = fmtMin(res.min) + ' · ' + fmtKm(res.km) + ' ' + PROFILES[prof].txt + '<br><span class="small">depuis « ' + esc(st.nom) + ' » · <button class="lnk" id="rt-forget">ne plus afficher</button></span>';
    const fb = $('rt-forget'); if (fb) fb.onclick = forgetTrips;
  } catch (e) { const e2 = $('rt-line'); if (e2) e2.innerHTML = '<span class="unk">Non calculé (connexion ?)</span>'; }
}

/* ---------- divers ---------- */
function depFeatures() { return (S.deps && S.deps.features) || []; }
function depName(code) { const f = depFeatures().find(x => x.properties.code === code); return f ? f.properties.nom : code; }
function fmtDate(d) { if (!d) return ''; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
function fmtMonth(d) { if (!d) return ''; const x = new Date(d + '-01'); return isNaN(x) ? d : x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); }
function fitAll() {
  const b = depLayer.getBounds();
  if (b.isValid()) map.fitBounds(b, { padding: [10, 10] }); else map.setView([46.3, 3.5], 6);
}

$('btnList').onclick = () => openList();
$('btnFilters').onclick = () => openFilters();
$('btnData').onclick = () => openData();
$('btnAdd').onclick = () => chooseType(null);
$('btnLocate').onclick = () => {
  if (!navigator.geolocation) { fitAll(); return; }
  toast('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (meMarker) meMarker.setLatLng(ll); else meMarker = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f6db5', fillOpacity: 1 }).addTo(map);
    map.setView(ll, Math.max(map.getZoom(), 12));
  }, () => { toast('Position indisponible : vue d’ensemble'); fitAll(); }, { enableHighAccuracy: true, timeout: 10000 });
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('modal').classList.contains('on')) $('modal').click(); else if ($('viewer').classList.contains('on')) closeViewer(); else if ($('sugg').classList.contains('on')) closeSugg(); else if (S.mode) $('bannerCancel').click(); else if ($('modal').classList.contains('on')) $('modal').click(); else closeSheet(); } });
window.addEventListener('online', () => pull());
document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
setInterval(() => { if (!document.hidden) pull(); }, 45000);

/* ---------- démarrage ---------- */
async function start() {
  updateStatus();
  try {
    const [pj, dj] = await Promise.all([
      fetch('data/pensions.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('pensions ' + r.status); return r.json(); }),
      fetch('data/departements.geojson', { cache: 'force-cache' }).then(r => { if (!r.ok) throw new Error('départements ' + r.status); return r.json(); })
    ]);
    S.meta = { maj: pj.maj, lot: pj.lot };
    S.pensions = pj.pensions || [];
    S.pensions.forEach(p => { S.byId[p.id] = p; });
    S.deps = dj;
    depLayer.addData(dj);
    dj.features.forEach(f => {
      const c = L.geoJSON(f).getBounds().getCenter();
      depLabels.addLayer(L.marker(c, { interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'dep-label', html: esc(f.properties.nom), iconSize: [120, 16], iconAnchor: [60, 8] }) }));
    });
  } catch (e) {
    $('loading').textContent = 'Impossible de charger les données (' + e.message + '). Vérifie la connexion puis recharge la page.';
    return;
  }
  $('loading').remove();
  const v = store.get('view', null);
  if (v && v.c) map.setView([v.c.lat, v.c.lng], v.z); else fitAll();
  S.filters.q = '';
  renderMarkers();
  pull();
  geocodeAll();
}
start();
})();