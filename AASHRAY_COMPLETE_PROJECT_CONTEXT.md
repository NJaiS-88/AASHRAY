# AASHRAY — Complete Project Context, Architecture, Algorithms, Operations, and Product/UI Specification

> **Purpose of this document**
>
> This is the primary context document for an AI coding/research agent working on AASHRAY. It explains the intended product, known repository architecture, data flow, ML/RAG components, resource-allocation mathematics, routing, authentication, citizen/admin experiences, landing-page requirements, constraints, and verification expectations.
>
> **Critical instruction:** This document combines (a) facts stated in the supplied IEEE manuscript, (b) implementation details recorded during prior project work, and (c) design intentions. These are explicitly distinguished. Do not treat a proposed/future capability as implemented merely because it appears in the architecture. Before changing code, inspect the current repository and verify the actual implementation.

---

## 0. How to interpret this document

The agent must classify claims into three categories:

- **IMPLEMENTED / REPORTED IMPLEMENTED:** The project history or supplied manuscript reports that the capability exists. Still verify the current code before editing.
- **DESIGNED / TARGET ARCHITECTURE:** A planned capability or intended behavior. Do not claim it is operational without code and end-to-end evidence.
- **VERIFY IN REPOSITORY:** Exact implementation details, package versions, API paths, model IDs, database schemas, or configuration values that must be obtained from source code.

The supplied manuscript is titled **“AASHRAY: An AI-Based Framework for Disaster Response and Impact-Driven Resource Allocation.”** It describes the research rationale and original pipeline. The current local project has subsequently evolved into a multi-service application with a citizen-facing portal, administrator dashboard, Resource Engine, and Route Engine. Where the later implementation differs from the manuscript's earlier implementation scope, the later repository state should be treated as the operational source of truth.

Do not invent:
- model names or versions;
- model accuracy figures;
- API endpoints;
- database schemas;
- route costs or ETA values;
- resource inventory quantities;
- operational readiness, live integrations, or deployment claims;
- live data or real emergency response partnerships.

---

# 1. Product identity and mission

## 1.1 What AASHRAY is

AASHRAY is an AI-assisted disaster intelligence, resource coordination, and emergency response platform. Its central purpose is to shorten the gap between a citizen reporting an emergency and an administrator being able to coordinate an actionable response.

It is not merely:
- a chatbot;
- a disaster-news dashboard;
- a disaster image classifier;
- a map visualizer;
- a warehouse inventory application;
- a route planner in isolation.

It is an integrated system that connects incident intake, validation, hazard understanding, response recommendations, resource demand estimation, inventory allocation, mission creation, and route planning.

The product is designed around a **System of Systems (SoS)** perspective: public reporting, emergency intelligence, resource inventories, logistics, road networks, and human response coordination are separate subsystems that must exchange structured information.

## 1.2 Problem being addressed

Disaster response is often fragmented:
1. Citizens report an event through disconnected channels.
2. Reports may be incomplete, duplicated, inconsistent, vague, or irrelevant.
3. The event must be understood in its local context and its urgency assessed.
4. Required resources must be estimated.
5. Actual available stock, vehicles, personnel, and facilities must be checked.
6. Resources must be allocated across competing incidents.
7. A mission must be created and routed through a changing road network.
8. Administrators and citizens need appropriate status visibility.

AASHRAY aims to connect these stages in one coordinated workflow.

## 1.3 Initial hazard scope

The research manuscript focuses primarily on rain-related and monsoon-related incidents:
- urban and riverine flooding;
- waterlogging;
- landslides;
- fallen trees and branches;
- debris-related incidents;
- structural damage/collapse associated with rain;
- electrocution hazards involving damaged or submerged electrical infrastructure;
- blocked roads and access corridors.

The architecture is intended to generalize to other disasters, but do not imply that every disaster category is equally trained, tested, or supported today.

## 1.4 Core product principles

1. **Citizen-first intake:** Make reporting accessible under stressful conditions.
2. **Validation before expensive reasoning:** Filter irrelevant or inconsistent reports early.
3. **Grounded recommendations:** Use trusted disaster-management guidance rather than unconstrained LLM output.
4. **Demand is not inventory:** Calculate what is needed separately from what can actually be supplied.
5. **Impact-aware allocation:** Prioritize based on severity, urgency, exposure, and operational feasibility.
6. **Routing is safety-critical:** Do not invent routes, road conditions, route alternatives, or ETA values.
7. **Role-based disclosure:** Citizens see their own reports and public-facing response information; administrators see operational detail.
8. **Human operational authority:** The platform supports decisions; it must not falsely imply that an AI model independently dispatched real emergency services.
9. **Traceability:** Preserve why a recommendation, allocation, priority, or route was selected.
10. **Graceful degradation:** A failing optional ML or external service should not crash the entire citizen reporting experience.

---

# 2. Repository architecture

The known local repository path is:

`C:\Users\Harsh\Desktop\AASHRAY(RESOURCE+ENGINE)`

The repository has multiple independently developed services. The root `frontend/` is intended to be the **single unified web frontend**. `resource_engine/frontend/` is a legacy/separate operational UI whose functionality has been integrated or is being integrated into the root frontend. Do not create a third frontend.

## 2.1 Main components

| Component | Responsibility | Known technology | Important boundary |
|---|---|---|---|
| `frontend/` | Unified public, citizen, and admin web application | React + Vite | Single frontend/server |
| `backend/` | JEV / core application API, authentication, reports, orchestration | Node.js + Express + MongoDB | Primary application API |
| `ml_service/` | Disaster ML / RAG intelligence service | Python | ML inference and reasoning |
| `resource_engine/` | Resource demand, stock allocation, fulfilment, mission preparation | Python + FastAPI | Operational resource logic |
| `resource_engine/frontend/` | Earlier standalone RE dashboard | Separate frontend code | Do not create a second production UI |
| `route_engine/` | Route optimization service | Node.js + Express + Prisma | Routing and route data |
| `NEW HYPOTHESIS/` | Research material / experimental work | Mixed documents and data | Do not assume runtime dependency |

### Historical local ports (verify before use)

- Unified frontend: `5174` (port `5173` was previously occupied by an unrelated app).
- JEV backend: `5002`.
- ML/RAG service: `5001`.
- Resource Engine: `8000`.
- Route Engine: `3000`.
- MongoDB: `27017`.

These are historical defaults, not proof that services are running now. Inspect `.env`, package scripts, configuration, and process state before starting or terminating anything. Do not kill an unrelated process on port 5173.

## 2.2 Service responsibility boundaries

### Root frontend
- Public marketing landing page.
- Login/registration experience.
- Citizen portal.
- Administrator dashboard.
- Role-aware navigation and presentation.
- API communication with backend services.
- Maps, report timelines, resource summaries, mission views, and operational visualizations.

