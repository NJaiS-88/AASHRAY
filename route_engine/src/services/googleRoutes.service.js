import axios from 'axios';
import polyline from '@mapbox/polyline';

const GOOGLE_ROUTES_API_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const OSRM_API_URL = 'https://router.project-osrm.org/route/v1/driving';

const GOOGLE_ROUTES_FIELD_MASK = [
  'routes.distanceMeters',
  'routes.duration',
  'routes.staticDuration',
  'routes.polyline.encodedPolyline',
  'routes.description',
  'routes.warnings',
  'routes.routeLabels',
  'routes.legs.distanceMeters',
  'routes.legs.duration',
  'routes.legs.startLocation',
  'routes.legs.endLocation',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.polyline.encodedPolyline',
  'routes.legs.steps.startLocation',
  'routes.legs.steps.endLocation',
  'routes.legs.steps.navigationInstruction.instructions',
  'routes.legs.steps.navigationInstruction.maneuver'
].join(',');

function parseDurationSeconds(durationStr) {
  if (!durationStr || typeof durationStr !== 'string') return 0;
  const parsed = parseInt(durationStr.replace('s', ''), 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeSteps(rawSteps = []) {
  if (!Array.isArray(rawSteps)) return [];
  return rawSteps.map((step, idx) => ({
    stepIndex: idx,
    instructions: step.navigationInstruction?.instructions || '',
    maneuver: step.navigationInstruction?.maneuver || 'MANEUVER_UNSPECIFIED',
    distanceMeters: typeof step.distanceMeters === 'number' ? step.distanceMeters : parseInt(step.distanceMeters || '0', 10) || 0,
    staticDurationSeconds: parseDurationSeconds(step.staticDuration),
    encodedPolyline: step.polyline?.encodedPolyline || null,
    startLocation: step.startLocation?.latLng ? {
      latitude: step.startLocation.latLng.latitude,
      longitude: step.startLocation.latLng.longitude
    } : null,
    endLocation: step.endLocation?.latLng ? {
      latitude: step.endLocation.latLng.latitude,
      longitude: step.endLocation.latLng.longitude
    } : null
  }));
}

function normalizeLegs(rawLegs = []) {
  if (!Array.isArray(rawLegs)) return [];
  return rawLegs.map((leg, idx) => ({
    legIndex: idx,
    distanceMeters: typeof leg.distanceMeters === 'number' ? leg.distanceMeters : parseInt(leg.distanceMeters || '0', 10) || 0,
    durationSeconds: parseDurationSeconds(leg.duration),
    startLocation: leg.startLocation?.latLng ? {
      latitude: leg.startLocation.latLng.latitude,
      longitude: leg.startLocation.latLng.longitude
    } : null,
    endLocation: leg.endLocation?.latLng ? {
      latitude: leg.endLocation.latLng.latitude,
      longitude: leg.endLocation.latLng.longitude
    } : null,
    steps: normalizeSteps(leg.steps)
  }));
}

function formatOsrmManeuver(maneuver = {}) {
  const type = String(maneuver.type || '').toUpperCase();
  const modifier = String(maneuver.modifier || '').toUpperCase();
  if (modifier.includes('LEFT')) return `TURN_${modifier.replace(/\s+/g, '_')}`;
  if (modifier.includes('RIGHT')) return `TURN_${modifier.replace(/\s+/g, '_')}`;
  if (modifier.includes('UTURN')) return 'UTURN';
  if (type === 'DEPART') return 'DEPART';
  if (type === 'ARRIVE') return 'ARRIVE';
  if (type === 'ROUNDABOUT' || type === 'ROTARY') return 'ROUNDABOUT';
  return 'STRAIGHT';
}

function buildOsrmInstruction(step = {}) {
  const type = step.maneuver?.type || 'continue';
  const modifier = step.maneuver?.modifier ? `${step.maneuver.modifier} ` : '';
  const road = step.name ? ` onto ${step.name}` : '';
  if (type === 'depart') return `Head ${modifier}on ${step.name || 'the road'}`.trim();
  if (type === 'arrive') return `Arrive at destination${step.name ? ` (${step.name})` : ''}`;
  if (type === 'roundabout' || type === 'rotary') return `Enter roundabout${road}`;
  return `${type.charAt(0).toUpperCase() + type.slice(1)} ${modifier}${road}`.replace(/\s+/g, ' ').trim();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getOsrmCandidateRoutes({ origin, destination }) {
  const coords = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const url = `${OSRM_API_URL}/${coords}?overview=full&geometries=geojson&alternatives=3&steps=true`;

  let response = null;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await axios.get(url, {
        timeout: 12000,
        headers: { 'User-Agent': 'AASHRAY-RouteEngine/1.0' }
      });
      break;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await sleep(400);
      }
    }
  }

  if (!response) {
    throw new Error(`OSRM routing failed after retry: ${lastError?.message || 'Unknown error'}`);
  }

  const routes = response.data?.routes || [];
  if (!routes.length) {
    throw new Error('OSRM returned no road routes for the given coordinates.');
  }

  return routes.map((route, index) => {
    // Convert GeoJSON [lng, lat] -> unambiguous [[lat, lng], ...] AND encodedPolyline
    const geoCoords = Array.isArray(route.geometry?.coordinates)
      ? route.geometry.coordinates
          .filter((c) => Array.isArray(c) && c.length >= 2)
          .map(([lng, lat]) => [Number(lat), Number(lng)])
      : [];
    const encodedPolyline = geoCoords.length >= 2
      ? polyline.encode(geoCoords)
      : (typeof route.geometry === 'string' ? route.geometry : null);

    const legs = (route.legs || []).map((leg, legIdx) => {
      const steps = (leg.steps || []).map((step, stepIdx) => {
        const stepGeo = Array.isArray(step.geometry?.coordinates)
          ? step.geometry.coordinates.map(([lng, lat]) => [Number(lat), Number(lng)])
          : [];
        return {
          stepIndex: stepIdx,
          instructions: buildOsrmInstruction(step),
          maneuver: formatOsrmManeuver(step.maneuver),
          distanceMeters: Math.round(step.distance || 0),
          staticDurationSeconds: Math.round(step.duration || 0),
          encodedPolyline: stepGeo.length >= 2
            ? polyline.encode(stepGeo)
            : (typeof step.geometry === 'string' ? step.geometry : null),
          startLocation: step.maneuver?.location ? {
            latitude: step.maneuver.location[1],
            longitude: step.maneuver.location[0]
          } : null,
          endLocation: null
        };
      });

      return {
        legIndex: legIdx,
        distanceMeters: Math.round(leg.distance || 0),
        durationSeconds: Math.round(leg.duration || 0),
        startLocation: { latitude: origin.latitude, longitude: origin.longitude },
        endLocation: { latitude: destination.latitude, longitude: destination.longitude },
        steps
      };
    });

    const allSteps = legs.flatMap(l => l.steps || []);
    return {
      routeId: `osrm-route-${index}`,
      distanceMeters: Math.round(route.distance || 0),
      durationSeconds: Math.round(route.duration || 0),
      staticDurationSeconds: Math.round(route.duration || 0),
      encodedPolyline,
      coordinates: geoCoords,
      routeLabels: index === 0 ? ['DEFAULT_ROUTE'] : ['ALTERNATE_ROUTE'],
      description: route.legs?.[0]?.summary || (index === 0 ? 'Primary road route (OSRM)' : `Alternative road route ${index} (OSRM)`),
      warnings: [],
      legs,
      steps: allSteps
    };
  });
}

