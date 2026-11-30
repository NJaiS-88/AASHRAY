import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import AdminRouteMap from '../components/AdminRouteMap';
import useAuthStore from '../store/useAuthStore';
import { fetchAdminRouteAnalysis } from '../api/routeApiClient';
import { 
  ShieldAlert, 
  RefreshCw, 
  ArrowLeft, 
  CheckCircle2, 
  AlertTriangle,
  Compass,
  Route as RouteIcon,
  Layers,
  MapPin
} from 'lucide-react';

export default function AdminRouteAnalysisPage() {
  const { missionId } = useParams();
  const user = useAuthStore((state) => state.user);

  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedLegIndex, setSelectedLegIndex] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadRouteAnalysis = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setIsRefreshing(true);
    setError(null);

    try {
      const data = await fetchAdminRouteAnalysis(missionId, user);
      setAnalysis(data);
    } catch (err) {
      console.error('Failed to load admin route analysis:', err);
      setError(err.message || 'Failed to retrieve admin route analysis');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (missionId) {
      loadRouteAnalysis(true);
    }
  }, [missionId]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar currentPortal="admin" />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6">
        
        {/* Navigation Breadcrumb & Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Link to="/admin" className="hover:text-indigo-600 transition flex items-center gap-1 font-medium">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Operations Command
              </Link>
              <span>/</span>
              <span className="font-mono text-slate-700">Mission: {missionId}</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <RouteIcon className="w-6 h-6 text-indigo-600" />
              Administrative Route Optimization & Risk Analysis
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl">
              Inspect complete candidate route alternatives from Google Routes API, evaluated Waze road-condition hazards, and verified rejection explanations.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadRouteAnalysis(false)}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
              Refresh Analysis
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-12 rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center text-center gap-3 shadow-xs">
            <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin" />
            <h3 className="text-sm font-bold text-slate-800">Retrieving Candidate Route Analysis...</h3>
            <p className="text-xs text-slate-500 max-w-md">
              Connecting to Route Engine backend to fetch candidate geometries, road-condition incidents, and rejection reasons for mission <span className="font-mono">{missionId}</span>.
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-6 rounded-2xl border border-rose-200 bg-rose-50 flex flex-col items-center justify-center text-center gap-3 shadow-xs">
            <AlertTriangle className="w-8 h-8 text-rose-600" />
            <h3 className="text-sm font-bold text-rose-900">Route Analysis Unavailable</h3>
            <p className="text-xs text-rose-800 max-w-md">{error}</p>
            <button
              onClick={() => loadRouteAnalysis(true)}
              className="mt-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer shadow-xs"
            >
              Retry Analysis
            </button>
          </div>
        )}

        {/* Success View */}
        {!loading && !error && analysis && (
          <AdminRouteMap 
            analysisData={analysis}
            selectedLegIndex={selectedLegIndex}
            onLegChange={setSelectedLegIndex}
            onRefresh={() => loadRouteAnalysis(false)}
            isRefreshing={isRefreshing}
          />
        )}

        {/* Empty State */}
        {!loading && !error && !analysis && (
          <div className="p-12 rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center text-center gap-2 shadow-xs">
            <ShieldAlert className="w-8 h-8 text-slate-400" />
            <h3 className="text-sm font-bold text-slate-800">No Candidate Routes Available</h3>
            <p className="text-xs text-slate-500 max-w-sm">
              No routing record or candidate corridors were found for mission {missionId}.
            </p>
          </div>
        )}

      </main>
    </div>
  );
}
