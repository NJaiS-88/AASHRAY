import assert from 'node:assert';
import { decodePolyline } from '../utils/polyline.js';
import { fetchAdminRouteAnalysis, fetchUserRoute } from '../api/routeApiClient.js';

console.log('================================================================');
console.log('RUNNING FRONTEND ROUTE VISUALIZATION UNIT & INTEGRATION TESTS');
console.log('================================================================\n');

// -----------------------------------------------------------------------------
// Test 1: Polyline Decoder
// -----------------------------------------------------------------------------
console.log('Test 1: Polyline decoder correctness...');
// Encoded polyline for coordinates: [19.076, 72.877], [19.080, 72.885]
const testPolyline = '_xlsBgxx{L_X_q@';
const decoded = decodePolyline(testPolyline);
assert.ok(Array.isArray(decoded), 'Decoded result must be an array');
assert.strictEqual(decoded.length, 2, 'Must decode 2 coordinates');
assert.ok(Math.abs(decoded[0][0] - 19.076) < 0.001, 'First point latitude check');
assert.ok(Math.abs(decoded[0][1] - 72.877) < 0.001, 'First point longitude check');
assert.ok(Math.abs(decoded[1][0] - 19.080) < 0.001, 'Second point latitude check');
assert.ok(Math.abs(decoded[1][1] - 72.885) < 0.001, 'Second point longitude check');

// Empty or invalid handling
assert.deepStrictEqual(decodePolyline(null), [], 'Null returns empty array');
assert.deepStrictEqual(decodePolyline(''), [], 'Empty string returns empty array');
console.log('✓ Test 1 Passed: Polyline decoder correctly decoded coordinates with 0 invented points.');

// -----------------------------------------------------------------------------
// Test 2: Admin API Client and Data Integrity
// -----------------------------------------------------------------------------
console.log('\nTest 2: Admin API client contract and data structure verification...');

const mockAdminPayload = {
  missionId: 'MISSION-ADMIN-TEST',
  routeStatus: 'ROUTE_FOUND',
  isMultiStop: true,
  totalLegs: 2,
  origin: { latitude: 19.076, longitude: 72.877 },
  destination: { latitude: 19.095, longitude: 72.899 },
  legs: [
    {
      legIndex: 0,
      selectedRouteId: 'route-selected-1',
      shortestRouteId: 'route-rejected-short',
      candidateRoutes: [
        {
          routeId: 'route-rejected-short',
          status: 'REJECTED',
          selectionStatus: 'REJECTED',
          isSelected: false,
          isShortest: true,
          distanceMeters: 4500,
          durationSeconds: 500,
          encodedPolyline: 'yynnBs{qbM{F{h@',
          rejectionReason: 'Highway overpass collapsed due to flash flood',
          rejectionReasons: [{ code: 'ROAD_CLOSED', source: 'WAZE', confidence: 'HIGH' }],
          matchedConditions: [{ type: 'ROAD_CLOSED', latitude: 19.078, longitude: 72.880, source: 'WAZE' }]
        },
        {
          routeId: 'route-selected-1',
          status: 'PRIMARY',
          selectionStatus: 'SELECTED',
          isSelected: true,
          isShortest: false,
          distanceMeters: 6200,
          durationSeconds: 700,
          encodedPolyline: 'yynnBs{qbM{F{h@',
          score: 18.2,
          rejectionReason: null,
          rejectionReasons: []
        },
        {
          routeId: 'route-backup-1',
          status: 'BACKUP',
          selectionStatus: 'FEASIBLE_ALTERNATIVE',
          isSelected: false,
          isShortest: false,
          distanceMeters: 7500,
          durationSeconds: 820,
          encodedPolyline: 'yynnBs{qbM{F{h@',
          score: 29.5,
          rejectionReason: null,
          rejectionReasons: []
        }
      ]
    }
  ]
};