### Core backend / JEV
- User authentication and session/token handling.
- User and role management.
- Citizen report/entry creation and retrieval.
- Conversation/report history.
- Clarification state and report updates.
- Orchestration calls to ML/RAG and Resource Engine.
- Persisting reports and associated resource-engine output.
- Admin-only incident and operational endpoints.
- Enforcing authorization server-side.

### ML / Disaster RAG service
- Disaster relevance classification (where integrated).
- Text and report understanding.
- Retrieval-augmented response guidance.
- Hazard identification and resource recommendations.
- Knowledge retrieval from disaster-management reference material.
- Must expose structured outputs to downstream services where possible, not only free-form prose.

### Resource Engine (RE)
- Translate hazard/incident context into resource demand.
- Determine required quantity per resource.
- Check available inventory.
- Allocate stock according to constraints and priorities.
- Calculate demand fulfilment.
- Create/prepare missions from allocatable resources.
- Pass mission/resource requirements to responder assignment and routing stages.

### Route Engine
- Road graph and route computation.
- Warehouse/source/stop selection where applicable.
- Route alternatives.
- Hazard/road risk and vehicle constraints.
- Route geometry and ETA where supported by actual provider/graph data.
- Route rationale and rejected alternative explanations where genuinely calculated.

---

# 3. End-to-end system workflow

The intended operational chain is:

**Citizen report → Core backend/JEV → Validation and Disaster RAG → Structured hazard/recommendation output → Resource Engine demand calculation → Inventory allocation → Fulfilment → Mission creation → Responder assignment → Route Engine → Admin monitoring and citizen-safe status.**

A report must retain a stable identifier across service boundaries. Do not create disconnected duplicate incidents in each service.

## 3.1 Detailed flow

### Stage 1 — Citizen intake
The citizen submits a report containing some combination of:
- incident description;
- incident type, if known;
- text/context fields;
- optional image(s);
- optional voice/audio;
- GPS coordinates or manually selected location;
- affected population;
- follow-up clarification answers;
- timestamp and user identity.

A report may be incomplete. The system should ask only for missing information that materially affects assessment or response.

### Stage 2 — Location resolution
Location can originate from:
- browser/device GPS;
- an explicitly typed place name/address;
- a map selection;
- a resolved geocoding result.

**Precedence rule:** An explicit user-provided location must override browser GPS. If the user names a place such as a college, landmark, road, or locality, do not silently route to the device's current location.

Persist the resolved location and its provenance (GPS, typed, map-selected, geocoded) where the schema supports it.

### Stage 3 — Validation and relevance filtering
The original research design describes:
1. multimodal normalization;
2. semantic consistency checking;
3. disaster relevance classification;
4. weather/news corroboration;
5. duplicate detection / hotspot clustering.

Do not claim every one of these substeps is active in the current code. The manuscript specifically reports that automated image captioning was not yet wired into the tested image flow at the time of writing.

### Stage 4 — Hazard reasoning and RAG
The reasoning service interprets the report and identifies one or more hazards. It should return structured fields such as:
- normalized incident category;
- hazard indicators;
- severity/urgency assessment;
- affected population basis;
- recommended actions;
- recommended resource types;
- safety constraints;
- source/citation references where available;
- uncertainty or missing fields.

Avoid relying on a free-form LLM response as the sole machine-readable contract.

### Stage 5 — Clarification
Ask a follow-up only when a required field is missing or ambiguity materially changes the response.

Examples:
- If incident type, location, and affected population are known, do not ask redundant questions.
- If only affected population is missing, ask only for affected population.
- For a known structural collapse, ask collapse-specific questions (people trapped, access, immediate hazards) rather than generic disaster questions.
- A vague report may require broader incident-type clarification.
- Quick-select choices must not overwrite already-established facts with contradictory values.
- Preserve all prior answers when a later clarification is submitted.

### Stage 6 — Resource demand
The Resource Engine receives normalized incident context and a selected set of relevant resource types. It calculates required quantities using resource-specific baselines and adjustment factors.

### Stage 7 — Inventory allocation
Demand is compared with actual available inventory. Allocation must be constrained by stock, location, capacity, and other operational rules. Demand quantity and available allocation are separate values.

### Stage 8 — Fulfilment and mission creation
Calculate the percentage of demand fulfilled. Create mission records from the resources that can actually be allocated. Do not claim that an unfulfilled demand has been dispatched.

### Stage 9 — Responder assignment and routing
Assign available responder/vehicle capacity according to the actual implementation. Route Engine calculates routes using available graph/provider data and applicable constraints. Preserve selected route, alternatives, risk information, and rationale.

### Stage 10 — Feedback and status updates
Admin operational changes should persist and become visible in the citizen's own report timeline in a safe, summarized form. Do not expose internal warehouse or responder details to citizens.

---

# 4. Multimodal intake and validation research design

This section documents the supplied IEEE manuscript. It is not a guarantee that every described model is currently active in the local repository.

## 4.1 Modalities

- Text: directly submitted by a citizen.
- Voice: the manuscript describes Whisper transcription.
- Image: the manuscript describes BLIP-2 captioning as the proposed normalization method.
- Location: GPS/device or explicit location input.

The research design normalizes voice and image content into text to allow shared downstream processing.

### Important implementation caveat
The manuscript's results section says the image-capture flow stored and displayed images, but automated image captioning was not yet part of the tested validation pipeline. Therefore, do not tell users that all uploaded images are automatically understood unless current code proves it.

## 4.2 Cross-modal semantic consistency

The purpose is to determine whether multiple parts of one report describe the same underlying incident.

For text components \(x_1, x_2, \dots, x_n\), compare pairwise semantic similarity:

\[
s_{ij} = \operatorname{Similarity}(x_i,x_j)
\]

A report-level mean pairwise similarity can be represented as:

\[
\bar{s} = \frac{2}{n(n-1)} \sum_{i<j} s_{ij}
\]

For a two-component report, this reduces to the single pairwise score.

The manuscript reports an operating threshold of **0.40**:
- similarity at or above 0.40: components may be treated as related;
- below 0.40: flag the report for inconsistency/review.

The manuscript gives a sample report with score 0.418, classified as RELATED.

**Do not interpret 0.40 as a universal semantic-similarity standard.** It is the project's reported operating threshold and should be calibrated against the current embedding model, data, and error costs.

A low score should normally trigger a flag or clarification, not silently erase the report.

## 4.3 Disaster relevance classifier

The classifier is a low-latency gate for separating disaster-related reports from irrelevant or non-informative submissions before expensive reasoning.

