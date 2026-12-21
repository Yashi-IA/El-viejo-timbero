import { fetchAgencias, showToast } from '/common.js';

let mapsConfigPromise = null;
let googleLibsPromise = null;
let mapsAuthError = null;
let mapInstance = null;
let activePolyline = null;
let activeMarkers = [];
let activeInfoWindow = null;

let lastUserLoc = null; // { lat, lng, label }
let lastTop3 = [];
let selectedIndex = 0;
let travelMode = 'WALK'; // 'WALK' | 'DRIVE'

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderAlertBanner(message) {
  return `<div class="agency-maps-alert" role="alert"><strong>Aviso de Google Maps:</strong> ${escapeHtml(message)}</div>`;
}

// Listener global requerido para capturar errores de autenticación/restricción de Maps JS
window.gm_authFailure = () => {
  mapsAuthError =
    'Falló la autenticación de Google Maps (gm_authFailure). Verificá las restricciones de referrer HTTP y las APIs habilitadas en la Client Key.';
  const alertSlot = document.getElementById('agency-maps-alert-slot');
  if (alertSlot) {
    alertSlot.innerHTML = renderAlertBanner(mapsAuthError);
  }
};

async function fetchMapsConfig() {
  if (mapsConfigPromise) return mapsConfigPromise;
  mapsConfigPromise = (async () => {
    try {
      const res = await fetch('/api/maps-config', { headers: { Accept: 'application/json' } });
      if (!res.ok) return { apiKey: '', mapId: 'DEMO_MAP_ID', error: `Proxy /api/maps-config no disponible (HTTP ${res.status}).` };
      const data = await res.json().catch(() => ({}));
      if (!data?.apiKey) {
        return {
          apiKey: '',
          mapId: data?.mapId || 'DEMO_MAP_ID',
          error: 'Falta configurar GOOGLE_MAPS_CLIENT_KEY en .env (local) o en Netlify Environment Variables.'
        };
      }
      return { apiKey: data.apiKey, mapId: data.mapId || 'DEMO_MAP_ID', error: null };
    } catch {
      return {
        apiKey: '',
        mapId: 'DEMO_MAP_ID',
        error: 'No se pudo contactar /api/maps-config. Iniciá el proxy con `npm start` o desplegá la Netlify Function.'
      };
    }
  })();
  return mapsConfigPromise;
}

