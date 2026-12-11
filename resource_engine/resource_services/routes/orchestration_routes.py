import json
import logging
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from resource_services.services.live_tracking_service import LiveTrackingService

from resource_services.schemas.jev_input import JevOrchestrationRequest
from resource_services.schemas.orchestration import (
    OrchestrationRequest,
    OrchestrationResult,
)
from resource_services.services.jev_adapter_service import (
    jev_to_orchestration_request,
)
from resource_services.services.orchestration_service import (
    OrchestrationService,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    tags=["Orchestration"],
)

REQUIREMENT_RULES_PATH = "resource_services/config/resource_rules_v2.json"
WAREHOUSES_PATH = "resource_services/database/warehouses.json"
RESPONDERS_PATH = "resource_services/database/responders.json"
LIVE_ORCHESTRATIONS_PATH = Path("resource_services/database/live_orchestrations.json")

HTTP_STATUS_BY_RESULT = {
    "COMPLETED": 200,
    "ROUTE_ENGINE_NOT_CONNECTED": 200,
    "NO_SAFE_ROUTE_FOUND": 409,
    "MISSION_NOT_DISPATCHABLE": 409,
    "NO_RESPONDER_AVAILABLE": 409,
    "FAILED": 500,
}


def _save_live_orchestration(request: OrchestrationRequest, result: OrchestrationResult):
    try:
        entries = []
        if LIVE_ORCHESTRATIONS_PATH.exists():
            try:
                with open(LIVE_ORCHESTRATIONS_PATH, "r", encoding="utf-8") as f:
                    entries = json.load(f)
            except Exception:
                entries = []

        mission_id = (
            result.mission.mission_id if getattr(result, "mission", None) else
            (getattr(result, "parent_mission_id", None) or
             (result.phase_a.mission.mission_id if getattr(result, "phase_a", None) and getattr(result.phase_a, "mission", None) else None))
        )
        item = {
            "incident_id": request.incident_id,
            "mission_id": mission_id,
            "incident_type": request.incident_type,
            "locality_name": request.locality.name,
            "latitude": str(request.location.latitude),
            "longitude": str(request.location.longitude),
            "population": str(request.locality.population),
            "population_density": str(request.locality.population_density),
            "affected_population": str(request.locality.affected_population),
            "severity": str(round(request.severity, 2)),
            "urgency": str(round(request.urgency, 2)),
            "priority": str(request.priority),
            "estimated_duration_hours": str(request.estimated_duration_hours),
            "patient_present": str(request.patient_present).lower(),
            "hazard_details": getattr(request, "hazard_details", []) or [],
            "status": result.status,
            "created_at": datetime.utcnow().isoformat() + "Z",
            "is_live": True,
            "full_orchestration": result.model_dump(mode="json"),
        }

        filtered = [e for e in entries if e.get("incident_id") != request.incident_id]
        filtered.insert(0, item)
        LIVE_ORCHESTRATIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(LIVE_ORCHESTRATIONS_PATH, "w", encoding="utf-8") as f:
            json.dump(filtered[:30], f, indent=2)
    except Exception as e:
        logger.warning(f"Could not persist live orchestration: {e}")