The supplied manuscript reports:
- dataset: CrisisBench crisis-informativeness corpus;
- feature representation: TF-IDF;
- selected classifier: Linear Support Vector Machine (Linear SVM);
- binary output: disaster-related vs non-relevant;
- operating threshold: 0.14;
- held-out test set: 31,075 examples.

Reported performance:
- accuracy approximately 85.65% (some rounded discussion gives 85%);
- weighted F1 approximately 0.856;
- ROC-AUC 0.9249;
- disaster-class recall approximately 0.91;
- disaster-class precision approximately 0.85;
- non-relevant-class recall approximately 0.76.

Reported confusion matrix counts:
- true disaster examples: 18,616;
- correctly detected disaster: 17,014;
- missed disaster: 1,602;
- non-relevant examples: 12,459;
- false positives: 2,977.

The low threshold is intentional: the system prefers to send more borderline reports for review rather than silently miss genuine emergencies. False positives create review overhead; false negatives may suppress a genuine emergency report.

The manuscript says five candidate models were compared:
- Linear SVM;
- Logistic Regression;
- SGD classifier;
- Multinomial Naive Bayes;
- Random Forest.

Linear SVM was selected for highest test accuracy among the evaluated candidates, despite a larger train-test gap than some weaker models. Random Forest performed worst in the reported comparison.

**Implementation verification required:** inspect `ml_service/` for the actual vectorizer, estimator, serialized artifacts, inference threshold, preprocessing, label mapping, and fallback behavior. Do not retrain or replace the classifier without an explicit task.

## 4.4 Robustness and fallback
The manuscript describes a fallback to a simpler statistical similarity measure if the ML service is temporarily unreachable. Verify whether the current backend actually implements this fallback and whether it is safe. A fallback must not convert an ML-service outage into an unhandled report-creation failure.

---

# 5. Disaster RAG and knowledge grounding

## 5.1 Purpose

The Disaster RAG stage answers a different question from the binary classifier.

- Classifier: “Is this report plausibly disaster-related?”
- RAG reasoning: “What hazard(s) does this report describe, what actions are appropriate, and which resources may be required?”

The RAG service should ground recommendations in trusted disaster-response sources rather than relying solely on an LLM's parametric knowledge.

## 5.2 Sources described by the manuscript

Static/reference material:
- NDMA disaster-management guidelines and SOPs;
- Sphere Handbook humanitarian minimum standards;
- WHO Emergency Response Framework;
- domain-specific response rules.

Dynamic or external sources described:
- Open-Meteo weather API;
- Google News RSS feed;
- live resource inventory;
- GDACS global disaster alerts;
- Census of India demographic data.

The manuscript describes Open-Meteo and Google News RSS as corroborating/context sources. GDACS and Census of India are described as supplementary sources intended to support hotspot prioritization; the manuscript says they did not yet inform an automated scoring step at that time.

Twilio is described as a voice-reporting channel for connectivity-constrained users.

**Verify actual integrations and API use in the repository.** A source appearing in the manuscript does not prove its connector is active today.

## 5.3 LLM

The manuscript names **Llama 3**, described as running on a serverless GPU platform, for retrieval-grounded reasoning.

Current project context includes a separate Python Disaster RAG service (`ml_service/`) and a local multi-service architecture. The exact current LLM model, provider, quantization, embedding model, reranker, vector database, and prompt chain must be read from code/configuration. Do not assume the manuscript's historical Llama 3 deployment is still the current runtime.

## 5.4 Expected structured reasoning output

A robust service contract should ideally include:
- `incident_id` / correlation identifier;
- normalized hazard category/categories;
- incident summary;
- severity and urgency values with rationale;
- affected population and basis;
- immediate safety instructions;
- actions to avoid;
- recommended resource IDs;
- resource recommendation rationale;
- missing/uncertain fields;
- evidence/source references;
- confidence/uncertainty metadata;
- model/service version.

Never fabricate NDMA/WHO/Sphere citations. If the RAG system cannot retrieve evidence, it should disclose that and use conservative general guidance.

---

# 6. Resource Engine — domain model and mathematics

The Resource Engine is a core operational differentiator. It must not be reduced to a static list of resources or an LLM-generated quantity.

## 6.1 Core distinction: demand vs supply vs allocation

For each resource:
- **Demand:** calculated quantity required by the incident.
- **Inventory:** actual stock/capacity available at eligible locations.
- **Allocation:** quantity assigned to this incident.
- **Unfulfilled demand:** demand not covered by allocation.
- **Fulfilment:** proportion of demand covered.

Do not use these terms interchangeably.

## 6.2 Demand formula

The recorded Resource Engine formula is:

\[
Q_r = \left\lceil B_r \times N_r \times F_r \right\rceil
\]

Where:
- \(Q_r\): required quantity of resource \(r\);
- \(B_r\): baseline quantity per unit of demand basis for resource \(r\);
- \(N_r\): applicable demand basis for resource \(r\);
- \(F_r\): adjustment factor for severity and urgency;
- \(\lceil \cdot \rceil\): ceiling operation, ensuring whole deployable units where appropriate.

The baseline \(B_r\) is resource-specific. It must not be assumed to be the same across all resource types.

## 6.3 Demand basis

\(N_r\) is not universally “population.” The basis depends on the resource definition. Recorded basis categories include:
- affected persons / population;
- households;
- sites;
- teams;
- vehicles or operational units;
- incident-level basis.

**Critical rule:** for a localized incident, use the reported/confirmed affected population, not the entire locality or city census population. Demographic census data must not inflate the demand basis for a small incident.

If the affected population is unknown, ask for it when it materially affects demand or use an explicitly documented conservative fallback. Never silently multiply it by an arbitrary factor.

## 6.4 Severity and urgency adjustment

The recorded adjustment formula is:

\[
F_r = \operatorname{clip}\left(
1 + w_{s,r}S_n + w_{u,r}U_n,\;
F_{\min,r},\;
F_{\max,r}
\right)
\]

Where:
- \(w_{s,r}\): resource-specific severity weight;
- \(S_n\): normalized severity input;
- \(w_{u,r}\): resource-specific urgency weight;
- \(U_n\): normalized urgency input;
- \(F_{\min,r}\): lower bound for the resource multiplier;
- \(F_{\max,r}\): upper bound for the resource multiplier;
- `clip(x,a,b)` clamps \(x\) to the interval \([a,b]\).

Interpretation:
1. Start at multiplier 1.
2. Increase/decrease according to severity and urgency weights.
3. Clamp to resource-specific lower and upper bounds.
4. Multiply the baseline and demand basis.
5. Round upward.

Priority and demand quantity are separate:
- severity/urgency adjustment may affect the required quantity through \(F_r\);
- mission priority determines allocation order/urgency among competing incidents;
- priority must not be used as a hidden multiplier that changes demand unless a separate documented rule explicitly says so.

