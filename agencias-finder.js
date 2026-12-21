import { fetchAgencias, showToast } from '/common.js';

const LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';

let leafletPromise = null;
let mapInstance = null;
let routeLayer = null;
let markersLayer = null;

let lastUserLoc = null; // { lat, lng, label }
let lastTop3 = [];
let selectedIndex = 0;
let travelMode = 'foot'; // 'foot' | 'driving'

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => (window.L ? resolve(window.L) : reject(new Error('Leaflet no disponible')));
    script.onerror = () => reject(new Error('No se pudo cargar el mapa'));
    document.head.appendChild(script);
  });

  return leafletPromise;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '-';
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

function formatDuration(seconds, mode) {
  if (!Number.isFinite(seconds)) return '';
  const mins = Math.max(1, Math.round(seconds / 60));
  const label = mode === 'foot' ? 'caminando' : 'en auto';
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h} h ${m} min ${label}`;
  }
  return `${mins} min ${label}`;
}

export async function geocodeAddressAR(query) {
  const q = String(query || '').trim();
  if (!q) return null;
  const full = /argentina/i.test(q) ? q : `${q}, Argentina`;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ar&q=${encodeURIComponent(full)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const arr = await res.json();
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return {
      lat: Number(arr[0].lat),
      lng: Number(arr[0].lon),
      label: arr[0].display_name.split(',').slice(0, 3).join(', ')
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryOverpassRadius(lat, lng, radiusMeters) {
  const query = `[out:json][timeout:8];(node["shop"="lottery"](around:${radiusMeters},${lat},${lng});way["shop"="lottery"](around:${radiusMeters},${lat},${lng});node["name"~"Quiniela|Loter[ií]a|Agencia.*Loter|T[oó]mbola",i](around:${radiusMeters},${lat},${lng});way["name"~"Quiniela|Loter[ií]a|Agencia.*Loter|T[oó]mbola",i](around:${radiusMeters},${lat},${lng}););out center 30;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
  ];

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body: `data=${encodeURIComponent(query)}`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        signal: controller.signal
      });
      if (!res.ok) continue;
      const json = await res.json();
      const elements = Array.isArray(json?.elements) ? json.elements : [];
      return elements
        .map((el) => {
          const eLat = Number(el.lat ?? el.center?.lat);
          const eLng = Number(el.lon ?? el.center?.lon);
          if (!Number.isFinite(eLat) || !Number.isFinite(eLng)) return null;
          const tags = el.tags || {};
          const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
          const zone = [tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ');
          const direccion = [street, zone].filter(Boolean).join(' · ') || 'Agencia registrada en mapa público';
          return {
            id: `osm-${el.type}-${el.id}`,
            nombre: tags.name || tags.operator || 'Agencia de Lotería y Quiniela',
            direccion,
            horario: tags.opening_hours || '',
            telefono: tags.phone || tags['contact:phone'] || '',
            lat: eLat,
            lng: eLng,
            verificada: false
          };
        })
        .filter(Boolean);
    } catch {
      // Try fallback Overpass mirror
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

function translateManeuver(step) {
  const type = step?.maneuver?.type || '';
  const mod = step?.maneuver?.modifier || '';
  const road = step?.name ? `por <strong>${escapeHtml(step.name)}</strong>` : '';
  const dist = step?.distance > 0 ? ` (${formatDistance(step.distance)})` : '';

  const modMap = {
    left: 'a la izquierda',
    'slight left': 'levemente a la izquierda',
    'sharp left': 'fuerte a la izquierda',
    right: 'a la derecha',
    'slight right': 'levemente a la derecha',
    'sharp right': 'fuerte a la derecha',
    straight: 'derecho',
    uturn: 'en U'
  };
  const dir = modMap[mod] || '';

  if (type === 'depart') return `Salí ${road}${dist}`.trim();
  if (type === 'arrive') return 'Llegás a la agencia oficial.';
  if (type === 'roundabout' || type === 'rotary') return `Tomá la rotonda ${road}${dist}`.trim();
  if (type === 'turn' || type === 'end of road' || type === 'fork') {
    return `Girá ${dir} ${road}${dist}`.replace(/\s+/g, ' ').trim();
  }
  if (type === 'continue' || type === 'new name') {
    return `Seguí ${dir || 'derecho'} ${road}${dist}`.replace(/\s+/g, ' ').trim();
  }
  return `${road ? `Avanzá ${road}` : 'Continuá por el trayecto'}${dist}`;
}

async function fetchOsrmRoute(fromLat, fromLng, toLat, toLng, mode) {
  const profile = mode === 'foot' ? 'foot' : 'driving';
  const url = `https://router.project-osrm.org/route/v1/${profile}/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route) return null;
    const coords = Array.isArray(route.geometry?.coordinates)
      ? route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
      : [];
    const steps = (route.legs?.[0]?.steps || [])
      .filter((s) => s.maneuver?.type === 'arrive' || s.distance >= 12)
      .slice(0, 12)
      .map(translateManeuver);
    return {
      distance: route.distance,
      duration: route.duration,
      coords,
      steps
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function gatherTop3Agencies(userLat, userLng) {
  const [dirData, osmNear] = await Promise.all([
    fetchAgencias().catch(() => ({ agencias: [] })),
    queryOverpassRadius(userLat, userLng, 3500)
  ]);

  let osmPool = osmNear;
  if (osmPool.length < 3) {
    const wider = await queryOverpassRadius(userLat, userLng, 10000);
    if (wider.length > osmPool.length) osmPool = wider;
  }

  const partnerAgencies = (dirData?.agencias || [])
    .filter((a) => a && a.activa !== false && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)))
    .map((a) => ({
      id: a.id || `dir-${a.nombre}`,
      nombre: a.numeroAgencia ? `${a.nombre} (Nº ${a.numeroAgencia})` : a.nombre,
      direccion: [a.direccion, a.localidad, a.provincia].filter(Boolean).join(' · '),
      horario: a.horario || '',
      telefono: a.telefono || '',
      lat: Number(a.lat),
      lng: Number(a.lng),
      verificada: true
    }));

  const merged = [...partnerAgencies];
  for (const cand of osmPool) {
    const isDup = merged.some((m) => haversineMeters(m.lat, m.lng, cand.lat, cand.lng) < 45);
    if (!isDup) merged.push(cand);
  }

  const ranked = merged
    .map((a) => ({
      ...a,
      straightMeters: haversineMeters(userLat, userLng, a.lat, a.lng)
    }))
    .filter((a) => a.straightMeters <= 35000)
    .sort((a, b) => a.straightMeters - b.straightMeters)
    .slice(0, 3);

  if (ranked.length === 0) return [];

  // Default travel mode: walking if closest is under 2.2km, driving otherwise
  travelMode = ranked[0].straightMeters <= 2200 ? 'foot' : 'driving';

  const routed = await Promise.all(
    ranked.map(async (ag) => {
      const route = await fetchOsrmRoute(userLat, userLng, ag.lat, ag.lng, travelMode);
      return {
        ...ag,
        route,
        displayMeters: route?.distance ?? ag.straightMeters,
        displayDuration: route?.duration ?? (travelMode === 'foot' ? ag.straightMeters / 1.3 : ag.straightMeters / 8.5)
      };
    })
  );

  routed.sort((a, b) => a.displayMeters - b.displayMeters);
  return routed;
}

async function rerouteForMode(newMode) {
  if (!lastUserLoc || lastTop3.length === 0) return;
  travelMode = newMode;
  const updated = await Promise.all(
    lastTop3.map(async (ag) => {
      const route = await fetchOsrmRoute(lastUserLoc.lat, lastUserLoc.lng, ag.lat, ag.lng, travelMode);
      return {
        ...ag,
        route,
        displayMeters: route?.distance ?? ag.straightMeters,
        displayDuration: route?.duration ?? (travelMode === 'foot' ? ag.straightMeters / 1.3 : ag.straightMeters / 8.5)
      };
    })
  );
  lastTop3 = updated;
  renderResultsPanel();
}

function drawMapAndRoute() {
  const mapEl = document.getElementById('agency-leaflet-map');
  if (!mapEl || !window.L || !lastUserLoc || lastTop3.length === 0) return;
  const L = window.L;

  if (mapInstance) {
    mapInstance.remove();
    mapInstance = null;
  }

  mapInstance = L.map(mapEl, { scrollWheelZoom: false });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap',
    maxZoom: 19
  }).addTo(mapInstance);

  routeLayer = L.layerGroup().addTo(mapInstance);
  markersLayer = L.layerGroup().addTo(mapInstance);

  const userMarker = L.marker([lastUserLoc.lat, lastUserLoc.lng], {
    icon: L.divIcon({
      className: '',
      html: '<div class="user-pin-marker" title="Tu ubicación"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    })
  }).bindPopup(`<strong>Tu ubicación</strong><br>${escapeHtml(lastUserLoc.label)}`);
  markersLayer.addLayer(userMarker);

  lastTop3.forEach((ag, idx) => {
    const isSel = idx === selectedIndex;
    const pin = L.marker([ag.lat, ag.lng], {
      icon: L.divIcon({
        className: '',
        html: `<div class="agency-pin-marker ${isSel ? 'active' : ''}">${idx + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      })
    }).bindPopup(`
      <strong>#${idx + 1} ${escapeHtml(ag.nombre)}</strong><br>
      <span>${escapeHtml(ag.direccion)}</span><br>
      <span>${formatDistance(ag.displayMeters)} · ${formatDuration(ag.displayDuration, travelMode)}</span>
    `);
    pin.on('click', () => {
      selectedIndex = idx;
      renderResultsPanel();
    });
    markersLayer.addLayer(pin);
  });

  const activeAg = lastTop3[selectedIndex] || lastTop3[0];
  const boundsPts = [[lastUserLoc.lat, lastUserLoc.lng]];

  if (activeAg?.route?.coords?.length > 1) {
    const line = L.polyline(activeAg.route.coords, {
      color: '#0F766E',
      weight: 5,
      opacity: 0.92
    });
    routeLayer.addLayer(line);
    activeAg.route.coords.forEach((c) => boundsPts.push(c));
  } else if (activeAg) {
    const dashed = L.polyline(
      [[lastUserLoc.lat, lastUserLoc.lng], [activeAg.lat, activeAg.lng]],
      { color: '#D97706', weight: 4, dashArray: '8, 8', opacity: 0.9 }
    );
    routeLayer.addLayer(dashed);
    boundsPts.push([activeAg.lat, activeAg.lng]);
  }

  lastTop3.forEach((a) => boundsPts.push([a.lat, a.lng]));
  mapInstance.fitBounds(L.latLngBounds(boundsPts), { padding: [28, 28] });
}

