import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { selectRoutes } from '../src/services/routeSelection.service.js';
import { scoreCandidateRoutes } from '../src/services/routeScoring.service.js';
import { getResourcePolicy } from '../src/services/resourceRiskPolicy.service.js';
import { getAdminRouteAnalysis, getUserRouteResult } from '../src/services/routeQuery.service.js';
import routeOptimizationRoutes from '../src/routes/routeOptimization.routes.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

console.log('================================================================');
console.log('RUNNING COMPREHENSIVE ROUTE CANDIDATE & ACCESS CONTROL TESTS');
console.log('================================================================\n');

const dummyPolyline1 = 'ib_`F`p}bMj@?_@?';
const dummyPolyline2 = 'gb_`F~o}bMlA?a@?';
const dummyPolyline3 = 'kb_`F|n}bMnB?c@?';

// -----------------------------------------------------------------------------
// Test 1: All candidate routes retained with PRIMARY, BACKUP, REJECTED statuses
// -----------------------------------------------------------------------------
console.log('Test 1: Candidate routes retention, statuses, and geometry retention...');

const candidateA = {
  routeId: 'candidate-shortest-blocked',
  distanceMeters: 5000,
  durationSeconds: 600,
  encodedPolyline: dummyPolyline1,
  roadConditionAssessment: {
    status: 'BLOCKED',
    confidence: 'HIGH',
    reasons: [{
      type: 'ROAD_CLOSED',
      message: 'Highway overpass collapsed due to flash flood',
      source: 'WAZE',
      confidence: 'HIGH',
      ageSeconds: 60,
      reportedAt: new Date().toISOString()
    }]
  },
  matchedIncidents: [{
    incidentId: 'waze-hazard-101',
    type: 'ROAD_CLOSED',
    conditionType: 'ROAD_CLOSED',
    confidence: 'HIGH',
    freshness: 'FRESH',
    source: 'WAZE'
  }]
};

const candidateB = {
  routeId: 'candidate-safest',
  distanceMeters: 7500,
  durationSeconds: 850,
  encodedPolyline: dummyPolyline2,
  roadConditionAssessment: {
    status: 'UNKNOWN',
    confidence: 'UNKNOWN',
    reasons: []
  },
  matchedIncidents: []
};

const candidateC = {
  routeId: 'candidate-backup',
  distanceMeters: 9000,
  durationSeconds: 980,
  encodedPolyline: dummyPolyline3,
  roadConditionAssessment: {
    status: 'RISKY',
    confidence: 'MEDIUM',
    reasons: [{
      type: 'TRAFFIC',
      message: 'Moderate congestion on corridor',
      source: 'OPENWEB_NINJA',
      confidence: 'MEDIUM'
    }]
  },
  matchedIncidents: []
};

const policy = getResourcePolicy({ resourceType: 'RELIEF_TRUCK', priority: 'HIGH' });
const scored = scoreCandidateRoutes({
  candidateRoutes: [candidateA, candidateB, candidateC],
  policy
});

const selection = selectRoutes({
  scoredRoutes: scored,
  resourcePolicy: policy
});

assert.strictEqual(selection.status, 'ROUTE_FOUND');
assert.strictEqual(selection.primaryRoute.routeId, 'candidate-safest');
assert.strictEqual(selection.primaryRoute.status, 'PRIMARY');

// 1. All candidates retained
assert.strictEqual(selection.allCandidates.length, 3, 'Must retain all 3 candidate routes');

// 2. Route geometry retained for rejected routes
const rejectedInCandidates = selection.allCandidates.find(c => c.routeId === 'candidate-shortest-blocked');
assert.ok(rejectedInCandidates, 'Rejected route must be present in allCandidates');
assert.strictEqual(rejectedInCandidates.status, 'REJECTED');
assert.strictEqual(rejectedInCandidates.encodedPolyline, dummyPolyline1, 'Geometry must NOT be discarded for rejected routes');

// 3. Rejected routes contain actual rejection explanations
assert.ok(rejectedInCandidates.rejectionReason, 'Rejection explanation must be present');
assert.ok(rejectedInCandidates.rejectionReason.length > 5, 'Rejection explanation must be descriptive');
assert.ok(rejectedInCandidates.rejectionReasons.length > 0, 'Structured rejection reasons must be present');
assert.strictEqual(rejectedInCandidates.rejectionReasons[0].code, 'ROAD_CLOSED');
assert.strictEqual(rejectedInCandidates.rejectionReasons[0].source, 'WAZE');