## 6.5 Illustrative calculation

The following is a mathematical example only, not an approved AASHRAY baseline:

Assume:
- baseline \(B_r = 2\) units/person;
- affected population \(N_r = 5\);
- computed multiplier \(F_r = 1.2\).

Then:

\[
Q_r = \lceil 2 \times 5 \times 1.2 \rceil
= \lceil 12 \rceil
= 12
\]

If actual available inventory is 8 units:
- demand = 12;
- allocated = at most 8;
- unfulfilled = 4;
- fulfilment = \(8/12 \times 100 = 66.67\%\).

Do not present illustrative baselines or weights as validated humanitarian standards.

## 6.6 Baselines and multipliers

Some baselines and severity/urgency multipliers in the current project have previously been identified as illustrative or unapproved. Cash assistance is production-blocked.

Therefore:
- inspect the resource catalog and configuration;
- preserve provenance/approval metadata if present;
- do not claim all values are NDMA/WHO/Sphere-certified;
- do not silently alter coefficients;
- do not enable cash assistance in production without explicit approval and a safe financial workflow.

## 6.7 Resource catalog

The known 30 resource IDs are:

1. `drinking_water`
2. `water_purification`
3. `sanitation_hygiene_kits`
4. `food_dry_rations`
5. `community_kitchen_cooked_food`
6. `infant_child_nutrition`
7. `fuel_cooking`
8. `livestock_fodder_veterinary`
9. `emergency_shelter_relief_camp`
10. `shelter_kits_tarpaulin`
11. `clothing_blankets_warmth`
12. `cash_assistance`
13. `search_and_rescue`
14. `boat_water_rescue`
15. `evacuation_transport`
16. `missing_persons_reunification`
17. `emergency_medical_care`
18. `first_aid_trauma`
19. `maternal_newborn_care`
20. `elderly_disability_assistance`
21. `psychosocial_support`
22. `medicines_medical_supplies`
23. `chronic_care_medication`
24. `disease_vector_control`
25. `heavy_machinery_debris_clearance`
26. `tools_equipment`
27. `power_lighting`
28. `communication_early_warning`
29. `women_child_protection`
30. `dead_body_management`

These IDs are a known domain catalog. Verify the live resource catalog, labels, units, baselines, multipliers, categories, and eligibility rules in the repository.

## 6.8 Allocation and fulfilment

For resource \(r\), a simple upper bound is:

\[
A_r \leq \min(Q_r, I_r)
\]

Where:
- \(A_r\): allocated quantity;
- \(Q_r\): demand;
- \(I_r\): eligible available inventory.

The actual allocation may be more complex due to warehouse location, reservations, vehicle capacity, resource compatibility, mission constraints, or competing incidents. Inspect the allocation algorithm before assuming a simple min operation is the complete rule.

Unfulfilled quantity:

\[
U_r = \max(0,Q_r-A_r)
\]

Fulfilment percentage:

\[
\operatorname{Fulfilment}_r =
\begin{cases}
100 \times A_r/Q_r & Q_r > 0\\
\text{N/A} & Q_r = 0
\end{cases}
\]

At mission/incident level, define whether fulfilment is weighted by quantity, resource criticality, or another documented policy. Do not average percentages blindly if units differ substantially.

## 6.9 Priority

Mission priority should influence allocation order when multiple incidents compete for scarce resources. The project intent is to reflect:
- severity;
- urgency;
- affected population/exposure;
- vulnerability where data is available;
- operational feasibility;
- time sensitivity.

Do not invent a numeric priority formula. Inspect the current implementation. If no transparent formula exists, document the current rule and identify the gap rather than fabricating one.

## 6.10 Resource Engine pipeline stages

The known Resource Engine sequence is:

`REQUIREMENT → ALLOCATION → DEMAND_FULFILMENT → MISSION_CREATION → AGENT_ASSIGNMENT → ROUTE_ENGINE`

Expected responsibility of each:
1. **REQUIREMENT:** normalize incident context and calculate resource demand.
2. **ALLOCATION:** allocate from inventory subject to stock and constraints.
3. **DEMAND_FULFILMENT:** compute allocated/unfulfilled quantities and percentages.
4. **MISSION_CREATION:** create a mission from allocatable resources.
5. **AGENT_ASSIGNMENT:** assign available responder/vehicle/operational agents according to actual implementation.
6. **ROUTE_ENGINE:** request route planning for the mission.

Do not show all 30 resources as if they were allocated. Admin and citizen displays should show only resources relevant to the incident and the actual allocated/demanded status.

## 6.11 Incident-specific relevance

Resource recommendations must be hazard- and context-specific.

Examples:
- A slab collapse with three reported trapped people should not automatically demand every one of the 30 resource categories.
- A waterlogging report may require pumping, safety, evacuation, medical or access resources depending on evidence.
- A fallen tree blocking a road may require clearance equipment and traffic/access management, not infant nutrition or dead-body management by default.

Resource selection should be driven by structured hazard reasoning and explicit rules. A broad catalog is not a reason to allocate everything.

---

# 7. Route Engine and logistics

## 7.1 Purpose

Route planning is a separate optimization problem from resource demand/allocation. It should find feasible, safe routes for the mission based on the actual road graph and available data.

The manuscript describes:
- road-condition-aware graph;
- edge cost based on hazard risk and vehicle-specific constraints;
- A* or Dijkstra path planning;
- primary and backup routes;
- automatic regeneration if a route is blocked/unsafe.

These are design targets. Verify which are actually implemented.

## 7.2 Graph formulation

A road network can be represented as:

\[
G=(V,E)
\]

Where:
- \(V\): road intersections, depots, warehouses, incident sites, and other route nodes;
- \(E\): traversable road segments.

Each edge \(e\) should have a cost:

\[
c(e) = f(\text{distance},\text{travel time},\text{hazard risk},
\text{road condition},\text{vehicle constraints})
\]

Do not invent the exact weighted formula. Inspect Route Engine code/configuration.

A route \(P\) has aggregate cost:

\[
C(P)=\sum_{e\in P}c(e)
\]

Dijkstra is appropriate for non-negative edge weights. A* uses a heuristic to guide search and can be more efficient when the heuristic is admissible/consistent for the cost model.

## 7.3 Operational route requirements