async function loadGoogleMapsLibraries() {
  if (mapsAuthError) throw new Error(mapsAuthError);
  if (googleLibsPromise) return googleLibsPromise;

  googleLibsPromise = (async () => {
    const config = await fetchMapsConfig();
    if (!config.apiKey) {
      throw new Error(config.error || 'Google Maps no está configurado.');
    }
    const { setOptions, importLibrary } = await import('@googlemaps/js-api-loader');
    setOptions({ key: config.apiKey, v: 'weekly' });
    const [mapsLib, markerLib, geometryLib] = await Promise.all([
      importLibrary('maps'),
      importLibrary('marker'),
      importLibrary('geometry')
    ]);
    return { mapsLib, markerLib, geometryLib, mapId: config.mapId };
  })().catch((err) => {
    googleLibsPromise = null;
    throw err;
  });

  return googleLibsPromise;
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

function parseDurationSeconds(dur) {
  if (typeof dur === 'number' && Number.isFinite(dur)) return dur;
  if (typeof dur === 'string' && dur.endsWith('s')) {
    const n = Number(dur.slice(0, -1));
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

function formatDuration(seconds, mode) {
  if (!Number.isFinite(seconds)) return '';
  const mins = Math.max(1, Math.round(seconds / 60));
  const label = mode === 'WALK' ? 'caminando' : 'en auto';
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h} h ${m} min ${label}`;
  }
  return `${mins} min ${label}`;
}

export async function geocodeAddressAR(query) {
  const q = String(query || '').trim();
  if (!q) return { error: 'Ingresá una calle, barrio o ciudad.' };
  try {
    const res = await fetch(`/api/geocode?address=${encodeURIComponent(q)}`, {
      headers: { Accept: 'application/json' }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { error: data?.error || `Error al geocodificar (HTTP ${res.status}).` };
    }
    const first = data?.results?.[0];
    const lat = Number(first?.location?.latitude ?? first?.location?.lat);
    const lng = Number(first?.location?.longitude ?? first?.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { error: 'No encontramos coordenadas para esa dirección.' };
    }
    return {
      lat,
      lng,
      label: first?.formattedAddress || q
    };
  } catch {
    return { error: 'No se pudo conectar con /api/geocode.' };
  }
}

async function searchPlacesAgencies(lat, lng, radiusMeters) {
  try {
    const res = await fetch('/api/places/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'agencia de loteria quiniela oficial',
        radiusMeters,
        center: { lat, lng }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        places: [],
        error: data?.error || `Places API devolvió HTTP ${res.status}.`
      };
    }
    const places = (data?.places || [])
      .map((p) => {
        const pLat = Number(p?.location?.latitude ?? p?.location?.lat);
        const pLng = Number(p?.location?.longitude ?? p?.location?.lng);
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
        return {
          id: p.id || `gmp-${pLat}-${pLng}`,
          nombre: p.displayName?.text || 'Agencia de Lotería y Quiniela',
          direccion: p.formattedAddress || 'Argentina',
          horario: p.regularOpeningHours?.openNow === true ? 'Abierta ahora' : '',
          telefono: p.nationalPhoneNumber || '',
          lat: pLat,
          lng: pLng,
          verificada: false
        };
      })
      .filter(Boolean);
    return { places, error: null };
  } catch {
    return {
      places: [],
      error: 'No se pudo conectar con /api/places/search.'
    };
  }
}

async function fetchGoogleRoute(fromLat, fromLng, toLat, toLng, mode) {
  try {
    const res = await fetch('/api/routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: { lat: fromLat, lng: fromLng },
        destination: { lat: toLat, lng: toLng },
        travelMode: mode
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { route: null, error: data?.error || `Routes API HTTP ${res.status}.` };
    const route = data?.routes?.[0];
    if (!route) return { route: null, error: null };
    const steps = (route.legs?.[0]?.steps || [])
      .filter((s) => s?.navigationInstruction?.instructions)
      .slice(0, 12)
      .map((s) => {
        const instr = escapeHtml(s.navigationInstruction.instructions);
        const dist = s.distanceMeters > 0 ? ` (${formatDistance(s.distanceMeters)})` : '';
        return `${instr}${dist}`;
      });
    return {
      route: {
        distance: Number(route.distanceMeters),
        duration: parseDurationSeconds(route.duration),
        encodedPolyline: route.polyline?.encodedPolyline || '',
        steps
      },
      error: null
    };
  } catch {
    return { route: null, error: 'No se pudo conectar con /api/routes.' };
  }
}

async function gatherTop3Agencies(userLat, userLng) {
  const [dirData, nearRes] = await Promise.all([
    fetchAgencias().catch(() => ({ agencias: [] })),
    searchPlacesAgencies(userLat, userLng, 5000)
  ]);

  let apiWarning = nearRes.error || null;
  let placesPool = nearRes.places || [];

  if (!apiWarning && placesPool.length < 3) {
    const wider = await searchPlacesAgencies(userLat, userLng, 15000);
    if (wider.places.length > placesPool.length) placesPool = wider.places;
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
  for (const cand of placesPool) {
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

  if (ranked.length === 0) return { routed: [], warning: apiWarning };

  travelMode = ranked[0].straightMeters <= 2200 ? 'WALK' : 'DRIVE';

  const routed = await Promise.all(
    ranked.map(async (ag) => {
      const routeRes = await fetchGoogleRoute(userLat, userLng, ag.lat, ag.lng, travelMode);
      if (routeRes.error && !apiWarning) apiWarning = routeRes.error;
      const route = routeRes.route;
      return {
        ...ag,
        route,
        displayMeters: Number.isFinite(route?.distance) ? route.distance : ag.straightMeters,
        displayDuration: Number.isFinite(route?.duration)
          ? route.duration
          : travelMode === 'WALK'
            ? ag.straightMeters / 1.3
            : ag.straightMeters / 8.5
      };
    })
  );

  // Orden estricto por distancia (sin pagos ni posiciones patrocinadas)
  routed.sort((a, b) => a.displayMeters - b.displayMeters);
  return { routed, warning: apiWarning };
}

async function rerouteForMode(newMode) {
  if (!lastUserLoc || lastTop3.length === 0) return;
  travelMode = newMode;
  let routeWarning = null;
  const updated = await Promise.all(
    lastTop3.map(async (ag) => {
      const res = await fetchGoogleRoute(lastUserLoc.lat, lastUserLoc.lng, ag.lat, ag.lng, travelMode);
      if (res.error && !routeWarning) routeWarning = res.error;
      const route = res.route;
      return {
        ...ag,
        route,
        displayMeters: Number.isFinite(route?.distance) ? route.distance : ag.straightMeters,
        displayDuration: Number.isFinite(route?.duration)
          ? route.duration
          : travelMode === 'WALK'
            ? ag.straightMeters / 1.3
            : ag.straightMeters / 8.5
      };
    })
  );
  lastTop3 = updated;
  renderResultsPanel(routeWarning);
}

function clearMapOverlays() {
  if (activePolyline) {
    activePolyline.setMap(null);
    activePolyline = null;
  }
  activeMarkers.forEach((m) => {
    m.map = null;
  });
  activeMarkers = [];
  if (activeInfoWindow) {
    activeInfoWindow.close();
  }
}

async function drawGoogleMapAndRoute() {
  const mapEl = document.getElementById('agency-leaflet-map');
  const alertSlot = document.getElementById('agency-maps-alert-slot');
  if (!mapEl || !lastUserLoc || lastTop3.length === 0) return;

  try {
    const { mapsLib, markerLib, geometryLib, mapId } = await loadGoogleMapsLibraries();
    const { Map, InfoWindow, Polyline } = mapsLib;
    const { AdvancedMarkerElement, PinElement } = markerLib;

    clearMapOverlays();
    if (!mapInstance || mapInstance.getDiv() !== mapEl) {
      mapEl.innerHTML = '';
      mapInstance = new Map(mapEl, {
        center: { lat: lastUserLoc.lat, lng: lastUserLoc.lng },
        zoom: 13,
        mapId,
        internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
        gestureHandling: 'greedy',
        mapTypeControl: false
      });
    }

    activeInfoWindow = activeInfoWindow || new InfoWindow();
    const bounds = new window.google.maps.LatLngBounds();

    const userPin = new PinElement({
      background: '#0c5246',
      borderColor: '#062c25',
      glyphColor: '#ffffff',
      glyphText: 'T'
    });
    const userMarker = new AdvancedMarkerElement({
      map: mapInstance,
      position: { lat: lastUserLoc.lat, lng: lastUserLoc.lng },
      title: 'Tu ubicación',
      content: userPin
    });
    userMarker.addListener('click', () => {
      activeInfoWindow.setContent(
        `<div><strong>Tu ubicación</strong><br>${escapeHtml(lastUserLoc.label)}</div>`
      );
      activeInfoWindow.open(mapInstance, userMarker);
    });
    activeMarkers.push(userMarker);
    bounds.extend({ lat: lastUserLoc.lat, lng: lastUserLoc.lng });

    lastTop3.forEach((ag, idx) => {
      const isSel = idx === selectedIndex;
      const pin = new PinElement({
        background: isSel ? '#d9a441' : '#1a73e8',
        borderColor: isSel ? '#8c6216' : '#0d47a1',
        glyphColor: '#ffffff',
        glyphText: String(idx + 1)
      });
      const marker = new AdvancedMarkerElement({
        map: mapInstance,
        position: { lat: ag.lat, lng: ag.lng },
        title: `#${idx + 1} ${ag.nombre}`,
        content: pin
      });
      marker.addListener('click', () => {
        selectedIndex = idx;
        renderResultsPanel();
      });
      activeMarkers.push(marker);
      bounds.extend({ lat: ag.lat, lng: ag.lng });
    });

    const activeAg = lastTop3[selectedIndex] || lastTop3[0];
    if (activeAg?.route?.encodedPolyline && geometryLib?.encoding?.decodePath) {
      const path = geometryLib.encoding.decodePath(activeAg.route.encodedPolyline);
      activePolyline = new Polyline({
        path,
        map: mapInstance,
        strokeColor: '#0c5246',
        strokeWeight: 5,
        strokeOpacity: 0.92
      });
      path.forEach((pt) => bounds.extend(pt));
    }

    mapInstance.fitBounds(bounds, 36);
  } catch (err) {
    const msg = err?.message || 'No se pudo cargar Google Maps en este momento.';
    if (alertSlot) {
      alertSlot.innerHTML = renderAlertBanner(msg);
    }
    mapEl.innerHTML = `<div style="padding:16px;font-size:0.84rem;color:var(--muted);">${escapeHtml(msg)}</div>`;
  }
}