// 4. Valid non-selected routes classified as BACKUP
const backupInCandidates = selection.allCandidates.find(c => c.routeId === 'candidate-backup');
assert.ok(backupInCandidates, 'Backup route must be present');
assert.strictEqual(backupInCandidates.status, 'BACKUP');
assert.strictEqual(backupInCandidates.selectionStatus, 'FEASIBLE_ALTERNATIVE');

// 5. Shortest route and selected route identified independently
assert.strictEqual(selection.shortestRouteId, 'candidate-shortest-blocked', 'Candidate A is shortest distance (5000m)');
assert.strictEqual(selection.selectedRouteId, 'candidate-safest', 'Candidate B is selected safest');
assert.strictEqual(rejectedInCandidates.isShortest, true, 'Shortest candidate was correctly flagged as rejected shortest');
assert.strictEqual(selection.primaryRoute.routeId !== selection.shortestRouteId, true, 'Selected route is distinct from shortest candidate');

console.log('✓ Test 1 Passed: Complete candidate route retention, geometry, statuses, and rejection reasons verified.');

// -----------------------------------------------------------------------------
// Test 2: Single Google candidate returned (no invented candidates)
// -----------------------------------------------------------------------------
console.log('\nTest 2: Single Google candidate handling...');
const singleCandidate = [{
  routeId: 'only-one-route',
  distanceMeters: 4200,
  durationSeconds: 500,
  encodedPolyline: dummyPolyline1,
  roadConditionAssessment: { status: 'UNKNOWN', confidence: 'UNKNOWN', reasons: [] },
  matchedIncidents: []
}];

const scoredSingle = scoreCandidateRoutes({ candidateRoutes: singleCandidate, policy });
const selectionSingle = selectRoutes({ scoredRoutes: scoredSingle, resourcePolicy: policy });

assert.strictEqual(selectionSingle.status, 'ROUTE_FOUND');
assert.strictEqual(selectionSingle.primaryRoute.routeId, 'only-one-route');
assert.strictEqual(selectionSingle.backupRoutes.length, 0, 'Must NOT invent backup routes when only one route returned');
assert.strictEqual(selectionSingle.allCandidates.length, 1, 'Exactly one candidate retained');
assert.strictEqual(selectionSingle.selectedRouteId, 'only-one-route');
assert.strictEqual(selectionSingle.shortestRouteId, 'only-one-route');

console.log('✓ Test 2 Passed: Single candidate handled without fabricated routes.');

// -----------------------------------------------------------------------------
// Test 3: Missing evidence does not fabricate rejection reasons
// -----------------------------------------------------------------------------
console.log('\nTest 3: Missing evidence handling...');
const clearCandidate = [{
  routeId: 'clear-route',
  distanceMeters: 3000,
  durationSeconds: 300,
  encodedPolyline: dummyPolyline1,
  roadConditionAssessment: { status: 'UNKNOWN', confidence: 'UNKNOWN', reasons: [] },
  matchedIncidents: []
}];
const scoredClear = scoreCandidateRoutes({ candidateRoutes: clearCandidate, policy });
const selectionClear = selectRoutes({ scoredRoutes: scoredClear, resourcePolicy: policy });
assert.strictEqual(selectionClear.rejectedRoutes.length, 0, 'No rejected routes when no hazards present');
assert.strictEqual(selectionClear.primaryRoute.rejectionReason, null);

console.log('✓ Test 3 Passed: Missing evidence does not fabricate rejections.');

// -----------------------------------------------------------------------------
// Test 4: HTTP API tests (Admin vs User endpoints and RBAC)
// -----------------------------------------------------------------------------
console.log('\nTest 4: HTTP API Admin vs User endpoints, filtering, and RBAC...');

const testApp = express();
testApp.use(express.json());
testApp.use('/api/routes', routeOptimizationRoutes);
testApp.use(errorHandler);

const server = http.createServer(testApp);