- Respect explicit incident location, not device GPS when overridden by the citizen.
- Use actual road geometry from the routing provider/graph.
- Display warehouses as checkpoints only when they are actually part of the mission route.
- Clearly distinguish selected route from alternatives.
- Selected route may be green; rejected/unsafe alternatives may be red only when genuinely evaluated and rejected.
- Every rejected route must have a real reason (blocked segment, hazard risk, vehicle restriction, excessive cost, inaccessible road, etc.).
- Never synthesize fake alternative routes just to make the map look informative.
- Never invent ETA or route distance.
- Recompute when relevant road/mission conditions change if dynamic rerouting is supported.
- Keep mission, route, and incident IDs correlated.
- Avoid stale route state between test scenarios.

## 7.4 ETA and emergency thresholds

An ETA can be operationally unacceptable even if the route is mathematically shortest. If the project uses an emergency threshold (historically discussed as 90 minutes), verify the actual configuration.

A response exceeding the threshold should not merely display a warning if the operational design requires escalation. Consider:
- split immediate rescue from secondary support;
- choose a nearer eligible warehouse;
- use a different vehicle or responder;
- request cross-warehouse support;
- escalate to administrator/human decision;
- communicate realistic constraints.

Do not claim an alternative is feasible unless capacity and route data support it.

---

# 8. Backend, data persistence, and APIs

## 8.1 Core backend

Known implementation:
- Node.js / Express;
- MongoDB;
- JEV/core API;
- report/entry persistence;
- authentication and role checks;
- integration with Resource Engine;
- `resourceEngineReport` field was added to entry/report persistence in prior work.

Files previously involved in JEV-to-RE integration:
- `backend/routes/entries.js`
- `backend/models/entry.model.js`

These files contain important existing modifications. Do not overwrite or replace them wholesale. Inspect current code and preserve uncommitted work.

## 8.2 Resource Engine integration

The core backend has a `callResourceEngine()` integration in the entries workflow. Prior project history says it is called in create/refresh/clarification paths and persists a Resource Engine report with the incident.

A historical concern was a suspicious mapping resembling:

`locality.population = affected_population * 10`

with density set to 1000.

Do not assume that mapping is still present or correct. Search the current code. For localized incidents, the demand basis must use the confirmed affected population and must not be inflated by arbitrary multipliers or locality census data.

## 8.3 API contract discipline

Before modifying APIs:
1. Inspect the frontend's actual API client and request payloads.
2. Inspect backend route definitions and middleware.
3. Inspect schemas/models.
4. Inspect service-to-service request/response contracts.
5. Check error and timeout handling.
6. Preserve existing endpoint contracts unless a migration is deliberately planned.
7. Update both caller and callee if a contract must change.
8. Add integration tests.

Do not guess endpoint names based on component names.

## 8.4 Persistence and consistency

- Reports should persist across page reloads and login sessions.
- Citizen history should show the signed-in citizen's own reports only.
- Admin can see all operational reports according to role.
- Resource Engine output should correlate with the originating report.
- Mission and route state must not leak between test scenarios.
- Admin updates should persist, not merely mutate local frontend state.
- Citizen-facing status must be derived from persisted operational state, not hardcoded sample values.
- Clear-history controls must have well-defined semantics and must not silently delete records that administrators need for audit.

---

# 9. Authentication, authorization, and roles

## 9.1 Roles

Known role model:
- `user` / citizen;
- `admin` / administrator.

Public registration must not allow users to self-assign the admin role. The backend should ignore or reject a client-supplied privileged role during signup and create a normal user account.

Admin accounts should be created/managed through a controlled seed/admin process, not public registration.

## 9.2 Login flow

The intended flow:
- public marketing landing page has a generic **Login** action;
- Login opens the existing unified role-selection/authentication interface;
- user chooses Citizen or Administrator there;
- the role-specific login route validates the authenticated user's actual server-issued role.

A marketing landing CTA must never directly navigate to `/admin`.

## 9.3 Route protection

Known routes include:
- `/` — public landing page (marketing page is the intended design);
- `/login` — unified login/role-selection experience;
- `/login/admin` — administrator login path, if retained;
- `/citizen` — protected citizen portal;
- `/admin` — protected administrator dashboard;
- `/admin/resources` — admin resource operations, if present;
- `/admin/routes` — admin routing operations, if present;
- `/unauthorized` — access-denied handling, if present.

Verify actual route definitions before editing.

Unauthenticated users must be redirected to the appropriate login path. Authenticated citizens must not access admin pages or APIs by changing URLs manually.

## 9.4 Backend authorization is mandatory

Frontend route hiding is not security. Every privileged API must enforce authorization server-side.

Known previous change:
- `/api/entries/admin` was guarded by `protect` and `requireAdmin`.

Audit every admin endpoint, including resource and route operations.

## 9.5 Sensitive operational data

Citizen must not see:
- internal warehouse source names or stock breakdowns;
- responder identities or private contact information;
- internal agent assignment details;
- internal allocation calculations/decision traces;
- private admin notes;
- internal risk scoring implementation details.

Citizen may see:
- their own report;
- public-facing safety advice;
- incident status;
- mission/reference number where appropriate;
- estimated arrival time only if grounded and suitable for public disclosure;
- public-facing resource names and quantities when approved for display;
- safe, high-level progress updates.

Admin may see the full operational detail required to coordinate response.

---

# 10. Frontend product experience

## 10.1 One website, separate role experiences

The product has one root frontend server and separate modules:
- public marketing landing page;
- login/registration;
- citizen reporting and history;
- administrator operational dashboard.

Do not merge the citizen and admin experiences into one giant dashboard. They have different users, tasks, information permissions, and interaction patterns.

Do not change backend functionality or API behavior during a purely visual redesign.

## 10.2 Citizen portal

Core functionality recorded in project history:
- login/register;
- new report/chat;
- report/conversation history;
- clear conversations/history option with clear semantics;
- GPS/location handling;
- explicit location resolution;
- incident reporting;
- conditional clarification questions;
- affected population input;
- emergency response advisory;
- mission reference;
- ETA where available;
- resource list;
- mission status updates.

### Citizen UI rules
- Clear and accessible under stress.
- Prioritize the reporting action.
- Do not overwhelm with internal operational details.
- Show only resources relevant to the current incident.
- Show only allocated/confirmed quantities where presenting deployment claims.
- No decorative resource images or emojis in the compact citizen resource list; use plain labels and quantities.
- Historically requested display limit: top 8 relevant resources, but confirm current design and sorting logic.
- Use plain language for emergency advice: what to do, what to avoid, when to move away, and when to seek immediate human assistance.
- Avoid generic “responders notified” messages if no real mission has been created.
- Preserve report history until the user explicitly starts a new conversation/report or clears it according to the UI's defined behavior.

## 10.3 Admin dashboard

Core functionality recorded in project history:
- incident feed;
- five default test scenarios;
- live citizen reports;
- resource allocation;
- fulfilment percentages;
- warehouse breakdown;
- mission list/details;
- responder assignment;
- route optimization;
- interactive map;
- route alternatives and rejection rationales;
- CSV upload/download;
- reset scenarios/fleet.

