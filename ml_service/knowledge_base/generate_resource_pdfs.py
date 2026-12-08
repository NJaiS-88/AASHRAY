"""
Phase 1B: Generate 15 comprehensive 6-10 page All-Hazard Operational Resource SOP PDFs
for AASHRAY's RAG Knowledge Base inside `ml_service/knowledge_base/pdfs/`.
Covers 100% of resource_id entries in resource_rules_v2.json (30/30) using verified
NDMA, NDRF, NIDM, MoHFW, CEA, MHA SDRF/NDRF norms, and DM Act 2005 / Amendment Act 2025.
"""

import json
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

BASE_DIR = Path(__file__).resolve().parent
PDFS_DIR = BASE_DIR / "pdfs"
RULES_PATH = (
    BASE_DIR.parents[1]
    / "resource_engine"
    / "resource_services"
    / "config"
    / "resource_rules_v2.json"
)

ALL_HAZARDS = [
    ("Urban Waterlogging", "Monsoon drain surcharge, low-lying road/basement inundation, traffic gridlock"),
    ("Riverine Flood", "Embankment overtopping, riverine inundation, marooned villages, well contamination"),
    ("Building/Structural Collapse", "RCC slab/wall failure, trapped occupants, dust/asphyxiation, unstable voids"),
    ("Earthquake", "Seismic shaking, multi-site structural collapse, utility rupture, aftershocks"),
    ("Landslide", "Slope failure, boulder/mud blockage of hill highways, buried settlements"),
    ("Cyclone/High Winds", "Coastal storm surge, >100 kmph gusts, roof loss, fallen trees/power poles"),
    ("Urban/Industrial Fire", "High-rise/slum/industrial fire, smoke inhalation, thermal burns, hazmat"),
    ("Electrical/Utility Hazard", "Downed energized feeders, submerged transformers, substation blackout"),
    ("Drought", "Acute water scarcity, crop/fodder failure, rural distress migration"),
    ("Heat Wave", "Extreme ambient heat (>40-45C), heatstroke, dehydration, power peak load"),
    ("Cold Wave/Frost", "Sub-normal temperatures, hypothermia exposure in open/camp shelters"),
    ("Mass-Casualty/CBRN", "Multi-victim trauma, chemical/biological release, decontamination & triage"),
]

