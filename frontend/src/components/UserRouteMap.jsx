import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Maximize2,
  ShieldAlert,
  CheckCircle2,
  Navigation,
  MapPin,
  Clock,
  Activity,
  Compass,
  Truck,
  RotateCcw
} from 'lucide-react';
import { decodePolyline } from '../utils/polyline';
import TurnByTurnDirections from './TurnByTurnDirections';

/**
 * User Route Map Component
 * 
 * Strict Data Segregation Rules:
 * - Displays ONLY the final selected route.
 * - NEVER renders rejected routes.
 * - NEVER renders backup routes.
 * - NEVER renders rejection reasons.
 * - NEVER renders internal risk scores or incident markers.
 * - Displays start, intermediate warehouse stops (if any), and disaster destination.
 */
export default function UserRouteMap({
  routeData,
  onRefresh,
  isRefreshing = false
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const [leafletLoaded, setLeafletLoaded] = useState(false);

  // Dynamically load Leaflet if not present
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

  const legs = routeData?.legs || [];

  // Extract selected route coordinates strictly from legs
  const selectedRouteCoordinates = useMemo(() => {
    const allPoints = [];
    legs.forEach(leg => {
      if (leg.encodedPolyline) {
        const decoded = decodePolyline(leg.encodedPolyline);
        allPoints.push(...decoded);
      } else if (Array.isArray(leg.coordinates)) {
        leg.coordinates.forEach(pt => {
          const lat = Number(pt.latitude ?? pt[0]);
          const lng = Number(pt.longitude ?? pt[1]);
          if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
            allPoints.push([lat, lng]);
          }
        });
      }
    });
    return allPoints;
  }, [legs]);

  // Checkpoints: Origin, intermediate warehouses (if any), Destination
  const checkpoints = useMemo(() => {
    const list = [];
    if (routeData?.origin) {
      list.push({
        type: 'START',
        label: 'Dispatch Origin',
        lat: routeData.origin.latitude,
        lng: routeData.origin.longitude
      });
    }

    if (legs.length > 1) {
      legs.forEach((leg, idx) => {
        if (idx < legs.length - 1 && leg.destination) {
          list.push({
            type: 'WAREHOUSE',
            label: `Warehouse Stop ${idx + 1}`,
            lat: leg.destination.latitude,
            lng: leg.destination.longitude
          });
        }
      });
    }

    if (routeData?.destination) {
      list.push({
        type: 'DESTINATION',
        label: 'Incident Destination',
        lat: routeData.destination.latitude,
        lng: routeData.destination.longitude
      });
    }

    return list;
  }, [routeData, legs]);

  // Fit bounds helper
  const handleFitBounds = () => {
    if (!mapInstanceRef.current || !window.L) return;
    const L = window.L;
    const allPts = [...selectedRouteCoordinates];
    checkpoints.forEach(cp => allPts.push([cp.lat, cp.lng]));

    if (allPts.length > 0) {
      const bounds = L.latLngBounds(allPts);
      mapInstanceRef.current.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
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

      // 1. Draw Checkpoint Markers
      checkpoints.forEach(cp => {
        let badgeBg = '#059669'; // Green start
        let badgeIcon = '🚑';
        if (cp.type === 'WAREHOUSE') {
          badgeBg = '#D97706'; // Amber warehouse
          badgeIcon = '📦';
        } else if (cp.type === 'DESTINATION') {
          badgeBg = '#DC2626'; // Red destination
          badgeIcon = '🚨';
        }

        const iconHtml = `
          <div style="background:${badgeBg}; color:white; padding:3px 8px; border-radius:12px; font-size:11px; font-weight:700; box-shadow:0 2px 8px rgba(0,0,0,0.3); display:flex; align-items:center; gap:4px; border:2px solid #FFFFFF; white-space:nowrap;">
            <span>${badgeIcon}</span>
            <span>${cp.label}</span>
            {/* Turn-by-Turn Directions for Selected Route */}
      <TurnByTurnDirections
        steps={legs.flatMap(l => l.steps || [])}
        routeLabel="Selected Safe Route"
        emptyMessage="Turn-by-turn navigation steps are not available for this route."
      />

    </div>
        `;

        const customIcon = L.divIcon({
          className: 'user-map-cp',
          html: iconHtml,
          iconSize: [110, 26],
          iconAnchor: [55, 13]
        });

        const marker = L.marker([cp.lat, cp.lng], { icon: customIcon }).addTo(map);
        marker.bindPopup(`<strong>${cp.label}</strong><br/>Lat: ${cp.lat.toFixed(4)}, Lng: ${cp.lng.toFixed(4)}`);
      });

      // 2. Draw ONLY the Selected Route Polyline (EMERALD GREEN)
      if (selectedRouteCoordinates.length >= 2) {
        const poly = L.polyline(selectedRouteCoordinates, {
          color: '#10B981',
          weight: 6,
          opacity: 0.95
        }).addTo(map);

        const totalDistKm = (routeData?.totalDistanceMeters ? (routeData.totalDistanceMeters / 1000).toFixed(2) : (selectedRouteCoordinates.length * 0.05).toFixed(1));
        const totalDurationMin = (routeData?.totalDurationSeconds ? Math.round(routeData.totalDurationSeconds / 60) : 'N/A');

        poly.bindPopup(`
          <div style="font-family:sans-serif; font-size:12px; min-width:180px;">
            <strong style="color:#059669;">✓ DISPATCHED ROUTE</strong><br/>
            <div><strong>Status:</strong> Active Emergency Corridor</div>
            <div><strong>Total Distance:</strong> ${totalDistKm} km</div>
            <div><strong>Est. Travel Time:</strong> ${totalDurationMin} min</div>
            {/* Turn-by-Turn Directions for Selected Route */}
      <TurnByTurnDirections
        steps={legs.flatMap(l => l.steps || [])}
        routeLabel="Selected Safe Route"
        emptyMessage="Turn-by-turn navigation steps are not available for this route."
      />

    </div>
        `);
      }

      handleFitBounds();

      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, 200);

    } catch (err) {
      console.error('Failed to initialize user route map:', err);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [leafletLoaded, routeData, selectedRouteCoordinates, checkpoints]);

  const totalDistKm = routeData?.totalDistanceMeters ? (routeData.totalDistanceMeters / 1000).toFixed(2) : '0';
  const totalDurationMin = routeData?.totalDurationSeconds ? Math.round(routeData.totalDurationSeconds / 60) : 0;
  const hasGeometry = selectedRouteCoordinates.length >= 2;

  return (
    <div className="flex flex-col gap-6 w-full">

      {/* Route Journey Metrics Overview Card */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl border bg-white shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Mission Status</span>
          <span className="text-sm font-bold font-mono text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {routeData?.routeStatus || 'ACTIVE'}
          </span>
          <span className="text-[10px] text-slate-400 block mt-0.5">Optimized Safe Path</span>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>

        <div className="p-4 rounded-xl border bg-white shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Total Distance</span>
          <span className="text-xl font-bold font-mono text-slate-900">{totalDistKm} km</span>
          <span className="text-[10px] text-slate-400 block mt-0.5">Ground Road Network</span>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>

        <div className="p-4 rounded-xl border bg-white shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Estimated Travel Time</span>
          <span className="text-xl font-bold font-mono text-indigo-700">{totalDurationMin} min</span>
          <span className="text-[10px] text-slate-400 block mt-0.5">Real-time Traffic Aware</span>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>

        <div className="p-4 rounded-xl border bg-white shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Mission Waypoints</span>
          <span className="text-xl font-bold font-mono text-slate-900">{legs.length} Leg{legs.length > 1 ? 's' : ''}</span>
          <span className="text-[10px] text-slate-400 block mt-0.5">{checkpoints.length} Checkpoints</span>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>
        {/* Turn-by-Turn Directions for Selected Route */}
        <TurnByTurnDirections
          steps={legs.flatMap(l => l.steps || [])}
          routeLabel="Selected Safe Route"
          emptyMessage="Turn-by-turn navigation steps are not available for this route."
        />

      </div>

      {/* Map Card */}
      <div className="rounded-2xl border bg-white overflow-hidden shadow-xs flex flex-col">
        {/* Toolbar */}
        <div className="p-3 px-4 border-b flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-emerald-600" />
            <span className="font-bold uppercase tracking-wider text-slate-800">
              Live Mission Route Map
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Dispatched Path
            </span>
            {/* Turn-by-Turn Directions for Selected Route */}
            <TurnByTurnDirections
              steps={legs.flatMap(l => l.steps || [])}
              routeLabel="Selected Safe Route"
              emptyMessage="Turn-by-turn navigation steps are not available for this route."
            />

          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleFitBounds}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium bg-white hover:bg-slate-50 transition cursor-pointer text-slate-700 border-slate-300 flex items-center gap-1"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Fit Route
            </button>

            {onRefresh && (
              <button
                onClick={onRefresh}
                disabled={isRefreshing}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium bg-white hover:bg-slate-50 transition cursor-pointer text-slate-700 border-slate-300 flex items-center gap-1 disabled:opacity-50"
              >
                <Activity className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`} />
                Live Refresh
              </button>
            )}
            {/* Turn-by-Turn Directions for Selected Route */}
            <TurnByTurnDirections
              steps={legs.flatMap(l => l.steps || [])}
              routeLabel="Selected Safe Route"
              emptyMessage="Turn-by-turn navigation steps are not available for this route."
            />

          </div>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>

        {/* Map View */}
        <div className="relative">
          <div ref={mapContainerRef} className="w-full h-[380px] md:h-[440px] bg-slate-100" />

          {!hasGeometry && (
            <div className="absolute inset-0 bg-slate-50/80 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center z-10">
              <ShieldAlert className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-xs font-semibold text-slate-700">Route Geometry Loading or Unavailable</p>
              <p className="text-[11px] text-slate-500 max-w-sm mt-1">
                Route calculation is in progress or awaiting dispatch coordinates from operations command.
              </p>
              {/* Turn-by-Turn Directions for Selected Route */}
              <TurnByTurnDirections
                steps={legs.flatMap(l => l.steps || [])}
                routeLabel="Selected Safe Route"
                emptyMessage="Turn-by-turn navigation steps are not available for this route."
              />

            </div>
          )}

          {/* User Map Legend */}
          <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-xs p-2.5 rounded-xl border border-slate-200 shadow-md z-[1000] text-[10px] flex flex-col gap-1.5">
            <span className="font-bold uppercase tracking-wider text-slate-700">Legend</span>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
              <span className="font-medium text-slate-800">Selected Safe Route</span>
              {/* Turn-by-Turn Directions for Selected Route */}
              <TurnByTurnDirections
                steps={legs.flatMap(l => l.steps || [])}
                routeLabel="Selected Safe Route"
                emptyMessage="Turn-by-turn navigation steps are not available for this route."
              />

            </div>
            <div className="flex items-center gap-2 pt-1 border-t border-slate-200 text-slate-600">
              <span>🚑 Start</span>
              <span>•</span>
              <span>📦 Warehouse</span>
              <span>•</span>
              <span>🚨 Destination</span>
              {/* Turn-by-Turn Directions for Selected Route */}
              <TurnByTurnDirections
                steps={legs.flatMap(l => l.steps || [])}
                routeLabel="Selected Safe Route"
                emptyMessage="Turn-by-turn navigation steps are not available for this route."
              />

            </div>
            {/* Turn-by-Turn Directions for Selected Route */}
            <TurnByTurnDirections
              steps={legs.flatMap(l => l.steps || [])}
              routeLabel="Selected Safe Route"
              emptyMessage="Turn-by-turn navigation steps are not available for this route."
            />

          </div>
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>
        {/* Turn-by-Turn Directions for Selected Route */}
        <TurnByTurnDirections
          steps={legs.flatMap(l => l.steps || [])}
          routeLabel="Selected Safe Route"
          emptyMessage="Turn-by-turn navigation steps are not available for this route."
        />

      </div>

      {/* Sequential Journey Leg Breakdown */}
      <div className="flex flex-col gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
          <Compass className="w-4 h-4 text-indigo-600" />
          Ordered Mission Stops & Legs
        </span>

        <div className="flex flex-col gap-2.5">
          {legs.map((leg, idx) => (
            <div
              key={leg.legIndex ?? idx}
              className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs shrink-0">
                  {idx + 1}
                  {/* Turn-by-Turn Directions for Selected Route */}
                  <TurnByTurnDirections
                    steps={legs.flatMap(l => l.steps || [])}
                    routeLabel="Selected Safe Route"
                    emptyMessage="Turn-by-turn navigation steps are not available for this route."
                  />

                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-slate-900">
                    Leg {idx + 1}: Checkpoint {idx} ➔ Checkpoint {idx + 1}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    From: ({leg.source?.latitude.toFixed(4)}, {leg.source?.longitude.toFixed(4)}) ➔ To: ({leg.destination?.latitude.toFixed(4)}, {leg.destination?.longitude.toFixed(4)})
                  </span>
                  {/* Turn-by-Turn Directions for Selected Route */}
                  <TurnByTurnDirections
                    steps={legs.flatMap(l => l.steps || [])}
                    routeLabel="Selected Safe Route"
                    emptyMessage="Turn-by-turn navigation steps are not available for this route."
                  />

                </div>
                {/* Turn-by-Turn Directions for Selected Route */}
                <TurnByTurnDirections
                  steps={legs.flatMap(l => l.steps || [])}
                  routeLabel="Selected Safe Route"
                  emptyMessage="Turn-by-turn navigation steps are not available for this route."
                />

              </div>

              <div className="flex items-center gap-4 text-xs font-mono text-slate-700">
                <div>
                  <span className="text-[9px] block uppercase text-slate-400">Distance</span>
                  <span className="font-bold">{(leg.distanceMeters / 1000).toFixed(2)} km</span>
                  {/* Turn-by-Turn Directions for Selected Route */}
                  <TurnByTurnDirections
                    steps={legs.flatMap(l => l.steps || [])}
                    routeLabel="Selected Safe Route"
                    emptyMessage="Turn-by-turn navigation steps are not available for this route."
                  />

                </div>
                <div>
                  <span className="text-[9px] block uppercase text-slate-400">Duration</span>
                  <span className="font-bold">{Math.round(leg.durationSeconds / 60)} min</span>
                  {/* Turn-by-Turn Directions for Selected Route */}
                  <TurnByTurnDirections
                    steps={legs.flatMap(l => l.steps || [])}
                    routeLabel="Selected Safe Route"
                    emptyMessage="Turn-by-turn navigation steps are not available for this route."
                  />

                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  SELECTED
                </span>
                {/* Turn-by-Turn Directions for Selected Route */}
                <TurnByTurnDirections
                  steps={legs.flatMap(l => l.steps || [])}
                  routeLabel="Selected Safe Route"
                  emptyMessage="Turn-by-turn navigation steps are not available for this route."
                />

              </div>
              {/* Turn-by-Turn Directions for Selected Route */}
              <TurnByTurnDirections
                steps={legs.flatMap(l => l.steps || [])}
                routeLabel="Selected Safe Route"
                emptyMessage="Turn-by-turn navigation steps are not available for this route."
              />

            </div>
          ))}
          {/* Turn-by-Turn Directions for Selected Route */}
          <TurnByTurnDirections
            steps={legs.flatMap(l => l.steps || [])}
            routeLabel="Selected Safe Route"
            emptyMessage="Turn-by-turn navigation steps are not available for this route."
          />

        </div>
        {/* Turn-by-Turn Directions for Selected Route */}
        <TurnByTurnDirections
          steps={legs.flatMap(l => l.steps || [])}
          routeLabel="Selected Safe Route"
          emptyMessage="Turn-by-turn navigation steps are not available for this route."
        />

      </div>

      {/* Turn-by-Turn Directions for Selected Route */}
      <TurnByTurnDirections
        steps={legs.flatMap(l => l.steps || [])}
        routeLabel="Selected Safe Route"
        emptyMessage="Turn-by-turn navigation steps are not available for this route."
      />

    </div>
  );
}