### Admin UI rules
- Dense operational information should be scannable.
- Use compact two-column/tabular resource layouts when many resources are shown.
- Show only incident-relevant resources in an incident detail, not all 30 catalog entries by default.
- Show demand, allocation, shortage, and fulfilment separately.
- Make mission status and route status explicit.
- Distinguish test/default scenarios from live citizen incidents.
- Do not show stale scenario state after reset.
- Provide meaningful empty/loading/error states.
- Avoid blank white screens when opening a live or default incident.
- Maps must use real route geometry and actual route metadata.

## 10.4 Five default scenarios and test reset behavior

The admin dashboard historically includes five default test scenarios. The desired local-testing behavior is:
- preserve the five default scenarios;
- allow new live test incidents to appear;
- when closing/resetting the local testing application, dynamic test incidents should be reset according to the approved test-data mechanism;
- do not delete persistent production data or user reports without explicit authorization;
- reset fleet/scenario state only through deliberate admin/test controls;
- ensure subsequent test runs start with predictable data and no stale route/mission references.

Do not implement automatic deletion on app close without confirming whether the environment is development-only and which records are safe to clear.

---

# 11. Public marketing landing page — purpose and content specification

The landing page is not the citizen reporting screen and not the admin dashboard. It is the public-facing product introduction.

Its job is to communicate:
1. What AASHRAY is.
2. Why fragmented emergency response is a problem.
3. How the platform connects reporting to coordinated action.
4. What the major subsystems do.
5. Why the platform is technically credible.
6. How a citizen or administrator enters the product.

## 11.1 Brand positioning

Position AASHRAY as a **civic emergency infrastructure / public-safety technology / enterprise operations platform**.

It should feel like a serious infrastructure product used by civic bodies, emergency coordination teams, and communities—not a generic AI startup landing page and not a local college-project template.

Possible positioning statement:

**AASHRAY — Intelligence that connects emergency reports to coordinated response.**

Possible hero headline:

**When every second matters, response must work as one system.**

Supporting copy should explain that AASHRAY connects citizen reporting, disaster intelligence, resource coordination, and response routing in one operational workflow.

Do not claim government adoption, production deployment, real-time national coverage, or verified life-saving impact unless there is evidence.

## 11.2 Visual direction: Civic Infrastructure

Preferred theme:
- light, clean, premium, editorial;
- civic infrastructure and enterprise operations;
- high information clarity;
- refined typography;
- restrained motion;
- credible map/geospatial visuals;
- sophisticated but not flashy.

Avoid:
- generic purple/blue AI gradients everywhere;
- excessive glassmorphism;
- neon glows;
- random floating AI orbs;
- generic robot imagery;
- overuse of rounded cards;
- huge dashboard screenshots with fake data;
- meaningless counters such as “99.9% accuracy” unless supported by validated evidence;
- animations that obscure content or hurt performance.

Suggested palette (design direction, not mandatory exact tokens):
- warm off-white / porcelain backgrounds;
- deep navy or ink for primary text;
- muted slate for secondary text;
- restrained indigo/blue for primary interaction;
- teal/green for safe/active operational states;
- amber for caution;
- red only for genuine danger/critical state;
- thin neutral borders and subtle shadows.

The site should look like a mature civic technology vendor or infrastructure operations platform.

## 11.3 Landing page structure

### Section 1 — Hero
Display:
- AASHRAY wordmark/name;
- short navigation;
- generic Login button (no role choice on the marketing page);
- strong headline;
- concise explanation;
- primary CTA such as “Access Platform” or “Login”;
- secondary CTA such as “Explore the System” that scrolls to the workflow;
- a custom geospatial/incident-response visual.

Hero visual could show:
- simplified city/road network;
- incident markers;
- response hubs/warehouses;
- connected response paths;
- an incident-to-resource-to-mission progression.

The visual must be illustrative unless connected to live data. Label it “Illustrative operational view” or similar when appropriate.

**Login button behavior:** It must navigate to the existing unified login/role-selection interface, not directly to `/admin` or `/citizen`.

### Section 2 — The operational challenge
Explain fragmentation between:
- citizen reports;
- incident understanding;
- resource demand;
- inventory;
- mission coordination;
- road access.

Use a clear editorial layout or a visual of disconnected systems becoming connected. Avoid dramatic unsupported statistics.

### Section 3 — How AASHRAY works
Show a linear system workflow:

1. Citizen report
2. Validation and hazard intelligence
3. Grounded response recommendations
4. Resource demand and inventory allocation
5. Mission creation and assignment
6. Route planning and operational monitoring

Use precise labels. The workflow should not imply unimplemented stages are fully operational without qualification.

### Section 4 — Core platform systems
Introduce the major systems:
- **JEV / Incident Intelligence:** report intake, validation, orchestration, and structured incident state.
- **Disaster RAG:** retrieval-grounded hazard understanding and emergency guidance.
- **Resource Engine:** demand estimation, inventory allocation, and fulfilment.
- **Route Engine:** route feasibility, risk-aware planning, and alternatives.

The exact label “JEV” may be explained in product language rather than exposing internal implementation jargon to general visitors.

### Section 5 — Operational intelligence preview
Show a polished, illustrative product view:
- incident list/map;
- selected incident details;
- demand vs allocated resources;
- fulfilment percentage;
- mission status;
- route visualization.

Clearly mark mock/demo data as illustrative. Do not fabricate a real incident feed, live responder tracking, or real-time operational statistics.

### Section 6 — Citizen and administrator value
Two audience pathways:
- Citizens: submit reports, receive actionable guidance, and follow their own response status.
- Administrators: review incidents, coordinate resources, manage missions, and assess route options.

This is explanatory only. Do not expose a role selector in the marketing hero if the desired interaction is a generic Login button.

### Section 7 — Trust, methodology, and responsible AI
Explain:
- multimodal reporting and validation;
- low-latency disaster relevance classification;
- retrieval-grounded reasoning;
- resource demand vs actual inventory;
- human oversight and transparent operational state.

If research metrics are displayed, use the exact manuscript-reported metric and label it as evaluation on the specified held-out dataset, not a guarantee of live performance.

### Section 8 — Closing brand reveal
End with a strong AASHRAY brand section:
- AASHRAY name/wordmark;
- concise mission statement;
- “Intelligence. Allocation. Response.” or similar;
- generic Login CTA;
- restrained motion/visual motif.

The brand should be prominent at the end, not disappear after the hero.

## 11.4 Navigation and interaction requirements

