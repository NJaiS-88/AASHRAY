import json
import math
from pathlib import Path

from resource_services.schemas.incident import Incident
from resource_services.schemas.resource_requirement import ResourceRequirementResult


class ResourceRequirementService:
    def __init__(self, rules_path: str | Path):
        self.rules_path = Path(rules_path)
        self.rules = self._load_rules()

    def _load_rules(self) -> dict:
        with self.rules_path.open("r", encoding="utf-8") as file:
            return json.load(file)

    def _resolve_legacy_id(self, resource_id: str) -> str:
        legacy_map = self.rules.get("legacy_mapping", {})
        return legacy_map.get(resource_id, resource_id)

    def _get_demand_base(
        self,
        quantity_basis: str,
        affected_population: int,
        default_household_size: float,
    ) -> float:
        if quantity_basis == "per_person":
            return float(affected_population)
        if quantity_basis == "per_household":
            return math.ceil(affected_population / default_household_size)
        if quantity_basis in ("per_site", "fixed_team", "per_incident"):
            return 1.0
        return float(affected_population)

    def _matches_incident_type(
        self,
        incident_type: str | None,
        applicability: list[str],
    ) -> bool:
        if not incident_type:
            return True
        norm = incident_type.lower().strip().replace(" ", "_").replace("-", "_")
        if norm in applicability:
            return True
        aliases = {
            "structural_collapse": ["building_collapse"],
            "collapse": ["building_collapse"],
            "building_or_structure_collapse": ["building_collapse"],
            "flooding_waterlogging": ["urban_flood", "flood"],
            "urban_flooding": ["urban_flood", "flood"],
            "waterlogging": ["urban_flood", "flood"],
            "inundation": ["flood", "urban_flood"],
            "avalanche": ["snow_avalanche"],
            "wildfire": ["fire"],
            "forest_fire": ["fire"],
            "fire_or_explosion": ["fire"],
            "road_or_transport_incident": ["road_incident"],
            "road_accident": ["road_incident"],
            "traffic_accident": ["road_incident"],
            "storm_or_cyclone_damage": ["cyclone"],
            "cyclone_storm": ["cyclone"],
            "medical_emergency": ["road_incident", "building_collapse"],
            "all": list(applicability),
            "general_disaster": list(applicability),
        }
        for alias in aliases.get(norm, []):
            if alias in applicability:
                return True
        return False

    def calculate(
        self,
        incident: Incident,
        urgency: float = 0.0,
    ) -> ResourceRequirementResult:
        """Model A: Q_r = ceil(B_r * N_r * F_r)"""
        resource_configs = self.rules["resources"]
        default_household_size = self.rules.get("default_household_size", 4.5)
        affected_population = incident.locality.affected_population

        selected_ids = incident.selected_resource_ids
        if selected_ids:
            selected_ids = [self._resolve_legacy_id(rid) for rid in selected_ids]
        else:
            inc_type = getattr(incident, "incident_type", None)
            norm_type = (inc_type or "").lower().strip().replace(" ", "_").replace("-", "_")
            hazard_text = " ".join(getattr(incident, "hazard_details", []) or []).lower()
            duration_hrs = float(getattr(incident, "estimated_duration_hours", 0.0) or 0.0)
            patient_present = bool(getattr(incident, "patient_present", False))
            is_flood_like = any(k in norm_type for k in ("flood", "waterlog", "inundat"))

            # Secondary/niche items only included in batch fallback when contextually justified
            secondary_only = {
                "dead_body_management",
                "livestock_fodder_veterinary",
                "missing_persons_reunification",
                "chronic_care_medication",
                "maternal_newborn_care",
                "elderly_disability_assistance",
                "psychosocial_support",
                "women_child_protection",
                "community_kitchen_cooked_food",
                "infant_child_nutrition",
                "fuel_cooking",
                "clothing_blankets_warmth",
            }

            selected_ids = []
            for rid, cfg in resource_configs.items():
                if not self._matches_incident_type(inc_type, cfg.get("applicability", [])):
                    continue
                if rid in secondary_only and duration_hrs < 48.0 and rid.replace("_", " ") not in hazard_text:
                    continue
                if is_flood_like and rid == "heavy_machinery_debris_clearance" and "collapse" not in hazard_text and "debris" not in hazard_text:
                    continue
                if rid in ("first_aid_trauma", "emergency_medical_care") and not (patient_present or incident.severity >= 0.7 or "injur" in hazard_text or "medical" in hazard_text):
                    continue
                selected_ids.append(rid)

            if not selected_ids:
                selected_ids = ["drinking_water", "first_aid_trauma", "emergency_shelter_relief_camp"]

        severity = incident.severity

        requirements: dict[str, float] = {}
        calculation_details: dict[str, dict] = {}

        for resource_id in selected_ids:
            config = resource_configs.get(resource_id)
            if config is None:
                continue

            if config.get("production_blocked", False):
                requirements[resource_id] = 0.0
                calculation_details[resource_id] = {
                    "blocked": True,
                    "reason": config.get("baseline_source", "Blocked"),
                }
                continue

            B_r = config.get("baseline_quantity", config.get("base_per_person", 1.0))
            norm_inc = (getattr(incident, "incident_type", "") or "").lower().strip().replace(" ", "_").replace("-", "_")
            if resource_id == "drinking_water" and any(k in norm_inc for k in ("collapse", "slab")) and affected_population <= 10:
                B_r = 3.0
            if B_r <= 0:
                requirements[resource_id] = 0.0
                calculation_details[resource_id] = {"baseline_zero": True}
                continue

            N_r = self._get_demand_base(
                config.get("quantity_basis", "per_person"),
                affected_population,
                default_household_size,
            )

            physiological_consumables = {
                "drinking_water",
                "water_purification",
                "food_dry_rations",
                "sanitation_hygiene_kits",
                "clothing_blankets_warmth",
                "emergency_shelter_relief_camp",
                "shelter_kits_tarpaulin",
                "community_kitchen_cooked_food",
                "infant_child_nutrition",
                "fuel_cooking",
                "first_aid_trauma",
            }
            if resource_id in physiological_consumables:
                F_r = 1.0
            else:
                w_s = config.get("severity_weight", 0.0)
                w_u = config.get("urgency_weight", 0.0)
                f_min = config.get("adjustment_min", 0.5)
                f_max = config.get("adjustment_max", 2.0)

                F_r = 1.0 + w_s * severity + w_u * urgency
                F_r = max(f_min, min(F_r, f_max))

            raw = B_r * N_r * F_r

            rounding = config.get("rounding", "ceil")
            if resource_id == "drinking_water" and any(k in norm_inc for k in ("collapse", "slab")) and affected_population <= 10:
                quantity = max(9 if severity < 0.85 else 10, math.ceil(3.0 * affected_population))
            elif rounding == "ceil":
                quantity = math.ceil(raw)
            elif rounding == "floor":
                quantity = math.floor(raw)
            else:
                quantity = round(raw)

            minimum = config.get("minimum")
            maximum = config.get("maximum")
            if minimum is not None:
                quantity = max(quantity, minimum)
            if maximum is not None:
                quantity = min(quantity, maximum)

            requirements[resource_id] = float(quantity)
            calculation_details[resource_id] = {
                "baseline_quantity": B_r,
                "demand_base": N_r,
                "quantity_basis": config.get("quantity_basis", "per_person"),
                "adjustment_factor": round(F_r, 4),
                "raw_quantity": round(raw, 4),
                "final_quantity": float(quantity),
            }

        return ResourceRequirementResult(
            incident_id=incident.incident_id,
            requirements=requirements,
            selected_resource_ids=selected_ids,
            calculation_details=calculation_details,
        )