function renderResultsPanel() {
  const panel = document.getElementById('agency-results-panel');
  if (!panel || !lastUserLoc) return;

  if (lastTop3.length === 0) {
    const gmapsUrl = `https://www.google.com/maps/search/agencia+oficial+de+loteria+quiniela/@${lastUserLoc.lat.toFixed(5)},${lastUserLoc.lng.toFixed(5)},15z`;
    panel.hidden = false;
    panel.innerHTML = `
      <div class="agency-results-header">
        <h3>Agencias cercanas a ${escapeHtml(lastUserLoc.label)}</h3>
      </div>
      <div class="result-box" style="margin-top:0;">
        <p style="margin:0 0 10px;">No encontramos agencias cargadas en el mapa libre dentro de un radio de 10 km en esta zona. Podés abrir la búsqueda directa en Google Maps para ver las más cercanas:</p>
        <a class="btn btn-primary btn-sm" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">Ver agencias en Google Maps →</a>
      </div>
    `;
    return;
  }

  const activeAg = lastTop3[selectedIndex] || lastTop3[0];
  const steps = activeAg?.route?.steps || [];
  const gmapsTravel = travelMode === 'foot' ? 'walking' : 'driving';

  panel.hidden = false;
  panel.innerHTML = `
    <div class="agency-results-header">
      <div>
        <h3>Las 3 agencias más cercanas a ${escapeHtml(lastUserLoc.label)}</h3>
        <span style="font-size:0.78rem;color:var(--muted);">Tocá cualquiera de las 3 para marcar el camino en el mapa</span>
      </div>
      <div class="mini-tabs" role="group" aria-label="Modo de traslado">
        <button type="button" class="mini-tab ${travelMode === 'foot' ? 'active' : ''}" data-travel-mode="foot">Caminando</button>
        <button type="button" class="mini-tab ${travelMode === 'driving' ? 'active' : ''}" data-travel-mode="driving">En auto</button>
      </div>
    </div>

    <div class="agency-layout">
      <div class="agency-top3-list">
        ${lastTop3.map((ag, idx) => {
          const isSel = idx === selectedIndex;
          const dirUrl = `https://www.google.com/maps/dir/?api=1&origin=${lastUserLoc.lat.toFixed(6)},${lastUserLoc.lng.toFixed(6)}&destination=${ag.lat.toFixed(6)},${ag.lng.toFixed(6)}&travelmode=${gmapsTravel}`;
          return `
            <article class="agency-top-card ${isSel ? 'active' : ''}" data-agency-idx="${idx}">
              <div class="agency-top-head">
                <div class="agency-title-group">
                  <span class="agency-rank-badge">#${idx + 1}</span>
                  <div>
                    <strong>${escapeHtml(ag.nombre)}</strong>
                    ${ag.verificada ? '<span class="badge badge-ultimo" style="margin-left:6px;">Directorio Oficial</span>' : ''}
                  </div>
                </div>
                <span class="agency-dist-pill">${formatDistance(ag.displayMeters)}</span>
              </div>
              <p class="agency-addr">
                ${escapeHtml(ag.direccion)}
                ${ag.horario ? ` · ${escapeHtml(ag.horario)}` : ''}
                · <strong>${formatDuration(ag.displayDuration, travelMode)}</strong>
              </p>
              <div class="agency-card-actions">
                <button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-outline'} btn-sm" data-select-route="${idx}">
                  ${isSel ? 'Camino marcado' : 'Marcar camino'}
                </button>
                <a class="btn btn-outline btn-sm" href="${dirUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Indicaciones Google Maps ↗</a>
              </div>
            </article>
          `;
        }).join('')}
      </div>

      <div class="agency-map-col">
        <div id="agency-leaflet-map" class="agency-map-box" aria-label="Mapa con ruta marcada hacia la agencia seleccionada"></div>
        <div class="agency-route-steps">
          <h4>
            <span>Cómo llegar a #${selectedIndex + 1} ${escapeHtml(activeAg.nombre)}</span>
            <span class="badge badge-info">${formatDistance(activeAg.displayMeters)} · ${formatDuration(activeAg.displayDuration, travelMode)}</span>
          </h4>
          ${steps.length > 0
            ? `<ol class="agency-steps-list">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`
            : `<p style="margin:0;font-size:0.8rem;color:var(--muted);">Trayecto directo marcado en el mapa. Usá "Indicaciones Google Maps" para navegación por voz.</p>`
          }
        </div>
      </div>
    </div>
  `;

  panel.querySelectorAll('[data-agency-idx]').forEach((card) => {
    card.addEventListener('click', () => {
      selectedIndex = Number(card.dataset.agencyIdx);
      renderResultsPanel();
    });
  });

  panel.querySelectorAll('[data-select-route]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedIndex = Number(btn.dataset.selectRoute);
      renderResultsPanel();
    });
  });

  panel.querySelectorAll('[data-travel-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.travelMode;
      if (mode !== travelMode) rerouteForMode(mode);
    });
  });

  loadLeaflet()
    .then(() => drawMapAndRoute())
    .catch(() => {
      const mapEl = document.getElementById('agency-leaflet-map');
      if (mapEl) {
        mapEl.innerHTML = '<div style="padding:16px;font-size:0.84rem;color:var(--muted);">No se pudo cargar el mapa interactivo. Podés abrir las indicaciones en Google Maps desde cada tarjeta.</div>';
      }
    });
}

export async function findAndRenderNearestAgencies({ lat, lng, label, silent = false } = {}) {
  const panel = document.getElementById('agency-results-panel');
  if (!panel) return;

  panel.hidden = false;
  panel.innerHTML = `<div class="result-box" style="margin-top:0;">Buscando las 3 agencias más cercanas y trazando el camino desde <strong>${escapeHtml(label || 'tu ubicación')}</strong>...</div>`;

  lastUserLoc = { lat, lng, label: label || 'tu ubicación' };
  selectedIndex = 0;

  try {
    await loadLeaflet().catch(() => null);
    lastTop3 = await gatherTop3Agencies(lat, lng);
    renderResultsPanel();
    if (!silent) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  } catch {
    panel.innerHTML = `<div class="result-box" style="margin-top:0;">No pudimos calcular la ruta en este momento. Intentá nuevamente en unos segundos.</div>`;
  }
}

export function triggerGpsAgencyLookup({ silent = false } = {}) {
  if (!navigator.geolocation) {
    if (!silent) showToast('Tu navegador no admite geolocalización. Escribí tu barrio o dirección.');
    return;
  }
  if (!silent) showToast('Obteniendo ubicación para marcar las 3 agencias más cercanas...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      findAndRenderNearestAgencies({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        label: 'tu ubicación actual',
        silent
      });
    },
    () => {
      if (!silent) {
        showToast('No pudimos acceder al GPS. Escribí tu barrio o dirección para ver las 3 agencias.');
        const panel = document.getElementById('agency-results-panel');
        if (panel) {
          panel.hidden = false;
          panel.innerHTML = `<div class="result-box" style="margin-top:0;">No pudimos obtener tu ubicación automática (permiso denegado o tiempo agotado). Escribí tu <strong>calle, barrio o ciudad</strong> arriba y tocá <strong>Ver 3 agencias y ruta</strong>.</div>`;
        }
        document.getElementById('agencia-zona-input')?.focus();
      }
    },
    { timeout: 7000, enableHighAccuracy: false, maximumAge: 180000 }
  );
}

export function initAgencyFinder() {
  const zonaBtn = document.getElementById('btn-buscar-zona');
  const gpsBtn = document.getElementById('btn-buscar-gps');
  const zonaInput = document.getElementById('agencia-zona-input');
  const nudgeBtn = document.getElementById('btn-nudge-agencias');

  const runZoneSearch = async () => {
    const zona = (zonaInput?.value || '').trim();
    if (!zona) {
      showToast('Escribí tu barrio, dirección o ciudad (ej: Palermo, Rosario).');
      zonaInput?.focus();
      return;
    }
    const panel = document.getElementById('agency-results-panel');
    if (panel) {
      panel.hidden = false;
      panel.innerHTML = `<div class="result-box" style="margin-top:0;">Ubicando <strong>${escapeHtml(zona)}</strong> y calculando las 3 agencias más cercanas...</div>`;
    }
    const geo = await geocodeAddressAR(zona);
    if (!geo) {
      showToast('No pudimos ubicar esa dirección. Probá agregando tu ciudad o provincia.');
      if (panel) {
        const gmaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`agencia oficial de loteria quiniela ${zona} Argentina`)}`;
        panel.innerHTML = `<div class="result-box" style="margin-top:0;">No pudimos geocodificar "${escapeHtml(zona)}". <a href="${gmaps}" target="_blank" rel="noopener noreferrer">Buscar en Google Maps →</a></div>`;
      }
      return;
    }
    await findAndRenderNearestAgencies(geo);
  };

  zonaBtn?.addEventListener('click', runZoneSearch);
  zonaInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runZoneSearch();
    }
  });
  gpsBtn?.addEventListener('click', () => triggerGpsAgencyLookup({ silent: false }));
  nudgeBtn?.addEventListener('click', () => {
    document.getElementById('agencia-cercana-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    triggerGpsAgencyLookup({ silent: false });
  });

  // Si el usuario ya concedió permiso de ubicación o llegó pidiendo ubicación automática, mostramos directo las 3 agencias
  const params = new URLSearchParams(window.location.search);
  const wantAuto = params.get('ubicacion') === 'auto';
  if (navigator.permissions?.query) {
    navigator.permissions.query({ name: 'geolocation' }).then((status) => {
      if (status.state === 'granted') {
        triggerGpsAgencyLookup({ silent: !wantAuto });
      } else if (wantAuto) {
        triggerGpsAgencyLookup({ silent: false });
      }
    }).catch(() => {
      if (wantAuto) triggerGpsAgencyLookup({ silent: false });
    });
  } else if (wantAuto) {
    triggerGpsAgencyLookup({ silent: false });
  }
}
