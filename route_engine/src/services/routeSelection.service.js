/**
 * Route Selection Service
 * 
 * Takes scored candidate routes, filters out INVALID routes,
 * ranks the remaining VALID routes by lowest penalty score,
 * and selects:
 * - primaryRoute (lowest penalty score)
 * - backupRoutes (subsequent valid routes)
 * - rejectedRoutes (all invalid routes with specific rejection reasons)
 * 
 * Handles cases:
 * - 0 routes or 0 valid routes -> status: "NO_SAFE_ROUTE_FOUND"
 * - 1 valid route -> primaryRoute, backupRoutes = []
 * - Multiple valid routes -> primaryRoute + sorted backupRoutes
 * 
 * Never invents fake alternative routes if only 1 exists or if all are invalid.
 */

/**
 * Selects primary and backup routes from scored candidate routes.
 * 
 * @param {Object} params
 * @param {Array<Object>} params.scoredRoutes - Output from scoreCandidateRoutes
 * @param {Object} [params.resourcePolicy]
 * @param {string} [params.priority='MEDIUM']
 * @returns {{
 *   status: 'ROUTE_FOUND' | 'NO_SAFE_ROUTE_FOUND',
 *   primaryRoute: Object | null,
 *   backupRoutes: Array<Object>,
 *   rejectedRoutes: Array<Object>,
 *   decisionReasons: Array<string>
 * }}
 */