def _enrich_provenance(request: OrchestrationRequest, result, initial_prov: dict | None = None, initial_docs: list | None = None):
    import os
    import httpx

    prov = dict(initial_prov or {})
    alloc_map = (result.allocation.allocated_resources if getattr(result, "allocation", None) else {}) or {}
    target_ids = [rid for rid, qty in alloc_map.items() if (qty or 0) > 0]
    if not target_ids and getattr(result, "requirement", None):
        target_ids = [rid for rid, qty in (result.requirement.requirements or {}).items() if (qty or 0) > 0]

    missing_ids = [rid for rid in target_ids if not prov.get(rid)]
    if missing_ids:
        ml_url = os.getenv("ML_SERVICE_URL", "http://127.0.0.1:5001").rstrip("/")
        try:
            loc_name = getattr(request.locality, "name", "") or ""
            query_txt = f"{request.incident_type} at {loc_name}".strip()
            resp = httpx.post(
                f"{ml_url}/rag/provenance",
                json={"query": query_txt, "incident_type": request.incident_type, "resource_ids": missing_ids},
                timeout=8.0,
            )
            if resp.status_code == 200:
                fetched = (resp.json() or {}).get("resource_provenance") or {}
                for k, v in fetched.items():
                    if v:
                        prov[k] = v
        except Exception as exc:
            logger.warning("Could not fetch ChromaDB provenance from ml_service: %s", exc)

    # Rebuild deduplicated retrieved_documents across all provenance entries
    doc_map = {}
    for rid, entries in prov.items():
        if not entries:
            continue
        e0 = entries[0]
        fname = e0.get("pdf_filename")
        if not fname:
            continue
        if fname not in doc_map:
            doc_map[fname] = {
                "pdf_filename": fname,
                "document_title": e0.get("document_title", fname),
                "official_citation": e0.get("official_citation", ""),
                "pages": [],
                "resource_ids": [],
                "pdf_url": e0.get("pdf_url", ""),
            }
        pg = e0.get("page_number")
        if pg is not None and pg not in doc_map[fname]["pages"]:
            doc_map[fname]["pages"].append(pg)
        if rid not in doc_map[fname]["resource_ids"]:
            doc_map[fname]["resource_ids"].append(rid)

    for d in doc_map.values():
        d["pages"].sort()

    result.resource_provenance = prov
    result.retrieved_documents = list(doc_map.values()) if doc_map else list(initial_docs or [])


def _run_orchestration(request: OrchestrationRequest, initial_prov: dict | None = None, initial_docs: list | None = None) -> JSONResponse:
    try:
        service = OrchestrationService(
            REQUIREMENT_RULES_PATH,
            WAREHOUSES_PATH,
            RESPONDERS_PATH,
        )

        result = service.run(request)
        _enrich_provenance(request, result, initial_prov=initial_prov, initial_docs=initial_docs)

        # Persist all live missions (from JEV or dashboard execution)
        _save_live_orchestration(request, result)
        try:
            LiveTrackingService(Path("resource_services/database")).initialize_from_orchestration(
                result.model_dump(mode="json"),
                locality_name=getattr(request.locality, "name", None),
            )
        except Exception as track_err:
            logger.warning(f"Could not initialize live tracking: {track_err}")

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Orchestration failed: {str(error)}",
        )

    return JSONResponse(
        status_code=HTTP_STATUS_BY_RESULT[result.status],
        content=result.model_dump(mode="json"),
    )


@router.post(
    "/orchestrate",
    response_model=OrchestrationResult,
    responses={
        409: {"model": OrchestrationResult},
        500: {"model": OrchestrationResult},
    },
)
def orchestrate(request: OrchestrationRequest):
    return _run_orchestration(request)


@router.post(
    "/orchestrate/from-jev",
    response_model=OrchestrationResult,
    responses={
        409: {"model": OrchestrationResult},
        500: {"model": OrchestrationResult},
    },
)
def orchestrate_from_jev(request: JevOrchestrationRequest):
    orchestration_request = jev_to_orchestration_request(request)
    return _run_orchestration(
        orchestration_request,
        initial_prov=request.resource_provenance,
        initial_docs=request.retrieved_documents,
    )


