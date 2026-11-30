import axiosClient from './axiosClient.js';

// Route Optimisation API base URL (can be customized via VITE_ROUTE_ENGINE_URL or falls back to port 3000 or same origin proxy)
const ROUTE_API_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ROUTE_ENGINE_URL) || 'http://localhost:3000/api/routes';

/**
 * Helper to build auth headers with current user token or role headers
 */
function getAuthHeaders(user) {
  const headers = {};
  if (user?.token) {
    headers['Authorization'] = `Bearer ${user.token}`;
  }
  if (user?.role) {
    headers['x-user-role'] = user.role.toUpperCase();
  }
  if (user?._id || user?.id) {
    headers['x-user-id'] = String(user._id || user.id);
  }
  return headers;
}

/**
 * Fetch full candidate route analysis for Admin view.
 * Endpoint: GET /api/routes/admin/:missionId
 *
 * @param {string} missionId
 * @param {Object} currentUser
 * @returns {Promise<Object>}
 */
export async function fetchAdminRouteAnalysis(missionId, currentUser) {
  if (!missionId) {
    throw new Error('missionId is required to fetch admin route analysis');
  }

  const headers = getAuthHeaders(currentUser);
  const response = await fetch(`${ROUTE_API_BASE}/admin/${encodeURIComponent(missionId)}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const error = new Error(errorBody.message || `Admin route request failed with HTTP ${response.status}`);
    error.status = response.status;
    error.details = errorBody;
    throw error;
  }

  const result = await response.json();
  return result.data;
}

/**
 * Fetch restricted selected route for User frontend.
 * Endpoint: GET /api/routes/user/:missionId
 *
 * @param {string} missionId
 * @param {Object} currentUser
 * @returns {Promise<Object>}
 */
export async function fetchUserRoute(missionId, currentUser) {
  if (!missionId) {
    throw new Error('missionId is required to fetch user route');
  }

  const headers = getAuthHeaders(currentUser);
  const response = await fetch(`${ROUTE_API_BASE}/user/${encodeURIComponent(missionId)}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const error = new Error(errorBody.message || `User route request failed with HTTP ${response.status}`);
    error.status = response.status;
    error.details = errorBody;
    throw error;
  }

  const result = await response.json();
  return result.data;
}