- Marketing landing page is public.
- Generic Login button opens the existing unified role-selection/login experience.
- No admin-specific CTA on the public landing page.
- Do not create a new login form inside the landing-page template.
- Do not change authentication or role APIs for a landing-page redesign.
- Keep `/citizen` and `/admin` behavior intact.
- The landing page must be responsive and keyboard accessible.
- Respect `prefers-reduced-motion`.
- Lazy-load noncritical imagery and heavy animation.
- Keep a static/fallback hero if WebGL/canvas effects fail.
- Ensure the page works on ordinary laptops and mobile devices.

---

# 12. Design consistency across landing, citizen, and admin

A new landing-page theme should establish a coherent visual system, but the citizen and admin applications must not be rebuilt or have their functionality changed.

The intended strategy is:
1. Define shared design tokens (colors, typography, spacing, radii, shadows, borders, focus states).
2. Apply the tokens to the marketing landing page.
3. Adapt the same visual identity to the citizen portal and admin dashboard.
4. Preserve each surface's information architecture and workflows.
5. Keep the admin interface more information-dense than the marketing site.
6. Keep the citizen interface more accessible and task-focused than the marketing site.

The landing page may be editorial and spacious. The admin dashboard should remain operational and compact. Theme consistency does not mean identical layouts.

Any redesign must preserve:
- routes;
- API contracts;
- authentication;
- role checks;
- report lifecycle;
- mission creation;
- resource calculations;
- route behavior;
- maps and operational actions.

---

# 13. Accuracy, trust, and public communication

AASHRAY operates in a high-stakes domain. The UI must distinguish:
- reported information;
- model inference;
- externally corroborated information;
- administrator-confirmed information;
- allocated resources;
- dispatched resources;
- estimated arrival;
- completed response.

Do not collapse these into one generic “verified” or “responders dispatched” label.

Examples:
- “Report received” is not the same as “incident verified.”
- “Recommended resources” is not the same as “resources allocated.”
- “Allocated” is not the same as “dispatched.”
- “Mission created” is not the same as “responder arrived.”
- “Estimated arrival” is not a guaranteed arrival time.

Use timestamps and source provenance where practical.

Citizen-facing advice must be conservative, clear, and hazard-specific. Do not instruct citizens to enter floodwater, approach live electrical equipment, enter unstable buildings, or perform dangerous rescue actions.

---

# 14. Known project history and implementation constraints

These details are from prior project work and must be rechecked against current code.

## 14.1 Unified frontend
- Root `frontend/` is the target single frontend.
- Previous unified frontend development used port 5174.
- The separate `resource_engine/frontend/` should not become another production frontend.
- Admin and citizen should remain separate modules/routes.

## 14.2 JEV-to-Resource Engine integration
- `backend/routes/entries.js` and `backend/models/entry.model.js` were previously modified to call Resource Engine and persist `resourceEngineReport`.
- Preserve those changes.
- `callResourceEngine()` was reported in create/refresh/clarification flows.
- Audit the actual call conditions and avoid duplicate mission creation on every refresh.
- Idempotency and report correlation are important.

## 14.3 Admin seed/auth
A prior implementation report described:
- `backend/scripts/seedAdmin.js`;
- npm script `seed:admin`;
- admin seed environment variables `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`;
- public signup forced to role `user`;
- admin login path `/login/admin`;
- admin API protection through `protect` and `requireAdmin`.

The report also described a default seed password. Treat any default or previously exposed password as unsafe; use environment-provided credentials and rotate them. Do not reproduce real credentials in source code, documentation, or generated files.

## 14.4 Testing and service state
Historical reports mentioned frontend build tests, service ports, and multiple test suites. Those results may be stale. Always rerun relevant tests and verify current services.

MongoDB was previously absent on one machine and later reported active. Verify current state.

The ML service may take substantial time to initialize because model constructors may download/load embedding models. Do not repeatedly start it or wait indefinitely without inspecting logs and process state.

## 14.5 Test scenarios
- Five default test scenarios have been used in admin testing.
- Live citizen reports should appear in admin incident views.
- Resetting test data must not delete real reports.
- Route and mission state must not be reused across separate test incidents.
- Blank screens on incident selection have been a known regression.
- Explicit typed location must override browser GPS.
- Mission details must preserve affected population and hazard indicators from clarification.

---

# 15. Security and data handling

- Never commit `.env` files containing active credentials.
- `.env.example` must contain placeholders only.
- Do not place private API keys in frontend `VITE_` variables.
- Do not expose internal warehouse/responder data to citizens.
- Do not log passwords, tokens, API keys, or private report contents unnecessarily.
- Apply backend role authorization to every privileged endpoint.
- Validate user-provided files and payloads.
- Do not trust client-provided role, priority, allocation, or mission status.
- Do not trust client-provided location without validation/provenance.
- Avoid storing unnecessary personal data.
- Preserve audit trails for consequential admin operations.
- Never rewrite Git history, delete databases, reset repositories, or discard uncommitted changes without explicit authorization.

---

# 16. Testing strategy and acceptance criteria

AASHRAY must be tested across service boundaries, not just by checking whether each server starts.

## 16.1 Citizen intake
- Register a normal citizen.
- Login and verify role.
- Submit a text report.
- Submit report with explicit location.
- Verify explicit location overrides GPS.
- Submit report with missing affected population.
- Confirm only the missing field is requested.
- Confirm known incident type is not overwritten by contradictory clarification.
- Confirm report history persists after reload.
- Confirm citizen cannot access another citizen's report.

## 16.2 ML and RAG
- Test relevant disaster report.
- Test irrelevant/non-disaster report.
- Test spelling errors.
- Test low-confidence/borderline report.
- Test ML service unavailable fallback.
- Test RAG retrieval with known source material.
- Verify no fabricated citations.
- Verify structured output is schema-valid.
- Verify image/voice capabilities only when actually integrated.

## 16.3 Resource Engine
- Test multiple incident categories.
- Test a localized incident with small affected population.
- Verify demand uses affected population rather than locality census.
- Verify only relevant resources are selected.
- Verify formula and rounding.
- Verify severity/urgency clipping.
- Verify priority affects ordering according to policy.
- Test insufficient inventory.
- Verify allocated quantities never exceed eligible stock.
- Verify fulfilment percentages.
- Verify zero-demand handling.
- Verify cash assistance remains blocked unless explicitly approved.
- Verify repeated refresh does not duplicate missions or allocations.

## 16.4 Routing
- Test different incidents at different locations.
- Verify route geometry differs when origin/destination/constraints differ.
- Verify explicit location is honored.
- Verify selected route and alternatives are based on actual route results.
- Verify rejected routes have real rejection rationales.
- Verify no synthetic route geometry.
- Verify ETA is grounded in provider/engine output.
- Test blocked-road or unsafe-route behavior where supported.
- Verify stale route state is not reused.