@router.get("/orchestrate/live-missions")
def get_live_missions():
    if not LIVE_ORCHESTRATIONS_PATH.exists():
        return {"live_missions": []}
    try:
        with open(LIVE_ORCHESTRATIONS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        for item in data:
            if not item.get("mission_id"):
                fo = item.get("full_orchestration") or {}
                item["mission_id"] = (
                    (fo.get("mission") or {}).get("mission_id")
                    or fo.get("parent_mission_id")
                    or ((fo.get("phase_a") or {}).get("mission") or {}).get("mission_id")
                )
        return {"live_missions": data}
    except Exception:
        return {"live_missions": []}


@router.post("/orchestrate/reset-fleet")
def reset_fleet():
    with open(RESPONDERS_PATH, "r", encoding="utf-8") as f:
        responders = json.load(f)
    for r in responders:
        r["status"] = "AVAILABLE"
    with open(RESPONDERS_PATH, "w", encoding="utf-8") as f:
        json.dump(responders, f, indent=2)
    return {"status": "success", "message": "All fleet responders reset to AVAILABLE"}


@router.post("/orchestrate/reset-test-data")
def reset_test_data():
    import os
    if os.getenv("ENVIRONMENT") == "production":
        raise HTTPException(
            status_code=403,
            detail="Test data reset is strictly prohibited in production environment."
        )

    # 1. Clear disposable live orchestrations
    LIVE_ORCHESTRATIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(LIVE_ORCHESTRATIONS_PATH, "w", encoding="utf-8") as f:
        json.dump([], f, indent=2)

    # 2. Clear missions store
    missions_path = BASE_DIR / "database" / "missions.json"
    if missions_path.exists():
        with open(missions_path, "w", encoding="utf-8") as f:
            json.dump([], f, indent=2)

    # 3. Reset fleet responders to AVAILABLE
    with open(RESPONDERS_PATH, "r", encoding="utf-8") as f:
        responders = json.load(f)
    for r in responders:
        r["status"] = "AVAILABLE"
    with open(RESPONDERS_PATH, "w", encoding="utf-8") as f:
        json.dump(responders, f, indent=2)

    return {
        "status": "success",
        "message": "Development test data reset successfully. Dashboard restored to 5 default scenarios."
    }


class LocationPingPayload(BaseModel):
    lat: float
    lng: float
    status: str | None = None
    next_stop: str | None = None
    eta_minutes: float | None = None
    completed_stops: list[str] | None = None


class ActiveRouteUpdatePayload(BaseModel):
    route_id: str
    route_geometry: list | str | None = None
    coordinates: list | str | None = None
    eta_minutes: float | None = None
    distance_km: float | None = None
    leg_index: int | None = None
    leg_geometry: list | str | None = None
    from_label: str | None = None
    to_label: str | None = None


@router.get("/missions/{mission_id}/tracking")
def get_mission_tracking(mission_id: str):
    svc = LiveTrackingService(Path("resource_services/database"))
    rec = svc.get_tracking(mission_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Live tracking not found for mission {mission_id}")
    return rec


@router.post("/missions/{mission_id}/location")
def post_mission_location(mission_id: str, payload: LocationPingPayload):
    svc = LiveTrackingService(Path("resource_services/database"))
    rec = svc.update_location(
        mission_id=mission_id,
        lat=payload.lat,
        lng=payload.lng,
        status=payload.status,
        next_stop=payload.next_stop,
        eta_minutes=payload.eta_minutes,
        completed_stops=payload.completed_stops,
    )
    if not rec:
        raise HTTPException(status_code=404, detail=f"Live tracking not found for mission {mission_id}")
    return rec


@router.patch("/missions/{mission_id}/active-route")
def patch_mission_active_route(mission_id: str, payload: ActiveRouteUpdatePayload):
    svc = LiveTrackingService(Path("resource_services/database"))
    leg_coords = payload.coordinates if payload.coordinates is not None else payload.leg_geometry
    rec = svc.update_active_route(
        mission_id=mission_id,
        route_id=payload.route_id,
        route_geometry=payload.route_geometry if payload.route_geometry is not None else leg_coords,
        eta_minutes=payload.eta_minutes,
        distance_km=payload.distance_km,
        leg_index=payload.leg_index,
        leg_geometry=leg_coords,
        from_label=payload.from_label,
        to_label=payload.to_label,
    )
    if not rec:
        raise HTTPException(status_code=404, detail=f"Live tracking not found for mission {mission_id}")
    return rec
