import prisma, { isPrismaCircuitOpen, tripPrismaCircuit } from '../config/prisma.js';

/**
 * Mission Tracking Integration Service
 * 
 * Provides lightweight tracking state persistence for disaster response missions.
 * Consumes mission parameters from Resource Allocation without owning resource allocation logic.
 */

/**
 * Creates or updates the route tracking state for a mission.
 * 
 * @param {Object} params
 * @param {string} params.missionId
 * @param {string} [params.resourceId]
 * @param {string} [params.resourceType='DEFAULT']
 * @param {string} [params.priority='MEDIUM']
 * @param {Object} params.source { latitude, longitude }
 * @param {Object} params.destination { latitude, longitude }
 * @param {Object} params.selectionResult - Output from selectRoutes
 * @returns {Promise<Object>} Persisted MissionRouteState record
 */
// In-memory mission route state cache to ensure resilient retrieval in tests and edge environments
const inMemoryMissionStore = new Map();

export async function persistMissionRouteState({
  missionId,
  resourceId = null,
  resourceType = 'DEFAULT',
  priority = 'MEDIUM',
  source,
  destination,
  selectionResult
}) {
  if (!missionId) return null;

  const primary = selectionResult.primaryRoute;
  const backups = selectionResult.backupRoutes || [];
  const rejected = selectionResult.rejectedRoutes || [];
  const allCandidates = selectionResult.allCandidates || [];

  const primaryRouteData = primary ? {
    routeId: primary.routeId,
    distanceMeters: primary.distanceMeters,
    durationSeconds: primary.durationSeconds,
    encodedPolyline: primary.encodedPolyline,
    score: primary.score,
    breakdown: primary.breakdown || primary.scoreBreakdown,
    roadConditionAssessment: primary.roadConditionAssessment,
    matchedConditions: primary.matchedIncidents || primary.matchedConditions || [],
    legs: primary.legs || [],
    steps: primary.steps || []
  } : null;

  const backupRoutesData = backups.map(b => ({
    routeId: b.routeId,
    distanceMeters: b.distanceMeters,
    durationSeconds: b.durationSeconds,
    encodedPolyline: b.encodedPolyline,
    score: b.score,
    breakdown: b.breakdown || b.scoreBreakdown,
    roadConditionAssessment: b.roadConditionAssessment,
    matchedConditions: b.matchedIncidents || b.matchedConditions || [],
    legs: b.legs || [],
    steps: b.steps || []
  }));

  const rejectedRoutesData = rejected.map(r => ({
    routeId: r.routeId,
    distanceMeters: r.distanceMeters,
    durationSeconds: r.durationSeconds,
    encodedPolyline: r.encodedPolyline,
    score: r.score,
    blockingCondition: r.blockingCondition,
    evidenceSource: r.evidenceSource,
    confidence: r.confidence,
    rejectionReason: r.rejectionReason,
    reasons: r.reasons || [],
    matchedConditions: r.matchedIncidents || r.matchedConditions || [],
    legs: r.legs || [],
    steps: r.steps || []
  }));

  const allCandidatesData = allCandidates.map(c => ({
    routeId: c.routeId,
    status: c.status,
    selectionStatus: c.selectionStatus,
    isSelected: c.isSelected,
    isShortest: c.isShortest,
    distanceMeters: c.distanceMeters,
    durationSeconds: c.durationSeconds,
    encodedPolyline: c.encodedPolyline,
    score: c.score,
    scoreBreakdown: c.scoreBreakdown || c.breakdown,
    rejectionReason: c.rejectionReason,
    rejectionReasons: c.rejectionReasons || [],
    matchedConditions: c.matchedConditions || c.matchedIncidents || [],
    legs: c.legs || [],
    steps: c.steps || []
  }));

  const memoryRecord = {
    id: `mem-${missionId}`,
    missionId,
    resourceId,
    resourceType,
    priority,
    sourceLatitude: source.latitude,
    sourceLongitude: source.longitude,
    destinationLatitude: destination.latitude,
    destinationLongitude: destination.longitude,
    routeStatus: selectionResult.status,
    primaryRouteId: primary ? primary.routeId : null,
    routeScore: primary ? primary.score : null,
    primaryRouteData,
    backupRoutesData,
    rejectedRoutesData,
    allCandidatesData,
    rerouteCount: 0,
    lastRouteCalculationAt: new Date(),
    lastRoadConditionEvaluation: new Date(),
    createdAt: new Date(),
    updatedAt: new Date()
  };
  inMemoryMissionStore.set(missionId, memoryRecord);

  if (isPrismaCircuitOpen()) {
    return memoryRecord;
  }
  try {
    const upsertPromise = prisma.missionRouteState.upsert({
      where: { missionId },
      create: {
        missionId,
        resourceId,
        resourceType,
        priority,
        sourceLatitude: source.latitude,
        sourceLongitude: source.longitude,
        destinationLatitude: destination.latitude,
        destinationLongitude: destination.longitude,
        routeStatus: selectionResult.status,
        primaryRouteId: primary ? primary.routeId : null,
        routeScore: primary ? primary.score : null,
        primaryRouteData,
        backupRoutesData,
        rejectedRoutesData,
        allCandidatesData,
        rerouteCount: 0,
        lastRouteCalculationAt: new Date(),
        lastRoadConditionEvaluation: new Date()
      },
      update: {
        resourceId,
        resourceType,
        priority,
        sourceLatitude: source.latitude,
        sourceLongitude: source.longitude,
        destinationLatitude: destination.latitude,
        destinationLongitude: destination.longitude,
        routeStatus: selectionResult.status,
        primaryRouteId: primary ? primary.routeId : null,
        routeScore: primary ? primary.score : null,
        primaryRouteData,
        backupRoutesData,
        rejectedRoutesData,
        allCandidatesData,
        lastRouteCalculationAt: new Date(),
        lastRoadConditionEvaluation: new Date()
      }
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Prisma database connection timeout')), 1000)
    );

    const record = await Promise.race([upsertPromise, timeoutPromise]);
    inMemoryMissionStore.set(missionId, record);
    return record;
  } catch (err) {
    tripPrismaCircuit();
    console.warn('Database persistence unavailable, retaining mission state in resilient store:', err.message);
    return memoryRecord;
  }
}

/**
 * Retrieves the current route tracking state for a given mission.
 * 
 * @param {string} missionId 
 * @returns {Promise<Object|null>}
 */
export async function getMissionRouteState(missionId) {
  if (!missionId) return null;
  try {
    const record = await prisma.missionRouteState.findUnique({
      where: { missionId }
    });
    if (record) return record;
  } catch (err) {
    // fallback to in-memory store
  }
  return inMemoryMissionStore.get(missionId) || null;
}

export { inMemoryMissionStore };
