"""
Generates 3 five-page technical architecture PDFs for AASHRAY in docs/architecture_pdfs/:
  1. AASHRAY_01_Resource_Engine.pdf
  2. AASHRAY_02_Route_Engine.pdf
  3. AASHRAY_03_Agent_RAG_and_Typesafe_JEV.pdf

100% grounded in the AASHRAY codebase. Requires reportlab (and pymupdf/fitz for verification).
"""

import os
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

OUT_DIR = Path(__file__).resolve().parent

NAVY = colors.HexColor("#1E3A8A")
SLATE_DARK = colors.HexColor("#0F172A")
SLATE_BODY = colors.HexColor("#1E293B")
SLATE_MUTED = colors.HexColor("#475569")
BG_LIGHT = colors.HexColor("#F8FAFC")
BG_CALLOUT = colors.HexColor("#EFF6FF")
BORDER_BLUE = colors.HexColor("#93C5FD")
BORDER_SLATE = colors.HexColor("#CBD5E1")
EMERALD_BG = colors.HexColor("#ECFDF5")
EMERALD_BORDER = colors.HexColor("#6EE7B7")


def build_styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "ArchTitle",
            parent=base["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=17,
            leading=21,
            textColor=NAVY,
            spaceAfter=4,
        ),
        "subtitle": ParagraphStyle(
            "ArchSubtitle",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=9.5,
            leading=13,
            textColor=SLATE_MUTED,
            spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "ArchH2",
            parent=base["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=12,
            leading=15,
            textColor=NAVY,
            spaceBefore=7,
            spaceAfter=4,
        ),
        "h3": ParagraphStyle(
            "ArchH3",
            parent=base["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=SLATE_DARK,
            spaceBefore=5,
            spaceAfter=2,
        ),
        "body": ParagraphStyle(
            "ArchBody",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=9.3,
            leading=12.8,
            textColor=SLATE_BODY,
            spaceAfter=4,
        ),
        "bullet": ParagraphStyle(
            "ArchBullet",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=9.1,
            leading=12.4,
            textColor=SLATE_BODY,
            leftIndent=12,
            firstLineIndent=-8,
            spaceAfter=2.5,
        ),
        "mono": ParagraphStyle(
            "ArchMono",
            parent=base["Code"],
            fontName="Courier",
            fontSize=8.2,
            leading=11.0,
            textColor=SLATE_DARK,
        ),
        "th": ParagraphStyle(
            "ArchTH",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8.4,
            leading=11.0,
            textColor=colors.white,
        ),
        "td": ParagraphStyle(
            "ArchTD",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=8.2,
            leading=10.8,
            textColor=SLATE_BODY,
        ),
        "td_mono": ParagraphStyle(
            "ArchTDMono",
            parent=base["Normal"],
            fontName="Courier",
            fontSize=7.8,
            leading=10.4,
            textColor=SLATE_DARK,
        ),
    }


S = build_styles()


def make_header_footer(doc_title: str):
    def _draw(canvas, doc):
        canvas.saveState()
        w, h = A4
        # Running header
        canvas.setStrokeColor(BORDER_SLATE)
        canvas.setLineWidth(0.6)
        canvas.line(16 * mm, h - 13 * mm, w - 16 * mm, h - 13 * mm)
        canvas.setFont("Helvetica-Bold", 8.2)
        canvas.setFillColor(NAVY)
        canvas.drawString(16 * mm, h - 10.5 * mm, doc_title)
        canvas.setFont("Helvetica", 8.0)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawRightString(w - 16 * mm, h - 10.5 * mm, "AASHRAY Disaster Response Platform")

        # Running footer
        canvas.line(16 * mm, 13 * mm, w - 16 * mm, 13 * mm)
        canvas.setFont("Helvetica", 8.2)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawString(16 * mm, 8.5 * mm, f"AASHRAY Technical Architecture  •  Page {doc.page} of 5")
        canvas.drawRightString(w - 16 * mm, 8.5 * mm, "Codebase-Grounded Reference")
        canvas.restoreState()

    return _draw


def callout(title: str, lines: list[str], bg=BG_CALLOUT, border=BORDER_BLUE):
    content = [[Paragraph(f"<b>{title}</b>", S["h3"])]]
    for ln in lines:
        style = S["mono"] if ln.startswith("CODE:") else S["body"]
        text = ln[5:] if ln.startswith("CODE:") else ln
        content.append([Paragraph(text, style)])
    tbl = Table(content, colWidths=[176 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("BOX", (0, 0), (-1, -1), 0.8, border),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    return tbl


def data_table(headers: list[str], rows: list[list[str]], col_widths_mm: list[float], mono_cols: set[int] = None):
    mono_cols = mono_cols or set()
    data = [[Paragraph(h, S["th"]) for h in headers]]
    for r in rows:
        data.append(
            [
                Paragraph(c, S["td_mono"] if idx in mono_cols else S["td"])
                for idx, c in enumerate(r)
            ]
        )
    tbl = Table(data, colWidths=[w * mm for w in col_widths_mm], repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, BG_LIGHT]),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_SLATE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return tbl


def b(text: str) -> Paragraph:
    return Paragraph(f"• {text}", S["bullet"])


def build_pdf(filename: str, doc_title: str, story: list):
    out_path = OUT_DIR / filename
    doc = SimpleDocTemplate(
        str(out_path),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=17 * mm,
        bottomMargin=17 * mm,
        title=doc_title,
    )
    hf = make_header_footer(doc_title)
    doc.build(story, onFirstPage=hf, onLaterPages=hf)
    return out_path


# =============================================================================
# PDF 1: AASHRAY_01_Resource_Engine.pdf (5 Pages)
# =============================================================================
def generate_pdf_1():
    story = []

    # --- PAGE 1 ---
    story.append(Paragraph("AASHRAY Resource Engine — System Architecture", S["title"]))
    story.append(Paragraph("FastAPI Orchestration Service (Port 8000) • resource_engine/resource_services/", S["subtitle"]))

    story.append(Paragraph("1.1 Role in the 7-Service AASHRAY Stack", S["h2"]))
    story.append(Paragraph(
        "The Resource Engine (<b>resource_services/app.py</b>, Uvicorn on <b>127.0.0.1:8000</b>) is the deterministic "
        "operational logistics core of AASHRAY. Once the ML/RAG service completes Type-Safe JEV triage and Pre-RAG gating, "
        "the Resource Engine translates qualitative emergency assessments into exact resource quantities, multi-warehouse stock "
        "allocations, responder fleet assignments, and hazard-aware multi-leg routes.",
        S["body"],
    ))

    story.append(data_table(
        ["Connected Service", "Port", "Protocol / Endpoint", "Data Exchanged"],
        [
            ["Backend API (entries.js)", "5000", "POST /orchestrate/from-jev", "Receives JevOrchestrationRequest; returns full OrchestrationResult"],
            ["ML / RAG Service (app.py)", "5001", "POST /rag/provenance", "Fetches Pinecone/ChromaDB SOP citations (pdf_filename, page, excerpt) per allocated resource"],
            ["Route Engine (app.js)", "3000", "POST /api/routes/optimize", "Sends Fleet Base -> Warehouse -> Incident legs, resourceType, priority; receives ETA & geometry"],
            ["Admin Frontends", "5174 / 5175", "GET /orchestrate/live-missions", "Serves live orchestration runs, fulfillment %, warehouse pickups, and SOP provenance pills"],
        ],
        [40, 18, 48, 70],
        mono_cols={1, 2},
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("1.2 Six-Stage Orchestration Pipeline & Two-Phase Branching", S["h2"]))
    story.append(Paragraph(
        "<b>OrchestrationService.run()</b> executes six deterministic stages in sequence and tracks progress in "
        "<b>completed_stages</b>. For time-critical structural incidents (collapse, slab, landslide, earthquake, trapped) "
        "that contain both immediate rescue items and follow-up relief items, <b>_should_use_two_phase()</b> automatically "
        "splits execution into <b>Phase A</b> (immediate SAR/trauma/machinery) and <b>Phase B</b> (consumables/shelter).",
        S["body"],
    ))
    story.append(data_table(
        ["Stage", "Internal Service", "Primary Responsibility", "Failure / Guardrail Behavior"],
        [
            ["1. REQUIREMENT", "ResourceRequirementService", "Computes Q_r per resource from rules & severity", "Aborts with FAILED if rules/schema invalid"],
            ["2. ALLOCATION", "ResourceAllocationService", "Ranks priority & allocates across warehouses", "Marks PARTIALLY_FULFILLED if stock < demand"],
            ["3. DEMAND_FULFILMENT", "DemandFulfilmentService", "Verifies allocated vs required & shortages", "Emits per-resource FULFILLED / SHORTAGE"],
            ["4. MISSION_CREATION", "MissionCreationService", "Builds MIS-* ID, responder type & pickup stops", "Zero-stock missions fail with MISSION_NOT_DISPATCHABLE"],
            ["5. AGENT_ASSIGNMENT", "AgentAssignmentService", "Assigns nearest AVAILABLE responder (Haversine)", "Raises NO_RESPONDER_AVAILABLE (HTTP 409)"],
            ["6. ROUTE_OPTIMIZATION", "RouteEngineClient", "Parallel multi-leg calls to Route Engine (:3000)", "Falls back cleanly to ROUTE_ENGINE_NOT_CONNECTED (200)"],
        ],
        [34, 42, 52, 48],
        mono_cols={0, 1},
    ))
    story.append(Spacer(1, 4))
    story.append(callout(
        "Two-Phase Immediate Response Resources (orchestration_service.py)",
        [
            "CODE:IMMEDIATE_RESPONSE_RESOURCES = {search_and_rescue, first_aid_trauma, emergency_medical_care, tools_equipment, heavy_machinery_debris_clearance}",
            "Phase A dispatches life-saving rescue/medical units immediately without waiting for bulk relief loading; Phase B dispatches consumables/shelter under the same parent_mission_id."
        ],
    ))
    story.append(PageBreak())

    # --- PAGE 2 ---
    story.append(Paragraph("2. Sizing Formulas, NDMA/MHA Baselines & Worked Examples", S["title"]))
    story.append(Paragraph("Deterministic Demand Sizing • resource_requirement_service.py & resource_rules_v2.json", S["subtitle"]))

    story.append(callout(
        "Model A Sizing Equation (ResourceRequirementService.calculate)",
        [
            "CODE:Q_r = clamp( round_rule( B_r * N_r * F_r ), minimum, maximum )",
            "CODE:F_r = 1.0                                      [if resource_id in physiological_consumables]",
            "CODE:F_r = clamp( 1.0 + w_s * severity + w_u * urgency, adjustment_min, adjustment_max )   [tactical/transport]",
            "Where: B_r = baseline_quantity per demand unit; N_r = demand base (per_person = affected_population; per_household = ceil(pop / 4.5); per_site / fixed_team = 1.0); severity, urgency in [0.0, 1.0].",
        ],
    ))
    story.append(Spacer(1, 4))

    story.append(Paragraph("2.1 Decoupling Criticality from Physiological Consumables", S["h2"]))
    story.append(b(
        "<b>Why F_r = 1.0 for Consumables:</b> Previously, P1 criticality weights (severity_weight=0.3, urgency_weight=0.2) "
        "inflated drinking water by 1.5x (e.g., 45 people x 15 L x 1.5 = 1,013 L) and water purification to 13 kits. "
        "Physiological needs depend on human headcount, not dispatch urgency."
    ))
    story.append(b(
        "<b>NDMA 2016 Alignment:</b> <b>drinking_water</b> uses B_r = 9.0 L/person (3 L/person/day x 3-day Phase-1 buffer) "
        "with F_r = 1.0. For localized small collapses (<=10 people), a 1-day CSSR override sets B_r = 3.0 L/person with a 9–10 L floor."
    ))
    story.append(b(
        "<b>Purification & Trauma Ratios:</b> <b>water_purification</b> uses per_person basis with B_r = 0.05 (1 kit per 20 people, F_r = 1.0). "
        "<b>first_aid_trauma</b> uses B_r = 0.1 (1 kit per 10 people, F_r = 1.0)."
    ))
    story.append(b(
        "<b>Tactical & Transport Scaling:</b> Criticality/severity still scales <b>priority_level</b>, SLA urgency, and mobility assets "
        "such as <b>evacuation_transport</b> (B_r = 0.025, w_s = 0.2, w_u = 0.2) while fixed-team assets (<b>boat_water_rescue</b>, <b>search_and_rescue</b>) deploy 1 team/unit per incident."
    ))

    story.append(Paragraph("2.2 Worked Numerical Examples", S["h2"]))
    story.append(data_table(
        ["Scenario", "Resource ID", "Basis (N_r)", "B_r", "F_r", "Calculation & Final Q_r"],
        [
            ["45-Person Rural Flood (P1, sev=1.0, urg=1.0)", "drinking_water", "per_person (45)", "9.0", "1.0", "ceil(9.0 * 45 * 1.0) = 405 L"],
            ["45-Person Rural Flood (P1, sev=1.0, urg=1.0)", "water_purification", "per_person (45)", "0.05", "1.0", "ceil(0.05 * 45 * 1.0) = 3 kits"],
            ["45-Person Rural Flood (P1, sev=1.0, urg=1.0)", "first_aid_trauma", "per_person (45)", "0.10", "1.0", "ceil(0.10 * 45 * 1.0) = 5 kits"],
            ["45-Person Rural Flood (P1, sev=1.0, urg=1.0)", "evacuation_transport", "per_person (45)", "0.025", "1.4", "ceil(0.025 * 45 * 1.4) = 2 vehicles"],
            ["45-Person Rural Flood (P1, sev=1.0, urg=1.0)", "boat_water_rescue", "fixed_team (1)", "1.0", "1.0", "ceil(1.0 * 1 * 1.0) = 1 unit"],
            ["3-Person Roof Collapse (P1, sev=0.85, urg=0.9)", "drinking_water", "per_person (3)", "3.0*", "1.0", "max(10, ceil(3.0 * 3)) = 10 L (1-day CSSR)"],
            ["3-Person Roof Collapse (P1, sev=0.85, urg=0.9)", "search_and_rescue", "fixed_team (1)", "1.0", "1.0", "ceil(1.0 * 1 * 1.0) = 1 team"],
        ],
        [48, 32, 26, 12, 10, 48],
        mono_cols={1, 3, 4, 5},
    ))
    story.append(Spacer(1, 4))
    story.append(Paragraph(
        "<i>*Note:</i> If <b>selected_resource_ids</b> is omitted, batch fallback filters <b>resource_rules_v2.json</b> by incident applicability, "
        "excludes <b>secondary_only</b> niche items (e.g., livestock_fodder_veterinary, dead_body_management) unless duration >= 48h or explicitly mentioned, "
        "and gates trauma/medical care on patient_present, severity >= 0.7, or injury keywords.",
        S["body"],
    ))
    story.append(PageBreak())

    # --- PAGE 3 ---
    story.append(Paragraph("3. Multi-Warehouse Allocation & Scarcity Handling", S["title"]))
    story.append(Paragraph("Priority Ranking, Stock Splitting & Fleet Dispatch • resource_allocation_service.py", S["subtitle"]))

    story.append(Paragraph("3.1 Priority Scoring Formula & Ranking", S["h2"]))
    story.append(callout(
        "Allocation Priority Score (ResourceAllocationService)",
        [
            "CODE:normalized_priority = {LOW: 0.25, MODERATE: 0.50, HIGH: 0.75, CRITICAL: 1.00}[priority]",
            "CODE:overall_priority_score = round(0.4 * severity + 0.4 * urgency + 0.2 * normalized_priority, 4)",
            "Thresholds: <= 0.35 -> LOW | <= 0.60 -> MODERATE | <= 0.80 -> HIGH | > 0.80 -> CRITICAL",
        ],
    ))
    story.append(Spacer(1, 4))

    story.append(Paragraph("3.2 Multi-Warehouse Splitting Algorithm", S["h2"]))
    story.append(b("<b>Step 1 — Working Inventory Snapshot:</b> Builds an in-memory map of <b>warehouse.inventory[resource].available</b> from <b>warehouses.json</b>."))
    story.append(b("<b>Step 2 — Batch Priority Ordering:</b> In <b>allocate_batch()</b>, concurrent requests are sorted descending by <b>overall_priority_score</b> so CRITICAL/P1 incidents draw from stock before lower-priority requests."))
    story.append(b("<b>Step 3 — Greedy Multi-Warehouse Splitting:</b> <b>_allocate_from_inventory()</b> iterates warehouses in order, taking <b>qty = min(available, needed)</b> per resource, decrementing <b>remaining[resource]</b> and <b>warehouse_stock</b>, and recording each non-empty pickup in <b>warehouse_allocations</b>."))
    story.append(b("<b>Step 4 — Early Termination:</b> Stops scanning further warehouses as soon as <b>all(qty <= 0 for qty in remaining.values())</b>."))

    story.append(Paragraph("3.3 Critical Missions (P1/P2) During Inventory Scarcity", S["h2"]))
    story.append(data_table(
        ["Scarcity Condition", "System State & Flags", "Operational Behavior & Escalation"],
        [
            ["Partial Stock Across Warehouses (0 < allocated < required)", "allocation_status = PARTIALLY_FULFILLED\nfulfilment_status = PARTIALLY_FULFILLED", "Dispatches all available stock immediately via warehouse_allocations; records exact gap in remaining_shortage and total_shortage; UI sorts 0% & partial items first."],
            ["Zero Stock for All Requested Items (all allocated == 0)", "status = MISSION_NOT_DISPATCHABLE (HTTP 409)\nerror_code = NO_WAREHOUSE_PICKUP", "Blocks empty truck dispatch; creates no wasted fleet mission; returns remaining_shortage to Admin Command Center for manual replenishment."],
            ["Two-Phase Time-Critical Scarcity (Collapse / Landslide)", "phase = TWO_PHASE (phase_a, phase_b)", "Phase A allocates rescue/trauma/machinery independently so lifesaving teams dispatch immediately even if Phase B bulk consumables are partially fulfilled."],
            ["No Responder Unit Available (all matching BUSY)", "status = NO_RESPONDER_AVAILABLE (HTTP 409)\nerror_code = NO_RESPONDER_AVAILABLE", "Preserves mission & allocation state; Citizen summary shows QUEUED_FOR_DISPATCH ('Awaiting next available responder unit')."],
        ],
        [46, 52, 78],
        mono_cols={1},
    ))
    story.append(Spacer(1, 5))
    story.append(Paragraph("3.4 Responder Selection & Mission Pickup Sequence", S["h2"]))
    story.append(Paragraph(
        "<b>MissionCreationService._determine_responder_type()</b> selects <b>['AMBULANCE']</b> when <b>patient_present=True</b>, "
        "and <b>['RESCUE_TRUCK']</b> for HIGH/CRITICAL or general missions, building an ordered <b>pickup_sequence</b> (Warehouse 1..N -> Destination). "
        "<b>AgentAssignmentService.assign()</b> filters <b>responders.json</b> by matching type and <b>status='AVAILABLE'</b>, ranks by "
        "<b>haversine_km(responder, anchor)</b>, persists assignment in <b>MissionStore</b>, and marks the responder <b>BUSY</b>.",
        S["body"],
    ))
    story.append(PageBreak())

    # --- PAGE 4 ---
    story.append(Paragraph("4. Internal Micro-Services I/O Reference (Part 1 of 2)", S["title"]))
    story.append(Paragraph("Core Calculation, Allocation, Fulfilment & Adapter Modules", S["subtitle"]))

    story.append(data_table(
        ["Service / Function", "Purpose", "Exact Inputs", "Core Logic & Exact Outputs"],
        [
            [
                "jev_adapter_service\njev_to_orchestration_request()",
                "Converts TypeSafe JEV triage JSON into internal OrchestrationRequest.",
                "JevOrchestrationRequest: incident_id, location, locality, jev_triage (assessment, selected_resources, wide_area), patient_present, hazard_details.",
                "Maps severity/urgency numeric/3.0 -> [0..1]; P1..P4 -> CRITICAL..LOW; wide/localized -> incident_scope.\nOut: OrchestrationRequest.",
            ],
            [
                "resource_requirement_service\nResourceRequirementService.calculate()",
                "Computes deterministic resource demand quantities.",
                "Incident (incident_id, incident_type, locality.affected_population, severity, selected_resource_ids, hazard_details), urgency: float.",
                "Applies Model A Q_r = ceil(B_r * N_r * F_r); locks F_r=1.0 on physiological consumables; applies 1-day CSSR rule for <=10-person collapse.\nOut: ResourceRequirementResult (requirements, calculation_details).",
            ],
            [
                "resource_allocation_service\nResourceAllocationService.allocate() / allocate_batch()",
                "Prioritizes requests and splits stock across warehouses.",
                "incident_id, requirements: dict[str,float], severity, urgency, priority ('LOW'|'MODERATE'|'HIGH'|'CRITICAL').",
                "Computes overall_priority_score; ranks batch requests; splits across warehouses.json.\nOut: AllocationResult (allocation_id, warehouse_allocations, allocated_resources, remaining_shortage, allocation_status).",
            ],
            [
                "demand_fulfilment_service\nDemandFulfilmentService.verify()",
                "Audits required vs allocated quantities per resource.",
                "DemandFulfilmentRequest (allocation_id, incident_id, required_resources, allocated_resources).",
                "Computes shortage = max(required - allocated, 0); labels FULFILLED or SHORTAGE.\nOut: DemandFulfilmentResult (verification_id, fulfilment_status, resource_status, total_shortage).",
            ],
            [
                "mission_creation_service\nMissionCreationService.create_mission()",
                "Creates mission record, responder type & pickup stops.",
                "MissionCreationRequest (incident_id, destination, risk_score, priority, resources, warehouse_pickups, patient_present, affected_population, phase).",
                "Generates MIS-* ID; selects AMBULANCE or RESCUE_TRUCK; sequences WAREHOUSE -> DESTINATION stops.\nOut: MissionCreationResult (mission_id, pickup_sequence, status='CREATED').",
            ],
        ],
        [38, 34, 48, 56],
        mono_cols={0},
    ))
    story.append(PageBreak())

    # --- PAGE 5 ---
    story.append(Paragraph("5. Internal Micro-Services I/O Reference (Part 2 of 2)", S["title"]))
    story.append(Paragraph("Fleet Assignment, Route Client, Lifecycle & Orchestrator Modules", S["subtitle"]))

    story.append(data_table(
        ["Service / Function", "Purpose", "Exact Inputs", "Core Logic & Exact Outputs"],
        [
            [
                "agent_assignment_service\nAgentAssignmentService.assign()",
                "Assigns nearest available responder & locks BUSY status.",
                "AgentAssignmentRequest (mission_id, required_responder_types, anchor_location, candidate_locations).",
                "Validates mission not COMPLETED/CANCELLED; computes haversine_km; picks closest AVAILABLE responder; updates MissionStore.\nOut: AgentAssignmentResult (responder_id, vehicle_type, distance_km, status='ASSIGNED').",
            ],
            [
                "route_engine_client\nRouteEngineClient.optimize_route() / optimize_legs()",
                "Calls Route Engine (:3000) for multi-leg safe routing.",
                "RoutingInputs / source, destination, resource_id, resource_type, priority, mission_id, legs.",
                "Maps AMBULANCE/RESCUE_VEHICLE & priority; executes parallel HTTP POST /api/routes/optimize calls (8s timeout); decodes polylines; checks 150-min ETA target.\nOut: RouteBoundaryResult / RouteData (legs, primaryRoute, rejected_routes, eta_review_escalation).",
            ],
            [
                "mission_lifecycle_service & mission_store",
                "Manages mission state transitions & JSON persistence.",
                "mission_id, MissionRecord, target status (ASSIGNED -> IN_TRANSIT -> COMPLETED | CANCELLED).",
                "Enforces valid state transitions; releases responder back to AVAILABLE on completion/cancellation; persists missions.json.",
            ],
            [
                "orchestration_service\nOrchestrationService.run() / _run_two_phase()",
                "Coordinates all 6 stages (single or two-phase).",
                "OrchestrationRequest (incident_id, incident_type, location, locality, severity, urgency, priority, selected_resource_ids).",
                "Runs Steps 1-6; handles two-phase split for collapses/landslides; catches NoResponderAvailableError / route failures.\nOut: OrchestrationResult (orchestration_id, status, completed_stages, requirement, allocation, demand_fulfilment, mission, agent_assignment, route).",
            ],
            [
                "orchestration_routes\n/orchestrate, /orchestrate/from-jev, _enrich_provenance()",
                "FastAPI HTTP boundary + Pinecone SOP provenance join.",
                "OrchestrationRequest or JevOrchestrationRequest JSON.",
                "Runs OrchestrationService; calls ML Service :5001 /rag/provenance for allocated resource IDs; persists to live_orchestrations.json.\nOut: HTTP 200/409/500 JSON with resource_provenance & retrieved_documents.",
            ],
        ],
        [38, 34, 48, 56],
        mono_cols={0},
    ))

    return build_pdf("AASHRAY_01_Resource_Engine.pdf", "AASHRAY Resource Engine Architecture", story)


# =============================================================================
# PDF 2: AASHRAY_02_Route_Engine.pdf (5 Pages)
# =============================================================================
def generate_pdf_2():
    story = []

    # --- PAGE 1 ---
    story.append(Paragraph("AASHRAY Route Engine — System Architecture", S["title"]))
    story.append(Paragraph("Node.js / Express Hazard-Aware Routing Service (Port 3000) • route_engine/src/", S["subtitle"]))

    story.append(Paragraph("1.1 Role & Inter-Service Connectivity", S["h2"]))
    story.append(Paragraph(
        "The Route Engine (<b>route_engine/src/app.js</b> on <b>Port 3000</b>) provides disaster-aware corridor selection, "
        "hazard intersection matching, and live rerouting. Unlike standard shortest-path navigation, it evaluates candidate "
        "polylines against active road closures, responder roadblocks, and traffic/accident feeds, explicitly rejecting unsafe corridors.",
        S["body"],
    ))
    story.append(data_table(
        ["Integration", "Direction", "Component / Endpoint", "Purpose & Fallback Behavior"],
        [
            ["Resource Engine (:8000)", "Inbound", "POST /api/routes/optimize", "Receives Fleet->Warehouse->Incident leg requests from RouteEngineClient"],
            ["Google Routes API / Geometric Fallback", "Outbound", "googleRoutes.service.js", "Fetches DRIVE / TRAFFIC_AWARE alternatives; falls back to 2 geometric corridors (primary + bypass at 30 km/h) if key missing/invalid"],
            ["OpenWeb Ninja (Waze Feed)", "Outbound", "openWeb.service.js", "Queries bounding-box road incidents (ROAD_CLOSED, ACCIDENT, JAM); non-blocking catch returns [] on 429/timeout"],
            ["PostgreSQL via Prisma", "R/W", "config/prisma.js", "Persists RoadConditionEvidence & MissionRouteState; circuit breaker (isPrismaCircuitOpen) skips DB cleanly when offline"],
            ["Admin Map UI (:5174 / :5175)", "Downstream", "RouteMapComponent.jsx", "Renders primaryRoute, backupRoutes, rejectedRoutes, warehouse pins & route legend"],
        ],
        [38, 18, 42, 78],
        mono_cols={2},
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("1.2 Prisma Circuit Breaker & Offline Resilience", S["h2"]))
    story.append(callout(
        "Resilient Evidence & Mission Persistence (prisma.js, evidenceStorage.service.js)",
        [
            "If PostgreSQL is unreachable or times out, tripPrismaCircuit() opens the circuit breaker so subsequent requests skip DB queries immediately instead of blocking emergency dispatch.",
            "routeOptimization.service.js checks (!isPrismaCircuitOpen() && prisma?.roadConditionEvidence) before querying stored BLOCKED/RISKY evidence, guaranteeing sub-second fallback.",
        ],
    ))
    story.append(Spacer(1, 5))
    story.append(Paragraph("1.3 End-to-End Optimization Flow (11 Steps)", S["h2"]))
    story.append(b("<b>1-3:</b> Compute bounding box (+0.03 deg padding) and fetch candidate routes, OpenWeb incidents, and active DB RoadConditionEvidence in parallel."))
    story.append(b("<b>4-6:</b> Merge inline <b>hazards</b>, normalize evidence, run Turf.js geographic matching (50m corridor tolerance), and evaluate each route via <b>roadConditionEngine</b>."))
    story.append(b("<b>7-9:</b> Apply vehicle/priority <b>resourceRiskPolicy</b>, compute deterministic scores (<b>routeScoring</b>), and classify into primary, backup, and rejected routes (<b>routeSelection</b>)."))
    story.append(b("<b>10-11:</b> Persist mission state (if <b>missionId</b> supplied and DB online) and return full explainable routing payload."))
    story.append(PageBreak())

    # --- PAGE 2 ---
    story.append(Paragraph("2. Multi-Leg Corridor Planning & Candidate Generation", S["title"]))
    story.append(Paragraph("Fleet Base -> Warehouse(s) -> Incident Destination • googleRoutes.service.js & route_engine_client.js", S["subtitle"]))

    story.append(Paragraph("2.1 Multi-Leg Dispatch Construction", S["h2"]))
    story.append(Paragraph(
        "When the Resource Engine dispatches a responder from its base to one or more warehouses and then to the disaster site, "
        "<b>RouteEngineClient</b> decomposes the mission into ordered legs and executes them in parallel using a thread pool:",
        S["body"],
    ))
    story.append(data_table(
        ["Leg Index", "Origin", "Destination", "Payload Metadata"],
        [
            ["Leg 1", "Assigned Responder Base (lat, lng)", "Warehouse 1 (from pickup_sequence)", "resourceType (AMBULANCE / RESCUE_VEHICLE / DEFAULT), priority"],
            ["Leg 2..k", "Warehouse i", "Warehouse i+1 (if multi-warehouse split)", "Same missionId & vehicle policy"],
            ["Final Leg", "Last Warehouse (or Base if direct)", "Incident Location (lat, lng)", "Aggregated durationSeconds & distanceMeters for total ETA"],
        ],
        [20, 48, 48, 60],
        mono_cols={0},
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("2.2 Candidate Route Generation (Google Routes v2 + Geometric Fallback)", S["h2"]))
    story.append(b(
        "<b>Primary Provider (Google Routes API v2):</b> Sends <b>travelMode: 'DRIVE'</b>, <b>routingPreference: 'TRAFFIC_AWARE'</b>, "
        "and <b>computeAlternativeRoutes: true</b> with a 10,000 ms timeout, requesting distance, duration, encodedPolyline, warnings, and routeLabels."
    ))
    story.append(b(
        "<b>Deterministic Geometric Fallback:</b> When <b>GOOGLE_MAPS_API_KEY</b> is absent or returns an error, "
        "<b>getCandidateRoutes()</b> computes a 1.25x road-tortuosity distance estimate at 30 km/h disaster-zone speed and emits "
        "two distinct candidate polylines encoded with <b>@mapbox/polyline</b>:"
    ))
    story.append(callout(
        "Geometric Candidate Corridors (googleRoutes.service.js)",
        [
            "CODE:candidate-route-primary : direct corridor [origin -> 0.33 -> 0.66 -> destination] (baseMeters, baseDuration)",
            "CODE:candidate-route-bypass  : perpendicular offset corridor (+0.015 deg / -0.015 deg midpoint shift, ~1.22x distance, ~1.25x duration)",
            "This ensures hazard-rejection and bypass-promotion remain 100% testable and deterministic even without external map API billing.",
        ],
    ))
    story.append(Spacer(1, 5))
    story.append(Paragraph("2.3 Bounding Box & Geographic Normalization", S["h2"]))
    story.append(Paragraph(
        "<b>calculateBoundingBox()</b> wraps origin, destination, and candidate points with <b>paddingDegrees: 0.03</b> (~3.3 km) to bound "
        "both OpenWeb Ninja incident queries and Prisma <b>roadConditionEvidence</b> spatial lookups. Polylines are decoded from Google "
        "[lat, lng] into GeoJSON <b>LineString([lng, lat])</b> via <b>decodePolylineToGeoJSON()</b>.",
        S["body"],
    ))
    story.append(PageBreak())

    # --- PAGE 3 ---
    story.append(Paragraph("3. Hazard-Aware Risk Scoring & Road Condition Matching", S["title"]))
    story.append(Paragraph("Spatial Matching, Evidence Fusion & Weighted Penalty Model", S["subtitle"]))

    story.append(Paragraph("3.1 Spatial Corridor Matching (routeConditionMatcher.service.js)", S["h2"]))
    story.append(b(
        "<b>Corridor Buffer:</b> Default tolerance is <b>DEFAULT_CORRIDOR_METERS = 50</b> meters (configurable via <b>options.corridorToleranceMeters</b>)."
    ))
    story.append(b(
        "<b>Geometry Support:</b> Point hazards use <b>turf.pointToLineDistance(..., {units: 'kilometers'}) * 1000</b>; "
        "LineString closures check <b>turf.lineIntersect()</b> (0 m if intersecting) or minimum vertex-to-line distance."
    ))
    story.append(b(
        "<b>Blocking Detection:</b> An incident is marked <b>isBlocking: true</b> and <b>status: 'BLOCKED'</b> when "
        "<b>conditionType</b> or <b>type</b> is <b>ROAD_CLOSED</b> or <b>ROAD_BLOCKED</b>, <b>status === 'BLOCKED'</b>, or <b>isBlocking === true</b>."
    ))

    story.append(Paragraph("3.2 Road Condition Engine Rules (roadConditionEngine.service.js)", S["h2"]))
    story.append(data_table(
        ["Evidence Source", "Condition / Input", "Resulting Status & Confidence"],
        [
            ["Responder / Inline Hazard", "ROAD_BLOCKED, ROAD_CLOSED, or vehiclePassable=false", "BLOCKED (HIGH/VERY_HIGH) -> Invalidates candidate route"],
            ["Official / OpenWeb Closure", "ROAD_CLOSED / ROAD_BLOCKED", "BLOCKED -> Invalidates candidate route"],
            ["Citizen Report", "Flooding / hazard report", "RISKY or UNKNOWN (never auto-BLOCKED on single citizen report)"],
            ["Weather Feed", "Heavy rain / storm signal", "Influences risk penalty only; never marks BLOCKED alone"],
        ],
        [44, 58, 74],
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("3.3 Deterministic Route Scoring & Vehicle Risk Policies", S["h2"]))
    story.append(callout(
        "Weighted Penalty Score (Lower Score = Better Route)",
        [
            "CODE:travelTimeScore = min(60, (durationSeconds / 3600) * 30) + ((d - minDuration) / span) * 40   [0..100]",
            "CODE:totalPenalty = w_time * travelTimeScore + w_risk * (roadRiskScore * riskMult) + w_unc * (uncertaintyScore * uncMult)",
            "Where: OPEN -> 0 risk, 0 uncertainty; UNKNOWN -> 0 risk, 50 uncertainty; RISKY -> severity/confidence scaled; BLOCKED -> INVALID.",
        ],
    ))
    story.append(Spacer(1, 4))
    story.append(data_table(
        ["Vehicle / Priority Policy", "w_time", "w_risk", "w_unc", "Priority Multipliers (risk / unc)"],
        [
            ["AMBULANCE", "0.40", "0.50", "0.10", "LOW: 0.9 / 0.9   |   MEDIUM: 1.0 / 1.0"],
            ["RELIEF_TRUCK", "0.35", "0.45", "0.20", "HIGH: 1.15 / 1.1 |   CRITICAL: 1.3 / 1.2"],
            ["RESCUE_VEHICLE", "0.30", "0.55", "0.15", "allowedBlocked: false (all policies)"],
            ["DEFAULT", "0.35", "0.45", "0.20", "blockingConfidenceThreshold: HIGH"],
        ],
        [44, 18, 18, 18, 78],
        mono_cols={0, 1, 2, 3},
    ))
    story.append(PageBreak())

    # --- PAGE 4 ---
    story.append(Paragraph("4. Explicit Corridor Rejection, Bypass Promotion & ETA Escalation", S["title"]))
    story.append(Paragraph("Route Selection, Rerouting & 150-Minute SLA Integration", S["subtitle"]))

    story.append(Paragraph("4.1 Candidate Classification (routeSelection.service.js)", S["h2"]))
    story.append(Paragraph(
        "<b>selectRoutes()</b> partitions all scored candidates into three mutually exclusive outputs without ever fabricating routes:",
        S["body"],
    ))
    story.append(b("<b>rejectedRoutes:</b> Every candidate with <b>status === 'UNAVAILABLE'</b> (<b>MISSING_GEOMETRY</b>) or <b>status === 'INVALID' / 'REJECTED'</b> (intersects a <b>BLOCKED</b> hazard/closure). Each entry preserves <b>routeId</b>, <b>blockingCondition</b>, <b>ruleViolated</b>, <b>rejectionReason</b>, and structured <b>reasons[]</b>."))
    story.append(b("<b>primaryRoute:</b> The single valid candidate with the lowest <b>totalPenalty</b> score. When the shortest/primary corridor is blocked, the safe bypass route is automatically promoted to <b>primaryRoute</b>."))
    story.append(b("<b>backupRoutes:</b> Remaining valid candidates sorted ascending by penalty score. If zero valid routes remain, returns <b>status: 'NO_SAFE_ROUTE_FOUND'</b> and <b>primaryRoute: null</b>."))

    story.append(Paragraph("4.2 Live Rerouting (rerouting.service.js)", S["h2"]))
    story.append(callout(
        "Mid-Mission Reroute Evaluation",
        [
            "1. Hydrates currentRoute, source, and destination from MissionRouteState (if missionId given).",
            "2. Matches currentRoute against fresh incidents/evidence. If NOT BLOCKED -> keeps current route (rejectedRoutes: []).",
            "3. If BLOCKED -> logs '[REROUTING] Current route ... is BLOCKED', recomputes fresh candidate routes, and promotes the safest valid bypass.",
        ],
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("4.3 150-Minute ETA Target & Admin Escalation", S["h2"]))
    story.append(Paragraph(
        "Across <b>RouteEngineClient</b> (<b>resource_engine</b>), <b>backend/routes/entries.js</b>, and the Admin Command Center "
        "(<b>ResourceRouteOrchestration.jsx</b>), route ETAs are evaluated against the operational emergency threshold:",
        S["body"],
    ))
    story.append(data_table(
        ["Field / Metric", "Threshold / Logic", "UI & Citizen Impact"],
        [
            ["emergency_threshold_minutes", "150 minutes (2.5 hours)", "Baseline maximum acceptable response window for dispatch SLA"],
            ["emergency_threshold_exceeded", "true if eta_minutes > 150", "Triggers Rose escalation badge in Admin Route Plan & Mission Header"],
            ["eta_review_escalation", "true when threshold exceeded", "Flags mission for dispatcher review / closer staging or air-drop"],
        ],
        [48, 44, 84],
        mono_cols={0, 1},
    ))
    story.append(PageBreak())

    # --- PAGE 5 ---
    story.append(Paragraph("5. API Endpoints & Internal Module I/O Reference", S["title"]))
    story.append(Paragraph("HTTP Contracts & Service Interfaces • route_engine/src/", S["subtitle"]))

    story.append(data_table(
        ["Endpoint / Module", "Auth / Method", "Exact Input Schema / Params", "Exact Output Schema / Behavior"],
        [
            [
                "/api/routes/optimize\n(routeOptimization.controller)",
                "POST\n(Internal)",
                "source {latitude, longitude}, destination {latitude, longitude}, resourceId?, resourceType?, priority? (LOW|MEDIUM|HIGH|CRITICAL), missionId?, hazards?: [{id?, latitude, longitude, conditionType?, status?, source?, confidence?, street?}], options?: {corridorToleranceMeters?, hazards?}",
                "{ success: true, data: { status: 'ROUTE_FOUND'|'NO_SAFE_ROUTE_FOUND', primaryRoute, backupRoutes[], rejectedRoutes[], allCandidates[], selectedRouteId, shortestRouteId, decisionReasons[], policyApplied, metadata } }",
            ],
            [
                "/api/routes/reroute\n(routeOptimization.controller)",
                "POST",
                "missionId?, currentRoute? {routeId, encodedPolyline?, distanceMeters?, durationSeconds?}, source?, destination?, resourceType?, priority?",
                "Re-evaluates active route; returns unchanged status or newly promoted bypass + rejectedRoutes[].",
            ],
            [
                "/api/routes/admin/:missionId\n/api/routes/user/:missionId",
                "GET\n(JWT + Role)",
                "Path param: missionId",
                "Admin: full route analysis + rejectedRoutesData + evidence. User: redacted ETA/route summary.",
            ],
            [
                "/api/reports/citizen\n/api/reports/responder",
                "POST\n(JWT + Role)",
                "latitude, longitude, conditionType (ROAD_BLOCKED, FLOODING, etc.), vehiclePassable?, streetName?",
                "Citizen -> status RISKY/UNKNOWN. Responder/Admin with impassable/ROAD_BLOCKED -> status BLOCKED stored in RoadConditionEvidence.",
            ],
            [
                "routeScoring & routeSelection",
                "Internal JS",
                "candidateRoutes with roadConditionAssessment + policy (RESOURCE_POLICIES + PRIORITY_CONFIG)",
                "Scored routes with breakdown {travelTimeScore, roadRiskScore, uncertaintyScore, totalPenalty} -> partitioned into primary/backup/rejected.",
            ],
        ],
        [38, 22, 58, 58],
        mono_cols={0, 1},
    ))

    return build_pdf("AASHRAY_02_Route_Engine.pdf", "AASHRAY Route Engine Architecture", story)


# =============================================================================
# PDF 3: AASHRAY_03_Agent_RAG_and_Typesafe_JEV.pdf (5 Pages)
# =============================================================================
def generate_pdf_3():
    story = []

    # --- PAGE 1 ---
    story.append(Paragraph("AASHRAY Agentic RAG & Type-Safe JEV Architecture", S["title"]))
    story.append(Paragraph("ML Classifier, Pre-RAG Gate, JEV v3 Triage & Pinecone SOP Retrieval (Port 5001)", S["subtitle"]))

    story.append(Paragraph("1.1 Role & Service Connectivity", S["h2"]))
    story.append(Paragraph(
        "The ML / Agentic RAG service (<b>ml_service/app.py</b> on <b>Port 5001</b>) serves as AASHRAY's intelligent intake, "
        "triage, and SOP-grounding brain. It combines a fast local <b>Linear SVM</b> disaster classifier (threshold 0.14), "
        "<b>SentenceTransformer ('all-MiniLM-L6-v2')</b> embeddings, <b>BLIP</b> image captioning, and <b>DisasterRAGPipelineB</b> "
        "(<b>NEW HYPOTHESIS/jev + llm/pipeline_b.py</b>) with cloud <b>Pinecone</b> SOP retrieval and local <b>ChromaDB</b> fallback.",
        S["body"],
    ))
    story.append(data_table(
        ["Connected System", "Connection / Model", "Purpose & Fallback"],
        [
            ["Backend API (:5000)", "POST /classify, /similarity, /rag/plan, /caption", "Receives citizen reports & clarifications; returns Pre-RAG gate, JEV triage, advisory & provenance"],
            ["Resource Engine (:8000)", "POST /rag/provenance", "Supplies page-level SOP PDF citations for every allocated resource"],
            ["Pinecone Cloud Vector DB", "Index: aashray-resource-manuals\nNamespace: resource_manuals_v1", "Primary 384-dim cosine vector store for 15 NDMA/Sphere SOP PDFs; falls back to local ChromaDB (ml_service/knowledge_base/vector_store) if offline"],
            ["SentenceTransformers + SVM", "all-MiniLM-L6-v2 + best_model.pkl", "Local embeddings (384-dim) and fast disaster probability scoring (no external API required)"],
            ["OpenRouter / Groq LLM", "Stage 0/1/2 optional LLM calls", "Enhances nuanced triage & narrative plans; deterministic fast-path fallback ensures <10s dispatch if rate-limited"],
        ],
        [40, 52, 84],
        mono_cols={1},
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("1.2 Core Endpoints Exposed on Port 5001", S["h2"]))
    story.append(b("<b>GET /health:</b> Returns model name, threshold (0.14), and active vector_store (e.g. <b>pinecone:...</b> or <b>chromadb:resource_manuals_v1</b>)."))
    story.append(b("<b>POST /classify & POST /similarity:</b> Linear SVM disaster detection and pairwise cosine similarity across text, audio transcript, and BLIP image caption."))
    story.append(b("<b>POST /rag/plan:</b> Executes full 4-stage <b>DisasterRAGPipelineB.run()</b> + <b>ResourceProvenanceRetriever.retrieve_resource_provenance()</b>."))
    story.append(b("<b>POST /rag/provenance & GET /knowledge-base/pdfs/<filename>:</b> Resource-level SOP lookup and direct PDF serving for the Admin Highlighted SOP Reference Modal."))
    story.append(PageBreak())

    # --- PAGE 2 ---
    story.append(Paragraph("2. Multi-Stage Agentic Pipeline & Pre-RAG Gate", S["title"]))
    story.append(Paragraph("4 Pipeline Stages + 7 Internal Evaluation Agents • pipeline_b.py & pre_rag_gate.py", S["subtitle"]))

    story.append(Paragraph("2.1 Exact Pipeline Stages & Agents Implemented in Codebase", S["h2"]))
    story.append(Paragraph(
        "<b>DisasterRAGPipelineB</b> executes <b>4 sequential pipeline stages</b> containing <b>7 specialized deterministic/LLM evaluation agents</b>:",
        S["body"],
    ))
    story.append(data_table(
        ["Stage", "Agent / Module", "Role & Execution Flow"],
        [
            ["Stage 0", "1. Pre-RAG Intake Gate\n(pre_rag_gate.py)", "Runs 2-pass match_hazard_type, population_extractor, GPS check, and time-since-incident check. Pauses dispatch if incident_type, affected_population, or location is missing."],
            ["Stage 1", "2. Non-Emergency Filter\n(evaluate_is_disaster_related_noul)", "Binary Noul gate; routes non-disasters (e.g. routine inquiries) to fast-exit low-tier response without RAG or stock allocation."],
            ["Stage 1", "3. Scope & Hazard Router\n(evaluate_wide_area_noul + bidirectional)", "Classifies wide (>=0.5) vs ambiguous (0.2-0.5) vs localized (<0.2) and resolves canonical incident_type; triggers Census 2011 only when wide/ambiguous."],
            ["Stage 1", "4. 30-Resource JEV Scorer\n(evaluate_resource_probabilities + implied_needs)", "Scores all 30 taxonomy resources, applies implied needs + hard context gates (suppresses livestock/water/maternal unless cues exist) and calibrated cutoffs."],
            ["Stage 1", "5. Severity/Urgency Assessor\n(evaluate_severity_and_urgency)", "Computes unified S0-S3, U0-U3, P1-P4 with Invariants B1-B9 life-critical floors."],
            ["Stage 2", "6. SOP Provenance Retriever\n(ResourceProvenanceRetriever + relevance_gate)", "Queries Pinecone/ChromaDB in parallel per selected resource to attach exact PDF page citations."],
            ["Stage 3", "7. Stage-2 Plan Generator\n(generate_stage2_v3_plan)", "Synthesizes situation, citizen-safe person_message, and dispatcher_notes while scrubbing raw quantities/formulas."],
        ],
        [18, 54, 104],
        mono_cols={0, 1},
    ))
    story.append(Spacer(1, 5))

    story.append(Paragraph("2.2 Pre-RAG Gate Deep Dive (pre_rag_gate.py)", S["h2"]))
    story.append(b("<b>Typo-Tolerant Hazard Detection (match_hazard_type):</b> Pass 1 runs exact/stem regex (waterlog\\w*, flood\\w*, collaps\\w*, landslid\\w*, earthquak\\w*, fire, etc.). Pass 2 tokenizes words >= 5 chars and applies <b>difflib.get_close_matches(..., cutoff=0.80)</b> so typos like <i>waterloggin</i> or <i>colapse</i> resolve accurately without short-word false positives."))
    story.append(b("<b>Compositional Population Parser (population_extractor.py + jev_v3_triage.py):</b> Lowercases text before tokenization, parses compound English/Indian number words, ranges (upper bound), and households (x4), sums distinct human subgroups (children + women + elderly), avoids double-counting restatements, and rejects non-human distractors (cattle, feet, hours, sector IDs)."))
    story.append(b("<b>Clarification Loop:</b> When GPS is captured, Pre-RAG never asks for a street address. Missing fields trigger structured questions (population, time since incident, hazard-specific triage chips) and pause dispatch at <b>NEEDS_CLARIFICATION</b> until <b>POST /api/entries/:id/clarify</b> resumes it."))
    story.append(PageBreak())

    # --- PAGE 3 ---
    story.append(Paragraph("3. Type-Safe JEV v3 Deep Dive (Inputs, Internals & Outputs)", S["title"]))
    story.append(Paragraph("Judgment-Encoded Variables (typesafe-jev-v3-prompted) • jev_v3_triage.py & jev_input.py", S["subtitle"]))

    story.append(Paragraph("3.1 What JEV Is & How Type Safety Is Enforced", S["h2"]))
    story.append(Paragraph(
        "<b>JEV (Judgment-Encoded Variables)</b> decouples qualitative emergency judgment from raw resource math. Instead of letting an LLM "
        "hallucinate liter or kit counts, JEV evaluates 30 binary/probabilistic situational criteria (Noul prompts) and outputs strictly typed "
        "enums and bounded floats. Type safety is enforced across the boundary by Python type annotations (<b>Dict[str, Any]</b>, <b>Optional</b>), "
        "calibrated per-resource thresholds, Invariants B1–B9, and FastAPI Pydantic v2 models in <b>resource_engine/resource_services/schemas/jev_input.py</b> "
        "(<b>JevSeverity.numeric: 0..3</b>, <b>JevUrgency.numeric: 0..3</b>, <b>PriorityLevel</b>, <b>Location</b> lat/lng bounds, and <b>Locality.affected_population > 0</b>).",
        S["body"],
    ))

    story.append(Paragraph("3.2 JEV Input Schema (execute_jev_v3_triage & JevOrchestrationRequest)", S["h2"]))
    story.append(data_table(
        ["Input Field", "Type / Validation", "Source & Meaning"],
        [
            ["message / scenario", "str (non-empty)", "Combined citizen report + clarification text + elapsed time + triage indicators"],
            ["coordinates / location", "Optional[{lat, lng}] (-90..90, -180..180)", "Browser GPS coordinates or geocoded location"],
            ["affected_population", "int > 0 (Pydantic Field gt=0)", "Extracted by population_extractor or confirmed in Clarification card"],
            ["incident_type", "str (canonical hazard)", "Resolved by Pre-RAG Gate / bidirectional JEV Choice"],
            ["hazard_details", "list[str]", "Selected triage chips (e.g., 'People trapped under roof/slab', 'Water level rising')"],
        ],
        [40, 48, 88],
        mono_cols={0, 1},
    ))
    story.append(Spacer(1, 4))

    story.append(Paragraph("3.3 JEV Output Schema (triage_result & Stage 2 Plan)", S["h2"]))
    story.append(data_table(
        ["Output Field", "Type / Allowed Values", "Enforcement & Downstream Role"],
        [
            ["assessment.severity", "{level: S0..S3, numeric: 0..3, word, reason}", "Life-critical floor (Invariant B1): rescue/trapped forces >= S2"],
            ["assessment.urgency", "{level: U0..U3, numeric: 0..3, word, window}", "S&R + trapped forces U3 (Immediate); drives priority score"],
            ["assessment.priority", "{level: P1..P4, label, reason}", "Single unified assessment (Invariant B2); UI & text never disagree"],
            ["selected_resources[]", "[{resource, band, jev_probability, cutoff, why}]", "Necessary-only selection above calibrated cutoff; cash_assistance policy-blocked"],
            ["not_selected_resources[]", "[{resource, jev_probability, cutoff, reason}]", "Auditable exclusion trail (e.g., hard gate suppressed livestock/fodder)"],
            ["person_message / situation", "str (scrubbed of quantities/formulas)", "Safe citizen advisory; raw numbers & SOPs strictly withheld from citizens"],
        ],
        [42, 54, 80],
        mono_cols={0, 1},
    ))
    story.append(PageBreak())

    # --- PAGE 4 ---
    story.append(Paragraph("4. SOP RAG Retrieval, Pinecone Provenance & Redaction Boundary", S["title"]))
    story.append(Paragraph("15 Authoritative SOP PDFs, Parallel Vector Lookup & Least-Privilege Citizen Serialization", S["subtitle"]))

    story.append(Paragraph("4.1 Knowledge Base Ingestion & Parallel Provenance Retrieval", S["h2"]))
    story.append(b("<b>Corpus (15 SOP PDFs):</b> Domain manuals (<b>01_drinking_water_and_purification.pdf</b> through <b>15_comms_early_warning_command_and_sdrf_norms.pdf</b>) generated from NDMA 2016, Sphere, and SDRF norms and stored in <b>ml_service/knowledge_base/pdfs/</b>."))
    story.append(b("<b>Chunking & Indexing (ingest_pdfs.py):</b> Extracts text page-by-page with section headers, embeds with <b>all-MiniLM-L6-v2</b> (384-dim cosine), and upserts to Pinecone index <b>aashray-resource-manuals</b> (namespace <b>resource_manuals_v1</b>) plus local ChromaDB backup."))
    story.append(b("<b>Parallel Provenance Lookup (retriever.py):</b> <b>ResourceProvenanceRetriever.retrieve_resource_provenance()</b> uses a <b>ThreadPoolExecutor</b> (up to 6 workers) to query Pinecone/ChromaDB concurrently per selected resource, applying operational-section bonuses and returning <b>pdf_filename</b>, <b>page_number</b>, <b>section_title</b>, <b>official_citation</b>, <b>similarity_score</b>, and highlighted <b>excerpt</b>."))

    story.append(Paragraph("4.2 Strict Admin vs. Citizen Redaction Boundary (backend/routes/entries.js)", S["h2"]))
    story.append(Paragraph(
        "Every non-admin route (<b>POST /api/entries</b>, <b>GET /api/entries</b>, <b>POST /api/entries/:id/rag</b>, <b>POST /api/entries/:id/clarify</b>) "
        "passes outgoing records through <b>serializeEntryForUser(entry, req.user)</b>, while <b>Dashboard.jsx</b> unconditionally omits internal tactical panels:",
        S["body"],
    ))
    story.append(data_table(
        ["Audience", "API Fields Returned", "UI Components Rendered"],
        [
            ["Citizen (role != 'admin') & Citizen View (/)", "ONLY citizenDispatchSummary (missionId, priority, eta, affectedPopulation, confirmedResources), advisoryMessage, needsClarification, and intakeRecord.", "Emergency Response Advisory + Yellow Clarification Card (if pending) + 3-column Mission Dispatch Confirmation. ZERO JSON, ZERO JEV scores, ZERO .pdf citations."],
            ["Admin (/admin & :5175)", "Full unredacted entry via /api/entries/admin & Resource Engine /orchestrate/live-missions.", "Sticky Mission Header, Section 1 Resource Cards + Pinecone SOP PDF pills + Highlighted SOP Modal, Section 2 Warehouse Table, Section 3 Interactive Route Map."],
        ],
        [38, 66, 72],
    ))
    story.append(PageBreak())

    # --- PAGE 5 ---
    story.append(Paragraph("5. End-to-End Data Flow & Inter-Service Contract", S["title"]))
    story.append(Paragraph("Tracing a Single Emergency Report Across All 7 AASHRAY Services", S["subtitle"]))

    story.append(data_table(
        ["Step", "Hop (From -> To)", "Payload / Contract Sent", "Result / State Returned"],
        [
            ["1", "Citizen UI (:5174)\n-> Backend (:5000)", "POST /api/entries {text, location: {lat, lng}, conversationId}", "Backend runs ML /classify & /similarity, then calls ML /rag/plan."],
            ["2", "Backend (:5000)\n-> ML / RAG (:5001)", "POST /rag/plan {scenario, coordinates}", "Stage 0 Pre-RAG Gate checks hazard + population + GPS. If incomplete -> returns needs_clarification=true (pauses dispatch)."],
            ["3", "Citizen UI -> Backend\n-> ML / RAG (:5001)", "POST /api/entries/:id/clarify {affected_population, time_since_incident, hazard_details}", "Pre-RAG passes -> Stage 1 JEV v3 scores S1-S3, U1-U3, P1-P3 & necessary resources -> Stage 2 Pinecone provenance -> Stage 3 advisory."],
            ["4", "Backend (:5000)\n-> Resource Engine (:8000)", "POST /orchestrate/from-jev {incident_id, location, locality, jev_triage, patient_present, hazard_details}", "Runs 6 stages: Requirement (NDMA baselines, F_r=1.0 consumables) -> Multi-warehouse Allocation -> Fulfilment -> MIS-* Mission -> Responder Assignment."],
            ["5", "Resource Engine (:8000)\n-> Route Engine (:3000)", "POST /api/routes/optimize {source, destination, resourceType, priority, missionId, hazards?}", "Evaluates OSRM/geometric corridors vs hazards/evidence -> returns primaryRoute, backupRoutes, rejectedRoutes, ETA (150-min SLA check)."],
            ["6", "Backend (:5000)\n-> Citizen (:5174) & Admin (:5175)", "serializeEntryForUser(entry, req.user) + live_orchestrations.json", "Citizen sees ONLY Emergency Advisory + 3-col Mission Confirmation. Admin sees full 6-stage pipeline, SOP PDF modal, warehouse split & route map."],
        ],
        [10, 36, 64, 66],
        mono_cols={0},
    ))
    story.append(Spacer(1, 6))
    story.append(callout(
        "Architectural Guarantees",
        [
            "1. Zero LLM quantity hallucination: JEV selects resource IDs; ResourceRequirementService computes deterministic NDMA/MHA quantities.",
            "2. Zero silent route hazards: Route Engine explicitly populates rejectedRoutes[] and promotes safe bypasses.",
            "3. Zero citizen data leakage: API serialization + Citizen UI enforce strict least-privilege redaction at both backend and frontend.",
        ],
        bg=EMERALD_BG,
        border=EMERALD_BORDER,
    ))

    return build_pdf("AASHRAY_03_Agent_RAG_and_Typesafe_JEV.pdf", "AASHRAY Agentic RAG & Type-Safe JEV Architecture", story)


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    p1 = generate_pdf_1()
    p2 = generate_pdf_2()
    p3 = generate_pdf_3()
    print("Generated:", p1, p2, p3)
