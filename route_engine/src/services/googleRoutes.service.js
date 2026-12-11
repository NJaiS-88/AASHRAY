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

async function getOsrmCandidateRoutes({ origin, destination }) {
  const coords = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const url = `${OSRM_API_URL}/${coords}?alternatives=true&overview=full&geometries=polyline&steps=true`;

  const response = await axios.get(url, { timeout: 6000 });
  const routes = response.data?.routes || [];
  if (!routes.length) {
    throw new Error('OSRM returned no road routes for the given coordinates.');
  }

  return routes.map((route, index) => {
    const legs = (route.legs || []).map((leg, legIdx) => {
      const steps = (leg.steps || []).map((step, stepIdx) => ({
        stepIndex: stepIdx,
        instructions: buildOsrmInstruction(step),
        maneuver: formatOsrmManeuver(step.maneuver),
        distanceMeters: Math.round(step.distance || 0),
        staticDurationSeconds: Math.round(step.duration || 0),
        encodedPolyline: step.geometry || null,
        startLocation: step.maneuver?.location ? {
          latitude: step.maneuver.location[1],
          longitude: step.maneuver.location[0]
        } : null,
        endLocation: null
      }));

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
      encodedPolyline: route.geometry || null,
      routeLabels: index === 0 ? ['DEFAULT_ROUTE'] : ['ALTERNATE_ROUTE'],
      description: route.legs?.[0]?.summary || (index === 0 ? 'Primary road route' : `Alternative road route ${index}`),
      warnings: [],
      legs,
      steps: allSteps
    };
  });
}

/**
 * Fetches route alternatives from Google Routes API (or OSRM when Google key is unavailable)
 * @param {Object} params 
 * @param {Object} params.origin { latitude, longitude }
 * @param {Object} params.destination { latitude, longitude }
 * @returns {Promise<Array>} Array of normalized route objects
 */
export const getCandidateRoutes = async ({ origin, destination }) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  const hasGoogleKey = apiKey && apiKey.startsWith('AIza');

  if (hasGoogleKey) {
    const requestBody = {
      origin: {
        location: {
          latLng: {
            latitude: origin.latitude,
            longitude: origin.longitude
          }
        }
      },
      destination: {
        location: {
          latLng: {
            latitude: destination.latitude,
            longitude: destination.longitude
          }
        }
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
        timeout: 10000 // 10 seconds timeout
      });

      const routes = response.data?.routes || [];
      if (routes.length > 0) {
        return routes.map((route, index) => {
          const legs = normalizeLegs(route.legs);
          const steps = legs.flatMap(l => l.steps || []);
          return {
            routeId: `google-route-${index}`,
            distanceMeters: parseInt(route.distanceMeters, 10),
            durationSeconds: parseDurationSeconds(route.duration),
            staticDurationSeconds: parseDurationSeconds(route.staticDuration),
            encodedPolyline: route.polyline?.encodedPolyline || null,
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

  const dLat = destination.latitude - origin.latitude;
  const dLng = destination.longitude - origin.longitude;
  const directKm = Math.sqrt(dLat * dLat + dLng * dLng) * 111;
  const baseMeters = Math.max(1000, Math.round(directKm * 1000 * 1.25));
  const baseDuration = Math.round((baseMeters / 1000 / 30) * 3600);

  const buildGeometricBypass = () => ({
    routeId: 'candidate-route-bypass',
    distanceMeters: Math.round(baseMeters * 1.15),
    durationSeconds: Math.round(baseDuration * 1.18),
    encodedPolyline: polyline.encode([
      [origin.latitude, origin.longitude],
      [origin.latitude + dLat * 0.25 - 0.008, origin.longitude + dLng * 0.25 + 0.010],
      [origin.latitude + dLat * 0.75 + 0.008, origin.longitude + dLng * 0.75 - 0.010],
      [destination.latitude, destination.longitude]
    ]),
    routeLabels: ['ALTERNATE_ROUTE'],
    description: 'Secondary bypass corridor',
    warnings: [],
    legs: [],
    steps: []
  });

  try {
    const osrmRoutes = await getOsrmCandidateRoutes({ origin, destination });
    if (osrmRoutes.length === 1) {
      return [...osrmRoutes, buildGeometricBypass()];
    }
    return osrmRoutes;
  } catch (osrmErr) {
    console.warn('OSRM routing failed, falling back to geometric candidate corridors:', osrmErr.message);
    return [
      {
        routeId: 'candidate-route-primary',
        distanceMeters: baseMeters,
        durationSeconds: baseDuration,
        encodedPolyline: polyline.encode([
          [origin.latitude, origin.longitude],
          [origin.latitude + dLat * 0.33, origin.longitude + dLng * 0.33],
          [origin.latitude + dLat * 0.66, origin.longitude + dLng * 0.66],
          [destination.latitude, destination.longitude]
        ]),
        routeLabels: ['DEFAULT_ROUTE'],
        description: 'Primary emergency transit corridor',
        warnings: [],
        legs: [],
        steps: []
      },
      buildGeometricBypass()
    ];
  }
};
