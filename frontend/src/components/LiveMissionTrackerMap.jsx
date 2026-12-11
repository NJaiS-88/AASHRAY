import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Truck, Navigation, Clock, Radio, CheckCircle2, MapPin, RefreshCw } from 'lucide-react';

const RESOURCE_ENGINE_URL = 'http://127.0.0.1:8000';

const decodePolylineString = (encoded) => {
  if (!encoded || typeof encoded !== 'string') return [];
  const pts = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const isLng of [false, true]) {
      let shift = 0;
      let result = 0;
      let b;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && index < encoded.length);
      const d = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
      if (isLng) lng += d;
      else lat += d;
    }
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
};

const toLatLng = (pt) => {
  if (!pt) return null;
  if (Array.isArray(pt) && pt.length >= 2) {
    const a = Number(pt[0]);
    const b = Number(pt[1]);
    if (isNaN(a) || isNaN(b) || (a === 0 && b === 0)) return null;
    if (Math.abs(a) > 60 && Math.abs(b) <= 60) return [b, a];
    return [a, b];
  }
  const lat = Number(pt.latitude ?? pt.lat);
  const lng = Number(pt.longitude ?? pt.lng);
  if (isNaN(lat) || isNaN(lng) || (lat === 0 && lng === 0)) return null;
  return [lat, lng];
};

const extractRouteGeometry = (rawGeom) => {
  if (!rawGeom) return [];
  if (typeof rawGeom === 'string') {
    return decodePolylineString(rawGeom);
  }
  if (!Array.isArray(rawGeom)) return [];
  const out = [];
  rawGeom.forEach((item) => {
    if (typeof item === 'string') {
      decodePolylineString(item).forEach((p) => out.push(p));
    } else {
      const c = toLatLng(item);
      if (c) out.push(c);
    }
  });
  return out;
};