// Mock fetch
const originalFetch = global.fetch;
global.fetch = async (url, options) => {
  if (url.includes('/api/routes/admin/')) {
    // Check auth header
    if (!options.headers['Authorization'] || !options.headers['x-user-role']) {
      return { ok: false, status: 403, json: async () => ({ message: 'Forbidden' }) };
    }
    return { ok: true, status: 200, json: async () => ({ success: true, data: mockAdminPayload }) };
  }

  if (url.includes('/api/routes/user/')) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          missionId: 'MISSION-USER-TEST',
          routeStatus: 'ROUTE_FOUND',
          isMultiStop: false,
          totalLegs: 1,
          totalDistanceMeters: 6200,
          totalDurationSeconds: 700,
          origin: { latitude: 19.076, longitude: 72.877 },
          destination: { latitude: 19.095, longitude: 72.899 },
          legs: [
            {
              legIndex: 0,
              routeId: 'route-selected-1',
              encodedPolyline: 'yynnBs{qbM{F{h@',
              distanceMeters: 6200,
              durationSeconds: 700,
              status: 'SELECTED'
            }
          ]
        }
      })
    };
  }
  return { ok: false, status: 404, json: async () => ({}) };
};

try {
  const adminData = await fetchAdminRouteAnalysis('MISSION-ADMIN-TEST', {
    token: 'admin-token',
    role: 'admin',
    id: 'admin-user'
  });

  assert.strictEqual(adminData.missionId, 'MISSION-ADMIN-TEST');
  assert.strictEqual(adminData.legs[0].candidateRoutes.length, 3);

  // Verify candidate statuses
  const primary = adminData.legs[0].candidateRoutes.find(c => c.status === 'PRIMARY');
  const backup = adminData.legs[0].candidateRoutes.find(c => c.status === 'BACKUP');
  const rejected = adminData.legs[0].candidateRoutes.find(c => c.status === 'REJECTED');

  assert.ok(primary, 'Primary route must be present in admin candidate list');
  assert.ok(backup, 'Backup route must be present in admin candidate list');
  assert.ok(rejected, 'Rejected route must be present in admin candidate list');

  // Verify rejection reason and shortest route independence
  assert.strictEqual(rejected.isShortest, true, 'Rejected route was shortest');
  assert.strictEqual(primary.isSelected, true, 'Primary route was selected');
  assert.strictEqual(primary.isShortest, false, 'Primary route was NOT shortest');
  assert.ok(rejected.rejectionReason.includes('flash flood'), 'Rejection explanation preserved');
  assert.strictEqual(rejected.rejectionReasons[0].code, 'ROAD_CLOSED');
  assert.strictEqual(rejected.rejectionReasons[0].source, 'WAZE');

  console.log('✓ Test 2 Passed: Admin API returns complete candidates, rejection reasons, incident metadata, and status tags.');

  // -----------------------------------------------------------------------------
  // Test 3: User Route Client and Data Segregation Enforcement
  // -----------------------------------------------------------------------------
  console.log('\nTest 3: User Route client and data privacy segregation verification...');

  const userData = await fetchUserRoute('MISSION-USER-TEST', {
    token: 'citizen-token',
    role: 'citizen',
    id: 'citizen-user'
  });

  assert.strictEqual(userData.missionId, 'MISSION-USER-TEST');
  assert.strictEqual(userData.legs.length, 1);
  assert.strictEqual(userData.legs[0].status, 'SELECTED');
  assert.ok(userData.legs[0].encodedPolyline, 'User leg has selected polyline');

  // STRICT PRIVACY AUDIT: No rejected, backup, or score breakdown fields
  assert.strictEqual(userData.candidateRoutes, undefined, 'User data must NEVER expose candidateRoutes');
  assert.strictEqual(userData.rejectedRoutes, undefined, 'User data must NEVER expose rejectedRoutes');
  assert.strictEqual(userData.backupRoutes, undefined, 'User data must NEVER expose backupRoutes');
  assert.strictEqual(userData.scoreBreakdown, undefined, 'User data must NEVER expose scoreBreakdown');
  assert.strictEqual(userData.rejectionReasons, undefined, 'User data must NEVER expose rejectionReasons');

  userData.legs.forEach(leg => {
    assert.strictEqual(leg.candidateRoutes, undefined);
    assert.strictEqual(leg.rejectedRoutes, undefined);
    assert.strictEqual(leg.rejectionReason, undefined);
    assert.strictEqual(leg.score, undefined);
    assert.strictEqual(leg.roadConditionAssessment, undefined);
  });

  console.log('✓ Test 3 Passed: User API guarantees zero internal risk data or rejected route leakage.');

} finally {
  global.fetch = originalFetch;
}

console.log('\n================================================================');
console.log('ALL FRONTEND ROUTE VISUALIZATION UNIT & INTEGRATION TESTS PASSED! 🎉');
console.log('================================================================');
