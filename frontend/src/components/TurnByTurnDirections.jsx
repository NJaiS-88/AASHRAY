import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  RotateCcw,
  Navigation,
  MapPin,
  Clock
} from 'lucide-react';

function getManeuverIcon(maneuver = '') {
  const m = String(maneuver).toUpperCase();
  if (m.includes('LEFT')) {
    return <CornerUpLeft className="w-4 h-4 text-indigo-600 shrink-0" />;
  }
  if (m.includes('RIGHT')) {
    return <CornerUpRight className="w-4 h-4 text-indigo-600 shrink-0" />;
  }
  if (m.includes('UTURN') || m.includes('U_TURN')) {
    return <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (m.includes('STRAIGHT') || m.includes('DEPART')) {
    return <ArrowUp className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  return <Navigation className="w-4 h-4 text-slate-500 shrink-0" />;
}

function formatStepDistance(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function formatStepDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds) || seconds <= 0) return '';
  const mins = Math.round(seconds / 60);
  if (mins < 1) return `${seconds} s`;
  return `${mins} min`;
}

/**
 * Turn-by-Turn Directions Panel
 * Renders ordered navigation steps returned by Google Routes API.
 */
export default function TurnByTurnDirections({
  steps = [],
  routeLabel = 'Selected Route',
  emptyMessage = 'No turn-by-turn navigation steps available for this route.'
}) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-slate-200 bg-white text-xs text-slate-500 flex items-center gap-2">
        <Navigation className="w-4 h-4 text-slate-400 shrink-0" />
        <span>{emptyMessage}</span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Navigation className="w-4 h-4 text-indigo-600" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Turn-by-Turn Directions — {routeLabel}
          </span>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          {steps.length} step{steps.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
        {steps.map((step, idx) => (
          <div key={step.stepIndex ?? idx} className="px-4 py-3 flex items-start gap-3 hover:bg-slate-50/70 transition">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              {getManeuverIcon(step.maneuver)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-slate-900 leading-snug">
                {step.instructions || `Proceed (${step.maneuver || 'continue'})`}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-mono text-slate-500">
                {step.distanceMeters > 0 && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    {formatStepDistance(step.distanceMeters)}
                  </span>
                )}
                {step.staticDurationSeconds > 0 && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {formatStepDuration(step.staticDurationSeconds)}
                  </span>
                )}
                {step.maneuver && step.maneuver !== 'MANEUVER_UNSPECIFIED' && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                    {step.maneuver}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