function renderResultsPanel(warningMsg = null) {
  const panel = document.getElementById('agency-results-panel');
  if (!panel || !lastUserLoc) return;

  const activeWarning = mapsAuthError || warningMsg;

  if (lastTop3.length === 0) {
    const gmapsUrl = `https://www.google.com/maps/search/agencia+oficial+de+loteria+quiniela/@${lastUserLoc.lat.toFixed(5)},${lastUserLoc.lng.toFixed(5)},15z`;
    panel.hidden = false;
    panel.innerHTML = `
      <div id="agency-maps-alert-slot">${activeWarning ? renderAlertBanner(activeWarning) : ''}</div>
      <div class="agency-results-header">
        <h3>Agencias cercanas a ${escapeHtml(lastUserLoc.label)}</h3>
      </div>
      <div class="result-box" style="margin-top:0;">
        <p style="margin:0 0 10px;">No encontramos agencias disponibles en este radio. Podés abrir la búsqueda directa en Google Maps:</p>
        <a class="btn btn-primary btn-sm" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">Ver agencias en Google Maps →</a>
      </div>
    `;
    return;
  }

  const activeAg = lastTop3[selectedIndex] || lastTop3[0];
  const steps = activeAg?.route?.steps || [];
  const gmapsTravel = travelMode === 'WALK' ? 'walking' : 'driving';

  panel.hidden = false;
  panel.innerHTML = `
    <div id="agency-maps-alert-slot">${activeWarning ? renderAlertBanner(activeWarning) : ''}</div>
    <div class="agency-results-header">
      <div>
        <h3>Las 3 agencias más cercanas a ${escapeHtml(lastUserLoc.label)}</h3>
        <span style="font-size:0.78rem;color:var(--muted);">Ordenadas únicamente por distancia. Tocá cualquiera para marcar el camino.</span>
      </div>
      <div class="mini-tabs" role="group" aria-label="Modo de traslado">
        <button type="button" class="mini-tab ${travelMode === 'WALK' ? 'active' : ''}" data-travel-mode="WALK">Caminando</button>
        <button type="button" class="mini-tab ${travelMode === 'DRIVE' ? 'active' : ''}" data-travel-mode="DRIVE">En auto</button>
      </div>
    </div>

    <div class="agency-layout">
      <div class="agency-top3-list">
        ${lastTop3
          .map((ag, idx) => {
            const isSel = idx === selectedIndex;
            const dirUrl = `https://www.google.com/maps/dir/?api=1&origin=${lastUserLoc.lat.toFixed(6)},${lastUserLoc.lng.toFixed(6)}&destination=${ag.lat.toFixed(6)},${ag.lng.toFixed(6)}&travelmode=${gmapsTravel}`;
            return `
            <article class="agency-top-card ${isSel ? 'active' : ''}" data-agency-idx="${idx}">
              <div class="agency-top-head">
                <div class="agency-title-group">
                  <span class="agency-rank-badge">#${idx + 1}</span>
                  <div>
                    <strong>${escapeHtml(ag.nombre)}</strong>
                    ${ag.verificada ? '<span class="badge badge-ultimo" style="margin-left:6px;">Directorio</span>' : ''}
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
          })
          .join('')}
      </div>

      <div class="agency-map-col">
        <div id="agency-leaflet-map" class="agency-map-box" aria-label="Mapa de Google Maps con ruta hacia la agencia seleccionada"></div>
        <div class="agency-route-steps">
          <h4>
            <span>Cómo llegar a #${selectedIndex + 1} ${escapeHtml(activeAg.nombre)}</span>
            <span class="badge badge-info">${formatDistance(activeAg.displayMeters)} · ${formatDuration(activeAg.displayDuration, travelMode)}</span>
          </h4>
          ${
            steps.length > 0
              ? `<ol class="agency-steps-list">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`
              : `<p style="margin:0;font-size:0.8rem;color:var(--muted);">Usá "Indicaciones Google Maps" para navegación guiada paso a paso.</p>`
          }
        </div>
      </div>
    </div>
  `;

  panel.querySelectorAll('[data-agency-idx]').forEach((card) => {
    card.addEventListener('click', () => {
      selectedIndex = Number(card.dataset.agencyIdx);
      renderResultsPanel(warningMsg);
    });
  });

  panel.querySelectorAll('[data-select-route]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedIndex = Number(btn.dataset.selectRoute);
      renderResultsPanel(warningMsg);
    });
  });

  panel.querySelectorAll('[data-travel-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.travelMode;
      if (mode !== travelMode) rerouteForMode(mode);
    });
  });

  drawGoogleMapAndRoute();
}