export function selectRoutes({ scoredRoutes = [], resourcePolicy = null, priority = 'MEDIUM' } = {}) {
  const rejectedRoutes = [];
  const validRoutes = [];

  for (const route of scoredRoutes) {
    const isUnavailable = route.status === 'UNAVAILABLE' || route.blockingCondition === 'MISSING_GEOMETRY' || route.ruleViolated === 'MISSING_GEOMETRY';
    if (isUnavailable) {
      const primaryReason = route.rejectionReason || route.reasons?.[0]?.message || 'Route geometry or evaluation could not be obtained from routing provider.';
      const rawReasons = route.reasons || [];
      const structuredReasons = rawReasons.map(r => ({
        code: r.type || 'MISSING_GEOMETRY',
        message: r.message || primaryReason,
        source: r.source || route.evidenceSource || 'ROUTING_PROVIDER',
        evidenceId: r.evidenceId || null,
        confidence: r.confidence || 'HIGH',
        reportedAt: r.reportedAt || r.updatedAt || null
      }));

      rejectedRoutes.push({
        routeId: route.routeId,
        status: 'UNAVAILABLE',
        selectionStatus: 'REJECTED',
        distanceMeters: route.distanceMeters ?? null,
        durationSeconds: route.durationSeconds ?? null,
        encodedPolyline: null,
        score: null,
        scoreBreakdown: route.breakdown || null,
        blockingCondition: 'MISSING_GEOMETRY',
        evidenceSource: route.evidenceSource || 'ROUTING_PROVIDER',
        confidence: 'HIGH',
        freshness: 'N/A',
        rejectionReason: primaryReason,
        ruleViolated: 'MISSING_GEOMETRY',
        reasons: structuredReasons.length > 0 ? structuredReasons : [{
          code: 'MISSING_GEOMETRY',
          message: primaryReason,
          source: route.evidenceSource || 'ROUTING_PROVIDER',
          confidence: 'HIGH'
        }],
        allReasons: rawReasons,
        matchedIncidents: route.matchedIncidents || []
      });
    } else if (route.status === 'INVALID' || route.status === 'REJECTED') {
      const primaryRejection = route.rejectionReason || route.reasons?.[0]?.message || 'Route is blocked by verified hazard or road closure';
      const ruleViolated = route.blockingCondition || route.ruleViolated || route.reasons?.[0]?.type || 'ROAD_CLOSED';
      const rawReasons = route.reasons || [];
      const structuredReasons = rawReasons.map(r => ({
        code: r.type || ruleViolated,
        message: r.message || primaryRejection,
        source: r.source || route.evidenceSource || 'ROAD_CONDITION_ENGINE',
        evidenceId: r.evidenceId || null,
        confidence: r.confidence || route.confidence || 'HIGH',
        reportedAt: r.reportedAt || r.updatedAt || null
      }));

      rejectedRoutes.push({
        routeId: route.routeId,
        status: 'REJECTED',
        selectionStatus: 'REJECTED',
        distanceMeters: route.distanceMeters ?? null,
        durationSeconds: route.durationSeconds ?? null,
        encodedPolyline: route.encodedPolyline || null,
        coordinates: route.coordinates || null,
        score: route.score ?? null,
        scoreBreakdown: route.breakdown || null,
        blockingCondition: ruleViolated,
        evidenceSource: route.evidenceSource || route.reasons?.[0]?.source || 'ROAD_CONDITION_ENGINE',
        confidence: route.confidence || route.reasons?.[0]?.confidence || 'HIGH',
        freshness: route.freshness || route.reasons?.[0]?.freshness || 'N/A',
        rejectionReason: primaryRejection,
        ruleViolated,
        reasons: structuredReasons.length > 0 ? structuredReasons : [{
          code: ruleViolated,
          message: primaryRejection,
          source: route.evidenceSource || 'ROAD_CONDITION_ENGINE',
          confidence: route.confidence || 'HIGH'
        }],
        allReasons: rawReasons,
        matchedIncidents: route.matchedIncidents || [],
        legs: route.legs || [],
        steps: route.steps || []
      });
    } else if (route.status === 'VALID' || route.status === 'SELECTED' || route.status === 'FEASIBLE_ALTERNATIVE') {
      validRoutes.push(route);
    }
  }

  // Identify shortest-distance candidate among all candidate routes that have distanceMeters
  let shortestRouteId = null;
  let minDistance = Infinity;
  for (const r of scoredRoutes) {
    if (typeof r.distanceMeters === 'number' && !Number.isNaN(r.distanceMeters) && r.distanceMeters < minDistance) {
      minDistance = r.distanceMeters;
      shortestRouteId = r.routeId;
    }
  }

  // Sort valid routes ascending by score (lowest score is best)
  validRoutes.sort((a, b) => (a.score ?? 0) - (b.score ?? 0));

  const decisionReasons = [];

  if (validRoutes.length === 0) {
    decisionReasons.push(
      scoredRoutes.length === 0
        ? 'No candidate routes returned by routing provider.'
        : `All ${scoredRoutes.length} candidate route(s) are blocked by active hazards or road closures.`
    );

    const allCandidates = scoredRoutes.map(candidate => {
      const isShortest = candidate.routeId === shortestRouteId;
      const rej = rejectedRoutes.find(r => r.routeId === candidate.routeId);
      return {
        routeId: candidate.routeId,
        status: 'REJECTED',
        selectionStatus: 'REJECTED',
        isSelected: false,
        isShortest,
        distanceMeters: candidate.distanceMeters ?? null,
        durationSeconds: candidate.durationSeconds ?? null,
        encodedPolyline: candidate.encodedPolyline || null,
      coordinates: candidate.coordinates || null,
        score: null,
        scoreBreakdown: candidate.breakdown || null,
        rejectionReason: rej?.rejectionReason || 'Route is blocked by verified hazard or road closure',
        rejectionReasons: rej?.reasons || [],
        matchedConditions: candidate.matchedIncidents || [],
        roadConditionAssessment: candidate.roadConditionAssessment || null
      };
    });

    return {
      status: 'NO_SAFE_ROUTE_FOUND',
      primaryRoute: null,
      backupRoutes: [],
      rejectedRoutes,
      allCandidates,
      selectedRouteId: null,
      shortestRouteId,
      decisionReasons
    };
  }

  const primary = {
    ...validRoutes[0],
    selectionStatus: 'SELECTED',
    status: 'PRIMARY',
    rejectionReason: null,
    reasons: validRoutes[0].reasons || []
  };

  const backups = validRoutes.slice(1).map((b, idx) => ({
    ...b,
    selectionStatus: 'FEASIBLE_ALTERNATIVE',
    status: 'BACKUP',
    rejectionReason: null,
    description: b.description || `Feasible alternative corridor (rank ${idx + 2}, score: ${b.score}).`,
    reasons: b.reasons || []
  }));

  decisionReasons.push(
    `Selected route ${primary.routeId} as PRIMARY with best risk-adjusted score of ${primary.score}.`
  );

  if (backups.length > 0) {
    const backupIds = backups.map(b => `${b.routeId} (score: ${b.score})`).join(', ');
    decisionReasons.push(`Designated ${backups.length} valid alternative(s) as FEASIBLE_ALTERNATIVE: ${backupIds}.`);
  } else {
    decisionReasons.push('No alternative valid routes available for backup designation.');
  }

  if (rejectedRoutes.length > 0) {
    decisionReasons.push(
      `Explicitly rejected ${rejectedRoutes.length} candidate route(s) due to verified safety or road closure rules.`
    );
  }

  // Construct comprehensive allCandidates list preserving full details
  const allCandidates = scoredRoutes.map(candidate => {
    const isSelected = candidate.routeId === primary.routeId;
    const isBackup = backups.some(b => b.routeId === candidate.routeId);
    const isShortest = candidate.routeId === shortestRouteId;
    const rej = rejectedRoutes.find(r => r.routeId === candidate.routeId);

    let status = 'REJECTED';
    let selectionStatus = 'REJECTED';
    if (isSelected) {
      status = 'PRIMARY';
      selectionStatus = 'SELECTED';
    } else if (isBackup) {
      status = 'BACKUP';
      selectionStatus = 'FEASIBLE_ALTERNATIVE';
    }

    return {
      routeId: candidate.routeId,
      status,
      selectionStatus,
      isSelected,
      isShortest,
      distanceMeters: candidate.distanceMeters ?? null,
      durationSeconds: candidate.durationSeconds ?? null,
      encodedPolyline: candidate.encodedPolyline || null,
      coordinates: candidate.coordinates || null,
      score: candidate.score ?? null,
      scoreBreakdown: candidate.breakdown || null,
      rejectionReason: rej ? rej.rejectionReason : null,
      rejectionReasons: rej ? (rej.reasons || []) : [],
      matchedConditions: candidate.matchedIncidents || [],
      roadConditionAssessment: candidate.roadConditionAssessment || null,
      legs: candidate.legs || [],
      steps: candidate.steps || []
    };
  });

  return {
    status: 'ROUTE_FOUND',
    primaryRoute: primary,
    backupRoutes: backups,
    rejectedRoutes,
    allCandidates,
    selectedRouteId: primary.routeId,
    shortestRouteId,
    decisionReasons
  };
}