PDF_SPECS = [
    {
        "filename": "01_drinking_water_and_purification.pdf",
        "doc_id": "KB-RES-01",
        "title": "Potable Drinking Water Supply and Emergency Water Purification SOP",
        "phase_default": "Phase A & Phase B",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Building/Structural Collapse", "Earthquake", "Cyclone/High Winds", "Landslide", "Drought", "Heat Wave"},
        "norm_summary": (
            "Minimum 3 liters/person/day drinking water for survival plus separate water for hygiene/cooking "
            "(NDMA Minimum Standards of Relief, Feb 2016); water point within <=500 m of shelters; "
            "double chlorination mandatory when primary pipelines or wells are compromised; free residual "
            "chlorine 0.2-0.5 mg/L at point of distribution (1.0 mg/L during outbreak/epidemic alerts)."
        ),
        "complementary": "sanitation_hygiene_kits, community_kitchen_cooked_food, infant_child_nutrition, evacuation_transport",
        "playbooks": [
            ("Mumbai / Urban Waterlogging", "Stage sealed 20L jerrycans and mobile tankers at elevated arterial junctions above flood crest; isolate flooded municipal sumps and enforce double chlorination."),
            ("Riverine Flood & Marooned Villages", "Co-load chlorine tablets (NaDCC) and alum sachets onto boat_water_rescue sorties for rooftop/embankment stranded families before tanker roads reopen."),
            ("Coastal Cyclone & Saline Intrusion", "Flush brackish handpumps, deploy RO/desalination mobile units where available, and prioritize potable tanker shuttles to coastal relief camps."),
            ("Drought & Heat Wave Surge", "Increase per-person hydration allocation for outdoor workers, elderly, and heatstroke medical corners; schedule dawn/dusk tanker rotations to minimize evaporation."),
            ("Building / Structural Collapse & CSSR Hydration", "Dispatch sealed 1 L potable water bottles (minimum 6-10 L immediate rescue floor for 1-3 trapped victims; 3 L/person/day NDMA norm) for conscious trapped victims during prolonged extrication and post-extrication rehydration. Administer small sips ONLY to conscious victims cleared by first-aid/paramedic triage; withhold oral fluids if unconscious, suspected abdominal/internal trauma requiring immediate surgery, or airway compromise (NDRF CSSR SOP & NDMA Medical Preparedness Oct 2007)."),
        ],
        "qa_checks": [
            ("Residual Chlorine (OT/DPD Test)", "Every tanker batch & camp tap every 4 hours", "0.2 - 0.5 mg/L free chlorine", "Re-dose with NaDCC / bleaching powder; hold distribution 30 min"),
            ("Turbidity Check", "Before chlorination of surface/well water", "< 5 NTU visual/tube clarity", "Apply alum coagulation + cloth/sand filtration before chlorine"),
            ("Siting Buffer Distance", "At camp water-point setup", ">= 30 m from latrines/waste drains", "Relocate bladder tank or tanker stand uphill of drainage"),
            ("Container Hygiene", "Daily at camp distribution", "Sealed food-grade tanks, no algal biofilm", "Scrub with 1% chlorine solution and rinse with treated water"),
        ],
        "contraindications": (
            "NEVER distribute unchlorinated surface water or water from flood-submerged shallow open wells. "
            "NEVER dose chlorine directly into high-turbidity muddy water without pre-settling/filtration (organic matter neutralizes chlorine). "
            "NEVER site water tankers in energized waterlogged lanes or below unstable landslide toes."
        ),
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Sec 12 DM Act 2005: >=3 L/person/day drinking water, double chlorination, <=500 m access"),
            ("NDMA National Guidelines for Management of Floods", "NDMA", "Jan 2008", "Ch. 5-6: Emergency potable water & well disinfection protocols"),
            ("NDMA National Guidelines for Management of Urban Flooding", "NDMA", "Sep 2010", "Urban water-main contamination mitigation & tanker staging"),
            ("Disaster Management (Amendment) Act, 2025", "Govt. of India", "2025", "UDMA & District EOC coordination for urban utility/water restoration"),
        ],
        "resources": [
            {
                "id": "drinking_water",
                "activation": "Activate immediately when municipal mains rupture, open wells/borewells are inundated, saline intrusion occurs, displaced populations gather in camps, or victims are trapped/rescued in building/roof collapses or landslides (even small-scale 1-10 persons needing conscious extrication hydration).",
                "sop": [
                    "Verify warehouse tanker/jerrycan stock, food-grade seals, and chlorine test kits before dispatch.",
                    "Dispatch tankers via Route Engine cleared corridors to elevated staging points >=30 m from sewage/waste.",
                    "Prioritize hospitals, maternal/infant corners, and trapped/stranded pockets before general camp queues.",
                    "Test free residual chlorine (0.2-0.5 mg/L) at tap opening and log batch volume per shift.",
                ],
                "sizing": "NDMA survival floor: 3 L/person/day drinking (NDMA Minimum Standards of Relief, Feb 2016), with an immediate structural-collapse/CSSR rescue floor of 6-10 L sealed 1 L potable bottles for 1-3 trapped persons (~9-10 L for 3 victims) for conscious victim & crew hydration; camp potable/hygiene demand modeled at B_r = 15.0 L/person/day.",
            },
            {
                "id": "water_purification",
                "activation": "Activate when floodwater surrounds habitations, piped water is turbid/discolored, boiling fuel is absent, or acute diarrheal risk is reported.",
                "sop": [
                    "Inspect NaDCC/halazone tablet strips, bleaching powder drums, and alum sachets for moisture damage and expiry.",
                    "Demonstrate 3-step household treatment: settle turbidity with alum, decant clear water, add chlorine tablet and wait 30 minutes.",
                    "Apply double chlorination to compromised community sumps under District Health Officer supervision.",
                    "Distribute pictorial multi-lingual dosage cards with each household kit.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 purification kit per household (default household size 4.5 persons). Maintain 20% surge buffer for camps >72 hours.",
            },
        ],
    },
    {
        "filename": "02_sanitation_hygiene_and_vector_control.pdf",
        "doc_id": "KB-RES-02",
        "title": "Emergency Sanitation, Hygiene Kits, and Post-Disaster Vector Control SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds", "Earthquake", "Landslide"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016): 1 toilet per 30 persons (gender-segregated), "
            "located within 50 m of shelters, >=30 m from groundwater sources and >=1.5 m above water table; "
            "15 L/person/day for sanitation/bathing; wastewater channeled away from living areas and surface water; "
            "arrival health screening within 24 hours."
        ),
        "complementary": "drinking_water, water_purification, women_child_protection, power_lighting",
        "playbooks": [
            ("High-Density Urban Relief Camps", "Deploy prefabricated bio-toilets with dedicated female/male/accessible cubicles, interior locks, and solar camp lighting to ensure night safety."),
            ("Post-Flood Stagnant Waterlogging", "Initiate larvicidal treatment (temephos/Bti) and drain desilting within 48 hours of water recession to prevent dengue/leptospirosis spikes."),
            ("Earthquake & Landslide Displaced Camps", "Use raised containment/portable chemical toilets where high water tables or rocky terrain prevent pit latrine excavation."),
            ("Monsoon Camp Drainage", "Cut perimeter storm-runoff trenches around tents and route greywater into covered soakage pits downhill of potable water taps."),
        ],
        "qa_checks": [
            ("Toilet-to-Person Ratio", "Daily camp audit", "<= 1 toilet per 30 persons", "Request additional portable/bio-toilet units from municipal pool"),
            ("Groundwater & Water-Point Buffer", "Pre-installation siting", ">= 30 m horizontal, >= 1.5 m above water table", "Reposition latrine block or switch to sealed containment tank"),
            ("Handwashing & Soap Availability", "Every 6 hours at toilet blocks", "Running water + soap present", "Refill tippy-taps/water drums and replenish soap bars"),
            ("Vector Fogging & Larvicide Log", "Every 48-72 hours post-flood", "Zero open stagnant breeding pools", "Apply Bti/temephos and clear blocked storm drains"),
        ],
        "contraindications": (
            "NEVER dig pit latrines within 30 m of wells/water intakes or in high water-table floodplains. "
            "NEVER perform thermal fogging inside occupied infant, elderly, or respiratory medical wards. "
            "NEVER allow toilet effluent to drain toward surface water bodies or camp kitchens."
        ),
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Sanitation: 1 toilet/30 persons, <=50 m distance, >=30 m from groundwater, 15 L bathing"),
            ("NDMA National Guidelines for Management of Floods", "NDMA", "Jan 2008", "Post-flood epidemic & vector-borne disease prevention"),
            ("NDMA National Guidelines for Management of Urban Flooding", "NDMA", "Sep 2010", "Storm-drain clearance & urban sanitation continuity"),
            ("NDMA Guidelines on Temporary Shelters", "NDMA", "Sep 2019", "Camp layout, drainage, and WASH infrastructure standards"),
        ],
        "resources": [
            {
                "id": "sanitation_hygiene_kits",
                "activation": "Activate for all temporary relief camps, inundated wards, and displaced households losing private sanitation/hygiene access.",
                "sop": [
                    "Verify kit contents: bathing/laundry soap, sanitary napkins, oral hygiene items, disinfectant, bucket with lid, and ORS.",
                    "Site gender-segregated toilet blocks within 50 m of living quarters with clear lighting and privacy screens.",
                    "Conduct arrival health screening within 24 hours to isolate acute diarrheal/contagious cases.",
                    "Enforce twice-daily disinfection of toilet slabs and solid waste bin collection.",
                ],
                "sizing": "NDMA benchmark: 1 toilet/30 persons + 15 L/person bathing/cleaning; AASHRAY B_r = 1.0 hygiene kit per household (per_household).",
            },
            {
                "id": "disease_vector_control",
                "activation": "Activate in post-inundation sectors with stagnant water pools, mosquito breeding risk (dengue/malaria), or rodent-borne leptospirosis risk.",
                "sop": [
                    "Verify larvicide (temephos/Bti), ULV/thermal fogging machines, PPE respirators, and bleaching powder stocks.",
                    "Treat stagnant drains, flooded basements, and camp perimeters on a 48-72 hour cycle.",
                    "Coordinate with District Health Officer for doxycycline/leptospirosis prophylaxis in wading zones.",
                    "Log chemical batch, area treated, and operator safety compliance.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 vector-control kit per affected camp/ward site (per_site).",
            },
        ],
    },
    {
        "filename": "03_water_rescue_and_boat_operations.pdf",
        "doc_id": "KB-RES-03",
        "title": "Water Rescue, Inflatable Motorized Boat Operations, and Swift-Water Safety SOP",
        "phase_default": "Phase A (Immediate Rescue)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds"},
        "norm_summary": (
            "NDRF Flood Rescue SOP: Inflatable Rubberized Boats (IRBs) with OBM (Outboard Motor), "
            "mandatory PFD (lifejacket) for 100% of crew and rescuees, DISCOM feeder isolation clearance "
            "before urban street entry, and priority evacuation of trapped, injured, pregnant, infant, and elderly persons."
        ),
        "complementary": "evacuation_transport, first_aid_trauma, power_lighting, communication_early_warning",
        "playbooks": [
            ("Submerged Urban Streets (Mumbai/Metro Waterlogging)", "Use shallow-draft OBM or manual paddle mode in narrow lanes with submerged vehicles/manholes; maintain bow spotter with pole to probe hidden open drains."),
            ("Fast-Flowing Riverine Flood / Flash Flood", "Approach marooned victims from downstream/eddy side; deploy throw-bags and tethered rescue swimmers before bringing boat alongside trees or rooftops."),
            ("Nighttime Flood Extraction", "Pair every boat sortie with high-lumen waterproof spotlights and VHF radio check-ins every 15 minutes with Sector Staging Officer."),
            ("Cyclone Surge & Coastal Backwater", "Suspend small-boat sorties if sustained winds exceed safe OBM handling limits or wave height threatens capsize; shelter at designated leeward ramps."),
        ],
        "qa_checks": [
            ("Boat Hull & OBM Pre-Launch", "Before every sortie", "Tube pressure firm, fuel/spare plug OK, kill-switch lanyard attached", "Swap to reserve IRB; do not launch uninspected OBM"),
            ("PFD / Lifejacket Compliance", "100% of crew and passengers", "All buckles fastened, weight-rated PFD worn", "Hold boarding until every passenger wears a PFD"),
            ("Electrical Feeder Isolation", "Before entering flooded streets", "DISCOM confirmation of de-energized feeders", "STOP WORK: Do not enter energized water"),
            ("Payload & Freeboard Margin", "Each boarding cycle", "Within manufacturer max load & safe freeboard", "Split into multiple shuttle trips; never overload"),
        ],
        "contraindications": (
            "ABSOLUTE STOP-WORK: NEVER launch metal or motorized boats near downed overhead power lines or submerged energized transformers "
            "until DISCOM confirms feeder isolation. NEVER exceed rated passenger capacity in swift current. NEVER operate without PFDs."
        ),
        "citations": [
            ("NDMA National Guidelines for Management of Floods", "NDMA", "Jan 2008", "Search, rescue, and boat staging protocols"),
            ("NDMA National Guidelines for Management of Urban Flooding", "NDMA", "Sep 2010", "Submerged street/manhole & electrical isolation hazards"),
            ("NDRF Flood & Swift-Water Rescue SOP", "NDRF", "2018", "IRB/OBM crew drills, PFD mandate, and victim triage"),
            ("NDMA Incident Response System (IRS) Guidelines", "NDMA", "2010", "Operations Section water-rescue branch command"),
        ],
        "resources": [
            {
                "id": "boat_water_rescue",
                "activation": "Activate immediately when persons are marooned on rooftops/trees/submerged floors, water depth >0.6 m blocks ambulances, or river/drain breaches cut off neighborhoods.",
                "sop": [
                    "Inspect IRB hull integrity, OBM fuel/propeller, lifejackets, throw-bags, and waterproof VHF radio.",
                    "Establish elevated boat-launch ramp with direct ambulance and evacuation_transport shuttle handoff.",
                    "Obtain DISCOM electrical isolation confirmation for urban flooded lanes prior to entry.",
                    "Evacuate priority groups first (injured, pregnant, infants, elderly, disabled) and log headcount per sortie.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 boat-unit rescue team per active flooded sector (fixed_team basis).",
            },
        ],
    },
    {
        "filename": "04_evacuation_transport_and_mobility.pdf",
        "doc_id": "KB-RES-04",
        "title": "Emergency Evacuation Transport and Elderly/Disability Mobility Support SOP",
        "phase_default": "Phase A & Phase B",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds", "Landslide", "Earthquake", "Building/Structural Collapse", "Fire"},
        "norm_summary": (
            "NDMA Disability-Inclusive DRR Guidelines (Sep 2019) & NDMA Minimum Standards of Relief (Feb 2016): "
            "accessible transport, ground-floor step-free camp bays, assistive devices (wheelchairs/walkers/stretchers), "
            "and household-unit manifests to prevent family separation."
        ),
        "complementary": "boat_water_rescue, emergency_shelter_relief_camp, emergency_medical_care, missing_persons_reunification",
        "playbooks": [
            ("Pre-Landfall Cyclone Mass Evacuation", "Run staggered bus shuttles 24-12 hours before landfall via Route Engine cleared corridors; prioritize coastal kutcha-house clusters and elderly/disabled registries."),
            ("Urban Flood Staging-to-Camp Shuttle", "Park high-clearance buses at dry perimeter hubs where IRB rescue boats offload evacuees; keep dry blankets and drinking water aboard."),
            ("Hill Landslide / Blocked Road Transfers", "Operate two-sided shuttle relays on either side of cleared/unblocked road segments with stretcher-bearer teams for non-ambulatory patients."),
            ("Hospital & Dialysis / Mobility Transfers", "Assign dedicated low-floor/ramp vehicles for wheelchair users, pregnant women, and bedridden chronic-care patients."),
        ],
        "qa_checks": [
            ("Route Clearance Verification", "Before convoy departure", "Route Engine primary/backup corridor status != BLOCKED", "Reroute to FEASIBLE_ALTERNATIVE corridor"),
            ("Passenger Manifest Integrity", "At boarding & camp arrival", "Family units logged together; vulnerable flagged", "Reconcile headcount with camp reception desk"),
            ("Vehicle Roadworthiness & Fuel", "Pre-dispatch", "Brakes, wipers, lights, >=75% fuel, first-aid kit", "Swap vehicle before dispatch"),
            ("Assistive Device Availability", "At staging hub", "Folding wheelchairs, stretchers, ramps loaded", "Request supplemental elderly_disability_assistance"),
        ],
        "contraindications": (
            "NEVER drive buses or vans across flooded culverts (>0.3 m moving water), damaged bridges, or active landslide chutes. "
            "NEVER move suspected spinal-trauma casualties without rigid immobilization stretchers."
        ),
        "citations": [
            ("NDMA National Guidelines on Disability Inclusive Disaster Risk Reduction", "NDMA", "Sep 2019", "Accessible evacuation, assistive devices, and step-free shelters"),
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Special arrangements for elderly, differently-abled, and seriously ill"),
            ("NDMA National Guidelines for Management of Cyclones", "NDMA", "Apr 2008", "Early evacuation transport & coastal shelter shuttles"),
        ],
        "resources": [
            {
                "id": "evacuation_transport",
                "activation": "Activate for cyclone pre-evacuation, stranded resident shuttles, and boat/rescue staging-to-camp transfers.",
                "sop": [
                    "Verify vehicle fuel, high-clearance tires, first-aid kit, and Route Engine corridor clearance.",
                    "Establish police green-corridor escort along primary evacuation arteries.",
                    "Board families together with essential medication/documents and log manifest at origin and shelter.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.025 vehicle-capacity per person (approx. 1 bus/40 evacuees, per_person basis).",
            },
            {
                "id": "elderly_disability_assistance",
                "activation": "Activate whenever elderly residents, wheelchair/walker users, visually/hearing impaired persons, or bedridden patients are affected.",
                "sop": [
                    "Deploy folding wheelchairs, walkers, stretchers, portable ramps, and trained mobility escorts.",
                    "Assign evacuees to ground-floor, step-free shelter bays near accessible toilets and medical posts.",
                    "Provide dual visual and audio alerts for sensory-impaired evacuees.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.08 service-units per affected person (8% vulnerable mobility benchmark).",
            },
        ],
    },
    {
        "filename": "05_structural_rescue_tools_and_debris.pdf",
        "doc_id": "KB-RES-05",
        "title": "Urban Search & Rescue (USAR), Extrication Tools, and Heavy Debris Clearance SOP",
        "phase_default": "Phase A (Immediate Rescue)",
        "primary_hazards": {"Building/Structural Collapse", "Earthquake", "Landslide", "Cyclone/High Winds", "Urban Waterlogging", "Fire"},
        "norm_summary": (
            "NDRF Collapsed Structure Search & Rescue (CSSR) SOP & NDMA Earthquake Guidelines (Apr 2007): "
            "Two-phase separation mandatory — Phase A (USAR/CSSR acoustic/canine search, shoring, hand/hydraulic extrication) "
            "MUST precede Phase B heavy excavator/crane debris removal over suspected live voids."
        ),
        "complementary": "drinking_water, first_aid_trauma, emergency_medical_care, power_lighting, communication_early_warning",
        "playbooks": [
            ("Multi-Storey RCC Building Collapse", "Establish 3-zone cordon (Hot/Warm/Cold); run acoustic listening & canine search before any slab cutting; shore voids with timber/hydraulic struts."),
            ("Narrow Urban Alley / Chawl Collapse", "Stage heavy excavators at main road; hand-carry hydraulic spreaders, rotary cutters, and portable generators into narrow lanes."),
            ("Landslide Highway Blockage", "Deploy excavators/loaders from stable rock side only after geotechnical spotter checks for secondary slope slip; open single ambulance lane first."),
            ("Cyclone Fallen Trees & Utility Poles", "Coordinate DISCOM power cut first; clear fallen trees with chainsaws/winches to restore hospital and fire-tender access."),
        ],
        "qa_checks": [
            ("Live-Void Clearance Sign-Off", "Before heavy machinery entry", "USAR Commander acoustic/thermal sweep negative", "HOLD heavy excavators; continue manual/hydraulic void rescue"),
            ("Gas & Electrical Isolation", "Before cutting/drilling", "Zero gas leak; power lines de-energized", "Use non-sparking hand tools until utilities isolated"),
            ("Shoring Stability Check", "Every 30 minutes / aftershocks", "Cribbing & struts tight, zero fresh cracking", "Evacuate hot zone and reinforce shoring"),
            ("PPE & Dust Protection", "Continuous for rescue crew", "Helmets, goggles, N95/P100 masks, insulated gloves", "Enforce crew rotation every 30-45 minutes"),
        ],
        "contraindications": (
            "CRITICAL STOP-WORK: NEVER operate heavy excavators (JCBs) over unsearched collapse rubble where trapped survivors may be alive. "
            "NEVER cut concrete/rebar without checking for ruptured LPG/piped gas lines and live electrical cables."
        ),
        "citations": [
            ("NDMA National Guidelines for Management of Earthquakes", "NDMA", "Apr 2007", "CSSR/USAR preparedness, shoring, and void rescue standards"),
            ("NDMA National Guidelines for Management of Landslides and Snow Avalanches", "NDMA", "Jun 2009", "Slope stability & road debris clearance protocols"),
            ("NDRF Collapsed Structure Search & Rescue (CSSR) SOP", "NDRF", "2018", "5-stage CSSR operational sequence & void safety"),
        ],
        "resources": [
            {
                "id": "search_and_rescue",
                "activation": "Activate immediately (Phase A) for structural collapses, earthquakes, landslides, or any trapped/pinned victims.",
                "sop": [
                    "Establish safety perimeter, appoint Safety Officer, and silence ambient noise for victim-location sweeps.",
                    "Construct timber/hydraulic box-cribbing and T-shoring before entering voids.",
                    "Extricate victims with spinal precautions, co-dispatch sealed drinking_water (1 L bottles, 6-10 L floor for 1-3 trapped victims) for conscious victim hydration cleared by paramedic/first-aid triage, and transfer to First Aid/Trauma teams.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 specialized USAR/CSSR team per active incident site (fixed_team).",
            },
            {
                "id": "tools_equipment",
                "activation": "Activate for concrete breaching, rebar cutting, timber shoring, fallen tree removal, and local dewatering.",
                "sop": [
                    "Inspect hydraulic spreaders/cutters, rotary hammers, chainsaws, jacks, and portable dewatering pumps.",
                    "Pair every kit with full PPE (helmets, visors, dust masks, insulated gloves).",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 tactical tool kit per incident site (per_site).",
            },
            {
                "id": "heavy_machinery_debris_clearance",
                "activation": "Activate when landslides, collapsed walls, or fallen boulders/trees block emergency access or after Phase A live-void clearance.",
                "sop": [
                    "Stage excavators, cranes, loaders, and dumpers at outer perimeter until USAR clearance.",
                    "Clear single-lane emergency ingress first for ambulances and fire tenders.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 heavy-machinery unit per blocked sector (fixed_team).",
            },
        ],
    },
    {
        "filename": "06_emergency_power_lighting_and_utilities.pdf",
        "doc_id": "KB-RES-06",
        "title": "Emergency Power, Tactical Area Lighting, and Electrical Hazard Isolation SOP",
        "phase_default": "Phase A & Phase B",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds", "Earthquake", "Electrical/Utility Hazard", "Landslide"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016) mandate basic lighting in all relief camps (especially around "
            "latrines, pathways, and women/child spaces); CEA Safety Regulations govern downed conductor isolation "
            "and generator earthing/exhaust clearance."
        ),
        "complementary": "search_and_rescue, boat_water_rescue, emergency_shelter_relief_camp, women_child_protection",
        "playbooks": [
            ("Downed Power Lines & Submerged Transformers", "Cordon 10 m safety radius, notify DISCOM control room for feeder trip confirmation, and deploy solar/battery floodlights until grid isolation."),
            ("Nighttime USAR / Collapse Rescue", "Position inflatable tower lights upwind/outside dust plume; use battery-powered LED scene lights inside confined voids (zero exhaust fumes)."),
            ("Relief Camp Night Safety", "Illuminate latrine corridors, water points, and women/child helpdesks continuously from dusk to dawn."),
            ("Hospital / EOC Backup Power", "Prioritize diesel generator dispatch to district hospitals (ICU/cold-chain) and District EOCs before non-essential loads."),
        ],
        "qa_checks": [
            ("Generator Exhaust & Placement", "At setup & every 2 hours", "Outdoors >= 5 m from tents, dry elevated pad", "Relocate immediately if fumes enter shelter"),
            ("Earthing & ELCB/RCCB Trip", "Before energizing camp circuits", "Proper earth spike + 30 mA RCCB tested", "Do not energize wet cables without RCCB"),
            ("Fuel Reserve Margin", "Every 6 hours", ">= 24 hours diesel/petrol reserve in jerrycans", "Schedule fuel resupply before tank <25%"),
        ],
        "contraindications": (
            "NEVER run diesel/petrol generators inside enclosed rooms, tents, or basements (fatal carbon monoxide poisoning). "
            "NEVER place generators or extension splices in standing floodwater."
        ),
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Mandatory camp lighting & safety illumination"),
            ("NDMA National Guidelines for Management of Cyclones", "NDMA", "Apr 2008", "Power grid restoration & emergency backup"),
            ("Central Electricity Authority (Measures relating to Safety and Electric Supply) Regulations", "CEA / Govt. of India", "2010/2023", "Feeder isolation, earthing, and wet-zone electrical safety"),
        ],
        "resources": [
            {
                "id": "power_lighting",
                "activation": "Activate during grid blackouts, nighttime rescue, dark relief camps, downed utility hazards, or hospital/EOC backup failure.",
                "sop": [
                    "Inspect generator oil/fuel, RCCB protection, waterproof cables, tower floodlights, and solar lanterns.",
                    "Site generators outdoors on dry elevated pads >=5 m from sleeping tents with proper earthing.",
                    "Prioritize medical tents, camp latrine paths, and USAR night scenes.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 generator/lighting unit per camp or rescue site (per_site).",
            },
        ],
    },
    {
        "filename": "07_emergency_shelter_and_relief_camps.pdf",
        "doc_id": "KB-RES-07",
        "title": "Emergency Relief Camps, Covered Shelter Space, and Tarpaulin Kits SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Landslide", "Cyclone/High Winds", "Earthquake", "Cold Wave/Frost"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016) & NDMA Temporary Shelters Guidelines (Sep 2019): "
            "minimum 3.5 sq. meters covered shelter area per person; basic lighting; pre-identified sturdy public buildings "
            "(schools/Anganwadis) preferred before tented camps; 3-4 m fire-break spacing between tent rows."
        ),
        "complementary": "drinking_water, sanitation_hygiene_kits, power_lighting, women_child_protection, community_kitchen_cooked_food",
        "playbooks": [
            ("Urban Monsoon Displacement", "Activate pre-identified BMC/municipal schools and community halls first; verify roof waterproofing and elevated groundfloor access."),
            ("Post-Earthquake Open-Ground Tented Camps", "Site tents away from multi-storey buildings (fall-zone buffer >= building height) to protect against aftershocks."),
            ("Cyclone Roof-Loss Recovery", "Distribute reinforced HDPE tarpaulin kits with ridge poles and guy-ropes immediately after wind speeds drop below gale force."),
            ("Inclusive Camp Zoning", "Reserve ground-floor/entrance bays for elderly, persons with disabilities, pregnant women, and female-headed households."),
        ],
        "qa_checks": [
            ("Covered Space Per Person", "At camp registration", ">= 3.5 sq. m per occupant", "Open overflow school/shelter block when >90% capacity"),
            ("Fire-Break & Kitchen Separation", "Camp layout audit", ">= 3-4 m between tent rows; kitchen separate", "Reposition tents; enforce no open flames inside tents"),
            ("Site Hazard Clearance", "Pre-occupation", "Above flood line, clear of slopes & HT lines", "Reject unsafe site and relocate to designated school"),
        ],
        "contraindications": (
            "NEVER site relief camps in floodplains, dry riverbeds, below unstable landslide slopes, or under high-tension power lines. "
            "NEVER allow open-flame stoves inside tarpaulin/cloth tents."
        ),
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Shelter: >=3.5 sq. m/person, lighting, schools/Anganwadis, vulnerable care"),
            ("NDMA National Guidelines on Temporary Shelters for Disaster-Affected Families", "NDMA", "Sep 2019", "Camp siting, fire-breaks, and pre-fabricated shelter standards"),
            ("NDMA National Guidelines for Management of Cyclones", "NDMA", "Apr 2008", "Multi-purpose cyclone shelters & post-storm tarpaulin relief"),
        ],
        "resources": [
            {
                "id": "emergency_shelter_relief_camp",
                "activation": "Activate when residences are flooded, collapsed, or evacuated, requiring safe communal shelter.",
                "sop": [
                    "Inspect pre-identified school/community hall or elevated tent site for drainage, electricity, and structural safety.",
                    "Allocate >=3.5 sq. m covered area per person with family partitions, medical bay, and women/child safe zones.",
                    "Maintain entry register and coordinate WASH + community kitchen setup.",
                ],
                "sizing": "NDMA Minimum Standards (Feb 2016): >= 3.5 sq. m covered area/person (AASHRAY B_r = 3.5 sq-meters/person).",
            },
            {
                "id": "shelter_kits_tarpaulin",
                "activation": "Activate when cyclone/storm winds strip roofs or families need rapid waterproof cover.",
                "sop": [
                    "Verify HDPE tarpaulin gauge, eyelets, nylon guy-ropes, and groundsheets.",
                    "Prioritize households with infants, elderly, or damaged roofs.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 tarpaulin/shelter kit per household.",
            },
        ],
    },
    {
        "filename": "08_clothing_blankets_and_thermal_protection.pdf",
        "doc_id": "KB-RES-08",
        "title": "Emergency Clothing, Blankets, and Cold-Wave Thermal Protection SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Riverine Flood", "Urban Waterlogging", "Landslide", "Cyclone/High Winds", "Earthquake", "Cold Wave/Frost"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016) & NDMA Cold Wave/Frost Action Plan Guidelines (2021): "
            "immediate dry clothing and thermal blankets for soaked flood/cyclone rescuees, fire survivors, and night/winter camps "
            "to prevent hypothermia."
        ),
        "complementary": "emergency_shelter_relief_camp, infant_child_nutrition, elderly_disability_assistance, first_aid_trauma",
        "playbooks": [
            ("Monsoon Flood / Boat Rescue Staging", "Keep waterproof-wrapped dry clothing and thermal blankets at boat landing points to immediately warm soaked rescuees."),
            ("Cold Wave / High-Altitude Landslide & Avalanche", "Issue heavy woollen blankets, thermal innerwear, caps, and insulated sleeping mats; screen elderly/infants for hypothermia."),
            ("Urban Fire Displacement", "Provide size-sorted clean clothing sets for families who evacuated with zero belongings."),
        ],
        "qa_checks": [
            ("Moisture & Hygiene Seal", "At warehouse & staging", "Waterproof poly-wrapped, dry, clean, insect-free", "Quarantine damp bales; never issue wet blankets"),
            ("Age/Size & Vulnerable Priority", "At camp distribution", "Infant/child/adult sizes balanced; elderly first", "Re-balance pack sizes with logistics desk"),
        ],
        "contraindications": "NEVER distribute damp/mildewed blankets or unsorted used garments that pose hygiene/dermatological risks.",
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Clothing & basic dignity relief items in camps"),
            ("NDMA Guidelines for Preparation of Action Plan - Prevention and Management of Cold Wave and Frost", "NDMA", "2021", "Night shelter thermal protection & hypothermia prevention"),
        ],
        "resources": [
            {
                "id": "clothing_blankets_warmth",
                "activation": "Activate when evacuees are soaked in floodwaters, lose belongings in fires/collapses, or face cold-wave/night exposure.",
                "sop": [
                    "Inspect waterproof bales for dryness and age/gender size assortment.",
                    "Distribute dry clothing sets, woollen blankets, and mats first to wet rescuees, infants, pregnant women, and elderly.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 clothing/blanket set per affected person.",
            },
        ],
    },
    {
        "filename": "09_food_rations_and_community_kitchens.pdf",
        "doc_id": "KB-RES-09",
        "title": "Dry Food Rations, Community Kitchens, Cooking Fuel, and Livestock Fodder SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Landslide", "Cyclone/High Winds", "Earthquake", "Drought"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016): minimum 2,400 kcal/day for adults (men & women) and "
            "1,700 kcal/day for children/infants; mandatory manufacturing & expiry date inspection before distribution; "
            "strict community kitchen hygiene; separate livestock fodder & carcass disposal."
        ),
        "complementary": "drinking_water, infant_child_nutrition, sanitation_hygiene_kits, emergency_shelter_relief_camp",
        "playbooks": [
            ("Immediate 0-24h Urban Flood / Cyclone", "Deploy ready-to-eat food packets and community kitchens first while household cooking is impossible."),
            ("Days 2-10 Displaced Family Stabilization", "Transition families with safe shelter kitchens to dry ration packs + cooking fuel kits."),
            ("Rural Flood / Drought Livestock Crisis", "Set up elevated cattle camps with dry fodder, water troughs, and mobile veterinary care separate from human shelters."),
        ],
        "qa_checks": [
            ("Expiry & Packaging Integrity", "Before every ration issue", "Unexpired, dry, intact seals (NDMA 2016)", "Reject and quarantine expired or water-damaged packs"),
            ("Caloric Adequacy", "Daily menu/ration audit", ">= 2,400 kcal adult / >= 1,700 kcal child", "Add pulses/oil/energy biscuits to meet floor"),
            ("Kitchen Siting & Hygiene", "Every meal shift", ">= 30 m from toilets; covered food; potable water", "Halt service until water/sanitation breach fixed"),
        ],
        "contraindications": (
            "NEVER distribute expired or flood-soaked rations. NEVER store LPG cooking fuel inside sleeping tents. "
            "NEVER house livestock inside human relief shelters or near drinking water intakes."
        ),
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Food: 2,400 kcal adult / 1,700 kcal child, expiry checks, kitchen hygiene"),
            ("NDMA National Guidelines for Management of Floods", "NDMA", "Jan 2008", "Rural livestock evacuation, fodder, and carcass disposal"),
            ("NDMA National Guidelines for Management of Drought", "NDMA", "2010", "Fodder banks & rural nutrition security"),
        ],
        "resources": [
            {
                "id": "food_dry_rations",
                "activation": "Activate when household food supplies are washed away, markets are closed, or families shelter with cooking access.",
                "sop": [
                    "Inspect manufacturing/expiry dates on rice/wheat, pulses, oil, salt, sugar, and ready-to-eat packs.",
                    "Distribute standardized family/person ration bags logged against camp manifest.",
                ],
                "sizing": "NDMA 2016: >=2,400 kcal/day adult, >=1,700 kcal/day child; AASHRAY B_r = 1.0 ration pack/person.",
            },
            {
                "id": "community_kitchen_cooked_food",
                "activation": "Activate in camps or cut-off wards where residents lack stoves, utensils, or dry kitchens.",
                "sop": [
                    "Site kitchen >=30 m from latrines with potable water, covered prep tables, and waste bins.",
                    "Serve hot balanced meals meeting 2,400 / 1,700 kcal benchmarks.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 community kitchen unit per camp site (per_site).",
            },
            {
                "id": "fuel_cooking",
                "activation": "Activate alongside dry rations when household LPG/cooking fuel supply is disrupted.",
                "sop": "Issue inspected portable LPG/fuel units with outdoor ventilated storage instructions.",
                "sizing": "AASHRAY Rule B_r = 1.0 fuel unit per household.",
            },
            {
                "id": "livestock_fodder_veterinary",
                "activation": "Activate in rural floods, cyclones, or droughts affecting dairy cattle, buffaloes, goats, or companion animals.",
                "sop": [
                    "Establish elevated cattle relief camps with dry fodder, clean water troughs, and mobile vet teams.",
                    "Manage safe carcass burial/disposal away from water bodies.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.5 livestock/vet unit per rural household.",
            },
        ],
    },
    {
        "filename": "10_infant_maternal_and_child_nutrition.pdf",
        "doc_id": "KB-RES-10",
        "title": "Infant, Child Nutrition, and Maternal/Newborn Emergency Care SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Landslide", "Cyclone/High Winds", "Earthquake"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016): >=1,700 kcal/day + milk/supplementary nutrition for children & infants; "
            "dedicated private mother-baby spaces, sterile clean-delivery kits, and priority obstetric hospital referral."
        ),
        "complementary": "drinking_water, emergency_shelter_relief_camp, emergency_medical_care, women_child_protection",
        "playbooks": [
            ("Relief Camp Mother-Baby Corner", "Set up a private, clean, well-lit mother-baby corner near the medical bay with boiled/chlorinated water and ICDS supplementary nutrition."),
            ("Flooded Ward Obstetric Emergency", "Flag pregnant women in third trimester at intake; pre-assign boat/ambulance priority for active labor or complications."),
        ],
        "qa_checks": [
            ("Child Ration & Milk Expiry", "Before every distribution", "Unexpired, sealed, age-appropriate", "Withdraw expired stock immediately"),
            ("Safe Feeding Hygiene", "Daily camp check", "Clean cups/spoons; no unsterilized bottles", "Provide cup-feeding guidance & safe water"),
        ],
        "contraindications": "NEVER distribute unsterilized feeding bottles in camp settings (high diarrhea/mortality risk); NEVER delay hospital transfer for obstetric emergencies.",
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "1,700 kcal/day child nutrition, milk, special care for pregnant/lactating women"),
            ("MoHFW / ICDS Emergency Infant & Young Child Feeding (IYCF) Protocols", "MoHFW", "2016", "Safe cup-feeding & mother-baby corners in disasters"),
        ],
        "resources": [
            {
                "id": "infant_child_nutrition",
                "activation": "Activate whenever displaced/stranded populations include infants or young children.",
                "sop": [
                    "Verify expiry and packaging of milk powder, micronutrient sachets, and age-appropriate complementary foods.",
                    "Support breastfeeding mothers in private spaces and ensure chlorinated/boiled water for cup feeding.",
                ],
                "sizing": "NDMA 2016: 1,700 kcal/day child benchmark; AASHRAY B_r = 0.12 kits/person.",
            },
            {
                "id": "maternal_newborn_care",
                "activation": "Activate when pregnant women, lactating mothers, or newborns are in affected sectors.",
                "sop": [
                    "Deploy sterile clean-delivery kits, newborn thermal wraps, iron/folate, and OB/GYN triage.",
                    "Escalate active labor or high-risk pregnancies to emergency_medical_care / 108 ambulance immediately.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.03 kits per affected person.",
            },
        ],
    },
    {
        "filename": "11_first_aid_trauma_and_mass_casualty.pdf",
        "doc_id": "KB-RES-11",
        "title": "First Aid, Trauma Kits, Emergency Medical Teams, and Dead Body Management SOP",
        "phase_default": "Phase A (Immediate Rescue)",
        "primary_hazards": {"Building/Structural Collapse", "Earthquake", "Landslide", "Fire", "Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds", "Mass-Casualty/CBRN"},
        "norm_summary": (
            "NDMA Medical Preparedness & Mass Casualty Management (Oct 2007) & NDMA Management of Dead Bodies (2010): "
            "START triage (Red/Yellow/Green/Black), golden-hour trauma stabilization, 108 ambulance hospital routing, "
            "and dignified forensic/identification tagging of fatalities."
        ),
        "complementary": "search_and_rescue, evacuation_transport, psychosocial_support, chronic_care_medication",
        "playbooks": [
            ("Structural Collapse Crush-Syndrome & Trauma", "Initiate IV fluid resuscitation and tourniquet/splint stabilization immediately upon limb release from rubble; evacuate Red-tag casualties first."),
            ("Urban Fire & Industrial Blast", "Establish upwind triage area; treat airway burns/smoke inhalation with oxygen and sterile burn dressings."),
            ("Mass Casualty Mortuary Surge", "Set up screened temporary mortuary away from survivor sightlines; log photographs, tags, and personal effects before handover."),
        ],
        "qa_checks": [
            ("START Triage Tagging", "At casualty collection point", "100% casualties tagged Red/Yellow/Green/Black", "Assign dedicated Triage Officer at perimeter"),
            ("Sterility & Expiry Check", "Pre-dispatch & daily", "Sterile seals intact, IV/tetanus within expiry", "Quarantine expired/compromised consumables"),
            ("Fatality Identification Log", "Every deceased victim", "Unique body-tag ID, photo, police/coroner log", "Never bury/cremate without identification record"),
        ],
        "contraindications": "NEVER stage ambulances inside active collapse/fire hot zones. NEVER remove impaled objects in the field. NEVER conduct unrecorded mass disposal of fatalities.",
        "citations": [
            ("NDMA National Guidelines for Medical Preparedness and Mass Casualty Management", "NDMA", "Oct 2007", "Pre-hospital triage, mobile medical teams, and hospital surge"),
            ("NDMA National Guidelines for Management of Dead Bodies in Disasters", "NDMA", "2010", "Dignified handling, tagging, and forensic identification"),
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Mobile medical teams & camp health screening within 24 hours"),
        ],
        "resources": [
            {
                "id": "first_aid_trauma",
                "activation": "Activate immediately for collapses, earthquakes, road crashes, burns, fractures, or active bleeding.",
                "sop": [
                    "Perform START triage at casualty collection point outside hot zone.",
                    "Apply pressure dressings, tourniquets, splints, cervical collars, and sterile burn dressings.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.1 trauma kits per affected person.",
            },
            {
                "id": "emergency_medical_care",
                "activation": "Activate whenever casualties require physician/paramedic resuscitation, IV therapy, or hospital evacuation.",
                "sop": [
                    "Deploy mobile medical team + ALS/BLS ambulance to warm-zone staging area.",
                    "Coordinate trauma bed allocation via District EOC and 108 network.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 medical response team per incident (fixed_team).",
            },
            {
                "id": "medicines_medical_supplies",
                "activation": "Activate for post-disaster camp clinics, ORS/antibiotic/tetanus demand, or damaged PHC replenishment.",
                "sop": "Issue ORS, analgesics, tetanus toxoid, antibiotics, and IV fluids with cold-chain/expiry tracking.",
                "sizing": "AASHRAY Rule B_r = 0.05 medicine kits per affected person.",
            },
            {
                "id": "dead_body_management",
                "activation": "Activate when fatalities are reported in collapses, floods, landslides, or mass-casualty events.",
                "sop": [
                    "Deploy body bags, waterproof ID tags, PPE, and temporary mortuary support.",
                    "Maintain strict identification documentation with police and district magistrate.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 service unit per incident (per_incident).",
            },
        ],
    },
    {
        "filename": "12_chronic_care_and_cbrn_medical_continuity.pdf",
        "doc_id": "KB-RES-12",
        "title": "Chronic Care Medication Continuity and CBRN/Epidemic Medical Support SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Earthquake", "Cyclone/High Winds", "Mass-Casualty/CBRN"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016) & NDMA Chemical (Apr 2007) / Biological (Jul 2008) Guidelines: "
            "uninterrupted continuity for diabetes, hypertension, asthma, and epilepsy patients in camps; "
            "mandatory hazmat decontamination prior to general medical admission in CBRN events."
        ),
        "complementary": "emergency_medical_care, medicines_medical_supplies, power_lighting, elderly_disability_assistance",
        "playbooks": [
            ("Prolonged Monsoon Isolation", "Screen evacuees at camp intake for lost insulin, inhalers, or antihypertensives; dispense 7-14 day bridge supplies."),
            ("Chemical / Industrial Hazmat Leak", "Establish upwind wet decontamination corridor before allowing exposed victims into clean medical wards."),
        ],
        "qa_checks": [
            ("Insulin Cold-Chain", "Every 4 hours", "2-8 C maintained in ice-lined carrier/fridge", "Use backup generator power_lighting or transfer stock"),
            ("Prescription Verification", "Before dispensing", "Medical Officer sign-off & patient log", "Refer unverified cases to camp physician"),
        ],
        "contraindications": "NEVER dispense expired or heat-spoiled insulin. NEVER admit chemically contaminated casualties into unventilated indoor wards prior to decontamination.",
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Medical care for chronic/serious patients in camps"),
            ("NDMA National Guidelines for Management of Chemical Disasters", "NDMA", "Apr 2007", "Hazmat triage & decontamination zones"),
            ("NDMA National Guidelines for Management of Biological Disasters", "NDMA", "Jul 2008", "Epidemic surge & isolation continuity"),
        ],
        "resources": [
            {
                "id": "chronic_care_medication",
                "activation": "Activate when flooding, evacuation, or pharmacy closures cut off chronic-disease patients.",
                "sop": [
                    "Screen camp arrivals for diabetes, hypertension, asthma/COPD, epilepsy, and cardiac regimens.",
                    "Dispense 7-14 day bridge refills under Medical Officer supervision with cold-chain verification.",
                ],
                "sizing": "AASHRAY Rule B_r = 0.02 chronic-care kits per affected person.",
            },
        ],
    },
    {
        "filename": "13_psychosocial_support_mhpss.pdf",
        "doc_id": "KB-RES-13",
        "title": "Mental Health and Psychosocial Support Services (MHPSS) in Disasters SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Building/Structural Collapse", "Earthquake", "Landslide", "Fire", "Urban Waterlogging", "Riverine Flood", "Cyclone/High Winds", "Mass-Casualty/CBRN"},
        "norm_summary": (
            "NDMA Updated National Guidelines on Mental Health and Psychosocial Support Services (MHPSS) in Disasters (Dec 2023): "
            "4-tier MHPSS intervention pyramid (basic safety, family/community support, Psychological First Aid, specialist clinical care) "
            "developed with NIMHANS/TISS and integrated into DDMPs."
        ),
        "complementary": "emergency_shelter_relief_camp, women_child_protection, missing_persons_reunification, emergency_medical_care",
        "playbooks": [
            ("Post-Collapse / Bereavement Shock", "Deploy PFA-trained counselors to hospital casualty waiting areas and family tracing desks to provide calm practical support."),
            ("Children & Adolescent Camp Distress", "Coordinate structured play/learning spaces with women_child_protection teams to restore routine."),
        ],
        "qa_checks": [
            ("PFA Protocol Adherence", "Daily counselor debrief", "Non-intrusive listening, safety & family linkage", "Escalate acute psychosis/suicidality to psychiatrist"),
            ("Vulnerable Group Reach", "Camp-wide check", "Children, widows, elderly, rescuees screened", "Conduct tent-to-tent outreach for isolated elderly"),
        ],
        "contraindications": "NEVER force traumatic reliving / single-session critical-incident debriefing on acutely shocked survivors.",
        "citations": [
            ("NDMA Updated National Guidelines on Mental Health and Psychosocial Support Services (MHPSS) in Disasters", "NDMA / NIMHANS / TISS", "Dec 2023", "4-tier MHPSS pyramid & DDMP integration"),
            ("NDMA Guidelines on Psycho-Social Support and Mental Health Services (PSSMHS)", "NDMA", "2009", "Foundational community PFA model"),
        ],
        "resources": [
            {
                "id": "psychosocial_support",
                "activation": "Activate for survivors experiencing acute shock, bereavement, panic, child distress, or post-rescue trauma.",
                "sop": [
                    "Deploy trained MHPSS/PFA counselors to relief camps and casualty reception desks.",
                    "Apply 4-tier MHPSS pyramid: immediate safety, family reconnection, PFA, and specialist clinical referral.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 counselor unit per camp/site (per_site).",
            },
        ],
    },
    {
        "filename": "14_women_child_and_vulnerable_protection.pdf",
        "doc_id": "KB-RES-14",
        "title": "Women, Child Protection, and Missing Persons Family Reunification SOP",
        "phase_default": "Phase B (Relief/Sustainment)",
        "primary_hazards": {"Urban Waterlogging", "Riverine Flood", "Landslide", "Cyclone/High Winds", "Earthquake", "Building/Structural Collapse"},
        "norm_summary": (
            "NDMA Minimum Standards of Relief (Feb 2016) & NDMP (2019): mandatory privacy, lighting, and security for women, "
            "children, widows, and orphans; 15-day district certification target for widows/orphans; Childline (1098) & DCPU linkage; "
            "centralized missing-persons tracing."
        ),
        "complementary": "emergency_shelter_relief_camp, power_lighting, sanitation_hygiene_kits, psychosocial_support",
        "playbooks": [
            ("Unaccompanied Minor at Flood/Collapse Staging", "Log child immediately with female protection officer and DCPU/Childline (1098); keep in supervised child-friendly space."),
            ("Multi-Camp Family Separation", "Sync hospital admission logs with camp entry registers via Missing Persons Desk before releasing reunification notices."),
        ],
        "qa_checks": [
            ("Female-Staffed Helpdesk & Lighting", "24/7 camp check", "Female officer on duty; pathways & toilets lit", "Restore solar lighting & security patrol immediately"),
            ("Child Custody Verification", "Before any handover", "Verified parent/guardian ID & DCPU sign-off", "Hold custody under DCPU if identity unverified"),
        ],
        "contraindications": "NEVER hand over unaccompanied minors without verified kinship/DCPU authorization. NEVER publish unredacted minor identities publicly.",
        "citations": [
            ("NDMA Guidelines on Minimum Standards of Relief", "NDMA", "Feb 2016", "Safety/privacy for women, children, widows, orphans; 15-day district certification"),
            ("National Disaster Management Plan (NDMP)", "NDMA", "2019", "Gender-responsive & vulnerable protection protocols"),
        ],
        "resources": [
            {
                "id": "women_child_protection",
                "activation": "Activate in all relief camps and displacement hubs to protect women, children, widows, and orphans.",
                "sop": [
                    "Establish lit, female-staffed protection helpdesks and child-friendly spaces.",
                    "Link unaccompanied minors with DCPU and Childline (1098) and fast-track 15-day district relief certification.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 protection service unit per camp site (per_site).",
            },
            {
                "id": "missing_persons_reunification",
                "activation": "Activate whenever families are separated during rapid evacuations, floods, or collapses.",
                "sop": [
                    "Operate Missing & Found Tracing Desk syncing hospital lists and camp manifests.",
                    "Verify claimant identity before physical reunification.",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 reunification desk unit per incident (per_incident).",
            },
        ],
    },
    {
        "filename": "15_comms_early_warning_command_and_sdrf_norms.pdf",
        "doc_id": "KB-RES-15",
        "title": "Emergency Communications, IRS/EOC Command, and MHA SDRF Cash Assistance Norms",
        "phase_default": "Phase A & Administrative",
        "primary_hazards": {h[0] for h in ALL_HAZARDS},
        "norm_summary": (
            "NDMA IRS Guidelines (Sec 6 DM Act 2005), NDMA EOC Guidelines (Oct 2024), Disaster Management (Amendment) Act 2025 "
            "(UDMA/NCMC/HLC statutory roles), and MHA SDRF/NDRF Financial Norms (Sec 48 & 62 DM Act 2005): "
            "cash_assistance is strictly blocked from physical logistics dispatch (production_blocked = true)."
        ),
        "complementary": "search_and_rescue, boat_water_rescue, power_lighting, evacuation_transport",
        "playbooks": [
            ("Cellular Blackout in Flood/Cyclone Zone", "Deploy VHF/UHF portable repeaters and satellite terminals linking Incident Commander directly to District EOC (1077) and State EOC (1070)."),
            ("Downstream Flash-Flood / Dam Release Warning", "Broadcast Common Alerting Protocol (CAP) geo-targeted alerts and mobile PA warnings to low-lying wards."),
            ("Post-Disaster Ex-Gratia / SDRF Compensation Claims", "Direct citizens to District Collector / Revenue Administration DBT channel; keep field logistics strictly focused on physical rescue and relief."),
        ],
        "qa_checks": [
            ("Radio Net Check", "Every 30 minutes during Phase A", "Clear voice link between IC, Staging, and DEOC", "Deploy portable repeater on elevated roof/hilltop"),
            ("Administrative Exclusion Gate", "Automated in AASHRAY RE", "cash_assistance demand = 0 (production_blocked)", "Never override production_blocked in field dispatch"),
        ],
        "contraindications": "STRICT PROHIBITION: NEVER dispatch physical cash or fabricate INR compensation figures in field logistics. Reserve emergency VHF channels for command traffic.",
        "citations": [
            ("NDMA Guidelines on Incident Response System (IRS)", "NDMA", "2010", "Sec 6 DM Act 2005: IC, Operations/Planning/Logistics Sections"),
            ("NDMA National Guidelines for Emergency Operations Centers (EOC)", "NDMA", "Oct 2024", "District/State EOC interoperability & CAP alerting"),
            ("Disaster Management (Amendment) Act, 2025", "Govt. of India", "2025", "Statutory Urban Disaster Management Authorities (UDMA), SDRF, NCMC, HLC"),
            ("MHA Operational Guidelines & Norms of Assistance from SDRF/NDRF", "MHA", "2022/2023", "DM Act 2005 Sec 48 & 62: Ex-gratia/gratuitous relief via state DBT"),
        ],
        "resources": [
            {
                "id": "communication_early_warning",
                "activation": "Activate when cellular/fiber networks fail, downstream hazard alerts are needed, or multi-agency IRS EOC links are required.",
                "sop": [
                    "Deploy VHF/UHF handhelds, portable repeaters, satellite phones, and PA/CAP broadcast units.",
                    "Link field Incident Commander with District EOC (1077), State EOC (1070), and ERSS (112).",
                ],
                "sizing": "AASHRAY Rule B_r = 1.0 communications kit per incident (per_incident).",
            },
            {
                "id": "cash_assistance",
                "activation": "ADMINISTRATIVELY BLOCKED FOR FIELD LOGISTICS (production_blocked: true). Never allocated as warehouse inventory.",
                "sop": [
                    "Route ex-gratia, gratuitous relief, and housing compensation claims exclusively via District Collector / Revenue Administration DBT under MHA SDRF norms.",
                    "Verify official damage/casualty certification prior to treasury disbursement.",
                ],
                "sizing": "AASHRAY Rule B_r = 0 (production_blocked: true; unit = INR, state-notified SDRF norms).",
            },
        ],
    },
]


def build_pdf(spec, rules_map):
    PDFS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = PDFS_DIR / spec["filename"]
    doc = SimpleDocTemplate(
        str(out_path),
        pagesize=A4,
        rightMargin=17 * mm,
        leftMargin=17 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=spec["title"],
        author="AASHRAY Disaster Knowledge Base",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("DocTitle", parent=styles["Heading1"], fontSize=14, leading=18, textColor=colors.HexColor("#1E293B"), spaceAfter=4)
    h2_style = ParagraphStyle("SecHead", parent=styles["Heading2"], fontSize=11.5, leading=15, textColor=colors.HexColor("#1E3A8A"), spaceBefore=7, spaceAfter=3)
    h3_style = ParagraphStyle("SubHead", parent=styles["Heading3"], fontSize=10, leading=13, textColor=colors.HexColor("#0F172A"), spaceBefore=5, spaceAfter=2)
    body_style = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.5, leading=13, textColor=colors.HexColor("#334155"), spaceAfter=3)
    meta_style = ParagraphStyle("Meta", parent=styles["Normal"], fontSize=8.5, leading=11.5, textColor=colors.HexColor("#475569"), spaceAfter=2)
    callout_style = ParagraphStyle("Callout", parent=styles["Normal"], fontSize=9, leading=12.5, textColor=colors.HexColor("#7F1D1D"), backColor=colors.HexColor("#FEF2F2"), borderPadding=5, spaceBefore=3, spaceAfter=4)

    mapped_ids = ", ".join(r["id"] for r in spec["resources"])
    story = []

    # SECTION 1: Document Control, Catalog Alignment & 12-Hazard Trigger Matrix (Page 1)
    story.append(Paragraph(f"{spec['doc_id']} — {spec['title']}", title_style))
    story.append(Paragraph(f"<b>Mapped Catalog Resource IDs:</b> {mapped_ids}", meta_style))
    story.append(Paragraph("<b>Issuing Framework:</b> AASHRAY Operational SOP Manual grounded in NDMA, NDRF, NIDM, MoHFW, CEA, MHA SDRF/NDRF Norms, and DM Act 2005 / Amendment Act 2025.", meta_style))
    story.append(Spacer(1, 2 * mm))
    story.append(Paragraph("Section 1: Document Control, Catalog Alignment & 12-Hazard Trigger Matrix", h2_style))
    story.append(Paragraph(
        f"This operational manual governs the mobilization, field deployment, quantitative sizing, quality assurance, and safety "
        f"restrictions for <b>{mapped_ids}</b> across all 12 disaster scenarios tracked by AASHRAY. Every quantitative ratio and "
        f"policy boundary is anchored to verified Government of India standards.",
        body_style,
    ))

    haz_rows = [[Paragraph("<b>Emergency Scenario</b>", meta_style), Paragraph("<b>Activation Context</b>", meta_style), Paragraph("<b>Phase</b>", meta_style), Paragraph("<b>Priority</b>", meta_style)]]
    for h_name, h_ctx in ALL_HAZARDS:
        is_p = h_name in spec["primary_hazards"]
        haz_rows.append([
            Paragraph(h_name, meta_style),
            Paragraph(h_ctx, meta_style),
            Paragraph(spec["phase_default"] if is_p else "Phase B (Surge)", meta_style),
            Paragraph("P1/P2 Urgent" if is_p else "P3/P4 Support", meta_style),
        ])
    t_haz = Table(haz_rows, colWidths=[38 * mm, 76 * mm, 34 * mm, 26 * mm])
    t_haz.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(t_haz)

    # SECTION 2: Quantitative Sizing, Phased Surge Table & Catalog Parameters (Page 2)
    story.append(PageBreak())
    story.append(Paragraph(f"Section 2: Quantitative Sizing Parameters, Scaling Formulas & Official Norms ({mapped_ids})", h2_style))
    story.append(Paragraph(f"<b>Official Quantitative Benchmark Summary:</b> {spec['norm_summary']}", body_style))
    story.append(Paragraph(
        "<b>AASHRAY Demand Formula Alignment (resource_rules_v2.json):</b> Required quantity is computed deterministically via "
        "<i>Q_r = ceil(B_r * N_r * F_r)</i>, where <i>B_r</i> is the verified per-unit baseline, <i>N_r</i> is the confirmed "
        "affected_population (or household count = ceil(N / 4.5), or fixed site/team), and <i>F_r = clip(1.0 + w_s*severity + w_u*urgency, f_min, f_max)</i>.",
        body_style,
    ))

    cat_rows = [[Paragraph("<b>resource_id</b>", meta_style), Paragraph("<b>Unit</b>", meta_style), Paragraph("<b>Basis</b>", meta_style), Paragraph("<b>B_r</b>", meta_style), Paragraph("<b>Blocked</b>", meta_style)]]
    for r in spec["resources"]:
        cfg = rules_map.get(r["id"], {})
        cat_rows.append([
            Paragraph(r["id"], meta_style),
            Paragraph(str(cfg.get("unit", "units")), meta_style),
            Paragraph(str(cfg.get("quantity_basis", "per_person")), meta_style),
            Paragraph(str(cfg.get("baseline_quantity", cfg.get("base_per_person", 1.0))), meta_style),
            Paragraph(str(cfg.get("production_blocked", False)), meta_style),
        ])
    t_cat = Table(cat_rows, colWidths=[56 * mm, 32 * mm, 34 * mm, 24 * mm, 28 * mm])
    t_cat.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(t_cat)
    story.append(Spacer(1, 3 * mm))

    story.append(Paragraph("2.1 Phased Surge-Planning Matrix (0-72h, Days 4-10, Day 11+)", h3_style))
    surge_rows = [
        [Paragraph("<b>Operational Phase</b>", meta_style), Paragraph("<b>Primary Objective</b>", meta_style), Paragraph("<b>Stock & Logistics Posture</b>", meta_style)],
        [Paragraph("Phase 1: 0 - 72 Hours (Immediate Rescue & Relief)", meta_style),
         Paragraph(f"Life-saving mobilization of {mapped_ids} to hot/warm zones and initial staging camps.", meta_style),
         Paragraph("Pre-positioned district/state warehouse dispatch; 20% emergency surge buffer; priority routing via Route Engine.", meta_style)],
        [Paragraph("Phase 2: Days 4 - 10 (Stabilization & Camp Operations)", meta_style),
         Paragraph("Standardize distribution ratios, rotate field crews, and eliminate bottlenecks or shortfalls.", meta_style),
         Paragraph("Inter-depot warehouse rebalancing; daily consumption reconciliation; cold-chain & quality audits.", meta_style)],
        [Paragraph("Phase 3: Day 11+ (Sustained Relief & Recovery Transition)", meta_style),
         Paragraph("Transition to sustained municipal/UDMA service restoration and documented SDRF recovery.", meta_style),
         Paragraph("Phased camp wind-down only after utility restoration; archive audit logs for DDMA/SDRF review.", meta_style)],
    ]
    t_surge = Table(surge_rows, colWidths=[44 * mm, 66 * mm, 64 * mm])
    t_surge.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_surge)

    # SECTION 3: Step-by-Step Field Deployment & Effective Usage SOP (1 Page per resource)
    for r in spec["resources"]:
        story.append(PageBreak())
        rid = r["id"]
        cfg = rules_map.get(rid, {})
        label = cfg.get("display_label", rid.replace("_", " ").title())
        story.append(Paragraph(f"Section 3: Field Deployment & Usage SOP — {label} (resource_id: {rid})", h2_style))
        story.append(Paragraph(f"<b>3.1 Activation Criteria:</b> {r['activation']}", body_style))
        story.append(Paragraph(f"<b>3.2 Quantitative Sizing:</b> {r['sizing']}", body_style))
        story.append(Paragraph(f"<b>3.3 Complementary Resources & Crew Pairing:</b> Pair {rid} with {spec['complementary']} under Incident Commander (IC) tasking.", body_style))
        story.append(Paragraph("3.4 Sequential Field Deployment Workflow", h3_style))
        steps = [
            ("Step 1 — Pre-Dispatch Inspection & Kit Verification", r["sop"][0]),
            ("Step 2 — Site Assessment, Safe Siting & Buffer Control", r["sop"][1] if len(r["sop"]) > 1 else "Verify safe staging perimeter and hazard clearance before setup."),
            ("Step 3 — Setup, Calibration & Beneficiary Distribution", r["sop"][2] if len(r["sop"]) > 2 else "Execute distribution prioritizing vulnerable groups (infants, elderly, disabled)."),
            ("Step 4 — Shift Handover, Stock Logging & Escalation", r["sop"][3] if len(r["sop"]) > 3 else "Log consumption, remaining stock, and hand over cleanly to incoming shift."),
            ("Step 5 — Return / Demobilization Inspection", "Decontaminate, inspect for damage, restock consumables, and update warehouse inventory ledger."),
        ]
        for st_title, st_body in steps:
            story.append(Paragraph(f"<b>{st_title}:</b> {st_body}", body_style))

    # SECTION 4: Tactical Playbooks — Best Ways to Use Across Specific Scenarios (Page)
    story.append(PageBreak())
    story.append(Paragraph(f"Section 4: Tactical Playbooks — Best Ways to Use {mapped_ids} Across Scenarios", h2_style))
    story.append(Paragraph(
        "Field conditions during Indian monsoon floods, dense urban collapses, hill landslides, and coastal cyclones require "
        "dynamic adaptation. Apply the scenario-specific tactical playbooks below to maximize life-safety impact:",
        body_style,
    ))
    for pb_title, pb_body in spec["playbooks"]:
        story.append(Paragraph(f"4.x Scenario Playbook — {pb_title}", h3_style))
        story.append(Paragraph(pb_body, body_style))
    story.append(Paragraph("4.5 Vulnerable-Population Priority Protocol", h3_style))
    story.append(Paragraph(
        "Across all scenarios, field teams must prioritize: (1) trapped or acutely injured casualties, (2) pregnant/lactating women "
        "and infants, (3) elderly and persons with disabilities (NDMA Disability-Inclusive DRR 2019), and (4) chronic-care patients "
        "requiring uninterrupted medication or power-dependent medical support.",
        body_style,
    ))

    # SECTION 5: Field Quality Assurance, Maintenance & Rapid Checklists (Page)
    story.append(PageBreak())
    story.append(Paragraph(f"Section 5: Field Quality Assurance, Maintenance & Rapid Checklists ({mapped_ids})", h2_style))
    story.append(Paragraph("5.1 Pre-Deployment & On-Site QA Inspection Matrix", h3_style))
    qa_rows = [[Paragraph("<b>QA Parameter</b>", meta_style), Paragraph("<b>Frequency</b>", meta_style), Paragraph("<b>Acceptance Standard</b>", meta_style), Paragraph("<b>Corrective Action</b>", meta_style)]]
    for q_param, q_freq, q_std, q_act in spec["qa_checks"]:
        qa_rows.append([Paragraph(q_param, meta_style), Paragraph(q_freq, meta_style), Paragraph(q_std, meta_style), Paragraph(q_act, meta_style)])
    t_qa = Table(qa_rows, colWidths=[38 * mm, 32 * mm, 50 * mm, 54 * mm])
    t_qa.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(t_qa)
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph("5.2 Rapid Pre-Dispatch Checklist", h3_style))
    for item in [
        "[ ] Verify exact resource_id, unit, and quantity against AASHRAY Resource Engine allocation manifest.",
        "[ ] Confirm expiry dates, batch integrity, and weather-proof packaging before loading onto responder vehicle.",
        "[ ] Verify Route Engine corridor clearance (avoiding BLOCKED/REJECTED hazard segments) and responder VHF check-in.",
        "[ ] Confirm staging handoff contact at District EOC / Incident Command Post.",
    ]:
        story.append(Paragraph(item, body_style))

    # SECTION 6 & 7: Safety Contraindications, Multi-Agency IRS/UDMA Coordination & Official Citations (Page)
    story.append(PageBreak())
    story.append(Paragraph(f"Section 6: Safety Contraindications, Multi-Agency Coordination & Policy Boundaries ({mapped_ids})", h2_style))
    story.append(Paragraph(f"<b>MANDATORY STOP-WORK / DO-NOT-DEPLOY RULES:</b> {spec['contraindications']}", callout_style))
    story.append(Paragraph("6.1 Inter-Agency Command & Statutory Governance", h3_style))
    story.append(Paragraph(
        "Operations execute under the NDMA Incident Response System (IRS): the District Incident Commander (IC) coordinates "
        "Operations, Planning, and Logistics sections linked to the District Emergency Operations Center (EOC, Oct 2024 Guidelines). "
        "In urban jurisdictions, Urban Disaster Management Authorities (UDMAs constituted under the Disaster Management Amendment "
        "Act, 2025) coordinate municipal utilities, DISCOM power isolation, and NDRF/SDRF tactical deployments. Financial relief "
        "claims (such as cash_assistance) are strictly excluded from physical field dispatch and routed via MHA SDRF/NDRF DBT norms.",
        body_style,
    ))
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph("Section 7: Verified Official Government Citations & Technical Reference Table", h2_style))
    cit_rows = [[Paragraph("<b>Official Publication Title</b>", meta_style), Paragraph("<b>Authority</b>", meta_style), Paragraph("<b>Date</b>", meta_style), Paragraph("<b>Operational Requirement Derived</b>", meta_style)]]
    for c_title, c_auth, c_date, c_req in spec["citations"]:
        cit_rows.append([Paragraph(c_title, meta_style), Paragraph(c_auth, meta_style), Paragraph(c_date, meta_style), Paragraph(c_req, meta_style)])
    t_cit = Table(cit_rows, colWidths=[56 * mm, 28 * mm, 20 * mm, 70 * mm])
    t_cit.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(t_cit)

    doc.build(story)
    return out_path


def main():
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8")).get("resources", {})
    covered = set()
    for spec in PDF_SPECS:
        path = build_pdf(spec, rules)
        for r in spec["resources"]:
            covered.add(r["id"])
        print(f"Built {spec['filename']} ({path.stat().st_size} bytes)")
    missing = sorted(set(rules.keys()) - covered)
    print(f"Total PDFs: {len(PDF_SPECS)} | Coverage: {len(covered)}/{len(rules)} | Missing: {missing}")
    assert not missing


if __name__ == "__main__":
    main()