export async function findAndRenderNearestAgencies({ lat, lng, label, silent = false } = {}) {
  const panel = document.getElementById('agency-results-panel');
  if (!panel) return;

  panel.hidden = false;
  panel.innerHTML = `<div class="result-box" style="margin-top:0;">Buscando las 3 agencias más cercanas y trazando el camino desde <strong>${escapeHtml(label || 'tu ubicación')}</strong>...</div>`;

  lastUserLoc = { lat, lng, label: label || 'tu ubicación' };
  selectedIndex = 0;

  try {
    const { routed, warning } = await gatherTop3Agencies(lat, lng);
    lastTop3 = routed;
    renderResultsPanel(warning);
    if (!silent) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  } catch (err) {
    panel.innerHTML = renderAlertBanner(
      err?.message || 'No pudimos calcular la ruta en este momento. Intentá nuevamente en unos segundos.'
    );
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
          panel.innerHTML = renderAlertBanner(
            'No pudimos obtener tu ubicación automática (permiso denegado o tiempo agotado). Escribí tu calle, barrio o ciudad arriba y tocá "Ver 3 agencias y ruta".'
          );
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
    if (geo.error || !Number.isFinite(geo.lat) || !Number.isFinite(geo.lng)) {
      showToast('No pudimos ubicar esa dirección. Probá agregando tu ciudad o provincia.');
      if (panel) {
        const gmaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`agencia oficial de loteria quiniela ${zona} Argentina`)}`;
        panel.innerHTML = `
          ${renderAlertBanner(geo.error || `No pudimos geocodificar "${zona}".`)}
          <div class="result-box" style="margin-top:0;">
            <a class="btn btn-primary btn-sm" href="${gmaps}" target="_blank" rel="noopener noreferrer">Buscar en Google Maps →</a>
          </div>
        `;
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

  const params = new URLSearchParams(window.location.search);
  const wantAuto = params.get('ubicacion') === 'auto';
  if (navigator.permissions?.query) {
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') {
          triggerGpsAgencyLookup({ silent: !wantAuto });
        } else if (wantAuto) {
          triggerGpsAgencyLookup({ silent: false });
        }
      })
      .catch(() => {
        if (wantAuto) triggerGpsAgencyLookup({ silent: false });
      });
  } else if (wantAuto) {
    triggerGpsAgencyLookup({ silent: false });
  }
}