## 16.5 Admin and security
- Citizen cannot open admin pages.
- Citizen cannot call admin APIs.
- Admin can view operational incidents.
- Admin can inspect allocation and mission details.
- Admin updates persist.
- Citizen sees only safe status summaries.
- Public registration cannot create admin users.
- Seed script does not embed default production credentials.

## 16.6 Frontend visual acceptance
- No blank screens.
- No broken navigation.
- No accidental direct landing-page-to-admin navigation.
- Login opens unified role-selection flow.
- Responsive at desktop/tablet/mobile.
- Keyboard accessible.
- Reduced motion supported.
- Loading/error/empty states present.
- Existing citizen/admin workflows remain functional after theme changes.
- No fabricated live data or unsupported claims.

---

# 17. Engineering rules for AI agents working on AASHRAY

1. **Inspect before editing.** Read the relevant source files, schemas, tests, and callers before changing behavior.
2. **Do not replace whole files unnecessarily.** Make targeted modifications.
3. **Preserve existing work.** Never reset, clean, stash, rebase, switch branches, or discard changes unless explicitly authorized.
4. **Do not change functionality during a theme-only task.**
5. **Do not add a second frontend framework/server.** Root app is React/Vite.
6. **Do not create a third frontend.**
7. **Do not invent APIs, model names, data, metrics, or routes.**
8. **Do not fabricate rejected routes or route risk rationales.**
9. **Do not treat every resource catalog item as required for every incident.**
10. **Do not use locality census as affected population for a localized incident.**
11. **Do not confuse required demand with actual allocation.**
12. **Do not expose operational internals to citizens.**
13. **Enforce roles on the backend.**
14. **Keep service contracts backward-compatible unless a coordinated migration is approved.**
15. **Test the actual integrated workflow.** Unit tests alone do not prove cross-service correctness.
16. **Report uncertainty.** If a fact is not confirmed in code, label it “unverified” and locate the relevant implementation.
17. **Do not claim production readiness** without security, reliability, operational, and field validation.
18. **Do not make irreversible changes without approval.**

---

# 18. Repository inspection checklist for a new coding agent

Before making any change, inspect:

### Root
- `README.md`
- `.gitignore`
- root package/config files
- project structure
- branch and working-tree status

### Frontend
- `frontend/package.json`
- `frontend/src/`
- route configuration
- auth context/provider
- API client
- citizen components
- admin components
- landing page
- theme/global CSS
- environment variable usage

### Backend
- `backend/package.json`
- `backend/server.js` or entry point
- auth routes/controllers/middleware
- entry/report routes and models
- admin routes
- Resource Engine integration client
- environment configuration
- tests

### ML service
- requirements/dependency files
- application entry point
- inference endpoints
- model loading code
- classifier artifacts and preprocessing
- embedding model and vector store
- RAG retrieval and prompt code
- source documents
- tests

### Resource Engine
- FastAPI entry point
- routers
- models/schemas
- resource catalog
- baseline/weight configuration
- demand formula implementation
- allocation logic
- fulfilment logic
- mission creation
- agent assignment
- tests and audit reports

### Route Engine
- package/dependency files
- Express entry point
- Prisma schema/migrations
- route endpoints
- graph/provider integration
- edge cost calculation
- pathfinding
- alternatives/rejection rationale
- tests

### Cross-service
- ports and environment configuration
- service URLs
- request/response schemas
- timeout/retry behavior
- correlation IDs
- idempotency
- error propagation
- startup scripts
- end-to-end tests

The agent should produce a verified architecture map from the repository rather than assume this document contains every current code-level detail.

---

# 19. What AASHRAY should ultimately communicate

AASHRAY should communicate a coherent operational capability:

- A citizen can report an emergency through an accessible interface.
- The system validates and structures the information.
- Disaster intelligence interprets the incident using grounded knowledge.
- The Resource Engine estimates what is needed.
- Inventory logic determines what can actually be allocated.
- Missions are created from feasible allocations.
- Route planning helps determine how resources can reach the incident.
- Administrators can coordinate the operational response.
- Citizens receive safe, relevant updates without exposure to internal operational data.

The product's differentiator is not simply “AI.” It is the **integration of validation, grounded reasoning, impact-aware resource demand, constrained inventory allocation, mission coordination, and route intelligence** into a single traceable workflow.

---

# 20. Source provenance and unresolved verification

## Sources used to prepare this document

1. Supplied IEEE manuscript: `AASHRAY_IEEE_Manuscript_Revised - Copy.docx`.
   - Used for research motivation, five-stage architecture, multimodal validation, Whisper/BLIP-2 design, Linear SVM/CrisisBench results, 0.40 similarity threshold, 0.14 classifier threshold, Llama 3/RAG description, Open-Meteo, Google News RSS, NDMA, Sphere, WHO, GDACS, Census of India, Twilio, and stated implementation limitations.
2. Supplied research compilation: `RP 1-5.md`.
   - Used as background research on disaster coordination, resource logistics, SoS systems, and disaster monitoring. Research-paper proposals and reported results in that file must not be represented as AASHRAY implementation.
3. Supplied research compilation: `RP 1-11`.
   - Contains research-paper material. It is background literature, not proof that every described model or algorithm exists in AASHRAY.
4. Prior AASHRAY implementation/project history.
   - Used for repository architecture, ports, Resource Engine formula/catalog/stages, role model, UI behavior, and known integration constraints. These details require current-repository verification.

## Important unresolved items for repository verification

- Exact current classifier artifact paths, vectorizer, feature settings, label mapping, and threshold implementation.
- Exact current RAG LLM and hosting/runtime.
- Exact embedding model, reranker (if any), vector database, chunking, retrieval strategy, and evaluation.
- Whether Whisper is active in the current deployed code.
- Whether BLIP-2 image captioning is active; manuscript says it was not active in the tested implementation.
- Whether weather, news, GDACS, Census, and Twilio integrations are live and which endpoints consume them.
- Exact current API endpoints and service request/response schemas.
- Exact MongoDB collections and indexes.
- Exact RE resource baselines, severity/urgency weights, min/max multipliers, units, and approval status.
- Exact mission-priority formula and tie-breaking rules.
- Exact warehouse allocation and stock-reservation policy.
- Exact responder/agent assignment behavior.
- Exact Route Engine provider, graph source, edge-cost formula, A*/Dijkstra selection, and rerouting implementation.
- Exact current frontend routes, design tokens, component library, and auth implementation.
- Current automated test coverage and real end-to-end status.

**Instruction to the next agent:** Start by building a verified implementation map for these unresolved items. Do not fill gaps with plausible-sounding guesses.
