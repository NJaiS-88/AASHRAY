import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import UserRouteMap from '../components/UserRouteMap';
import useAuthStore from '../store/useAuthStore';
import { fetchUserRoute } from '../api/routeApiClient';
import { 
  ShieldAlert, 
  RefreshCw, 
  ArrowLeft, 
  CheckCircle2, 
  AlertTriangle,
  Route as RouteIcon,
  Navigation
} from 'lucide-react';

export default function UserRouteViewPage() {
  const { missionId } = useParams();
  const user = useAuthStore((state) => state.user);

  const [routeData, setRouteData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadUserRoute = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setIsRefreshing(true);
    setError(null);

    try {
      const data = await fetchUserRoute(missionId, user);
      setRouteData(data);
    } catch (err) {
      console.error('Failed to load user route:', err);
      setError(err.message || 'Failed to retrieve dispatched route');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (missionId) {
      loadUserRoute(true);
    }
  }, [missionId]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar currentPortal="citizen" />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6">
        
        {/* Navigation Breadcrumb & Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Link to="/citizen" className="hover:text-emerald-600 transition flex items-center gap-1 font-medium">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Citizen Portal
              </Link>
              <span>/</span>
              <span className="font-mono text-slate-700">Mission: {missionId}</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <RouteIcon className="w-6 h-6 text-emerald-600" />
              Dispatched Emergency Transit Route
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl">
              Real-time navigation and route tracking for emergency response vehicles and citizen assistance dispatch.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadUserRoute(false)}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`} />
              Refresh Route
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-12 rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center text-center gap-3 shadow-xs">
            <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin" />
            <h3 className="text-sm font-bold text-slate-800">Retrieving Dispatched Route...</h3>
            <p className="text-xs text-slate-500 max-w-md">
              Loading safe emergency corridor for mission <span className="font-mono">{missionId}</span>.
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-6 rounded-2xl border border-rose-200 bg-rose-50 flex flex-col items-center justify-center text-center gap-3 shadow-xs">
            <AlertTriangle className="w-8 h-8 text-rose-600" />
            <h3 className="text-sm font-bold text-rose-900">Route Information Unavailable</h3>
            <p className="text-xs text-rose-800 max-w-md">{error}</p>
            <button
              onClick={() => loadUserRoute(true)}
              className="mt-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer shadow-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* Success View */}
        {!loading && !error && routeData && (
          <UserRouteMap 
            routeData={routeData}
            onRefresh={() => loadUserRoute(false)}
            isRefreshing={isRefreshing}
          />
        )}

        {/* Empty State */}
        {!loading && !error && !routeData && (
          <div className="p-12 rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center text-center gap-2 shadow-xs">
            <ShieldAlert className="w-8 h-8 text-slate-400" />
            <h3 className="text-sm font-bold text-slate-800">No Dispatched Route Found</h3>
            <p className="text-xs text-slate-500 max-w-sm">
              No active selected route was found for mission {missionId}.
            </p>
          </div>
        )}

      </main>
    </div>
  );
}
