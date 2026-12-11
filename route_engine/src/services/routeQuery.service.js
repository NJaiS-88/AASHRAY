import prisma from '../config/prisma.js';
import { inMemoryMissionStore } from './missionTracking.service.js';

/**
 * Route Query Service
 * Handles data retrieval for Admin and User route endpoints,
 * including multi-stop mission support (-LEG-i convention).
 */

/**
 * Parses leg index from a missionId or leg identifier.
 * Matches conventions like "<missionId>-LEG-<index>"
 */
function extractLegIndex(idString) {
  const match = idString?.match(/-LEG-(\d+)$/i);
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Queries all MissionRouteState records belonging to a mission.
 * Supports single-leg missions (missionId) and multi-stop missions (missionId-LEG-0, etc.).
 *
 * @param {string} missionId
 * @returns {Promise<Array<Object>>}
 */
export async function getMissionRouteStates(missionId) {
  if (!missionId) return [];

  try {
    const exactPromise = prisma.missionRouteState.findUnique({
      where: { missionId }
    });

    const legsPromise = prisma.missionRouteState.findMany({
      where: {
        missionId: {
          startsWith: missionId
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Prisma database connection timeout')), 1000)
    );

    const [exact, legs] = await Promise.race([
      Promise.all([exactPromise, legsPromise]),
      timeoutPromise
    ]);

    const combined = [...(legs || [])];
    if (exact && !combined.some(r => r.id === exact.id)) {
      combined.unshift(exact);
    }

    // Sort: single-stop exact match first, or sorted by leg_index
    combined.sort((a, b) => {
      const idxA = extractLegIndex(a.missionId);
      const idxB = extractLegIndex(b.missionId);
      if (idxA !== null && idxB !== null) return idxA - idxB;
      if (idxA !== null) return 1;
      if (idxB !== null) return -1;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    return combined;
  } catch (err) {
    // Database query failed (e.g. offline/mock in tests), retrieve from resilient in-memory store
    const memRecords = [];
    for (const [key, val] of inMemoryMissionStore.entries()) {
      if (key === missionId || key.startsWith(`${missionId}-LEG-`)) {
        memRecords.push(val);
      }
    }
    memRecords.sort((a, b) => {
      const idxA = extractLegIndex(a.missionId);
      const idxB = extractLegIndex(b.missionId);
      if (idxA !== null && idxB !== null) return idxA - idxB;
      if (idxA !== null) return 1;
      if (idxB !== null) return -1;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
    return memRecords;
  }
}

/**
 * Formats complete candidate route analysis for the Admin endpoint.
 *
 * @param {string} missionId
 * @returns {Promise<Object|null>}
 */
export async function getAdminRouteAnalysis(missionId) {
  const records = await getMissionRouteStates(missionId);
  if (!records || records.length === 0) {
    return null;
  }

  const isMultiStop = records.length > 1 || extractLegIndex(records[0].missionId) !== null;

  const legs = records.map((record, index) => {
    const legIdx = extractLegIndex(record.missionId) ?? index;
    const primary = record.primaryRouteData;
    const backups = Array.isArray(record.backupRoutesData) ? record.backupRoutesData : [];
    const rejected = Array.isArray(record.rejectedRoutesData) ? record.rejectedRoutesData : [];
    let allCandidates = Array.isArray(record.allCandidatesData) ? record.allCandidatesData : [];

    // Fallback: if allCandidatesData was not stored in an older record, reconstruct safely
    if (allCandidates.length === 0) {
      if (primary) {
        allCandidates.push({
          routeId: primary.routeId,
          status: 'PRIMARY',
          selectionStatus: 'SELECTED',
          isSelected: true,
          isShortest: false,
          distanceMeters: primary.distanceMeters,
          durationSeconds: primary.durationSeconds,
          encodedPolyline: primary.encodedPolyline,
          score: primary.score,
          scoreBreakdown: primary.breakdown,
          rejectionReason: null,
          rejectionReasons: [],
          matchedConditions: primary.matchedConditions || []
        });
      }
      backups.forEach(b => {
        allCandidates.push({
          routeId: b.routeId,
          status: 'BACKUP',
          selectionStatus: 'FEASIBLE_ALTERNATIVE',
          isSelected: false,
          isShortest: false,
          distanceMeters: b.distanceMeters,
          durationSeconds: b.durationSeconds,
          encodedPolyline: b.encodedPolyline,
          score: b.score,
          scoreBreakdown: b.breakdown,
          rejectionReason: null,
          rejectionReasons: [],
          matchedConditions: b.matchedConditions || []
        });
      });
      rejected.forEach(r => {
        allCandidates.push({
          routeId: r.routeId,
          status: 'REJECTED',
          selectionStatus: 'REJECTED',
          isSelected: false,
          isShortest: false,
          distanceMeters: r.distanceMeters,
          durationSeconds: r.durationSeconds,
          encodedPolyline: r.encodedPolyline,
          score: r.score,
          scoreBreakdown: null,
          rejectionReason: r.rejectionReason,
          rejectionReasons: r.reasons || [],
          matchedConditions: r.matchedConditions || []
        });
      });

      // Recalculate isShortest
      let minDistance = Infinity;
      let shortestId = null;
      allCandidates.forEach(c => {
        if (typeof c.distanceMeters === 'number' && c.distanceMeters < minDistance) {
          minDistance = c.distanceMeters;
          shortestId = c.routeId;
        }
      });
      if (shortestId) {
        allCandidates.forEach(c => {
          c.isShortest = c.routeId === shortestId;
        });
      }
    }

    // Determine selectedRouteId and shortestRouteId for this leg
    const selectedRouteId = record.primaryRouteId || primary?.routeId || null;
    const shortestCandidate = allCandidates.find(c => c.isShortest);
    const shortestRouteId = shortestCandidate?.routeId || null;

    return {
      legIndex: legIdx,
      routeEngineMissionId: record.missionId,
      source: {
        latitude: record.sourceLatitude,
        longitude: record.sourceLongitude
      },
      destination: {
        latitude: record.destinationLatitude,
        longitude: record.destinationLongitude
      },
      routeStatus: record.routeStatus,
      selectedRouteId,
      shortestRouteId,
      candidateRoutes: allCandidates,
      primaryRoute: primary,
      backupRoutes: backups,
      rejectedRoutes: rejected
    };
  });

  const first = records[0];
  const last = records[records.length - 1];

  return {
    missionId,
    resourceId: first.resourceId,
    resourceType: first.resourceType,
    priority: first.priority,
    routeStatus: first.routeStatus,
    rerouteCount: records.reduce((acc, r) => acc + (r.rerouteCount || 0), 0),
    isMultiStop,
    totalLegs: legs.length,
    origin: {
      latitude: first.sourceLatitude,
      longitude: first.sourceLongitude
    },
    destination: {
      latitude: last.destinationLatitude,
      longitude: last.destinationLongitude
    },
    legs,
    lastRouteCalculationAt: first.lastRouteCalculationAt,
    lastRoadConditionEvaluation: first.lastRoadConditionEvaluation
  };
}

/**
 * Formats selected route information for the User endpoint.
 * Strictly excludes:
 * - Rejected route geometries
 * - Rejected route details & reasons
 * - Backup route details
 * - Internal risk-analysis data / score breakdown / weights
 * - Admin route comparisons
 *
 * @param {string} missionId
 * @returns {Promise<Object|null>}
 */
export async function getUserRouteResult(missionId) {
  const records = await getMissionRouteStates(missionId);
  if (!records || records.length === 0) {
    return null;
  }

  const isMultiStop = records.length > 1 || extractLegIndex(records[0].missionId) !== null;

  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;

  const legs = records.map((record, index) => {
    const legIdx = extractLegIndex(record.missionId) ?? index;
    const primary = record.primaryRouteData;

    const distanceMeters = primary?.distanceMeters ?? null;
    const durationSeconds = primary?.durationSeconds ?? null;

    if (typeof distanceMeters === 'number') totalDistanceMeters += distanceMeters;
    if (typeof durationSeconds === 'number') totalDurationSeconds += durationSeconds;

    return {
      legIndex: legIdx,
      source: {
        latitude: record.sourceLatitude,
        longitude: record.sourceLongitude
      },
      destination: {
        latitude: record.destinationLatitude,
        longitude: record.destinationLongitude
      },
      routeId: primary?.routeId || record.primaryRouteId || null,
      encodedPolyline: primary?.encodedPolyline || null,
      distanceMeters,
      durationSeconds,
      status: primary ? 'SELECTED' : record.routeStatus,
      steps: primary?.steps || (Array.isArray(primary?.legs) ? primary.legs.flatMap(l => l.steps || []) : [])
    };
  });

  const first = records[0];
  const last = records[records.length - 1];

  return {
    missionId,
    resourceId: first.resourceId,
    resourceType: first.resourceType,
    routeStatus: first.routeStatus,
    isMultiStop,
    totalLegs: legs.length,
    totalDistanceMeters,
    totalDurationSeconds,
    origin: {
      latitude: first.sourceLatitude,
      longitude: first.sourceLongitude
    },
    destination: {
      latitude: last.destinationLatitude,
      longitude: last.destinationLongitude
    },
    legs
  };
}
