import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Maximize2, 
  Layers, 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle,
  Info,
  Navigation,
  Eye,
  Check,
  Ban,
  Clock,
  Compass,
  RefreshCw,
  Route as RouteIcon,
  MapPin,
  Truck
} from 'lucide-react';
import { decodePolyline } from '../utils/polyline';
import TurnByTurnDirections from './TurnByTurnDirections';

/**
 * Admin Route Interactive Map & Analysis Component
 * 
 * Renders:
 * - Selected Primary Route (GREEN)
 * - Backup Routes (BLUE)
 * - Rejected Routes (RED)
 * - Incident markers (ORANGE)
 * - Interactive route highlighting, legend, and detailed rejection explanation panel.
 */
export default function AdminRouteMap({
  analysisData,
  selectedLegIndex = 0,
  onLegChange,
  onRefresh,
  isRefreshing = false
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef({ polylines: [], markers: [] });
  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const [activeRouteId, setActiveRouteId] = useState(null);
  const [activeIncident, setActiveIncident] = useState(null);
  const [showBackups, setShowBackups] = useState(true);
  const [showRejected, setShowRejected] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);

  // Dynamically ensure Leaflet is loaded
  useEffect(() => {
    if (window.L) {
      setLeafletLoaded(true);
      return;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => {
      setLeafletLoaded(true);
    };
    document.body.appendChild(script);
  }, []);

  // Active leg
  const legs = analysisData?.legs || [];
  const currentLeg = legs[selectedLegIndex] || legs[0] || null;

  // Process candidate routes for current leg or all legs
  const candidatesWithCoords = useMemo(() => {
    if (!currentLeg) return [];
    const list = currentLeg.candidateRoutes || [];

    return list.map(c => {
      let coords = [];
      if (c.encodedPolyline) {
        coords = decodePolyline(c.encodedPolyline);
      } else if (Array.isArray(c.coordinates)) {
        coords = c.coordinates
          .map(pt => [Number(pt.latitude ?? pt[0]), Number(pt.longitude ?? pt[1])])
          .filter(pt => !isNaN(pt[0]) && !isNaN(pt[1]) && pt[0] !== 0 && pt[1] !== 0);
      }

      return {
        ...c,
        coords,
        hasGeometry: coords.length >= 2
      };
    });
  }, [currentLeg]);

  // Extract all matched road incidents across candidates in this leg
  const legIncidents = useMemo(() => {
    const map = new Map();
    candidatesWithCoords.forEach(c => {
      const incList = c.matchedConditions || [];
      incList.forEach(inc => {
        const id = inc.incidentId || inc.externalId || `${inc.type}-${inc.latitude}-${inc.longitude}`;
        if (!map.has(id)) {
          map.set(id, {
            ...inc,
            affectedRouteIds: [c.routeId]
          });
        } else {
          const existing = map.get(id);
          if (!existing.affectedRouteIds.includes(c.routeId)) {
            existing.affectedRouteIds.push(c.routeId);
          }
        }
      });
    });
    return Array.from(map.values());
  }, [candidatesWithCoords]);

  // Overall selected journey coordinates across all legs
  const fullSelectedJourney = useMemo(() => {
    const pts = [];
    legs.forEach(leg => {
      const selected = (leg.candidateRoutes || []).find(c => c.isSelected || c.status === 'PRIMARY');
      if (selected?.encodedPolyline) {
        pts.push(...decodePolyline(selected.encodedPolyline));
      } else if (leg.primaryRoute?.encodedPolyline) {
        pts.push(...decodePolyline(leg.primaryRoute.encodedPolyline));
      }
    });
    return pts;
  }, [legs]);

  // Checkpoints
  const checkpoints = useMemo(() => {
    const list = [];
    if (analysisData?.origin) {
      list.push({
        type: 'ORIGIN',
        label: 'Mission Origin',
        lat: analysisData.origin.latitude,
        lng: analysisData.origin.longitude
      });
    }

    if (legs.length > 1) {
      legs.forEach((leg, idx) => {
        if (idx < legs.length - 1 && leg.destination) {
          list.push({
            type: 'WAREHOUSE',
            label: `Stop ${idx + 1} (Warehouse)`,
            lat: leg.destination.latitude,
            lng: leg.destination.longitude
          });
        }
      });
    }

    if (analysisData?.destination) {
      list.push({
        type: 'DESTINATION',
        label: 'Disaster Destination',
        lat: analysisData.destination.latitude,
        lng: analysisData.destination.longitude
      });
    }

    return list;
  }, [analysisData, legs]);

  // Fit bounds helper
  const handleFitBounds = () => {
    if (!mapInstanceRef.current || !window.L) return;
    const L = window.L;
    const allPts = [];

    candidatesWithCoords.forEach(c => {
      if (c.coords) allPts.push(...c.coords);
    });
    checkpoints.forEach(cp => allPts.push([cp.lat, cp.lng]));

    if (allPts.length > 0) {
      const bounds = L.latLngBounds(allPts);
      mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
    }
  };

  // Render Leaflet Map
  useEffect(() => {
    if (!leafletLoaded || !window.L || !mapContainerRef.current) return;
    const L = window.L;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    try {
      const center = checkpoints[0] ? [checkpoints[0].lat, checkpoints[0].lng] : [19.076, 72.877];
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: false
      }).setView(center, 12);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
      }).addTo(map);

      mapInstanceRef.current = map;
      layersRef.current = { polylines: [], markers: [] };

      // 1. Draw Checkpoints
      checkpoints.forEach(cp => {
        let badgeBg = '#059669'; // Origin green
        let badgeIcon = '🚑';
        if (cp.type === 'WAREHOUSE') {
          badgeBg = '#D97706'; // Warehouse amber
          badgeIcon = '📦';
        } else if (cp.type === 'DESTINATION') {
          badgeBg = '#DC2626'; // Red
          badgeIcon = '🚨';
        }

        const iconHtml = `
          <div style="background:${badgeBg}; color:white; padding:3px 8px; border-radius:12px; font-size:11px; font-weight:700; box-shadow:0 2px 8px rgba(0,0,0,0.3); display:flex; align-items:center; gap:4px; border:2px solid #FFFFFF; white-space:nowrap;">
            <span>${badgeIcon}</span>
            <span>${cp.label}</span>
          </div>
        `;

        const customIcon = L.divIcon({
          className: 'admin-map-cp',
          html: iconHtml,
          iconSize: [110, 26],
          iconAnchor: [55, 13]
        });

        const marker = L.marker([cp.lat, cp.lng], { icon: customIcon }).addTo(map);
        marker.bindPopup(`<strong>${cp.type}: ${cp.label}</strong><br/>Lat: ${cp.lat.toFixed(4)}, Lng: ${cp.lng.toFixed(4)}`);
        layersRef.current.markers.push(marker);
      });

      // 2. Draw Candidate Polylines
      candidatesWithCoords.forEach(cand => {
        if (!cand.coords || cand.coords.length < 2) return;

        const isSelected = cand.isSelected || cand.status === 'PRIMARY';
        const isBackup = cand.status === 'BACKUP';
        const isRejected = cand.status === 'REJECTED';

        if (isBackup && !showBackups) return;
        if (isRejected && !showRejected) return;

        let strokeColor = '#10B981'; // Green for selected
        let strokeDash = null;
        let strokeWeight = 6;
        let strokeOpacity = 0.95;

        if (isBackup) {
          strokeColor = '#3B82F6'; // Blue for backup
          strokeDash = '6, 8';
          strokeWeight = 4;
          strokeOpacity = 0.8;
        } else if (isRejected) {
          strokeColor = '#EF4444'; // Red for rejected
          strokeDash = '4, 6';
          strokeWeight = 4;
          strokeOpacity = 0.85;
        }

        // Active highlighted route
        const isActive = activeRouteId === cand.routeId;
        if (isActive) {
          strokeWeight = 8;
          strokeOpacity = 1.0;
        }

        const poly = L.polyline(cand.coords, {
          color: strokeColor,
          weight: strokeWeight,
          opacity: strokeOpacity,
          dashArray: strokeDash
        }).addTo(map);

        poly.on('click', () => {
          setActiveRouteId(cand.routeId);
        });

        const popupContent = `
          <div style="font-family:sans-serif; font-size:12px; min-width:200px;">
            <div style="font-weight:bold; color:${strokeColor}; margin-bottom:4px; font-size:13px;">
              ${isSelected ? '✓ PRIMARY SELECTED ROUTE' : (isRejected ? '✕ REJECTED ROUTE' : '⇄ BACKUP ROUTE')}
            </div>
            <div><strong>Route ID:</strong> <span style="font-family:monospace;">${cand.routeId}</span></div>
            <div><strong>Distance:</strong> ${(cand.distanceMeters / 1000).toFixed(2)} km ${cand.isShortest ? '⭐ (Shortest)' : ''}</div>
            <div><strong>Est. Time:</strong> ${Math.round(cand.durationSeconds / 60)} mins</div>
            ${cand.score !== null && cand.score !== undefined ? `<div><strong>Risk Score:</strong> ${cand.score}</div>` : ''}
            ${cand.rejectionReason ? `<div style="margin-top:6px; padding:4px; background:#FEE2E2; border:1px solid #FCA5A5; color:#991B1B; border-radius:4px;"><strong>Rejection Reason:</strong><br/>${cand.rejectionReason}</div>` : ''}
          </div>
        `;
        poly.bindPopup(popupContent);
        layersRef.current.polylines.push(poly);
      });

      // 3. Draw Road Condition Incident Markers (ORANGE)
      if (showIncidents) {
        legIncidents.forEach(inc => {
          const lat = inc.latitude || inc.lat;
          const lng = inc.longitude || inc.lon || inc.lng;
          if (typeof lat !== 'number' || typeof lng !== 'number') return;

          const incidentIconHtml = `
            <div style="background:#F97316; color:white; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:bold; border:2px solid white; box-shadow:0 2px 6px rgba(0,0,0,0.35);" title="Road Hazard">
              ⚠️
            </div>
          `;

          const customIncIcon = L.divIcon({
            className: 'admin-map-inc',
            html: incidentIconHtml,
            iconSize: [22, 22],
            iconAnchor: [11, 11]
          });

          const incMarker = L.marker([lat, lng], { icon: customIncIcon }).addTo(map);

          incMarker.on('click', () => {
            setActiveIncident(inc);
          });

          const incPopup = `
            <div style="font-family:sans-serif; font-size:12px; min-width:180px;">
              <strong style="color:#C2410C;">⚠️ ROAD-CONDITION INCIDENT</strong><br/>
              <div><strong>Type:</strong> ${inc.type || inc.conditionType || 'HAZARD'}</div>
              <div><strong>Source:</strong> ${inc.source || inc.provider || 'WAZE'}</div>
              ${inc.street ? `<div><strong>Street:</strong> ${inc.street}</div>` : ''}
              ${inc.confidence ? `<div><strong>Confidence:</strong> ${inc.confidence}</div>` : ''}
              ${inc.reportedAt ? `<div><strong>Reported:</strong> ${new Date(inc.reportedAt).toLocaleTimeString()}</div>` : ''}
              <div style="margin-top:4px; font-size:10px; color:#6B7280;">Intersects candidate routes</div>
            </div>
          `;
          incMarker.bindPopup(incPopup);
          layersRef.current.markers.push(incMarker);
        });
      }

      handleFitBounds();

      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 200);

    } catch (err) {
      console.error('Failed to initialize admin map:', err);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [leafletLoaded, currentLeg, candidatesWithCoords, legIncidents, checkpoints, showBackups, showRejected, showIncidents, activeRouteId]);

  // Summary counts
  const totalReceived = candidatesWithCoords.length;
  const selectedCount = candidatesWithCoords.filter(c => c.isSelected || c.status === 'PRIMARY').length;
  const backupCount = candidatesWithCoords.filter(c => c.status === 'BACKUP').length;
  const rejectedCount = candidatesWithCoords.filter(c => c.status === 'REJECTED').length;
  const shortestCandidate = candidatesWithCoords.find(c => c.isShortest);
  const selectedCandidate = candidatesWithCoords.find(c => c.isSelected || c.status === 'PRIMARY');
  const isShortestRejected = shortestCandidate && (shortestCandidate.status === 'REJECTED' || !shortestCandidate.isSelected);

  return (
    <div className="flex flex-col gap-6 w-full">
      
      {/* SECTION 3: ROUTE SELECTION SUMMARY METRICS */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl border bg-white shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Total Received</span>
          <span className="text-xl font-bold font-mono text-slate-800">{totalReceived}</span>
          <span className="text-[10px] text-slate-400 block mt-0.5">Google Routes</span>
        </div>

        <div className="p-3.5 rounded-xl border bg-emerald-50/60 border-emerald-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">Selected Primary</span>
          <span className="text-xl font-bold font-mono text-emerald-700">{selectedCount}</span>
          <span className="text-[10px] text-emerald-600 block mt-0.5 truncate">{selectedCandidate?.routeId || 'Optimal'}</span>
        </div>

        <div className="p-3.5 rounded-xl border bg-blue-50/60 border-blue-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-800 block mb-1">Backup Routes</span>
          <span className="text-xl font-bold font-mono text-blue-700">{backupCount}</span>
          <span className="text-[10px] text-blue-600 block mt-0.5">Valid alternatives</span>
        </div>

        <div className="p-3.5 rounded-xl border bg-rose-50/60 border-rose-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-800 block mb-1">Rejected Routes</span>
          <span className="text-xl font-bold font-mono text-rose-700">{rejectedCount}</span>
          <span className="text-[10px] text-rose-600 block mt-0.5">Safety hazard / risk</span>
        </div>

        <div className="p-3.5 rounded-xl border bg-amber-50/60 border-amber-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block mb-1">Road Incidents</span>
          <span className="text-xl font-bold font-mono text-amber-700">{legIncidents.length}</span>
          <span className="text-[10px] text-amber-600 block mt-0.5">Waze verified alerts</span>
        </div>

        <div className="p-3.5 rounded-xl border bg-purple-50/60 border-purple-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-800 block mb-1">Shortest Candidate</span>
          <span className="text-sm font-bold font-mono text-purple-700 truncate block">
            {shortestCandidate ? `${(shortestCandidate.distanceMeters / 1000).toFixed(1)} km` : 'N/A'}
          </span>
          <span className={`text-[10px] font-bold block mt-0.5 ${isShortestRejected ? 'text-rose-600' : 'text-emerald-600'}`}>
            {isShortestRejected ? '⚠️ Rejected (Unsafe)' : '✓ Selected'}
          </span>
        </div>
      </div>

      {/* Rejection Alert if Shortest Route was Rejected */}
      {isShortestRejected && (
        <div className="p-3.5 rounded-xl border bg-rose-50 border-rose-200 flex items-start gap-3 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5 text-xs text-rose-900">
            <span className="font-bold text-sm">
              Safety Over Shortest Path Alert: Shortest Candidate {shortestCandidate?.routeId} Was Explicitly Rejected
            </span>
            <p className="text-[11px] text-rose-800">
              The shortest-distance route ({shortestCandidate ? `${(shortestCandidate.distanceMeters / 1000).toFixed(2)} km` : ''}) was evaluated as dangerous or blocked: <strong>{shortestCandidate?.rejectionReason || 'Active hazard detected along corridor'}</strong>. Aashray prioritizes life safety over distance.
            </p>
          </div>
        </div>
      )}

      {/* Multi-Leg Selector (if applicable) */}
      {legs.length > 1 && (
        <div className="p-3.5 rounded-xl border bg-white flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Mission Multi-Stop Legs:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {legs.map((leg, idx) => (
              <button
                key={leg.legIndex ?? idx}
                onClick={() => onLegChange && onLegChange(idx)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                  selectedLegIndex === idx
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>Leg {idx + 1}</span>
                <span className="text-[10px] opacity-80">
                  ({(leg.candidateRoutes || []).length} routes)
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 1: ROUTE MAP */}
      <div className="rounded-2xl border bg-white overflow-hidden shadow-xs flex flex-col">
        {/* Map Toolbar */}
        <div className="p-3 px-4 border-b flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-emerald-600" />
            <span className="font-bold uppercase tracking-wider text-slate-800">
              Admin Interactive Candidate Route Analysis Map {legs.length > 1 ? `(Leg ${selectedLegIndex + 1} of ${legs.length})` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowBackups(!showBackups)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                showBackups ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {showBackups ? 'Backups Visible' : 'Backups Hidden'}
            </button>

            <button
              onClick={() => setShowRejected(!showRejected)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                showRejected ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              {showRejected ? 'Rejected Visible' : 'Rejected Hidden'}
            </button>

            <button
              onClick={() => setShowIncidents(!showIncidents)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                showIncidents ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              <span>⚠️</span>
              {showIncidents ? 'Incidents Visible' : 'Incidents Hidden'}
            </button>

            <button
              onClick={handleFitBounds}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium bg-white hover:bg-slate-50 transition cursor-pointer text-slate-700 border-slate-300 flex items-center gap-1"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Fit Bounds
            </button>

            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isRefreshing}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium bg-white hover:bg-slate-50 transition cursor-pointer text-slate-700 border-slate-300 flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
                Refresh
              </button>
            )}
          </div>
        </div>

        {/* Map Container View */}
        <div className="relative">
          <div ref={mapContainerRef} className="w-full h-[420px] md:h-[480px] bg-slate-100" />

          {/* Map Legend */}
          <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-xs p-3 rounded-xl border border-slate-200 shadow-md z-[1000] text-[11px] flex flex-col gap-1.5">
            <span className="font-bold uppercase tracking-wider text-slate-800 text-[10px]">Map Legend</span>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
              <span className="font-semibold text-slate-800">GREEN = Selected Route (Safest)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-1.5 rounded-full bg-blue-500 inline-block border-b border-dashed"></span>
              <span className="font-semibold text-slate-800">BLUE = Backup Routes (Feasible)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-1.5 rounded-full bg-rose-500 inline-block border-b border-dotted"></span>
              <span className="font-semibold text-slate-800">RED = Rejected Routes (Unsafe/Blocked)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[9px] font-bold">⚠️</span>
              <span className="font-semibold text-slate-800">ORANGE = Road Incident Marker</span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: ROUTE COMPARISON PANEL & CARDS */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <RouteIcon className="w-4 h-4 text-indigo-600" />
            Candidate Routes Comparison ({candidatesWithCoords.length})
          </span>
          <span className="text-[11px] text-slate-500">
            Click any route card to highlight its geometry on the map
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {candidatesWithCoords.map(cand => {
            const isSelected = cand.isSelected || cand.status === 'PRIMARY';
            const isBackup = cand.status === 'BACKUP';
            const isRejected = cand.status === 'REJECTED';
            const isInspected = activeRouteId === cand.routeId;

            let cardBg = 'bg-white';
            let cardBorder = 'border-slate-200';
            let statusBadge = (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-slate-100 text-slate-700 border border-slate-300">
                {cand.status}
              </span>
            );

            if (isSelected) {
              cardBg = isInspected ? 'bg-emerald-100/90' : 'bg-emerald-50/70';
              cardBorder = isInspected ? 'border-emerald-600 ring-2 ring-emerald-500/30' : 'border-emerald-300';
              statusBadge = (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  PRIMARY
                </span>
              );
            } else if (isBackup) {
              cardBg = isInspected ? 'bg-blue-100/90' : 'bg-blue-50/70';
              cardBorder = isInspected ? 'border-blue-600 ring-2 ring-blue-500/30' : 'border-blue-200';
              statusBadge = (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-blue-100 text-blue-800 border border-blue-300">
                  BACKUP
                </span>
              );
            } else if (isRejected) {
              cardBg = isInspected ? 'bg-rose-100/90' : 'bg-rose-50/70';
              cardBorder = isInspected ? 'border-rose-600 ring-2 ring-rose-500/30' : 'border-rose-300';
              statusBadge = (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                  <XCircle className="w-3 h-3 text-rose-600" />
                  REJECTED
                </span>
              );
            }

            return (
              <div
                key={cand.routeId}
                onClick={() => setActiveRouteId(isInspected ? null : cand.routeId)}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition cursor-pointer shadow-xs ${cardBg} ${cardBorder}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-xs font-bold text-slate-900 truncate" title={cand.routeId}>
                      {cand.routeId}
                    </span>
                    {statusBadge}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono my-2 text-slate-700 bg-white/70 p-2 rounded-lg border border-slate-200/60">
                    <div>
                      <span className="text-[9px] block uppercase text-slate-400">Distance</span>
                      <span className="font-bold">{(cand.distanceMeters / 1000).toFixed(2)} km</span>
                    </div>
                    <div>
                      <span className="text-[9px] block uppercase text-slate-400">Duration</span>
                      <span className="font-bold">{Math.round(cand.durationSeconds / 60)} min</span>
                    </div>
                    <div>
                      <span className="text-[9px] block uppercase text-slate-400">Risk Score</span>
                      <span className="font-bold text-indigo-700">{cand.score ?? 'N/A'}</span>
                    </div>
                  </div>

                  {cand.isShortest && (
                    <div className="text-[10px] font-semibold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded mb-2 inline-block">
                      ⭐ Shortest Distance Candidate
                    </div>
                  )}

                  {/* Rejection Details */}
                  {isRejected && (
                    <div className="p-2.5 rounded-lg bg-rose-100/80 border border-rose-300 text-xs text-rose-950 flex flex-col gap-1.5 mt-2">
                      <div className="font-bold flex items-center gap-1.5 text-rose-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>Rejection Explanation:</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-rose-900">
                        {cand.rejectionReason || 'Candidate route failed road condition safety rules.'}
                      </p>

                      {/* Structured Rejection Evidence */}
                      {Array.isArray(cand.rejectionReasons) && cand.rejectionReasons.length > 0 && (
                        <div className="pt-1.5 border-t border-rose-200 text-[10px] flex flex-col gap-1">
                          {cand.rejectionReasons.map((r, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-1 text-rose-800">
                              <span className="font-mono font-bold">{r.code || 'INCIDENT'}</span>
                              <span>• Source: <strong>{r.source || 'WAZE'}</strong></span>
                              {r.confidence && <span>• Conf: <strong>{r.confidence}</strong></span>}
                              {r.reportedAt && <span>• Time: {new Date(r.reportedAt).toLocaleTimeString()}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Backup Route Note */}
                  {isBackup && (
                    <p className="text-[11px] text-blue-800 bg-blue-100/60 p-2 rounded-lg border border-blue-200 mt-2">
                      ℹ️ Valid alternative emergency corridor evaluated as safe. Held as dynamic fallback.
                    </p>
                  )}

                  {/* Selected Route Note */}
                  {isSelected && (
                    <p className="text-[11px] text-emerald-800 bg-emerald-100/60 p-2 rounded-lg border border-emerald-200 mt-2">
                      ✓ Chosen by Aashray route optimization as the safest risk-adjusted response path.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-200">
                  <span className="text-slate-500 font-mono">
                    {cand.hasGeometry ? `${cand.coords.length} GPS pts` : 'No geometry'}
                  </span>
                  <span className="font-semibold text-indigo-600 flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    {isInspected ? 'Highlighted on Map' : 'Click to Highlight'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 4: ACTIVE INCIDENT POPUP DETAILS (if clicked) */}
      {activeIncident && (
        <div className="p-4 rounded-xl border bg-amber-50 border-amber-300 flex items-start justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="text-xl">⚠️</span>
            <div className="flex flex-col gap-1 text-xs text-amber-950">
              <span className="font-bold text-sm text-amber-900">
                Road Condition Incident: {activeIncident.type || activeIncident.conditionType || 'ROAD_CLOSED'}
              </span>
              <p className="text-[11px] text-amber-900">
                {activeIncident.message || `Incident verified by ${activeIncident.source || 'Waze'}. Street: ${activeIncident.street || 'Corridor'}.`}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-amber-800 pt-1 font-mono">
                <span>Source: <strong>{activeIncident.source || 'OPENWEB_NINJA'}</strong></span>
                <span>•</span>
                <span>Confidence: <strong>{activeIncident.confidence || 'HIGH'}</strong></span>
                <span>•</span>
                <span>Affects Routes: <strong>{activeIncident.affectedRouteIds?.join(', ') || 'N/A'}</strong></span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setActiveIncident(null)}
            className="text-xs text-amber-800 hover:text-amber-950 font-bold px-2 py-1 rounded border border-amber-300 bg-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION 5: TURN-BY-TURN DIRECTIONS FOR INSPECTED OR SELECTED ROUTE */}
      {(() => {
        const inspectedRoute = candidatesWithCoords.find(c => c.routeId === activeRouteId) || selectedCandidate;
        if (!inspectedRoute) return null;
        const steps = inspectedRoute.steps?.length
          ? inspectedRoute.steps
          : (Array.isArray(inspectedRoute.legs) ? inspectedRoute.legs.flatMap(l => l.steps || []) : []);
        return (
          <TurnByTurnDirections
            steps={steps}
            routeLabel={`${inspectedRoute.routeId} (${inspectedRoute.status})`}
            emptyMessage="No turn-by-turn navigation steps returned by Google Routes API for this candidate."
          />
        );
      })()}

    </div>
  );
}