await new Promise((resolve) => server.listen(0, resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

async function request(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, options);
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

try {
  // 4a. Admin endpoint without admin role should be 403 Forbidden
  console.log('Testing Admin endpoint unauthorized / forbidden access...');
  const adminUnauth = await request('/api/routes/admin/mission-test-1', {
    headers: { 'x-user-role': 'CITIZEN', 'x-user-id': 'citizen-user' }
  });
  assert.strictEqual(adminUnauth.status, 403, 'Citizen must NOT access admin endpoint');

  const adminNoToken = await request('/api/routes/admin/mission-test-1');
  assert.strictEqual(adminNoToken.status, 403, 'Anonymous user must NOT access admin endpoint');

  // 4b. User endpoint with CITIZEN or RESPONDER should succeed or return 404 if mission not found
  console.log('Testing User endpoint access permissions...');
  const userAccess = await request('/api/routes/user/mission-nonexistent', {
    headers: { 'x-user-role': 'RESPONDER', 'x-user-id': 'responder-user' }
  });
  assert.strictEqual(userAccess.status, 404, 'Authorized user gets 404 for missing mission, not 403');

  // 4c. Optimize a multi-stop mission and query both endpoints
  console.log('Optimizing mission legs and validating Admin vs User responses...');
  
  // Leg 0
  const leg0Res = await request('/api/routes/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missionId: 'MISSION-MULTI-999-LEG-0',
      source: { latitude: 19.0760, longitude: 72.8777 },
      destination: { latitude: 19.0800, longitude: 72.8850 },
      resourceType: 'RELIEF_TRUCK',
      priority: 'HIGH'
    })
  });
  assert.strictEqual(leg0Res.status, 200);

  // Leg 1
  const leg1Res = await request('/api/routes/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missionId: 'MISSION-MULTI-999-LEG-1',
      source: { latitude: 19.0800, longitude: 72.8850 },
      destination: { latitude: 19.0950, longitude: 72.8990 },
      resourceType: 'RELIEF_TRUCK',
      priority: 'HIGH'
    })
  });
  assert.strictEqual(leg1Res.status, 200);

  // Query Admin endpoint
  const adminRes = await request('/api/routes/admin/MISSION-MULTI-999', {
    headers: { 'x-user-role': 'ADMIN', 'x-user-id': 'admin-super' }
  });

  assert.strictEqual(adminRes.status, 200);
  assert.strictEqual(adminRes.body.success, true);
  const adminData = adminRes.body.data;
  assert.strictEqual(adminData.missionId, 'MISSION-MULTI-999');
  assert.strictEqual(adminData.isMultiStop, true);
  assert.strictEqual(adminData.legs.length, 2);
  assert.strictEqual(adminData.legs[0].legIndex, 0);
  assert.strictEqual(adminData.legs[1].legIndex, 1);
  assert.ok(Array.isArray(adminData.legs[0].candidateRoutes), 'Admin leg must include candidateRoutes array');
  assert.ok(adminData.legs[0].selectedRouteId, 'Admin leg must include selectedRouteId');
  console.log('✓ Admin endpoint returned all candidates, selectedRouteId, and ordered legs.');

  // Query User endpoint
  const userRes = await request('/api/routes/user/MISSION-MULTI-999', {
    headers: { 'x-user-role': 'CITIZEN', 'x-user-id': 'citizen-viewer' }
  });

  assert.strictEqual(userRes.status, 200);
  assert.strictEqual(userRes.body.success, true);
  const userData = userRes.body.data;
  assert.strictEqual(userData.missionId, 'MISSION-MULTI-999');
  assert.strictEqual(userData.isMultiStop, true);
  assert.strictEqual(userData.legs.length, 2);

  // Verify User endpoint privacy guarantees:
  assert.strictEqual(userData.candidateRoutes, undefined, 'User endpoint must NOT expose candidateRoutes');
  assert.strictEqual(userData.rejectedRoutes, undefined, 'User endpoint must NOT expose rejectedRoutes');
  assert.strictEqual(userData.rejectionReasons, undefined, 'User endpoint must NOT expose rejectionReasons');
  assert.strictEqual(userData.scoreBreakdown, undefined, 'User endpoint must NOT expose scoreBreakdown');

  userData.legs.forEach((leg, idx) => {
    assert.strictEqual(leg.candidateRoutes, undefined, `User leg ${idx} must not expose candidateRoutes`);
    assert.strictEqual(leg.rejectedRoutes, undefined, `User leg ${idx} must not expose rejectedRoutes`);
    assert.strictEqual(leg.rejectionReason, undefined, `User leg ${idx} must not expose rejectionReason`);
    assert.strictEqual(leg.score, undefined, `User leg ${idx} must not expose score`);
    assert.ok(leg.encodedPolyline, `User leg ${idx} must expose selected encodedPolyline`);
    assert.ok(typeof leg.distanceMeters === 'number', `User leg ${idx} must expose distanceMeters`);
    assert.ok(typeof leg.durationSeconds === 'number', `User leg ${idx} must expose durationSeconds`);
  });

  console.log('✓ User endpoint verified: Only selected routes and necessary journey fields exposed; zero internal risk data leaked.');

} finally {
  server.close(() => {
    process.exit(0);
  });
}

console.log('\n================================================================');
console.log('ALL COMPREHENSIVE CANDIDATE ROUTE & ACCESS CONTROL TESTS PASSED! 🎉');
console.log('================================================================');
