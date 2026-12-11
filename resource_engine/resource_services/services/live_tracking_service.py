import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from resource_services.services.mission_store import MissionStore, default_missions_path


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, a)))


def decode_polyline_pairs(encoded: str) -> list[list[float]]:
    """Decode an encoded Google/OSRM polyline string into [[lat, lng], ...] pairs."""
    if not encoded or not isinstance(encoded, str):
        return []
    coords: list[list[float]] = []
    idx = lat = lng = 0
    length = len(encoded)
    while idx < length:
        for is_lng in (False, True):
            shift = result = 0
            while idx < length:
                b = ord(encoded[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            d = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lng:
                lng += d
            else:
                lat += d
        coords.append([round(lat / 1e5, 6), round(lng / 1e5, 6)])
    return coords


def _normalize_coord_pair(pt: Any) -> list[float] | None:
    if isinstance(pt, dict):
        lat = pt.get("latitude", pt.get("lat"))
        lng = pt.get("longitude", pt.get("lng"))
    elif isinstance(pt, (list, tuple)) and len(pt) >= 2:
        a, b = float(pt[0]), float(pt[1])
        if abs(a) > 60 and abs(b) <= 60:
            lat, lng = b, a
        else:
            lat, lng = a, b
    else:
        return None
    try:
        lat_f, lng_f = float(lat), float(lng)
    except (TypeError, ValueError):
        return None
    if math.isnan(lat_f) or math.isnan(lng_f) or (lat_f == 0.0 and lng_f == 0.0):
        return None
    return [lat_f, lng_f]


def _normalize_geometry(raw_pts: Any) -> list[list[float]]:
    if isinstance(raw_pts, str):
        raw_pts = decode_polyline_pairs(raw_pts)
    out: list[list[float]] = []
    for pt in raw_pts or []:
        c = _normalize_coord_pair(pt)
        if not c:
            continue
        if (
            not out
            or abs(out[-1][0] - c[0]) > 1e-7
            or abs(out[-1][1] - c[1]) > 1e-7
        ):
            out.append(c)
    return out


def _stitch_leg_geometries(legs_geometries: list[dict[str, Any]]) -> list[list[float]]:
    stitched: list[list[float]] = []
    for lg in legs_geometries:
        coords = _normalize_geometry(lg.get("coordinates"))
        for c in coords:
            if (
                not stitched
                or abs(stitched[-1][0] - c[0]) > 1e-7
                or abs(stitched[-1][1] - c[1]) > 1e-7
            ):
                stitched.append(c)
    return stitched


class LiveTrackingService:
    """Atomic persisted live-tracking state manager per mission_id."""

    def __init__(self, database_dir: str | Path):
        self.database_dir = Path(database_dir)
        self.tracking_path = self.database_dir / "live_tracking.json"
        self.responders_path = self.database_dir / "responders.json"
        self.live_orch_path = self.database_dir / "live_orchestrations.json"
        self.mission_store = MissionStore(default_missions_path(self.responders_path))

    def _get_responder_name(self, responder_id: str) -> str:
        try:
            if self.responders_path.exists():
                for r in json.loads(self.responders_path.read_text(encoding="utf-8")):
                    if r.get("responder_id") == responder_id and r.get("name"):
                        return str(r["name"])
        except Exception:
            pass
        return f"{responder_id} Station"

    def _load_all(self) -> dict[str, dict[str, Any]]:
        if not self.tracking_path.exists():
            return {}
        try:
            with self.tracking_path.open("r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _save_record(self, mission_id: str, record: dict[str, Any]) -> None:
        all_records = self._load_all()
        all_records[mission_id] = record
        self.tracking_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.tracking_path.with_name(self.tracking_path.name + ".tmp")
        try:
            tmp.write_text(json.dumps(all_records, indent=2) + "\n", encoding="utf-8")
            os.replace(tmp, self.tracking_path)
        except OSError:
            tmp.unlink(missing_ok=True)
            raise

        try:
            m_rec = self.mission_store.get(mission_id)
            if m_rec is not None:
                m_rec.live_tracking = record
                self.mission_store.save(m_rec)
        except Exception:
            pass

    def _build_initial_record(
        self,
        sub_result: dict[str, Any],
        mission_id: str,
        locality_name: str | None = None,
    ) -> dict[str, Any] | None:
        assignment = sub_result.get("agent_assignment") or {}
        mission = sub_result.get("mission") or {}
        alloc = sub_result.get("allocation") or {}
        route_boundary = sub_result.get("route") or {}
        route_data = route_boundary.get("route") or {}
        routing_inputs = route_boundary.get("routing_inputs") or {}

        resp_loc = assignment.get("responder_location") or routing_inputs.get("responder_location") or {}
        cur_lat = resp_loc.get("latitude")
        cur_lng = resp_loc.get("longitude")
        if cur_lat is None or cur_lng is None:
            return None

        responder_id = assignment.get("responder_id") or routing_inputs.get("responder_id") or "UNASSIGNED"
        responder_type = assignment.get("responder_type") or routing_inputs.get("vehicle_type") or "RESCUE_TRUCK"
        base_name = self._get_responder_name(responder_id)

        legs = route_data.get("legs") or []
        wh_allocs = {
            w.get("warehouse_id"): w.get("supplies", {})
            for w in (alloc.get("warehouse_allocations") or [])
            if w.get("warehouse_id")
        }

        stops: list[dict[str, Any]] = [
            {
                "stop_id": responder_id,
                "stop_type": "BASE",
                "label": base_name,
                "latitude": float(cur_lat),
                "longitude": float(cur_lng),
                "status": "completed",
            }
        ]

        seen_wh = set()
        legs_data: list[dict[str, Any]] = []
        for idx, leg in enumerate(legs):
            # Extract road-following coordinates per leg, decoding polyline fallback if needed
            leg_pts = _normalize_geometry(leg.get("coordinates"))
            if len(leg_pts) < 2:
                poly = leg.get("encoded_polyline") or leg.get("encodedPolyline")
                if poly:
                    leg_pts = _normalize_geometry(decode_polyline_pairs(poly))
            # Zero straight-line fallback: only real road geometry points are preserved

            src_id = leg.get("source_id") or (responder_id if idx == 0 else f"STOP-{idx}")
            dst_id = leg.get("destination_id") or "Incident Site"
            from_lbl = base_name if (leg.get("source_type") or "").upper() == "RESPONDER" else src_id
            to_lbl = (
                (locality_name if locality_name and locality_name.lower() not in ("gps coordinates", "unknown") else "Incident Site")
                if (leg.get("destination_type") or "").upper() in ("DESTINATION", "INCIDENT")
                else dst_id
            )

            legs_data.append(
                {
                    "leg_index": int(leg.get("leg_index", idx)),
                    "from_label": from_lbl,
                    "to_label": to_lbl,
                    "source_id": src_id,
                    "destination_id": dst_id,
                    "route_id": leg.get("route_id") or f"leg-{idx}",
                    "coordinates": leg_pts,
                    "eta_minutes": float(leg.get("estimated_time_minutes") or 0.0),
                    "distance_km": float(leg.get("distance_km") or 0.0),
                }
            )

            if (leg.get("destination_type") or "").upper() == "WAREHOUSE":
                wid = leg.get("destination_id")
                dloc = leg.get("destination_location") or {}
                if wid and wid not in seen_wh and dloc.get("latitude") is not None:
                    seen_wh.add(wid)
                    stops.append(
                        {
                            "stop_id": wid,
                            "stop_type": "WAREHOUSE",
                            "label": wid,
                            "latitude": float(dloc["latitude"]),
                            "longitude": float(dloc["longitude"]),
                            "supplies": wh_allocs.get(wid, {}),
                            "status": "active" if len(seen_wh) == 1 else "upcoming",
                        }
                    )

        if not seen_wh:
            for idx, p in enumerate(routing_inputs.get("pickups") or []):
                wid = p.get("warehouse_id")
                ploc = p.get("location") or {}
                if wid and wid not in seen_wh and ploc.get("latitude") is not None:
                    seen_wh.add(wid)
                    stops.append(
                        {
                            "stop_id": wid,
                            "stop_type": "WAREHOUSE",
                            "label": wid,
                            "latitude": float(ploc["latitude"]),
                            "longitude": float(ploc["longitude"]),
                            "supplies": wh_allocs.get(wid, {}),
                            "status": "active" if idx == 0 else "upcoming",
                        }
                    )

        dest = mission.get("destination") or routing_inputs.get("destination") or {}
        if dest.get("latitude") is not None and dest.get("longitude") is not None:
            dest_label = (
                locality_name
                if locality_name and locality_name.lower() not in ("gps coordinates", "unknown")
                else "Incident Site"
            )
            stops.append(
                {
                    "stop_id": "INCIDENT",
                    "stop_type": "INCIDENT",
                    "label": dest_label,
                    "latitude": float(dest["latitude"]),
                    "longitude": float(dest["longitude"]),
                    "status": "active" if not seen_wh else "upcoming",
                }
            )

        # Stitch ALL legs end-to-end as unambiguous [[lat, lng], ...] road coordinates
        geometry = _stitch_leg_geometries(legs_data) if legs_data else []
        if len(geometry) < 2:
            geometry = _normalize_geometry(route_data.get("coordinates"))
        if len(geometry) < 2:
            geometry = []

        first_active = next((s for s in stops if s["status"] == "active"), stops[-1])
        next_stop = first_active["stop_id"] if first_active["stop_type"] == "WAREHOUSE" else first_active["label"]
        total_eta = round(sum(float(l.get("eta_minutes") or 0) for l in legs_data), 2) if legs_data else route_data.get("estimated_time_minutes")
        total_dist = round(sum(float(l.get("distance_km") or 0) for l in legs_data), 2) if legs_data else route_data.get("distance_km")

        return {
            "mission_id": mission_id,
            "responder_id": responder_id,
            "responder_type": responder_type,
            "responder_base_name": base_name,
            "current_lat": float(cur_lat),
            "current_lng": float(cur_lng),
            "status": "DISPATCHED",
            "next_stop": next_stop,
            "stops": stops,
            "active_route_id": route_data.get("route_id") or (legs[0].get("route_id") if legs else None) or "primary-route",
            "legs": legs_data,
            "active_route_geometry": geometry,
            "eta_minutes": total_eta,
            "initial_eta_minutes": total_eta,
            "distance_km": total_dist,
            "updated_at": _now_iso(),
        }

    def initialize_from_orchestration(self, orchestration_dict: dict[str, Any], locality_name: str | None = None) -> dict[str, Any] | None:
        targets: list[tuple[str, dict[str, Any]]] = []
        if orchestration_dict.get("mission") and orchestration_dict["mission"].get("mission_id"):
            targets.append((orchestration_dict["mission"]["mission_id"], orchestration_dict))
        for sub_key in ("phase_a", "phase_b"):
            sub = orchestration_dict.get(sub_key)
            if isinstance(sub, dict) and sub.get("mission") and sub["mission"].get("mission_id"):
                targets.append((sub["mission"]["mission_id"], sub))
        parent_id = orchestration_dict.get("parent_mission_id")
        if parent_id and orchestration_dict.get("phase_a"):
            targets.append((parent_id, orchestration_dict["phase_a"]))

        primary_rec = None
        for mid, payload in targets:
            rec = self._build_initial_record(payload, mid, locality_name=locality_name)
            if rec:
                self._save_record(mid, rec)
                if primary_rec is None:
                    primary_rec = rec
        return primary_rec

    def get_tracking(self, mission_id: str) -> dict[str, Any] | None:
        rec = self._load_all().get(mission_id)
        if rec:
            return rec

        if self.live_orch_path.exists():
            try:
                entries = json.loads(self.live_orch_path.read_text(encoding="utf-8"))
                for item in entries:
                    fo = item.get("full_orchestration") or {}
                    loc_name = item.get("locality_name")
                    if (
                        item.get("mission_id") == mission_id
                        or (fo.get("mission") or {}).get("mission_id") == mission_id
                        or fo.get("parent_mission_id") == mission_id
                        or ((fo.get("phase_a") or {}).get("mission") or {}).get("mission_id") == mission_id
                        or ((fo.get("phase_b") or {}).get("mission") or {}).get("mission_id") == mission_id
                    ):
                        self.initialize_from_orchestration(fo, locality_name=loc_name)
                        return self._load_all().get(mission_id)
            except Exception:
                pass
        return None

    def update_location(
        self,
        mission_id: str,
        lat: float,
        lng: float,
        status: str | None = None,
        next_stop: str | None = None,
        eta_minutes: float | None = None,
        completed_stops: list[str] | None = None,
    ) -> dict[str, Any] | None:
        rec = self.get_tracking(mission_id)
        if not rec:
            return None

        rec["current_lat"] = float(lat)
        rec["current_lng"] = float(lng)
        rec["updated_at"] = _now_iso()

        stops = rec.get("stops") or []
        completed_set = set(completed_stops or [])

        arrived_at_inc = False
        loading_at_wh = None
        for st in stops:
            sid = st.get("stop_id")
            if sid in completed_set:
                st["status"] = "completed"
                continue
            d_km = _haversine_km(lat, lng, st["latitude"], st["longitude"])
            if st.get("stop_type") == "WAREHOUSE" and d_km <= 0.25:
                st["status"] = "active"
                loading_at_wh = sid
            elif st.get("stop_type") == "INCIDENT" and d_km <= 0.20:
                st["status"] = "completed"
                arrived_at_inc = True
                for prev_st in stops:
                    prev_st["status"] = "completed"

        if not arrived_at_inc:
            found_active = False
            for st in stops:
                if st.get("stop_type") == "BASE":
                    st["status"] = "completed"
                    continue
                if st["status"] == "completed":
                    continue
                if not found_active:
                    st["status"] = "active"
                    found_active = True
                else:
                    st["status"] = "upcoming"

        if next_stop is not None:
            rec["next_stop"] = next_stop
        elif arrived_at_inc:
            rec["next_stop"] = "Arrived at Incident Site"
        else:
            active_st = next((s for s in stops if s.get("status") == "active"), None)
            if active_st:
                rec["next_stop"] = active_st["stop_id"] if active_st.get("stop_type") == "WAREHOUSE" else active_st.get("label", "Incident Site")

        if status is not None:
            rec["status"] = status
        elif arrived_at_inc:
            rec["status"] = "ARRIVED"
        elif loading_at_wh:
            rec["status"] = "LOADING_AT_WAREHOUSE"
        elif any(s.get("status") == "active" and s.get("stop_type") == "WAREHOUSE" for s in stops):
            rec["status"] = "EN_ROUTE_TO_WAREHOUSE"
        else:
            rec["status"] = "EN_ROUTE_TO_INCIDENT"

        if eta_minutes is not None:
            rec["eta_minutes"] = round(float(eta_minutes), 1)
        elif arrived_at_inc:
            rec["eta_minutes"] = 0.0
        elif rec.get("initial_eta_minutes") and stops:
            inc_stop = next((s for s in stops if s.get("stop_type") == "INCIDENT"), None)
            base_stop = stops[0]
            if inc_stop:
                total_km = max(0.2, _haversine_km(base_stop["latitude"], base_stop["longitude"], inc_stop["latitude"], inc_stop["longitude"]))
                rem_km = _haversine_km(lat, lng, inc_stop["latitude"], inc_stop["longitude"])
                ratio = min(1.0, max(0.0, rem_km / total_km))
                rec["eta_minutes"] = round(float(rec["initial_eta_minutes"]) * ratio, 1)

        self._save_record(mission_id, rec)
        return rec

    def update_active_route(
        self,
        mission_id: str,
        route_id: str,
        route_geometry: Any = None,
        eta_minutes: float | None = None,
        distance_km: float | None = None,
        leg_index: int | None = None,
        leg_geometry: Any = None,
        from_label: str | None = None,
        to_label: str | None = None,
    ) -> dict[str, Any] | None:
        rec = self.get_tracking(mission_id)
        if not rec:
            return None

        legs_list = rec.get("legs") or rec.get("legs_geometries") or []
        target_idx = None
        if leg_index is not None and 0 <= leg_index < len(legs_list):
            target_idx = leg_index
        elif (from_label or to_label) and legs_list:
            f_low = (from_label or "").strip().lower()
            t_low = (to_label or "").strip().lower()
            for idx, lg in enumerate(legs_list):
                src_match = not f_low or f_low in (lg.get("from_label") or "").lower() or f_low == (lg.get("source_id") or "").lower()
                dst_match = not t_low or t_low in (lg.get("to_label") or "").lower() or t_low == (lg.get("destination_id") or "").lower()
                if src_match and dst_match:
                    target_idx = idx
                    break

        leg_pts = _normalize_geometry(leg_geometry if leg_geometry is not None else route_geometry)

        if target_idx is not None and legs_list:
            # Replace ONLY the targeted leg inside the multi-leg path; preserve all other legs untouched
            if leg_pts:
                legs_list[target_idx]["coordinates"] = leg_pts
            legs_list[target_idx]["route_id"] = route_id
            if eta_minutes is not None:
                legs_list[target_idx]["eta_minutes"] = round(float(eta_minutes), 2)
            if distance_km is not None:
                legs_list[target_idx]["distance_km"] = round(float(distance_km), 2)

            rec["legs"] = legs_list
            rec.pop("legs_geometries", None)
            stitched = _stitch_leg_geometries(legs_list)
            if stitched:
                rec["active_route_geometry"] = stitched

            if any(l.get("eta_minutes") is not None for l in legs_list):
                total_eta = round(sum(float(l.get("eta_minutes") or 0.0) for l in legs_list), 2)
                rec["eta_minutes"] = total_eta
                rec["initial_eta_minutes"] = total_eta
            if any(l.get("distance_km") is not None for l in legs_list):
                rec["distance_km"] = round(sum(float(l.get("distance_km") or 0.0) for l in legs_list), 2)
        else:
            norm_geom = _normalize_geometry(leg_geometry if leg_geometry is not None else route_geometry)
            if norm_geom:
                rec["active_route_geometry"] = norm_geom
            if eta_minutes is not None:
                rec["eta_minutes"] = round(float(eta_minutes), 2)
                rec["initial_eta_minutes"] = round(float(eta_minutes), 2)
            if distance_km is not None:
                rec["distance_km"] = round(float(distance_km), 2)

        rec["active_route_id"] = route_id
        rec["updated_at"] = _now_iso()

        self._save_record(mission_id, rec)

        if self.live_orch_path.exists():
            try:
                entries = json.loads(self.live_orch_path.read_text(encoding="utf-8"))
                changed = False
                for item in entries:
                    fo = item.get("full_orchestration") or {}
                    mid = (fo.get("mission") or {}).get("mission_id") or fo.get("parent_mission_id")
                    if mid == mission_id or item.get("mission_id") == mission_id:
                        r_obj = (fo.get("route") or {}).get("route")
                        if isinstance(r_obj, dict):
                            r_obj["route_id"] = route_id
                            geom_pairs = rec.get("active_route_geometry") or []
                            if geom_pairs:
                                r_obj["coordinates"] = [{"latitude": p[0], "longitude": p[1]} for p in geom_pairs]
                            if eta_minutes is not None:
                                r_obj["estimated_time_minutes"] = round(float(eta_minutes), 2)
                            if distance_km is not None:
                                r_obj["distance_km"] = round(float(distance_km), 2)
                            changed = True
                if changed:
                    tmp = self.live_orch_path.with_name(self.live_orch_path.name + ".tmp")
                    tmp.write_text(json.dumps(entries, indent=2) + "\n", encoding="utf-8")
                    os.replace(tmp, self.live_orch_path)
            except Exception:
                pass

        return rec
