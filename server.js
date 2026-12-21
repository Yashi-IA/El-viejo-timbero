import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(path.join(__dirname, '.env'));
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

const app = express();
app.use(express.json({ limit: '10kb' }));

// Exponer el dist de @googlemaps/js-api-loader para el importmap sin bundler
app.use(
  '/vendor/js-api-loader',
  express.static(path.join(__dirname, 'node_modules/@googlemaps/js-api-loader/dist'))
);

const TRAVEL_MODES = new Set(['DRIVE', 'WALK', 'BICYCLE', 'TRANSIT', 'TWO_WHEELER']);
const MODE_ALIAS = { DRIVING: 'DRIVE', WALKING: 'WALK', BICYCLING: 'BICYCLE', FOOT: 'WALK' };
const PLACE_ID_RE = /^[A-Za-z0-9_-]{1,256}$/;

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

async function forwardMaps(res, { url, fieldMask, body }) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Falta GOOGLE_MAPS_API_KEY en el servidor.' });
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
      return res.status(resp.status).json({
        error: data?.error?.message ?? data?.error_message ?? 'Error al consultar Google Maps API.'
      });
    }
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: 'No se pudo conectar con Google Maps API.' });
  }
}

app.get('/api/maps-config', (_req, res) => {
  res.json({
    apiKey: process.env.GOOGLE_MAPS_CLIENT_KEY || '',
    mapId: process.env.GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'
  });
});

app.get('/api/geocode', (req, res) => {
  const address = typeof req.query?.address === 'string' ? req.query.address.trim() : '';
  if (!address || address.length > 300) {
    return res.status(400).json({ error: 'Se requiere address (1-300 caracteres).' });
  }
  const fullAddress = /argentina/i.test(address) ? address : `${address}, Argentina`;
  const u = new URL('https://geocode.googleapis.com/v4/geocode/address');
  u.searchParams.set('address.addressLines', fullAddress);
  u.searchParams.set('address.regionCode', 'AR');
  return forwardMaps(res, {
    url: u.toString(),
    fieldMask: 'results.placeId,results.formattedAddress,results.location,results.viewport'
  });
});

app.post('/api/places/search', (req, res) => {
  const textQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!textQuery || textQuery.length > 200) {
    return res.status(400).json({ error: 'Se requiere query (1-200 caracteres).' });
  }
  const radius = Math.min(Math.max(Number(req.body?.radiusMeters) || 5000, 1), 50000);
  const center = toLatLng(req.body?.center);
  return forwardMaps(res, {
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
});

app.post('/api/routes', (req, res) => {
  const origin = toWaypoint(req.body?.origin);
  const destination = toWaypoint(req.body?.destination);
  const raw =
    req.body?.travelMode === undefined
      ? 'WALK'
      : typeof req.body.travelMode === 'string'
        ? req.body.travelMode.toUpperCase()
        : '';
  const travelMode = MODE_ALIAS[raw] ?? raw;
  if (!origin || !destination || !TRAVEL_MODES.has(travelMode)) {
    return res.status(400).json({ error: 'Se requieren origin, destination y travelMode válidos.' });
  }
  return forwardMaps(res, {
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
});

// Servir archivos estáticos del sitio (sin exponer .env ni .git)
app.use((req, res, next) => {
  if (/^\/(\.env|\.git|server\.js|package(-lock)?\.json|netlify\/)/i.test(req.path)) {
    return res.status(404).end();
  }
  return next();
});
app.use(express.static(__dirname));

const portArg = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
const port = Number(process.env.PORT || portArg) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => console.log(`El Viejo Timbero listening on http://${host}:${port}`));