const haversineMeters = (p1, p2) => {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(p2[0] - p1[0]);
  const dLng = toRad(p2[1] - p1[1]);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(p1[0])) * Math.cos(toRad(p2[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
};

const normalizeTrackingPayload = (raw, orchestration, incident, fallbackMissionId) => {
  const isValidTracking =
    raw &&
    typeof raw === 'object' &&
    !raw.error &&
    !raw.detail &&
    raw.available !== false &&
    (raw.mission_id ||
      raw.missionId ||
      Array.isArray(raw.stops) ||
      raw.active_route_geometry ||
      raw.activeRouteGeometry);

  if (isValidTracking) {
    const rawLat = raw.current_lat ?? raw.currentLocation?.lat ?? raw.responderLocation?.lat;
    const rawLng = raw.current_lng ?? raw.currentLocation?.lng ?? raw.responderLocation?.lng;
    const curLat = rawLat !== null && rawLat !== undefined && rawLat !== '' ? Number(rawLat) : NaN;
    const curLng = rawLng !== null && rawLng !== undefined && rawLng !== '' ? Number(rawLng) : NaN;
    const curPos =
      Number.isFinite(curLat) && Number.isFinite(curLng) && !(curLat === 0 && curLng === 0)
        ? [curLat, curLng]
        : null;
    const geom = extractRouteGeometry(raw.active_route_geometry || raw.activeRouteGeometry);
    const rawStops = Array.isArray(raw.stops) ? raw.stops : [];
    const stops = rawStops
      .filter((s) => s && typeof s === 'object')
      .map((s, idx) => ({
        stopId: String(s.stop_id || s.stopId || `STOP-${idx + 1}`),
        stopType: String(s.stop_type || s.stopType || '').toUpperCase(),
        label: String(s.label || s.stop_id || s.stopId || `Stop ${idx + 1}`),
        latitude: s.latitude != null && s.latitude !== '' ? Number(s.latitude) : NaN,
        longitude: s.longitude != null && s.longitude !== '' ? Number(s.longitude) : NaN,
        status: String(s.status || 'upcoming').toLowerCase(),
      }));
    const etaRaw = raw.eta_minutes ?? raw.etaMinutes;
    const etaVal =
      etaRaw !== null && etaRaw !== undefined && etaRaw !== '' && Number.isFinite(Number(etaRaw))
        ? Number(etaRaw)
        : null;
    return {
      missionId: String(raw.mission_id || raw.missionId || fallbackMissionId || 'MIS-ACTIVE'),
      responderId: String(raw.responder_id || raw.responderId || raw.responderUnitId || 'UNASSIGNED'),
      responderType: String(raw.responder_type || raw.responderType || 'RESCUE_TRUCK'),
      currentPos: curPos,
      status: String(raw.status || 'DISPATCHED'),
      nextStop: String(raw.next_stop || raw.nextStop || 'Incident Site'),
      stops,
      activeRouteId: String(raw.active_route_id || raw.activeRouteId || 'primary-route'),
      activeRouteGeometry: Array.isArray(geom) ? geom : [],
      etaMinutes: etaVal,
      updatedAt: raw.updated_at || raw.updatedAt || null,
    };
  }

  if (!orchestration) return null;
  const routePlan = orchestration.route?.route || orchestration.route_plan || null;
  const agent = orchestration.agent_assignment || {};
  const legs = Array.isArray(routePlan?.legs) ? routePlan.legs : [];
  const respPos =
    toLatLng(agent.responder_location) ||
    (legs[0] ? toLatLng(legs[0].source_location) : null);

  const stops = [];
  if (respPos) {
    stops.push({
      stopId: agent.responder_id || 'BASE',
      stopType: 'BASE',
      label: agent.responder_name || `${agent.responder_id || 'Fleet'} Station`,
      latitude: respPos[0],
      longitude: respPos[1],
      status: 'completed',
    });
  }

  // Stitch all legs' road coordinates end-to-end as fallback
  const stitchedGeom = [];
  legs.forEach((leg) => {
    const legPts =
      Array.isArray(leg.coordinates) && leg.coordinates.length >= 2
        ? extractRouteGeometry(leg.coordinates)
        : leg.encoded_polyline || leg.encodedPolyline
        ? decodePolylineString(leg.encoded_polyline || leg.encodedPolyline)
        : [];
    legPts.forEach((pt) => {
      const prev = stitchedGeom[stitchedGeom.length - 1];
      if (!prev || Math.abs(prev[0] - pt[0]) > 1e-7 || Math.abs(prev[1] - pt[1]) > 1e-7) {
        stitchedGeom.push(pt);
      }
    });
  });

  const seenWh = new Set();
  legs.forEach((leg, idx) => {
    if ((leg.destination_type || '').toUpperCase() === 'WAREHOUSE' && !seenWh.has(leg.destination_id)) {
      const dl = toLatLng(leg.destination_location);
      if (dl) {
        seenWh.add(leg.destination_id);
        stops.push({
          stopId: leg.destination_id,
          stopType: 'WAREHOUSE',
          label: leg.destination_id,
          latitude: dl[0],
          longitude: dl[1],
          status: idx === 0 ? 'active' : 'upcoming',
        });
      }
    }
  });

  const incPos =
    toLatLng(orchestration.mission?.destination) ||
    toLatLng(incident ? { latitude: incident.latitude, longitude: incident.longitude } : null) ||
    (legs.length ? toLatLng(legs[legs.length - 1].destination_location) : null);
  if (incPos) {
    stops.push({
      stopId: 'INCIDENT',
      stopType: 'INCIDENT',
      label: incident?.locality_name && incident.locality_name !== 'GPS Coordinates' ? incident.locality_name : 'Incident Site',
      latitude: incPos[0],
      longitude: incPos[1],
      status: seenWh.size === 0 ? 'active' : 'upcoming',
    });
  }

  const planGeom = stitchedGeom.length >= 2 ? stitchedGeom : extractRouteGeometry(routePlan?.coordinates);
  const firstActive = stops.find((s) => s.status === 'active');

  return {
    missionId:
      fallbackMissionId ||
      orchestration.mission?.mission_id ||
      orchestration.parent_mission_id ||
      orchestration.phase_a?.mission?.mission_id ||
      'MIS-ACTIVE',
    responderId: agent.responder_id || 'UNASSIGNED',
    responderType: agent.responder_type || 'RESCUE_TRUCK',
    currentPos: respPos,
    status: 'DISPATCHED',
    nextStop: firstActive?.stopType === 'WAREHOUSE' ? firstActive.stopId : firstActive?.label || 'Incident Site',
    stops,
    activeRouteId: routePlan?.route_id || (legs[0]?.route_id) || 'primary-route',
    activeRouteGeometry: planGeom.length >= 2 ? planGeom : [],
    etaMinutes: routePlan?.estimated_time_minutes ?? null,
    updatedAt: null,
  };
};

const STATUS_BADGE = {
  DISPATCHED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  EN_ROUTE_TO_WAREHOUSE: 'bg-blue-50 text-blue-700 border-blue-200',
  LOADING_AT_WAREHOUSE: 'bg-amber-50 text-amber-800 border-amber-200',
  EN_ROUTE_TO_INCIDENT: 'bg-blue-50 text-blue-700 border-blue-200',
  ARRIVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function LiveMissionTrackerMapInner({
  missionId = null,
  orchestration = null,
  incident = null,
  mode = 'admin',
  fetchTracking = null,
  refreshTrigger = 0,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({ staticLayers: [], pathLayers: [], vehicleMarker: null });
  const fittedKeyRef = useRef(null);
  const animFrameRef = useRef(null);
  const displayedPosRef = useRef(null);

  const resolvedMissionId =
    missionId ||
    orchestration?.mission?.mission_id ||
    orchestration?.parent_mission_id ||
    orchestration?.phase_a?.mission?.mission_id ||
    null;

  const [leafletReady, setLeafletReady] = useState(Boolean(typeof window !== 'undefined' && window.L));
  const [serverTracking, setServerTracking] = useState(null);
  const [trackingUnavailable, setTrackingUnavailable] = useState(false);
  const [renderedPos, setRenderedPos] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const activeKeyRef = useRef(null);
  const stopPollingRef = useRef(false);
  const hasServerTrackingRef = useRef(false);
  activeKeyRef.current = `${resolvedMissionId || ''}::${refreshTrigger}`;

  // Safely load Leaflet CSS + JS without script-tag race conditions
  useEffect(() => {
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    if (!document.querySelector('link[href*="leaflet.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    let script = document.querySelector('script[src*="leaflet.js"]');
    const onLoad = () => {
      if (window.L) setLeafletReady(true);
    };
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.addEventListener('load', onLoad);
      document.body.appendChild(script);
    } else {
      script.addEventListener('load', onLoad);
    }
    const pollL = setInterval(() => {
      if (window.L) {
        setLeafletReady(true);
        clearInterval(pollL);
      }
    }, 100);
    return () => {
      clearInterval(pollL);
      script?.removeEventListener('load', onLoad);
    };
  }, []);

  const fetchTrackingSnapshot = async (isManual = false) => {
    if (!resolvedMissionId && !fetchTracking) return null;
    const reqKey = activeKeyRef.current;
    if (isManual) setIsRefreshing(true);
    try {
      let data = null;
      if (typeof fetchTracking === 'function') {
        data = await fetchTracking();
      } else if (resolvedMissionId) {
        const res = await fetch(`${RESOURCE_ENGINE_URL}/missions/${encodeURIComponent(resolvedMissionId)}/tracking`);
        if (res.status === 404) {
          if (activeKeyRef.current === reqKey && !hasServerTrackingRef.current && !orchestration) {
            setTrackingUnavailable(true);
            stopPollingRef.current = true;
          }
          return null;
        }
        if (res.ok) {
          data = await res.json();
        } else if (activeKeyRef.current === reqKey && !hasServerTrackingRef.current && !orchestration) {
          setTrackingUnavailable(true);
        }
      }
      if (activeKeyRef.current !== reqKey) return null;
      const invalidPayload = !data || data.error || data.detail || data.available === false;
      if (invalidPayload) {
        if (!hasServerTrackingRef.current && !orchestration) {
          setTrackingUnavailable(true);
          if (data?.available === false || data?.detail) {
            stopPollingRef.current = true;
          }
        }
        return null;
      }
      hasServerTrackingRef.current = true;
      setTrackingUnavailable(false);
      stopPollingRef.current = false;
      setServerTracking(data);
      const ts = Date.now();
      setLastFetchedAt(ts);
      setNowMs(ts);
      return data;
    } catch (err) {
      const status = err?.response?.status ?? err?.status;
      if (activeKeyRef.current === reqKey && !hasServerTrackingRef.current && !orchestration) {
        setTrackingUnavailable(true);
        if (status === 404) {
          stopPollingRef.current = true;
        }
      }
      return null;
    } finally {
      if (isManual) setIsRefreshing(false);
    }
  };

  // Poll real live tracking every 4 seconds (and immediately on mission change or route promotion)
  useEffect(() => {
    if (!resolvedMissionId && !fetchTracking) return;
    stopPollingRef.current = false;
    fetchTrackingSnapshot(false);
    const timer = setInterval(() => {
      if (!stopPollingRef.current) fetchTrackingSnapshot(false);
    }, 4000);
    return () => clearInterval(timer);
  }, [resolvedMissionId, refreshTrigger]);

  // Reset cached tracking when switching missions in Admin
  useEffect(() => {
    hasServerTrackingRef.current = false;
    setServerTracking(null);
    setTrackingUnavailable(false);
    stopPollingRef.current = false;
    setLastFetchedAt(null);
    fittedKeyRef.current = null;
    displayedPosRef.current = null;
  }, [resolvedMissionId]);

  // Visual "Updated Xs ago" ticker (no fake vehicle motion)
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const model = useMemo(
    () => normalizeTrackingPayload(serverTracking, orchestration, incident, resolvedMissionId),
    [serverTracking, orchestration, incident, resolvedMissionId]
  );

  // Smoothly glide marker ONLY when actual server GPS coordinate changes
  useEffect(() => {
    if (!model?.currentPos) return;
    const target = model.currentPos;
    const start = displayedPosRef.current;

    if (!start || (Math.abs(start[0] - target[0]) < 1e-7 && Math.abs(start[1] - target[1]) < 1e-7)) {
      displayedPosRef.current = target;
      setRenderedPos(target);
      return;
    }

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    const startTime = performance.now();
    const duration = 650;

    const step = (ts) => {
      const t = Math.min(1, (ts - startTime) / duration);
      const ease = 1 - (1 - t) ** 2;
      const cur = [
        start[0] + (target[0] - start[0]) * ease,
        start[1] + (target[1] - start[1]) * ease,
      ];
      displayedPosRef.current = cur;
      setRenderedPos(cur);
      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      }
    };
    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [model?.currentPos?.[0], model?.currentPos?.[1]]);

  const hasModel = Boolean(model);
  const pixelHeight = mode === 'citizen' ? '380px' : '480px';

  // Initialize Leaflet map once container AND model exist; invalidateSize + ResizeObserver prevent blank map in flex containers
  useEffect(() => {
    if (!leafletReady || !hasModel || !mapContainerRef.current) return;
    const L = window.L;

    if (!mapRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [19.12, 72.86],
        zoom: 11,
        zoomControl: true,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
      setTimeout(() => map.invalidateSize(), 400);
    }

    const el = mapContainerRef.current;
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && el) {
      ro = new ResizeObserver(() => {
        if (mapRef.current) mapRef.current.invalidateSize();
      });
      ro.observe(el);
    }

    return () => {
      ro?.disconnect();
    };
  }, [leafletReady, hasModel]);

  // Clean unmount
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Draw stop markers (Base Station, Warehouses, Incident) & fit bounds cleanly
  useEffect(() => {
    const map = mapRef.current;
    const L = window.L;
    if (!map || !L || !model) return;

    layersRef.current.staticLayers.forEach((lyr) => map.removeLayer(lyr));
    layersRef.current.staticLayers = [];

    const boundsPts = [];
    (Array.isArray(model.stops) ? model.stops : []).forEach((st) => {
      if (!Number.isFinite(st.latitude) || !Number.isFinite(st.longitude) || (st.latitude === 0 && st.longitude === 0)) return;
      const pt = [st.latitude, st.longitude];
      boundsPts.push(pt);

      if (st.stopType === 'BASE') {
        const icon = L.divIcon({
          className: 'aashray-live-base',
          html: `<div style="background:#0F172A;color:#fff;padding:3px 8px;border-radius:6px;font-size:10px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);white-space:nowrap;">BASE • ${st.stopId}</div>`,
          iconSize: [86, 22],
          iconAnchor: [43, 11],
        });
        layersRef.current.staticLayers.push(
          L.marker(pt, { icon }).bindTooltip(st.label || 'Responder Base Station', { direction: 'top' }).addTo(map)
        );
      } else if (st.stopType === 'WAREHOUSE') {
        const bg =
          st.status === 'completed'
            ? '#059669'
            : st.status === 'active'
            ? '#4F46E5'
            : '#475569';
        const icon = L.divIcon({
          className: 'aashray-live-wh',
          html: `<div style="display:flex;align-items:center;gap:4px;background:${bg};color:#fff;padding:3px 8px;border-radius:9999px;font-size:10px;font-weight:700;font-family:ui-monospace,monospace;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);white-space:nowrap;">
            ${st.status === 'completed' ? '✓ ' : ''}${st.label}
          </div>`,
          iconSize: [72, 22],
          iconAnchor: [36, 11],
        });
        layersRef.current.staticLayers.push(
          L.marker(pt, { icon }).bindTooltip(`Supply Depot: ${st.label} (${st.status})`, { direction: 'top' }).addTo(map)
        );
      } else if (st.stopType === 'INCIDENT') {
        const icon = L.divIcon({
          className: 'aashray-live-inc',
          html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;">
            <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(225,29,72,0.3);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>
            <span style="width:16px;height:16px;border-radius:9999px;background:#E11D48;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
          </div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        layersRef.current.staticLayers.push(
          L.marker(pt, { icon }).bindTooltip(st.label || 'Incident Site', { direction: 'top' }).addTo(map)
        );
      }
    });

    (Array.isArray(model.activeRouteGeometry) ? model.activeRouteGeometry : []).forEach((p) => {
      if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) boundsPts.push(p);
    });

    const fitKey = `${model.missionId}::${model.activeRouteId}::${model.activeRouteGeometry.length}`;
    if (boundsPts.length > 0 && fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      try {
        map.invalidateSize();
        const bounds = L.latLngBounds(boundsPts);
        if (bounds && bounds.isValid()) {
          map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
        }
      } catch { /* ignore fitBounds timing error */ }
    }
  }, [leafletReady, model?.missionId, model?.activeRouteId, model?.activeRouteGeometry?.length, JSON.stringify(model?.stops)]);

  // Draw complete stitched multi-leg road route (completed solid emerald vs remaining dashed blue) & responder marker
  useEffect(() => {
    const map = mapRef.current;
    const L = window.L;
    if (!map || !L || !model) return;

    layersRef.current.pathLayers.forEach((lyr) => map.removeLayer(lyr));
    layersRef.current.pathLayers = [];
    if (layersRef.current.vehicleMarker) {
      map.removeLayer(layersRef.current.vehicleMarker);
      layersRef.current.vehicleMarker = null;
    }

    const geom = model.activeRouteGeometry || [];
    const livePt = renderedPos || model.currentPos;

    if (geom.length >= 2) {
      let splitIdx = 0;
      if (livePt) {
        let bestDist = Infinity;
        for (let i = 0; i < geom.length; i++) {
          const d = haversineMeters(livePt, geom[i]);
          if (d < bestDist) {
            bestDist = d;
            splitIdx = i;
          }
        }
      }

      const traveled = splitIdx > 0 && livePt ? [...geom.slice(0, splitIdx + 1), livePt] : [];
      const remaining = livePt ? [livePt, ...geom.slice(splitIdx)] : geom;

      if (remaining.length >= 2) {
        layersRef.current.pathLayers.push(
          L.polyline(remaining, {
            color: '#2563EB',
            weight: 4.5,
            dashArray: '7, 8',
            opacity: 0.9,
          }).addTo(map)
        );
      }

      if (traveled.length >= 2) {
        layersRef.current.pathLayers.push(
          L.polyline(traveled, {
            color: '#059669',
            weight: 5,
            opacity: 0.95,
          }).addTo(map)
        );
      }
    }

    if (livePt) {
      const vIcon = L.divIcon({
        className: 'aashray-live-vehicle',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9999px;background:#1E3A8A;color:#fff;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(30,58,138,0.45);font-size:15px;">🚑</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      layersRef.current.vehicleMarker = L.marker(livePt, { icon: vIcon, zIndexOffset: 600 })
        .bindTooltip(`${model.responderId} • ${model.responderType}`, { direction: 'top' })
        .addTo(map);
    }
  }, [leafletReady, model, renderedPos]);

  if (!model) {
    if (!resolvedMissionId) return null;
    if (trackingUnavailable) {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Live tracking unavailable for archived mission{' '}
            <span className="font-mono font-semibold text-slate-700">{resolvedMissionId}</span>.
          </span>
          <button
            type="button"
            onClick={() => fetchTrackingSnapshot(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium text-[11px] transition cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
            Retry
          </button>
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-xs text-slate-500 text-center">
        Connecting live responder tracking feed ({resolvedMissionId})...
      </div>
    );
  }

  const updatedAgoSec = lastFetchedAt != null
    ? Math.max(0, Math.round((nowMs - lastFetchedAt) / 1000))
    : model.updatedAt
    ? Math.max(0, Math.round((nowMs - new Date(model.updatedAt).getTime()) / 1000))
    : null;
  const statusCls = STATUS_BADGE[model.status] || 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs w-full">
      {/* Slim Header Bar (Outside Map Box) */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-sans font-semibold tracking-tight text-slate-900">
            Live Responder Tracking
          </span>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
            {model.missionId}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <Radio className="w-3 h-3" />
            Live{updatedAgoSec != null ? ` • Updated ${updatedAgoSec}s ago` : ''}
          </span>
          <button
            type="button"
            onClick={() => fetchTrackingSnapshot(true)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium text-[11px] transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            title="Refresh live responder GPS & ETA"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
            Refresh
          </button>
          {model.activeRouteGeometry.length >= 2 ? (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
              Route: {model.activeRouteId} ({model.activeRouteGeometry.length} pts)
            </span>
          ) : (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
              Route geometry unavailable
            </span>
          )}
        </div>
      </div>

      {/* Isolated z-0 Map Canvas with explicit pixel dimensions (prevents 0px collapse in flex containers) */}
      <div
        className="relative isolate z-0 overflow-hidden bg-slate-100"
        style={{ height: pixelHeight, width: '100%' }}
      >
        <div ref={mapContainerRef} style={{ height: pixelHeight, width: '100%' }} />
      </div>

      {/* Structured Live Status Footer COMPLETELY BELOW the Map */}
      <div className="px-4 py-3.5 bg-white border-t border-slate-200 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-lg bg-indigo-50 text-indigo-700 shrink-0">
              <Truck className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono font-bold text-slate-900">
                  {model.responderId} • {model.responderType}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusCls}`}>
                  {model.status.replace(/_/g, ' ')}
                </span>
              </div>
              {Array.isArray(model.currentPos) && Number.isFinite(model.currentPos[0]) && Number.isFinite(model.currentPos[1]) && (
                <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" />
                  Live GPS: {model.currentPos[0].toFixed(5)}, {model.currentPos[1].toFixed(5)}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
              <Navigation className="w-3 h-3" />
              Next Stop: {model.nextStop}
            </span>
            {model.etaMinutes != null && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-slate-900 text-white">
                <Clock className="w-3 h-3" />
                {model.status === 'ARRIVED' || Number(model.etaMinutes) <= 0
                  ? 'Arrived'
                  : `~${Math.round(Number(model.etaMinutes))} min`}
              </span>
            )}
          </div>
        </div>

        {/* Horizontal Stop-by-Stop Progress Tracker */}
        {Array.isArray(model.stops) && model.stops.length > 0 && (
          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 overflow-x-auto">
            {model.stops.map((st, idx) => {
              const isDone = st.status === 'completed';
              const isActive = st.status === 'active';
              return (
                <React.Fragment key={`${st.stopId}-${idx}`}>
                  <div className="flex items-center gap-1 shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <span
                        className={`w-2.5 h-2.5 rounded-full border ${
                          isActive
                            ? 'bg-indigo-600 border-indigo-700 ring-2 ring-indigo-200'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    )}
                    <span
                      className={`text-[11px] font-mono ${
                        isDone
                          ? 'text-emerald-800 font-semibold'
                          : isActive
                          ? 'text-indigo-700 font-bold'
                          : 'text-slate-500'
                      }`}
                    >
                      {st.label}
                    </span>
                  </div>
                  {idx < model.stops.length - 1 && (
                    <div className="flex-1 min-w-[24px] h-1 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone ? 'bg-emerald-500 w-full' : 'w-0'
                        }`}
                      />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

class LiveMissionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('LiveMissionTrackerMap error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          Live tracking unavailable for archived or incomplete mission data.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function LiveMissionTrackerMap(props) {
  const keyId =
    props?.missionId ||
    props?.orchestration?.mission?.mission_id ||
    props?.orchestration?.parent_mission_id ||
    props?.orchestration?.phase_a?.mission?.mission_id ||
    'default';
  return (
    <LiveMissionErrorBoundary key={keyId}>
      <LiveMissionTrackerMapInner {...props} />
    </LiveMissionErrorBoundary>
  );
}
