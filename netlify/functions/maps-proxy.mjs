// Netlify Function v2: Proxy server-side para Google Maps Platform
// Variables de entorno requeridas en Netlify Site Settings:
//   - GOOGLE_MAPS_CLIENT_KEY (Maps JS en navegador, restringida por HTTP referrer)
//   - GOOGLE_MAPS_MAP_ID     (opcional, por defecto DEMO_MAP_ID)
//   - GOOGLE_MAPS_API_KEY    (Server Key: Places New, Geocoding v4, Routes v2)

const TRAVEL_MODES = new Set(['DRIVE', 'WALK', 'BICYCLE', 'TRANSIT', 'TWO_WHEELER']);
const MODE_ALIAS = { DRIVING: 'DRIVE', WALKING: 'WALK', BICYCLING: 'BICYCLE', FOOT: 'WALK' };
const PLACE_ID_RE = /^[A-Za-z0-9_-]{1,256}$/;

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });

const toLatLng = (c) => {
  const latitude = Number(c?.latitude ?? c?.lat);
  const longitude = Number(c?.longitude ?? c?.lng);
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null;
};

const toWaypoint = (w) => {
  if (typeof w === 'string' && w.trim() && w.length <= 300) return { address: w.trim() };
  const placeId = typeof w?.placeId === 'string' ? w.placeId.replace(/^places\//, '') : '';
  if (PLACE_ID_RE.test(placeId)) return { placeId };
  const latLng = toLatLng(w);
  return latLng ? { location: { latLng } } : null;
};

async function forwardMaps({ url, fieldMask, body }) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return jsonResponse(500, { error: 'Falta GOOGLE_MAPS_API_KEY en el servidor.' });
  }
  try {
    const resp = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(fieldMask ? { 'X-Goog-FieldMask': fieldMask } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return jsonResponse(resp.status, {
        error: data?.error?.message ?? data?.error_message ?? 'Error al consultar Google Maps API.'
      });
    }
    return jsonResponse(200, data);
  } catch {
    return jsonResponse(502, { error: 'No se pudo conectar con Google Maps API.' });
  }
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname
    .replace(/^\/\.netlify\/functions\/maps-proxy/, '')
    .replace(/^\/api/, '') || '/';

  if (req.method === 'GET' && path === '/maps-config') {
    return jsonResponse(200, {
      apiKey: process.env.GOOGLE_MAPS_CLIENT_KEY || '',
      mapId: process.env.GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'
    });
  }

  if (req.method === 'GET' && path === '/geocode') {
    const address = (url.searchParams.get('address') || '').trim();
    if (!address || address.length > 300) {
      return jsonResponse(400, { error: 'Se requiere address (1-300 caracteres).' });
    }
    const fullAddress = /argentina/i.test(address) ? address : `${address}, Argentina`;
    const u = new URL('https://geocode.googleapis.com/v4/geocode/address');
    u.searchParams.set('address.addressLines', fullAddress);
    u.searchParams.set('address.regionCode', 'AR');
    return forwardMaps({
      url: u.toString(),
      fieldMask: 'results.placeId,results.formattedAddress,results.location,results.viewport'
    });
  }

  if (req.method === 'POST' && path === '/places/search') {
    const payload = await req.json().catch(() => ({}));
    const textQuery = typeof payload?.query === 'string' ? payload.query.trim() : '';
    if (!textQuery || textQuery.length > 200) {
      return jsonResponse(400, { error: 'Se requiere query (1-200 caracteres).' });
    }
    const radius = Math.min(Math.max(Number(payload?.radiusMeters) || 5000, 1), 50000);
    const center = toLatLng(payload?.center);
    return forwardMaps({
      url: 'https://places.googleapis.com/v1/places:searchText',
      fieldMask:
        'places.id,places.displayName,places.formattedAddress,places.location,places.regularOpeningHours.openNow,places.nationalPhoneNumber',
      body: {
        textQuery,
        languageCode: 'es',
        regionCode: 'AR',
        pageSize: 10,
        ...(center ? { locationBias: { circle: { center, radius } } } : {})
      }
    });
  }

  if (req.method === 'POST' && path === '/routes') {
    const payload = await req.json().catch(() => ({}));
    const origin = toWaypoint(payload?.origin);
    const destination = toWaypoint(payload?.destination);
    const raw =
      payload?.travelMode === undefined
        ? 'WALK'
        : typeof payload.travelMode === 'string'
          ? payload.travelMode.toUpperCase()
          : '';
    const travelMode = MODE_ALIAS[raw] ?? raw;
    if (!origin || !destination || !TRAVEL_MODES.has(travelMode)) {
      return jsonResponse(400, { error: 'Se requieren origin, destination y travelMode válidos.' });
    }
    return forwardMaps({
      url: 'https://routes.googleapis.com/directions/v2:computeRoutes',
      fieldMask:
        'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters',
      body: {
        origin,
        destination,
        travelMode,
        languageCode: 'es-AR'
      }
    });
  }

  return jsonResponse(404, { error: 'Endpoint no encontrado.' });
};