/**
 * Fetches real road-network route alternatives from Google Routes API or OSRM.
 * Zero synthetic/straight-line fallback routes are ever generated.
 */
export const getCandidateRoutes = async ({ origin, destination }) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  const hasGoogleKey = apiKey && apiKey.startsWith('AIza');

  if (hasGoogleKey) {
    const requestBody = {
      origin: {
        location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } }
      },
      destination: {
        location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } }
      },
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      computeAlternativeRoutes: true
    };

    try {
      const response = await axios.post(GOOGLE_ROUTES_API_URL, requestBody, {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': GOOGLE_ROUTES_FIELD_MASK
        },
        timeout: 10000
      });

      const routes = response.data?.routes || [];
      if (routes.length > 0) {
        return routes.map((route, index) => {
          const encoded = route.polyline?.encodedPolyline || null;
          const decodedCoords = encoded ? polyline.decode(encoded) : [];
          const legs = normalizeLegs(route.legs);
          const steps = legs.flatMap(l => l.steps || []);
          return {
            routeId: `google-route-${index}`,
            distanceMeters: parseInt(route.distanceMeters, 10),
            durationSeconds: parseDurationSeconds(route.duration),
            staticDurationSeconds: parseDurationSeconds(route.staticDuration),
            encodedPolyline: encoded,
            coordinates: decodedCoords,
            routeLabels: route.routeLabels || [],
            description: route.description || '',
            warnings: route.warnings || [],
            legs,
            steps
          };
        });
      }
    } catch (err) {
      console.warn('Google Routes API failed, falling back to OSRM road routing:', err.response?.data?.error?.message || err.message);
    }
  }

  return await getOsrmCandidateRoutes({ origin, destination });
};
