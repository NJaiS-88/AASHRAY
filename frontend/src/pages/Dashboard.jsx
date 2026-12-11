import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import useAuthStore from '../store/useAuthStore';
import MapComponent from '../components/MapComponent';
import CameraCapture from '../components/CameraCapture';
import LiveMissionTrackerMap from '../components/LiveMissionTrackerMap';

const WHISPER_URL = import.meta.env.VITE_WHISPER_API_URL;

class LiveMapErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('LiveMissionTrackerMap render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          Live tracking unavailable for archived mission.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function Dashboard() {
  const [text, setText] = useState('');
  const composerRef = useRef(null);
  const [text2, setText2] = useState('');
  const [text3, setText3] = useState('');
  const [showExtraInputs, setShowExtraInputs] = useState(false);
  const [activeReport, setActiveReport] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  
  // Location state
  const [location, setLocation] = useState(null);
  const [localityLabel, setLocalityLabel] = useState('');
  const geoCacheRef = useRef(new Map());
  const [dispatchStep, setDispatchStep] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(null);

  // UI States
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  
  // Entries history
  const [entries, setEntries] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [submitError, setSubmitError] = useState(null);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingIntervalRef = useRef(null);
  const chatEndRef = useRef(null);
  
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'admin';

  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [clearError, setClearError] = useState(null);

  const handleClearConversations = async () => {
    try {
      setIsClearing(true);
      setClearError(null);
      const res = await axiosClient.delete('/entries');
      if (res.data?.status === 'success' || res.status === 200) {
        setConversations([]);
        setEntries([]);
        setActiveConversationId(null);
        setShowClearModal(false);
      } else {
        setClearError(res.data?.message || 'Failed to clear conversations');
      }
    } catch (err) {
      console.error('Failed to clear conversations:', err);
      setClearError(err.response?.data?.message || err.message || 'Failed to clear conversations');
    } finally {
      setIsClearing(false);
    }
  };

  // Fetch conversations list
  const fetchConversations = async () => {
    try {
      const res = await axiosClient.get('/entries/conversations');
      const convList = res.data || [];
      setConversations(convList);
      return convList;
    } catch (err) {
      console.error('Failed to fetch conversations:', err);
      return [];
    }
  };

  // Fetch entries (thread-scoped or default)
  const fetchEntries = async (convId = null) => {
    try {
      setLoadingHistory(true);
      const targetId = convId !== null ? convId : activeConversationId;
      const url = targetId ? `/entries?conversationId=${encodeURIComponent(targetId)}` : '/entries';
      const res = await axiosClient.get(url);
      setEntries(res.data || []);
    } catch (err) {
      console.error('Failed to fetch entries:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSelectConversation = (convId) => {
    setActiveConversationId(convId);
    fetchEntries(convId);
  };

  const handleNewChat = () => {
    setActiveConversationId(null);
    setEntries([]);
  };

  const [generatingRagId, setGeneratingRagId] = useState(null);
  const [clarificationInputs, setClarificationInputs] = useState({});
  const [submittingClarifyId, setSubmittingClarifyId] = useState(null);

  useEffect(() => {
    if (!isSubmitting && !submittingClarifyId) {
      setDispatchStep(0);
      return;
    }
    setDispatchStep(1);
    const t1 = setTimeout(() => setDispatchStep(2), 750);
    const t2 = setTimeout(() => setDispatchStep(3), 1600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isSubmitting, submittingClarifyId]);

  useEffect(() => {
    if (!location?.lat || !location?.lng) return;
    const key = `${location.lat.toFixed(2)},${location.lng.toFixed(2)}`;
    if (geoCacheRef.current.has(key)) {
      setLocalityLabel(geoCacheRef.current.get(key));
      return;
    }
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${location.lat}&lon=${location.lng}&zoom=14`, {
      signal: ctrl.signal,
      headers: { 'Accept-Language': 'en' }
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const a = data.address || {};
        const city = a.suburb || a.neighbourhood || a.city || a.town || a.village || a.county || '';
        const state = a.state || '';
        const label = [city, state].filter(Boolean).join(', ');
        if (label) {
          geoCacheRef.current.set(key, label);
          setLocalityLabel(label);
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [location?.lat, location?.lng]);
  const [populationInputs, setPopulationInputs] = useState({});
  const [populationErrors, setPopulationErrors] = useState({});
  const [selectedHazards, setSelectedHazards] = useState({});
  const [selectedChips, setSelectedChips] = useState({});
  const [selectedTimeSince, setSelectedTimeSince] = useState({});

  const handleGenerateRag = async (entryId) => {
    try {
      setGeneratingRagId(entryId);
      const res = await axiosClient.post(`/entries/${entryId}/rag`);
      if (res.data) {
        setEntries((prev) => prev.map((e) => (e._id === entryId ? res.data : e)));
      }
    } catch (err) {
      console.error('Failed to generate RAG plan:', err);
    } finally {
      setGeneratingRagId(null);
    }
  };

  const handleClarifySubmit = async (entryId) => {
    const text = (clarificationInputs[entryId] || '').trim();
    const rawPop = populationInputs[entryId];
    let parsedPop = undefined;
    if (rawPop !== undefined && rawPop !== null && String(rawPop).trim() !== '') {
      parsedPop = parseInt(rawPop, 10);
      if (isNaN(parsedPop) || parsedPop <= 0) {
        setPopulationErrors((prev) => ({ ...prev, [entryId]: 'Please enter a valid positive number (> 0)' }));
        return;
      }
    }
    setPopulationErrors((prev) => ({ ...prev, [entryId]: null }));

    const hazardType = selectedHazards[entryId] || undefined;
    const chips = selectedChips[entryId] || [];
    const timeSince = selectedTimeSince[entryId] || undefined;
    const entryObj = entries.find((e) => e._id === entryId);
    const fallbackPop = entryObj?.intakeRecord?.affected_population;
    const effectivePop = parsedPop !== undefined ? parsedPop : (fallbackPop && fallbackPop > 0 ? fallbackPop : undefined);

    if (!text && effectivePop === undefined && !hazardType && chips.length === 0 && !timeSince) {
      return;
    }

    try {
      setSubmittingClarifyId(entryId);
      const res = await axiosClient.post(`/entries/${entryId}/clarify`, {
        clarification: text,
        affected_population: effectivePop,
        incident_type: hazardType,
        hazard_details: chips,
        time_since_incident: timeSince
      });
      if (res.data) {
        setEntries((prev) => prev.map((e) => (e._id === entryId ? res.data : e)));
        if (res.data.resourceEngineReport?.error) {
          setPopulationErrors((prev) => ({
            ...prev,
            [entryId]: res.data.resourceEngineReport.message || 'Dispatch could not complete. Please verify location and try again.'
          }));
          return;
        }
        setClarificationInputs((prev) => ({ ...prev, [entryId]: '' }));
        setPopulationInputs((prev) => ({ ...prev, [entryId]: '' }));
        setSelectedHazards((prev) => ({ ...prev, [entryId]: undefined }));
        setSelectedChips((prev) => ({ ...prev, [entryId]: [] }));
        setSelectedTimeSince((prev) => ({ ...prev, [entryId]: undefined }));
      }
    } catch (err) {
      console.error('Failed to submit clarification:', err);
      setPopulationErrors((prev) => ({
        ...prev,
        [entryId]: err.response?.data?.message || (err.code === 'ECONNABORTED' ? 'Dispatch request timed out. Please try again.' : 'Failed to submit clarification. Please try again.')
      }));
    } finally {
      setSubmittingClarifyId(null);
    }
  };

  const renderClarificationBox = (entry) => {
    const rawPlan = entry.ragReport?.plan || entry.ragReport;
    const questions = entry.intakeRecord?.clarifying_questions?.length 
      ? entry.intakeRecord.clarifying_questions 
      : (entry.ragReport?.clarifying_questions?.length 
          ? entry.ragReport.clarifying_questions 
          : (rawPlan?.clarifying_questions || []));

    const detectedType = entry.intakeRecord?.incident_type || entry.ragReport?.intake_record?.incident_type || 'other_or_unknown';
    const activeHazard = selectedHazards[entry._id] || (detectedType !== 'other_or_unknown' ? detectedType : null);
    const existingPop = entry.intakeRecord?.affected_population;
    const popError = populationErrors[entry._id];

    const hazardChoices = [
      { label: 'Flooding / Waterlogging', value: 'flooding_waterlogging' },
      { label: 'Building Collapse', value: 'building_collapse' },
      { label: 'Fire / Explosion', value: 'fire' },
      { label: 'Landslide / Mudslide', value: 'landslide' },
      { label: 'Road Accident', value: 'road_accident' },
      { label: 'Medical Emergency', value: 'medical_emergency' }
    ];

    const hazardDetailChips = {
      flooding_waterlogging: [
        'Water level rising rapidly',
        'People stranded on roof / upper floor',
        'Road access submerged / blocked',
        'Power lines / transformers submerged'
      ],
      building_collapse: [
        'People trapped under roof/slab',
        'Conscious / responsive victims',
        'Active bleeding / severe injuries',
        'Gas leak / live wires / no electricity'
      ],
      cyclone_storm: [
        'Roofs / shelters damaged',
        'People stranded without power',
        'Fallen trees / blocked roads',
        'Flooding / storm surge'
      ],
      fire: [
        'Active blaze spreading rapidly',
        'People trapped inside by heavy smoke',
        'Gas cylinders / chemicals nearby',
        'Stairwell access blocked'
      ],
      landslide: [
        'Mud and rock blocking roadway',
        'Houses buried / structurally damaged',
        'Active slope movement'
      ],
      road_accident: [
        'Passengers trapped inside vehicle',
        'Multi-vehicle highway collision',
        'Fuel leak hazard'
      ],
      medical_emergency: [
        'Severe bleeding / trauma',
        'Patient unconscious / unresponsive',
        'Breathing difficulty'
      ]
    };

    const activeChips = activeHazard && hazardDetailChips[activeHazard] ? hazardDetailChips[activeHazard] : [];

    return (
      <div className="mt-3 p-4 bg-amber-50/90 border border-amber-300 rounded-xl text-amber-950 text-xs space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-amber-900 font-sans font-semibold text-xs tracking-tight">
            <span>⚠️</span> Clarification Needed (Orchestration Paused)
          </span>
          <span className="text-[10px] bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded font-semibold">
            Missing Operational Details
          </span>
        </div>

        <p className="text-[11px] text-amber-900/90 leading-relaxed">
          Please clarify the genuinely missing information below so emergency dispatch can mobilize the exact required equipment:
        </p>

        {questions.length > 0 && (
          <div className="space-y-1.5 bg-white/95 p-3 rounded-lg border border-amber-200 shadow-2xs">
            <div className="text-[10px] uppercase font-bold text-amber-800 font-mono">Missing Information Questions:</div>
            <ul className="list-disc list-inside space-y-1 text-[11px] text-zinc-800 font-medium">
              {questions.map((q, qIdx) => (
                <li key={qIdx}>{q}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Affected Population Section (Always inline-editable, pre-filled if extracted) */}
        {existingPop ? (
          <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-900 text-[11px] font-medium space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
              <span>Affected Population (Extracted from report):</span>
              <input
                type="number"
                min="1"
                step="1"
                value={populationInputs[entry._id] ?? existingPop}
                onChange={(e) => {
                  const val = e.target.value;
                  setPopulationInputs((prev) => ({ ...prev, [entry._id]: val }));
                  if (populationErrors[entry._id]) {
                    setPopulationErrors((prev) => ({ ...prev, [entry._id]: null }));
                  }
                }}
                className="w-24 bg-white border border-emerald-400 rounded-md px-2 py-1 text-xs text-zinc-900 focus:outline-none focus:border-emerald-600 font-mono font-semibold"
              />
              <span>people</span>
            </div>
            {popError && (
              <p className="text-[10px] text-red-600 font-semibold">{popError}</p>
            )}
          </div>
        ) : (
          <div className="p-3 bg-white/95 border border-amber-200 rounded-lg space-y-1.5 shadow-2xs">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-900 font-mono">
              Estimated Affected Population <span className="text-red-600">*</span>:
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                step="1"
                placeholder="e.g. 5, 20, 100"
                value={populationInputs[entry._id] ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setPopulationInputs((prev) => ({ ...prev, [entry._id]: val }));
                  if (populationErrors[entry._id]) {
                    setPopulationErrors((prev) => ({ ...prev, [entry._id]: null }));
                  }
                }}
                className="w-36 bg-amber-50/40 border border-amber-300 rounded-md px-2.5 py-1.5 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-amber-600 font-mono font-semibold"
              />
              <span className="text-[11px] text-amber-900">persons in immediate danger / needing evacuation</span>
            </div>
            {popError && (
              <p className="text-[10px] text-red-600 font-semibold">{popError}</p>
            )}
          </div>
        )}

        {/* Time Since Incident Started */}
        <div className="space-y-1.5 pt-0.5">
          <span className="text-[10px] text-amber-900 font-bold uppercase tracking-wider font-mono">
            Time Since Incident Started:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {['Just now (< 30 mins)', '1–3 hours', '3–12 hours', '> 12 hours'].map((tOpt) => {
              const isTimeSel = selectedTimeSince[entry._id] === tOpt;
              return (
                <button
                  key={tOpt}
                  type="button"
                  onClick={() => setSelectedTimeSince((prev) => ({ ...prev, [entry._id]: isTimeSel ? undefined : tOpt }))}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer border ${
                    isTimeSel
                      ? 'bg-amber-700 text-white border-amber-800 shadow-xs'
                      : 'bg-white hover:bg-amber-100/70 text-amber-950 border-amber-300 shadow-2xs'
                  }`}
                >
                  {isTimeSel ? '✓ ' : ''}{tOpt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Context-Aware Quick Selection */}
        {!activeHazard && (
          <div className="space-y-1.5 pt-0.5">
            <span className="text-[10px] text-amber-900 font-bold uppercase tracking-wider font-mono">
              Select Incident Hazard Type:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {hazardChoices.map((h) => (
                <button
                  key={h.value}
                  type="button"
                  onClick={() => setSelectedHazards((prev) => ({ ...prev, [entry._id]: h.value }))}
                  className="px-2.5 py-1 bg-white hover:bg-amber-100 border border-amber-300 hover:border-amber-400 rounded-md text-[11px] text-amber-950 font-medium transition-colors cursor-pointer shadow-2xs"
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeHazard && activeChips.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-amber-900 font-bold uppercase tracking-wider font-mono">
                Specific Hazard Indicators ({activeHazard.replace(/_/g, ' ')}):
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeChips.map((chip) => {
                const isSelected = (selectedChips[entry._id] || []).includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setSelectedChips((prev) => {
                        const cur = prev[entry._id] || [];
                        return {
                          ...prev,
                          [entry._id]: isSelected ? cur.filter((c) => c !== chip) : [...cur, chip]
                        };
                      });
                    }}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-amber-700 text-white border-amber-800 shadow-xs'
                        : 'bg-white hover:bg-amber-100/70 text-amber-950 border-amber-300 shadow-2xs'
                    }`}
                  >
                    {isSelected ? '✓ ' : '+ '} {chip}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Text Input & Submit */}
        <div className="pt-1 flex gap-2">
          <input
            type="text"
            placeholder="Type any additional situational details or confirm above..."
            value={clarificationInputs[entry._id] || ''}
            onChange={(e) => setClarificationInputs((prev) => ({ ...prev, [entry._id]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleClarifySubmit(entry._id);
              }
            }}
            className="flex-1 bg-white border border-amber-300 rounded-lg px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-amber-600 shadow-2xs"
          />
          <button
            type="button"
            disabled={submittingClarifyId === entry._id}
            onClick={() => handleClarifySubmit(entry._id)}
            className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold px-4 py-2 rounded-lg text-xs transition-colors cursor-pointer shrink-0 shadow-sm"
          >
            {submittingClarifyId === entry._id ? (dispatchStep === 1 ? '1. Analyzing report...' : dispatchStep === 2 ? '2. Matching rescue units...' : '3. Calculating route & ETA...') : 'Confirm Details & Orchestrate'}
          </button>
        </div>
      </div>
    );
  };


  const getResourceIcon = (resource) => {
    const r = resource?.toLowerCase() || '';
    if (r.includes('water_purif')) return '🧪';
    if (r.includes('drinking_water') || r === 'water') return '💧';
    if (r.includes('sanitation') || r.includes('hygiene')) return '🧼';
    if (r.includes('infant') || r.includes('child_nutrition')) return '🍼';
    if (r.includes('kitchen') || r.includes('cooked')) return '🍲';
    if (r.includes('fuel')) return '⛽';
    if (r.includes('fodder') || r.includes('livestock') || r.includes('veterinary')) return '🐄';
    if (r.includes('dry_rations') || r === 'food') return '🥫';
    if (r.includes('tarpaulin') || r.includes('shelter_kit')) return '🏕️';
    if (r.includes('shelter')) return '⛺';
    if (r.includes('blanket') || r.includes('warmth') || r === 'clothing') return '🧥';
    if (r.includes('cash') || r === 'money') return '💵';
    if (r.includes('boat')) return '🚤';
    if (r.includes('evacuation') || r.includes('transport')) return '🚑';
    if (r.includes('missing') || r.includes('reunification')) return '🔍';
    if (r.includes('search_and_rescue')) return '🛟';
    if (r.includes('trauma') || r.includes('first_aid')) return '🩹';
    if (r.includes('maternal') || r.includes('newborn')) return '🤰';
    if (r.includes('elderly') || r.includes('disability')) return '🦯';
    if (r.includes('psychosocial')) return '🧠';
    if (r.includes('medical_help')) return '🩺';
    if (r.includes('chronic')) return '💉';
    if (r.includes('vector') || r.includes('disease')) return '🦟';
    if (r.includes('medical_products') || r.includes('medicines')) return '💊';
    if (r.includes('machinery') || r.includes('debris') || r.includes('clearance')) return '🚜';
    if (r.includes('power') || r.includes('lighting')) return '⚡';
    if (r.includes('communication') || r.includes('warning')) return '📡';
    if (r.includes('protection')) return '🛡️';
    if (r.includes('dead_body')) return '🕊️';
    if (r === 'tools') return '🛠️';
    return '📦';
  };

  /**
   * Underlines exact benchmark sentences used to ground the operational instructions in retrieved PDF chunks.
   */
  const renderChunkWithUnderlinedBenchmarks = (chunkText, benchmarkSnippets = []) => {
    if (!chunkText) return null;
    const validSnippets = (benchmarkSnippets || [])
      .map(s => (s || '').trim())
      .filter(s => s.length >= 20);

    if (validSnippets.length === 0) {
      return <span className="text-zinc-600 font-serif leading-relaxed text-[11px]">{chunkText}</span>;
    }

    let segments = [{ text: chunkText, isBenchmark: false }];

    for (const snippet of validSnippets) {
      const nextSegments = [];
      for (const seg of segments) {
        if (seg.isBenchmark) {
          nextSegments.push(seg);
          continue;
        }
        const idx = seg.text.toLowerCase().indexOf(snippet.toLowerCase());
        if (idx !== -1) {
          const before = seg.text.slice(0, idx);
          const match = seg.text.slice(idx, idx + snippet.length);
          const after = seg.text.slice(idx + snippet.length);
          if (before) nextSegments.push({ text: before, isBenchmark: false });
          nextSegments.push({ text: match, isBenchmark: true });
          if (after) nextSegments.push({ text: after, isBenchmark: false });
        } else {
          nextSegments.push(seg);
        }
      }
      segments = nextSegments;
    }

    return (
      <div className="text-zinc-700 text-[11px] font-serif leading-relaxed space-y-1">
        <div>
          {segments.map((seg, sIdx) =>
            seg.isBenchmark ? (
              <span
                key={sIdx}
                className="underline decoration-red-600 decoration-2 font-semibold bg-red-100/80 text-zinc-950 px-1 py-0.5 rounded shadow-2xs border-b border-red-400 inline-block my-0.5"
                title="Exact benchmark SOP instruction extracted from this PDF passage"
              >
                {seg.text}
              </span>
            ) : (
              <span key={sIdx} className="text-zinc-600">{seg.text}</span>
            )
          )}
        </div>
        {validSnippets.length > 0 && (
          <div className="flex items-center gap-1 text-[9px] font-mono text-red-700 bg-red-50/90 border border-red-200/80 px-2 py-0.5 rounded-md w-fit mt-1">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-ping" />
            <span>Underlined text was used as authoritative benchmark grounding for operational instructions</span>
          </div>
        )}
      </div>
    );
  };

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSlowConnection, setIsSlowConnection] = useState(false);

  useEffect(() => {
    fetchConversations().then((convList) => {
      if (convList && convList.length > 0) {
        setActiveConversationId(convList[0].conversationId);
        fetchEntries(convList[0].conversationId);
      } else {
        fetchEntries(null);
      }
    });
    // Get initial location automatically
    getCurrentLocation();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const checkSpeed = () => {
      if (navigator.connection) {
        const conn = navigator.connection;
        setIsSlowConnection(conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g');
      }
    };

    checkSpeed();
    if (navigator.connection) {
      navigator.connection.addEventListener('change', checkSpeed);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (navigator.connection) {
        navigator.connection.removeEventListener('change', checkSpeed);
      }
    };
  }, []);

  // Scroll to bottom on entries change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries, isSubmitting]);

  // Audio recording timer helper
  useEffect(() => {
    if (isRecording) {
      recordingIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(recordingIntervalRef.current);
      setRecordingSeconds(0);
    }
    return () => clearInterval(recordingIntervalRef.current);
  }, [isRecording]);

  const handleLogout = async () => {
    try {
      await axiosClient.post('/auth/logout');
      logout();
      navigate('/');
    } catch (err) {
      console.error('Logout failed', err);
    }
  };

  // Get current location using geolocation API
  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation not supported');
      return;
    }
    setLocating(true);
    setLocationError(null);
    
    const options = { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      (err) => {
        console.warn('High accuracy geolocation failed, trying standard accuracy...', err);
        // Fallback to standard/lower accuracy
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setLocating(false);
          },
          (fallbackErr) => {
            console.error('Fallback geolocation failed:', fallbackErr);
            setLocationError('Location blocked or unavailable. Please check permissions.');
            setLocating(false);
          },
          { enableHighAccuracy: false, timeout: 12000 }
        );
      },
      options
    );
  };

  // Live processing states for audio & image
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [audioStatusText, setAudioStatusText] = useState('');
  const [imageStatusText, setImageStatusText] = useState('');
  const [transcribedAudioText, setTranscribedAudioText] = useState('');
  const [imageCaptionText, setImageCaptionText] = useState('');

  // Promise refs to track background tasks if user clicks Send before background tasks complete
  const audioPromiseRef = useRef(null);
  const imagePromiseRef = useRef(null);

  // Process Audio immediately when recorded
  const processAudioBlob = (blob) => {
    if (!blob) return;
    setIsProcessingAudio(true);
    setAudioStatusText('Audio being processed...');
    
    audioPromiseRef.current = (async () => {
      try {
        const res = await fetch(WHISPER_URL, {
          method: 'POST',
          body: blob,
        });
        if (res.ok) {
          const data = await res.json();
          const transcript = data.transcription || '';
          setTranscribedAudioText(transcript);
          setAudioStatusText('Audio processed ✓');
          setText3(prev => prev ? prev + ' ' + transcript : transcript);
          return transcript;
        } else {
          setAudioStatusText('Audio processing failed ✕');
          return '';
        }
      } catch (err) {
        console.error('Whisper API call failed:', err);
        setAudioStatusText('Audio processing failed ✕');
        return '';
      } finally {
        setIsProcessingAudio(false);
      }
    })();
  };

  // Process Image immediately when captured
  const processCapturedImage = (dataUrl) => {
    if (!dataUrl) return;
    setIsProcessingImage(true);
    setImageStatusText('Image being processed...');
    
    imagePromiseRef.current = (async () => {
      try {
        const mlUrl = import.meta.env.VITE_ML_SERVICE_URL || 'http://localhost:5001';
        const res = await fetch(`${mlUrl}/caption-image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: dataUrl }),
        });
        if (res.ok) {
          const data = await res.json();
          const caption = data.caption || '';
          setImageCaptionText(caption);
          setImageStatusText('Image processed ✓');
          return caption;
        } else {
          setImageStatusText('Image processing failed ✕');
          return '';
        }
      } catch (err) {
        console.error('Image captioning call failed:', err);
        setImageStatusText('Image processing failed ✕');
        return '';
      } finally {
        setIsProcessingImage(false);
      }
    })();
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];
      
      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        // Start background processing immediately!
        processAudioBlob(blob);
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Microphone access denied', err);
      alert('Could not access microphone.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
  };

  const handleImageCaptured = (dataUrl) => {
    setImageUrl(dataUrl);
    // Start background processing immediately!
    processCapturedImage(dataUrl);
  };

  const handleSubmit = async (e, overrideText = null) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    const submitText = overrideText !== null ? String(overrideText) : text;
    if (!submitText.trim() && !text2.trim() && !text3.trim() && !imageUrl && !audioBlob) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      let finalAudioText = transcribedAudioText;
      let finalImageCaption = imageCaptionText;

      // If user hit submit while audio is still processing, wait with a short timeout
      if (audioPromiseRef.current) {
        try {
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(''), 3000));
          const result = await Promise.race([audioPromiseRef.current, timeoutPromise]);
          if (result) finalAudioText = result;
        } catch (e) {
          console.warn('Audio promise race caught:', e);
        }
      }

      // If user hit submit while image is still processing, wait with a short timeout
      if (imagePromiseRef.current) {
        try {
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(''), 3000));
          const result = await Promise.race([imagePromiseRef.current, timeoutPromise]);
          if (result) finalImageCaption = result;
        } catch (e) {
          console.warn('Image promise race caught:', e);
        }
      }

      // Convert audio blob to base64 for database payload
      let audioBase64 = '';
      if (audioBlob) {
        audioBase64 = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.readAsDataURL(audioBlob);
        });
      }

      // Send entry to backend with latest processed audioText and imageCaption
      const payload = {
        text: submitText.trim(),
        text1: submitText.trim(),
        text2: text2.trim(),
        text3: text3.trim() || finalAudioText,
        image: imageUrl || '',
        audio: audioBase64,
        audioText: finalAudioText,
        imageCaption: finalImageCaption,
        location: location,
        conversationId: activeConversationId || undefined,
        clientTimestamp: new Date().toISOString(),
      };

      const res = await axiosClient.post('/entries', payload);
      const created = res.data;
      if (created && created.conversationId) {
        setActiveConversationId(created.conversationId);
        await fetchEntries(created.conversationId);
      } else {
        await fetchEntries(activeConversationId);
      }
      await fetchConversations();

      // Reset prompt input elements & promise refs
      setText('');
      if (composerRef.current) composerRef.current.style.height = '78px';
      setText2('');
      setText3('');
      setImageUrl(null);
      setAudioBlob(null);
      setAudioUrl(null);
      setAudioStatusText('');
      setImageStatusText('');
      setTranscribedAudioText('');
      setImageCaptionText('');
      audioPromiseRef.current = null;
      imagePromiseRef.current = null;
    } catch (err) {
      console.error('Failed to submit message:', err);
      const errMsg = err.response?.data?.message || err.message || 'Failed to submit message. Please check backend connection.';
      setSubmitError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };
  const formatTime = (sec) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="flex h-screen overflow-hidden relative" style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', fontFamily: 'var(--font-body)' }}>
      {/* Sidebar for chat history */}
      <div 
        className={`fixed inset-y-0 left-0 z-40 w-64 flex flex-col transform transition-transform duration-300 ease-in-out md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border)' }}
      >
        <div className="p-4 flex justify-between items-center" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
          <span className="font-bold text-sm tracking-wider" style={{ color: 'var(--brand)', fontFamily: 'var(--font-headline)' }}>AASHRAY</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleNewChat}
              title="Start a new emergency conversation"
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
              style={{ background: 'var(--brand)', color: '#ffffff', border: 'none' }}
            >
              <span>+ New Chat</span>
            </button>
            <button 
              onClick={() => setSidebarOpen(false)}
              className="p-1.5 hover:bg-zinc-100 rounded-lg text-zinc-500 hover:text-zinc-900 md:hidden"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Conversation Threads List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--muted-text)' }}>
              Conversations ({conversations.length})
            </span>
            {conversations.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setClearError(null);
                  setShowClearModal(true);
                }}
                title="Clear conversations"
                className="text-[10px] font-semibold flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                <span>Clear</span>
              </button>
            )}
          </div>
          {loadingHistory && conversations.length === 0 ? (
            <div className="text-xs text-zinc-400 px-2 font-mono">Loading threads...</div>
          ) : conversations.length === 0 ? (
            <div className="text-xs text-zinc-400 px-2 italic font-mono">No previous threads</div>
          ) : (
            conversations.map((conv) => {
              const isActive = activeConversationId === conv.conversationId;
              const isClarify = conv.status === 'NEEDS_CLARIFICATION';
              return (
                <button
                  key={conv.conversationId}
                  onClick={() => handleSelectConversation(conv.conversationId)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition-all flex flex-col gap-1 border cursor-pointer ${
                    isActive
                      ? 'shadow-sm'
                      : 'hover:bg-zinc-100/80 border-transparent text-zinc-600'
                  }`}
                  style={{
                    background: isActive ? 'var(--brand-light, #EFF6FF)' : 'transparent',
                    borderColor: isActive ? 'var(--brand)' : 'transparent',
                    color: isActive ? 'var(--brand)' : 'inherit'
                  }}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="font-semibold truncate text-xs" style={{ color: isActive ? 'var(--brand)' : 'var(--heading-text)' }}>
                      {conv.conversationTitle}
                    </span>
                    {isClarify ? (
                      <span className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded">Clarify</span>
                    ) : (
                      <span className="shrink-0 text-[9px] font-mono opacity-60">{conv.messageCount} msg</span>
                    )}
                  </div>
                  {conv.lastMessage && (
                    <span className="text-[11px] truncate opacity-70 w-full" style={{ color: 'var(--muted-text)' }}>
                      {conv.lastMessage}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* User profile footer */}
        <div className="p-4 flex items-center justify-between" style={{ borderTop: '1px solid var(--border)', background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs uppercase" style={{ background: 'var(--brand-light)', color: 'var(--brand)' }}>
              {user?.email?.charAt(0) || 'U'}
            </div>
            <div className="overflow-hidden">
              <div className="text-xs font-semibold text-zinc-800 truncate">{user?.email || 'User'}</div>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="p-1.5 text-zinc-500 hover:text-red-600 hover:bg-zinc-100 rounded-lg transition-all"
            title="Log out"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Main chat window container */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-64" style={{ background: 'var(--bg-primary)' }}>
        {/* Header */}
        <header className="h-14 flex items-center justify-between px-4" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 hover:bg-zinc-100 rounded-lg text-zinc-500 hover:text-zinc-900 md:hidden"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="font-bold text-sm tracking-wider" style={{ color: 'var(--brand)', fontFamily: 'var(--font-headline)' }}>AASHRAY</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border" style={{
              background: isAdmin ? 'var(--primary-soft)' : 'var(--bg-secondary)',
              borderColor: isAdmin ? 'var(--brand-muted)' : 'var(--border)',
              color: isAdmin ? 'var(--brand)' : 'var(--muted-text)'
            }}>
              {isAdmin ? 'Operations Admin' : 'Citizen Reporter'}
            </span>
            {isAdmin && (
              <Link
                to="/admin"
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-all flex items-center gap-1 hover:shadow-sm"
                style={{ background: 'var(--surface-white)', borderColor: 'var(--border)', color: 'var(--brand)' }}
              >
                Logistics Console &rarr;
              </Link>
            )}
            <button
              type="button"
              onClick={getCurrentLocation}
              disabled={locating}
              className={`flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-full border transition-all ${
                location 
                  ? 'border-zinc-200 bg-zinc-50 text-zinc-700' 
                  : 'border-zinc-200 bg-white text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${location ? 'bg-indigo-600' : 'bg-slate-300'}`} />
              {locating ? 'Locating...' : 'GPS Active'}
            </button>
          </div>
        </header>

        {/* Connection status banner */}
        {!isOnline && (
          <div className="bg-red-50 border-b border-red-100 text-red-700 px-4 py-2 text-xs font-medium flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
            No internet connection. Submissions are disabled.
          </div>
        )}
        {isOnline && isSlowConnection && (
          <div className="bg-amber-50 border-b border-amber-100 text-amber-800 px-4 py-2 text-xs font-medium flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
            Slow connection detected. Media uploads may take longer.
          </div>
        )}

        {/* Chat Feed */}
        <div className="flex-1 overflow-y-auto p-4 pb-8 space-y-6">
          {entries.length === 0 && !isSubmitting ? (
            /* Welcome Hero Section */
            <div className="h-full flex flex-col items-center justify-center max-w-xl mx-auto text-center px-4 py-12 space-y-4">
              <span className="text-[11px] font-mono uppercase tracking-widest font-semibold px-3 py-1 rounded-full border" style={{ background: 'var(--bg-badge)', color: 'var(--brand)', borderColor: 'var(--border)' }}>
                AASHRAY DISASTER INTELLIGENCE PLATFORM
              </span>
              <h1 className="text-3xl font-bold tracking-tight" style={{ fontFamily: 'var(--font-headline)', color: 'var(--heading-text)' }}>
                Autonomous <span style={{ color: 'var(--brand)' }}>Disaster Triage</span> &amp; Response
              </h1>
              <p className="text-sm leading-relaxed max-w-md" style={{ color: 'var(--muted-text)' }}>
                {isAdmin
                  ? "Operational console for disaster triage verification, 30-resource taxonomy evaluation, and logistics dispatch."
                  : "Submit emergency reports with voice, text, photo, and live location coordinates for instant verified guidance."}
              </p>
              <div className="pt-2 flex items-center gap-2">
                <span className="text-xs font-medium px-3 py-1 rounded-lg border" style={{ background: 'var(--surface-white)', borderColor: 'var(--border)', color: 'var(--body-text)' }}>
                  Active Mode: <strong style={{ color: 'var(--heading-text)' }}>{isAdmin ? 'Operations Commander' : 'Citizen Reporter'}</strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-6">
              {entries.map((entry) => (
                <div key={entry._id} id={`entry-${entry._id}`} className="space-y-4">
                  {/* User Bubble */}
                  <div className="flex gap-3 items-start justify-end">
                    <div className="flex flex-col items-end gap-1.5 max-w-[85%]">
                      <div className="bg-zinc-100 text-zinc-900 rounded-2xl rounded-tr-none px-4 py-2.5 text-sm border border-zinc-200/60 space-y-3">
                        {/* Display multiple text inputs if present */}
                        <div className="space-y-2">
                          {(entry.text1 || entry.text) && (
                            <div>
                              {entry.text2 || entry.text3 ? <span className="text-[9px] text-zinc-400 font-mono block">Input 1 (Primary):</span> : null}
                              <p className="leading-relaxed">{entry.text1 || entry.text}</p>
                            </div>
                          )}
                          {entry.text2 && (
                            <div className="border-t border-zinc-200/40 pt-1.5">
                              <span className="text-[9px] text-zinc-400 font-mono block">Input 2 (Context):</span>
                              <p className="leading-relaxed text-zinc-700">{entry.text2}</p>
                            </div>
                          )}
                          {entry.text3 && (
                            <div className="border-t border-zinc-200/40 pt-1.5">
                              <span className="text-[9px] text-zinc-400 font-mono block">Input 3 (Detail/Voice):</span>
                              <p className="leading-relaxed text-zinc-700">{entry.text3}</p>
                            </div>
                          )}
                        </div>
                        
                        {/* Inline Image Preview & BLIP AI Description */}
                        {entry.image && (
                          <div className="rounded-lg overflow-hidden border border-zinc-200 max-w-xs bg-zinc-50 space-y-1">
                            <img src={entry.image} alt="Captured" className="w-full object-contain max-h-48" />
                            {entry.imageCaption && (
                              <div className="px-2 py-1 bg-zinc-100 border-t border-zinc-200 text-[11px] text-zinc-700 font-sans italic">
                                <span className="text-[9px] text-zinc-400 font-mono block not-italic">🖼️ BLIP AI Description:</span>
                                "{entry.imageCaption}"
                              </div>
                            )}
                          </div>
                        )}

                        {/* Audio playback */}
                        {entry.audio && (
                          <div className="pt-1">
                            <audio src={entry.audio} controls className="w-full max-w-xs h-8 scale-95 origin-left" />
                          </div>
                        )}
                      </div>

                      {/* Attached Live Coordinates Map */}
                      {entry.location?.lat && entry.location?.lng && (
                        <div className="w-64 bg-white border border-zinc-200 rounded-xl p-2 shadow-sm">
                          <MapComponent lat={entry.location.lat} lng={entry.location.lng} isExpandable={true} />
                        </div>
                      )}

                      {/* Similarity Validation report trigger */}
                      {isAdmin && (entry.similarityReport || entry.disasterReport || entry.ragReport) && (
                        <button
                          type="button"
                          onClick={() => setActiveReport({ similarity: entry.similarityReport, disaster: entry.disasterReport, rag: entry.ragReport })}
                          className="flex items-center gap-1 text-[9px] font-mono text-zinc-500 hover:text-zinc-900 border border-zinc-200 bg-zinc-50 px-2 py-0.5 rounded-full transition-colors cursor-pointer"
                        >
                          {entry.disasterReport?.label === 'disaster' ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                          ) : entry.similarityReport ? (
                            <span className={`w-1.5 h-1.5 rounded-full ${entry.similarityReport.status === 'RELATED' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                          ) : null}
                          <span>Behind the Scenes
                            {entry.disasterReport?.label === 'disaster' && ' · [DISASTER]'}
                            {entry.ragReport && ' · [RAG PLAN]'}
                            {entry.similarityReport && ` (${entry.similarityReport.status})`}
                          </span>
                        </button>
                      )}

                      <span className="text-[9px] text-zinc-400 font-mono">
                        {new Date(entry.clientTimestamp || entry.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <div className="w-7 h-7 rounded-full bg-zinc-200 flex items-center justify-center text-[10px] font-bold text-zinc-700 shrink-0">
                      U
                    </div>
                  </div>

                  {/* Assistant response */}
                  <div className="flex gap-3 items-start">
                    <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 shadow-sm" style={{ background: 'var(--brand)', color: '#fff' }}>
                      A
                    </div>
                    <div className="flex flex-col gap-1 max-w-[85%]">
                      <div className="bg-zinc-50 border border-zinc-200/85 rounded-2xl rounded-tl-none px-4 py-2.5 text-sm space-y-2">
                        {entry.text1 || entry.text ? (
                          <div>
                            <p className="text-zinc-800">{String(entry.text1 || entry.text).replace(/^echo\u003a\s*/i, '')}</p>
                          </div>
                        ) : null}

                        {entry.audioText ? (
                          <div className="mt-2">
                            <span className="text-[10px] text-zinc-400 font-mono block">Whisper:</span>
                            <p className="text-zinc-800 font-medium bg-white border border-zinc-200 p-2 rounded-lg mt-0.5 italic">
                              "{entry.audioText}"
                            </p>
                          </div>
                        ) : (
                          entry.audio && (
                            <div className="text-xs text-zinc-400 italic">Transcribing audio...</div>
                          )
                        )}

                        {/* ── JEV v3 Triage, RAG & Report: 3 Simplified Views (Section I) ── */}
                        {(entry.ragReport || entry.advisoryMessage || entry.needsClarification || entry.citizenDispatchSummary || entry.missionUpdate) ? (() => {
                          const rag = entry.ragReport || {};
                          const plan = rag.plan || rag;
                          const personMessage = entry.advisoryMessage || plan.person_message || rag.person_message;
                          const situation = plan.situation || rag.situation;
                          const isPendingClarification = Boolean(
                            entry.needsClarification ||
                            rag.needs_clarification ||
                            plan.needs_clarification ||
                            entry.status === 'NEEDS_CLARIFICATION'
                          );
                          // ── Unified Citizen View (All Roles): Advisory + Clarification OR Clean Dispatch Confirmation ──
                          const rerFallback = entry.resourceEngineReport || null;
                          const fallbackEtaRaw = rerFallback?.route?.route?.estimated_time_minutes ?? rerFallback?.mission?.route?.estimated_time_minutes ?? null;
                          const fallbackEtaMins = fallbackEtaRaw != null ? Math.max(1, Math.round(Number(fallbackEtaRaw))) : null;
                          const fallbackConfirmed = rerFallback?.allocation?.allocated_resources
                            ? Object.entries(rerFallback.allocation.allocated_resources)
                                .filter(([_, q]) => Number(q) > 0)
                                .map(([resId, qty]) => ({
                                  resource_id: resId,
                                  resource_name: resId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                                  quantity: Number(qty),
                                  unit: 'units',
                                }))
                            : [];
                          const fallbackMissionId = rerFallback?.mission?.mission_id || rerFallback?.parent_mission_id || rerFallback?.phase_a?.mission?.mission_id || null;
                          const dispatchMeta = entry.citizenDispatchSummary || entry.missionUpdate || (rerFallback && fallbackMissionId ? {
                            missionId: fallbackMissionId,
                            status: rerFallback.status === 'COMPLETED' ? 'RESOURCES_DISPATCHED' : (rerFallback.status || 'MOBILIZING'),
                            allocationStatus: rerFallback.allocation?.allocation_status || rerFallback.fulfilment_status || 'ALLOCATED',
                            fulfilmentStatus: rerFallback.fulfilment_status || rerFallback.allocation?.allocation_status || null,
                            priorityLevel: rerFallback.mission?.priority || rerFallback.phase_a?.mission?.priority || 'HIGH',
                            affectedPopulation: entry.intakeRecord?.affected_population ?? rerFallback.mission?.affected_population ?? null,
                            etaMinutes: fallbackEtaMins,
                            etaDisplay: fallbackEtaMins ? `${fallbackEtaMins} mins` : 'En route',
                            confirmedResources: fallbackConfirmed,
                            emergencyThresholdMinutes: rerFallback.route?.route?.emergency_threshold_minutes || 150,
                            emergencyThresholdExceeded: Boolean(rerFallback.route?.route?.emergency_threshold_exceeded),
                          } : null);

                          const dmStatus = dispatchMeta?.status || '';
                          const dmAllocStatus = dispatchMeta?.allocationStatus || dispatchMeta?.allocation_status || '';
                          const dmFulfilStatus = dispatchMeta?.fulfilmentStatus || dispatchMeta?.fulfilment_status || '';
                          const dmIsUnavailable = dmStatus === 'DISPATCH_UNAVAILABLE' || dmAllocStatus === 'FAILED';

                          return (
                            <div className="mt-3 space-y-4 text-left">
                              <div className="p-4 rounded-xl shadow-sm" style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 'var(--radius-card)' }}>
                                <div className="flex items-center justify-between pb-2.5 mb-3" style={{ borderBottom: '1px solid #BBF7D0' }}>
                                  <div className="flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full" style={{ background: 'var(--success)' }} />
                                    <span className="text-xs font-sans font-semibold tracking-tight" style={{ color: 'var(--accent-emerald)' }}>
                                      Emergency Response Advisory
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-sans px-2.5 py-0.5 rounded-full" style={{ background: '#DCFCE7', color: '#166534' }}>
                                    Verified Citizen Guidance
                                  </span>
                                </div>
                                <div className="p-3.5 rounded-lg text-xs leading-relaxed font-sans" style={{ background: 'var(--bg-card)', border: '1px solid #BBF7D0', color: 'var(--text-primary)' }}>
                                  {personMessage ? (
                                    <p className="whitespace-pre-line">{personMessage}</p>
                                  ) : situation ? (
                                    <p className="whitespace-pre-line">{situation}</p>
                                  ) : (
                                    <p className="italic" style={{ color: 'var(--text-secondary)' }}>
                                      Emergency responders have been alerted for your coordinates. Please move to safe, higher ground if hazards are rising. Keep phone lines open.
                                    </p>
                                  )}
                                </div>
                                {isPendingClarification && renderClarificationBox(entry)}

                                {/* Clean Citizen Mission Dispatch Confirmation */}
                                {!isPendingClarification && dispatchMeta && (
                                  <div className="mt-3 p-4 rounded-xl border shadow-sm flex flex-col gap-3" style={{ background: '#F8FAFC', borderColor: '#CBD5E1' }}>
                                    <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: '#E2E8F0' }}>
                                      <div className="flex items-center gap-2">
                                        <span className={`w-2.5 h-2.5 rounded-full ${dmIsUnavailable ? 'bg-rose-500' : 'bg-emerald-500 animate-pulse'}`} />
                                        <span className="text-xs font-sans font-semibold tracking-tight text-slate-800">
                                          {dmIsUnavailable ? 'Dispatch Attention Needed' : 'Mission Dispatch Confirmation'}
                                        </span>
                                      </div>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                        {dmStatus}
                                      </span>
                                    </div>

                                    {(() => {
                                      const mId = dispatchMeta.missionId || dispatchMeta.mission_id;
                                      const etaDisp = dispatchMeta.etaDisplay || dispatchMeta.eta_display || 'En route';
                                      const priLvl = dispatchMeta.priorityLevel || dispatchMeta.priority_level || 'HIGH';
                                      const affPop = dispatchMeta.affectedPopulation ?? dispatchMeta.affected_population;
                                      const threshExc = Boolean(dispatchMeta.emergencyThresholdExceeded ?? dispatchMeta.emergency_threshold_exceeded);
                                      const threshMins = dispatchMeta.emergencyThresholdMinutes || dispatchMeta.emergency_threshold_minutes || 150;
                                      const priCls = String(priLvl).toUpperCase().includes('CRIT') || priLvl === 'P1'
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : String(priLvl).toUpperCase().includes('HIGH') || priLvl === 'P2'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                                      return (
                                        <div className="space-y-2.5 text-xs">
                                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col">
                                              <span className="text-[10px] text-slate-500 font-semibold">Estimated Arrival (ETA)</span>
                                              <span className={`font-bold text-sm mt-0.5 flex items-center gap-1 ${threshExc ? 'text-amber-700' : 'text-emerald-700'}`}>
                                                <span>⏱</span> {etaDisp}
                                              </span>
                                            </div>
                                            <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col">
                                              <span className="text-[10px] text-slate-500 font-semibold">Priority Level</span>
                                              <span className={`mt-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold w-fit ${priCls}`}>
                                                {priLvl}
                                              </span>
                                            </div>
                                            <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col">
                                              <span className="text-[10px] text-slate-500 font-semibold">Mission ID</span>
                                              <span className="font-mono font-bold text-slate-800 mt-0.5">{mId}</span>
                                            </div>
                                          </div>
                                          {threshExc && (
                                            <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
                                              <span>⚠️</span> Operational target exceeded ({threshMins}m) — priority escort active
                                            </div>
                                          )}
                                          {affPop != null && (
                                            <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between text-[11px]">
                                              <span className="text-slate-500 font-medium">Confirmed Affected Population</span>
                                              <span className="font-semibold text-slate-900">{affPop} persons</span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}

                                    {(() => {
                                      const confirmed = (dispatchMeta.confirmedResources || dispatchMeta.confirmed_resources || [])
                                        .filter((r) => Number(r.quantity) > 0);
                                      const totalCount = confirmed.length;
                                      const isPending = entry.status === 'ORCHESTRATING' || dmAllocStatus === 'PENDING';
                                      const isFailed = dmAllocStatus === 'FAILED';
                                      const isNoStock = dmAllocStatus === 'NO_STOCK_AVAILABLE' || dmAllocStatus === 'STOCK_EXHAUSTED';
                                      const displayed = [...confirmed]
                                        .sort((a, b) => (Number(b.quantity) - Number(a.quantity)) || String(a.resource_name || '').localeCompare(String(b.resource_name || '')))
                                        .slice(0, 8);

                                      return (
                                        <div className="flex flex-col gap-1.5 text-xs text-slate-700 pt-1">
                                          <div className="flex items-center justify-between">
                                            <span className="font-semibold text-slate-800">Mobilizing Relief Units</span>
                                            {totalCount > 0 && (
                                              <span className="text-[10px] text-slate-500 font-mono">
                                                {dmFulfilStatus === 'PARTIALLY_FULFILLED' || dmAllocStatus === 'PARTIALLY_FULFILLED'
                                                  ? `${totalCount} item${totalCount === 1 ? '' : 's'} partially allocated`
                                                  : `${totalCount} item${totalCount === 1 ? '' : 's'} dispatched`}
                                              </span>
                                            )}
                                          </div>
                                          {isPending ? (
                                            <p className="text-slate-500 italic pl-1">Allocation in progress...</p>
                                          ) : isFailed && totalCount === 0 ? (
                                            <p className="text-rose-700 italic pl-1">Dispatch failed — retry or dial 112/108 if urgent</p>
                                          ) : isNoStock && totalCount === 0 ? (
                                            <p className="text-amber-700 italic pl-1">No inventory in stock for required supplies (shortage reported)</p>
                                          ) : totalCount === 0 ? (
                                            <p className="text-slate-500 italic pl-1">No resources allocated yet</p>
                                          ) : (
                                            <ul className="space-y-1 pl-1">
                                              {displayed.map((item, idx) => (
                                                <li key={idx} className="leading-relaxed flex items-baseline gap-1.5 text-slate-800">
                                                  <span className="text-slate-400 select-none">-</span>
                                                  <span className="font-medium">{item.resource_name}</span>
                                                  <span className="text-slate-400">—</span>
                                                  <span className="font-mono text-slate-700">{item.quantity} {item.unit || 'units'}</span>
                                                </li>
                                              ))}
                                            </ul>
                                          )}
                                        </div>
                                      );
                                    })()}

                                    <div className="text-[11px] text-slate-600 bg-slate-100/70 p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                                      <span>🚨 If immediate life danger or hazards escalate, dial <strong>112</strong> or <strong>108</strong> directly.</span>
                                      <span className="text-[10px] text-slate-400 font-mono">
                                        {dmIsUnavailable ? 'Awaiting Dispatch Verification' : 'Live Dispatch Verified'}
                                      </span>
                                    </div>
                                  </div>
                                )}

                                {/* Citizen View-Only Live Blinkit-Style Responder Tracker */}
                                {!isPendingClarification && dispatchMeta && (() => {
                                  const liveMid = dispatchMeta?.missionId || dispatchMeta?.mission_id;
                                  if (!liveMid || liveMid === 'Pending Mission Assignment' || dmIsUnavailable) return null;
                                  return (
                                    <div className="mt-3">
                                      <LiveMapErrorBoundary key={liveMid}>
                                        <LiveMissionTrackerMap
                                          missionId={liveMid}
                                          mode="citizen"
                                          fetchTracking={() =>
                                            axiosClient
                                              .get(`/entries/${entry._id}/live-tracking?missionId=${encodeURIComponent(liveMid)}`)
                                              .then((r) => r.data)
                                          }
                                        />
                                      </LiveMapErrorBoundary>
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                          );
                        })() : (
                          <div className="mt-3 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-left space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-xs font-bold text-emerald-800 font-mono uppercase tracking-wide">
                                  Emergency Report Logged
                                </span>
                              </div>
                              <span className="text-[10px] font-medium bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                Coordinates Received
                              </span>
                            </div>
                            <p className="text-xs text-emerald-900 leading-relaxed font-sans">
                              Responders have been notified of your report and coordinates. Triage guidance and responder assignment are being processed.
                            </p>
                            <div className="pt-1 flex items-center justify-between gap-2 border-t border-emerald-200/60">
                              <span className="text-[10px] text-emerald-700 font-mono">
                                {generatingRagId === entry._id ? '⚡ Synthesizing disaster relief plan...' : 'Status: Ready for operational assessment'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleGenerateRag(entry._id)}
                                disabled={generatingRagId === entry._id}
                                className="text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1 rounded-md shadow-sm transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                              >
                                {generatingRagId === entry._id ? (
                                  <>
                                    <span className="w-2 h-2 rounded-full border border-white border-t-transparent animate-spin" />
                                    <span>Processing...</span>
                                  </>
                                ) : (
                                  <>
                                    <span>⚡</span>
                                    <span>Refresh Advisory</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      <span className="text-[9px] text-zinc-400 font-mono">Response</span>
                    </div>
                  </div>
                </div>
              ))}

              {/* Submitting Status placeholder */}
              {isSubmitting && (
                <div className="flex gap-3 items-start animate-pulse">
                  <div className="w-7 h-7 rounded-full bg-zinc-900 flex items-center justify-center text-xs font-semibold text-white shrink-0">
                    A
                  </div>
                  <div className="bg-zinc-50 border border-zinc-200/80 rounded-2xl rounded-tl-none px-4 py-2.5 text-xs text-zinc-600 space-y-1">
                    <div className="font-semibold text-zinc-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
                      Processing Submission...
                    </div>
                    {isProcessingAudio && <div className="text-[11px] text-amber-600">🎙️ Transcribing audio via Whisper...</div>}
                    {isProcessingImage && <div className="text-[11px] text-indigo-600">🖼️ Generating image caption via BLIP...</div>}
                    {!isProcessingAudio && !isProcessingImage && <div className="text-[11px] text-zinc-500">⚡ Running ML classification & similarity checks...</div>}
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {/* Input Bar Section */}
        <div className="p-4" style={{ background: 'var(--bg-card)', borderTop: '1px solid var(--border)' }}>
          <form onSubmit={handleSubmit} className="max-w-3xl w-full mx-auto space-y-2.5">
            
            {/* Attachment Previews & Live Processing Status */}
            {(imageUrl || audioUrl || locationError || isProcessingAudio || isProcessingImage || audioStatusText || imageStatusText) && (
              <div className="flex flex-wrap gap-2 p-2 bg-zinc-50 rounded-xl border border-zinc-200">
                {imageUrl && (
                  <div className="relative group w-16 h-16 rounded-lg overflow-hidden border border-zinc-200 bg-white flex items-center justify-center">
                    <img src={imageUrl} alt="attachment" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImageUrl(null)}
                      className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                )}

                {audioUrl && (
                  <div className="flex items-center gap-1.5 bg-white border border-zinc-200 px-2.5 py-1 rounded-lg text-xs text-zinc-700">
                    <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--brand)' }} />
                    <span>Voice ready</span>
                    <button
                      type="button"
                      onClick={() => { setAudioUrl(null); setAudioBlob(null); }}
                      className="text-zinc-400 hover:text-red-500 ml-1"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                )}

                {/* Audio Live Processing Badge */}
                {(isProcessingAudio || audioStatusText) && (
                  <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                    isProcessingAudio 
                      ? 'bg-amber-50 border-amber-200 text-amber-700 animate-pulse' 
                      : audioStatusText.includes('✓') 
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                  }`}>
                    <span>🎙️ {audioStatusText}</span>
                    {transcribedAudioText && (
                      <span className="font-mono text-[10px] bg-white/70 px-1.5 py-0.5 rounded border border-emerald-300 max-w-[200px] truncate">
                        "{transcribedAudioText}"
                      </span>
                    )}
                  </div>
                )}

                {/* Image Live Processing Badge */}
                {(isProcessingImage || imageStatusText) && (
                  <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                    isProcessingImage 
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700 animate-pulse' 
                      : imageStatusText.includes('✓') 
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-zinc-100 border-zinc-200 text-zinc-700'
                  }`}>
                    <span>🖼️ {imageStatusText}</span>
                    {imageCaptionText && (
                      <span className="font-mono text-[10px] bg-white/70 px-1.5 py-0.5 rounded border border-emerald-300 max-w-[200px] truncate">
                        "{imageCaptionText}"
                      </span>
                    )}
                  </div>
                )}

                {locationError && (
                  <div className="flex items-center gap-1.5 bg-red-50 border border-red-100 px-2.5 py-1 rounded-lg text-xs text-red-600">
                    <span>⚠️ {locationError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Expandable context inputs */}
            {showExtraInputs && (
              <div className="flex flex-col gap-2 p-2 border border-zinc-200 rounded-xl bg-zinc-50">
                <input
                  type="text"
                  placeholder="Context Input (Text 2)..."
                  value={text2}
                  onChange={(e) => setText2(e.target.value)}
                  className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800 outline-none focus:border-zinc-350"
                />
                <input
                  type="text"
                  placeholder="Detail Input / Voice Transcript (Text 3)..."
                  value={text3}
                  onChange={(e) => setText3(e.target.value)}
                  className="bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800 outline-none focus:border-zinc-350"
                />
              </div>
            )}

            {/* Submit Error Banner */}
            {submitError && (
              <div className="flex items-center justify-between bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xl text-xs font-mono shadow-xs">
                <span className="flex items-center gap-1.5">
                  <span className="text-red-600 font-bold">⚠️ Error:</span>
                  <span>{submitError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSubmitError(null)}
                  className="text-red-500 hover:text-red-800 font-bold ml-2 cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Dual-Mode Quick-Start Hazard Chips (One-tap auto-send OR type freely below) */}
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              {[
                { label: '🌊 Flooding / Waterlogging', msg: 'There is severe flooding and waterlogging in my area. Please help assess the situation and dispatch emergency support.' },
                { label: '🏚️ Building Collapse', msg: 'A building or roof slab has collapsed in my area. Please help assess the situation and dispatch rescue teams.' },
                { label: '⛰️ Landslide', msg: 'A landslide has occurred in my area. Please help assess the situation and dispatch emergency rescue support.' },
                { label: '🔥 Fire / Electrical Hazard', msg: 'There is a fire or electrical hazard emergency in my area. Please help assess the situation and dispatch emergency support.' },
                { label: '🌀 Cyclone / Shelter', msg: 'Severe cyclone winds have damaged shelters in my area. Please help assess the situation and dispatch relief support.' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSubmit(null, chip.msg)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-2xs"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Live 3-Step Dispatch Progress Stepper */}
            {(isSubmitting || submittingClarifyId) && dispatchStep > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900">
                {[
                  { step: 1, label: '1. Analyzing report' },
                  { step: 2, label: '2. Matching rescue units' },
                  { step: 3, label: '3. Calculating route & ETA' },
                ].map((s, idx) => (
                  <React.Fragment key={s.step}>
                    <span className={`font-medium flex items-center gap-1 ${dispatchStep === s.step ? 'text-indigo-700 font-semibold' : dispatchStep > s.step ? 'text-emerald-700' : 'text-slate-400'}`}>
                      <span>{dispatchStep > s.step ? '✓' : dispatchStep === s.step ? '●' : '○'}</span>
                      <span>{s.label}</span>
                    </span>
                    {idx < 2 && <span className="text-indigo-300">→</span>}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Prompt Form Input Area */}
            <div className="relative flex items-end gap-2 rounded-2xl px-4 py-3 transition-colors" style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: '16px' }}>
              {/* Camera clicker trigger */}
              <button
                type="button"
                onClick={() => setShowCamera(true)}
                className="p-2 hover:bg-zinc-200/60 rounded-lg text-zinc-500 hover:text-zinc-800 transition-colors"
                title="Camera clicker"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>

              {/* Mic / Audio button */}
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="p-2 hover:bg-zinc-200/60 rounded-lg text-zinc-500 hover:text-zinc-800 transition-colors"
                  title="Record audio"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="p-1.5 bg-red-50 border border-red-200 text-red-600 rounded-lg flex items-center gap-1 transition-colors px-2.5 animate-pulse"
                  title="Stop recording"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                  <span className="text-[10px] font-mono">{formatTime(recordingSeconds)}</span>
                </button>
              )}

              {/* Core Text Input */}
              <textarea
                ref={composerRef}
                className="flex-1 w-full bg-transparent border-0 outline-none resize-none overflow-y-auto text-zinc-800 text-sm min-h-[78px] max-h-[168px] leading-6 py-1.5 px-2 focus:outline-none focus:ring-0 placeholder:text-zinc-400"
                placeholder="Message AASHRAY..."
                rows={3}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = `${Math.max(78, Math.min(el.scrollHeight, 168))}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
              />

              {/* Send Button */}
              <button
                type="submit"
                disabled={isSubmitting || (!text.trim() && !text2.trim() && !text3.trim() && !imageUrl && !audioBlob)}
                className="p-2.5 mb-0.5 rounded-xl disabled:opacity-30 transition-all shadow-sm cursor-pointer shrink-0"
                style={{ background: 'var(--brand)', color: 'var(--text-on-brand)', borderRadius: 'var(--radius-button)' }}
                title={isSubmitting ? 'Analyzing & sending...' : 'Send message'}
              >
                {isSubmitting ? (
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                )}
              </button>
            </div>
            
            <div className="flex justify-between items-center text-[9px] text-zinc-400 px-1 font-mono">
              <div className="flex items-center gap-2">
                <span>{localityLabel ? `📍 ${localityLabel} (` : 'GPS coords: '}{location ? `${location.lat.toFixed(2)}, ${location.lng.toFixed(2)}` : 'Not loaded'}{localityLabel ? ')' : ''}</span>
                <button type="button" onClick={getCurrentLocation} className="hover:text-zinc-600 underline">Refresh GPS</button>
              </div>
              <button
                type="button"
                onClick={() => setShowExtraInputs(!showExtraInputs)}
                className="text-[9px] text-zinc-500 hover:text-zinc-800 underline font-mono"
              >
                {showExtraInputs ? 'Hide Context Inputs' : '+ Expand Context Inputs'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Side drawer for Behind the Scenes similarity + ML classification details */}
      {activeReport && (
        <div className="fixed inset-y-0 right-0 z-50 w-80 bg-white border-l border-zinc-200 shadow-2xl flex flex-col transition-all duration-300">
          {/* Drawer Header */}
          <div className="p-4 border-b border-zinc-200 flex justify-between items-center bg-zinc-50">
            <div className="flex flex-col">
              <h3 className="font-bold text-sm text-zinc-900 tracking-wide">Behind the Scenes</h3>
              <span className="text-[10px] text-zinc-400 font-mono">Analysis Report</span>
            </div>
            <button
              onClick={() => setActiveReport(null)}
              className="text-zinc-400 hover:text-zinc-900 p-1 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">

            {/* ── ML Disaster Classification ── */}
            {activeReport.disaster && (
              <div className="space-y-2">
                <div className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">ML Classification</div>
                <div className={`rounded-xl border p-3 space-y-2 ${
                  activeReport.disaster.label === 'disaster'
                    ? 'bg-red-50 border-red-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider ${
                      activeReport.disaster.label === 'disaster'
                        ? 'bg-red-100 text-red-700 border border-red-200'
                        : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                    }`}>
                      {activeReport.disaster.label === 'disaster' ? '🚨' : '✅'}
                      {activeReport.disaster.label === 'disaster' ? 'DISASTER' : 'NON-RELEVANT'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-zinc-700">
                      {(activeReport.disaster.probability * 100).toFixed(1)}%
                    </span>
                  </div>

                  {/* Probability bar */}
                  <div className="space-y-1">
                    <div className="w-full bg-white/70 rounded-full h-1.5 border border-zinc-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          activeReport.disaster.label === 'disaster' ? 'bg-red-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${(activeReport.disaster.probability * 100).toFixed(1)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[9px] text-zinc-400 font-mono">
                      <span>0%</span>
                      <span className="text-zinc-500">threshold: {(activeReport.disaster.threshold_used * 100).toFixed(1)}%</span>
                      <span>100%</span>
                    </div>
                  </div>

                  <div className="text-[9px] text-zinc-500 font-mono border-t border-zinc-200/60 pt-1.5">
                    Model: {activeReport.disaster.model_name}
                  </div>
                </div>
              </div>
            )}

            {/* ── Similarity Report ── */}
            {activeReport.similarity && (
              <div className="space-y-2 border-t border-zinc-100 pt-4">
                <div className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Input Similarity</div>

                {/* Status */}
                <div className="space-y-1">
                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider ${
                    activeReport.similarity.status === 'RELATED'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                      : 'bg-red-50 text-red-700 border border-red-100'
                  }`}>
                    {activeReport.similarity.status}
                  </span>
                  <p className="text-[11px] text-zinc-500 italic mt-1 leading-relaxed">
                    {activeReport.similarity.details}
                  </p>
                </div>

                {/* Inputs */}
                <div className="space-y-2 border-t border-zinc-100 pt-3">
                  <div className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Inputs Compared</div>
                  {activeReport.similarity.inputs && Object.keys(activeReport.similarity.inputs).map(key => (
                    <div key={key} className="bg-zinc-50 p-2 rounded border border-zinc-200/40">
                      <span className="text-[9px] text-zinc-400 font-mono uppercase">{key}:</span>
                      <p className="text-zinc-700 mt-0.5">{activeReport.similarity.inputs[key]}</p>
                    </div>
                  ))}
                </div>

                {/* Pairwise Scores */}
                {activeReport.similarity.pairwise_similarities && (
                  <div className="space-y-2 border-t border-zinc-100 pt-3">
                    <div className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">Pairwise Similarity Scores</div>
                    <div className="space-y-1">
                      {activeReport.similarity.pairwise_similarities.map((item, idx) => (
                        <div key={idx} className="flex justify-between items-center py-1 border-b border-zinc-100">
                          <span className="text-zinc-600 font-mono text-[10px]">{item.pair}</span>
                          <span className={`font-mono font-semibold ${item.similarity >= 0.40 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {item.similarity.toFixed(3)}
                          </span>
                        </div>
                      ))}
                      <div className="flex justify-between items-center pt-2 font-bold text-zinc-900">
                        <span>Average:</span>
                        <span className={`font-mono ${activeReport.similarity.avg_pairwise_similarity >= 0.40 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {activeReport.similarity.avg_pairwise_similarity.toFixed(3)}
                        </span>
                      </div>
                      <div className="text-[9px] text-zinc-400 mt-1 italic">
                        Threshold: ≥ 0.400 = Related
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── TypeSafe JEV v2 + Advanced RAG Analysis ── */}
            {activeReport.rag && (() => {
              const rPlan = activeReport.rag.plan || {};
              const rJev = activeReport.rag.jev_assessment || rPlan.jev_assessment;
              const chosen = rJev?.chosen_resources || (rPlan.resources || []);
              const notChosen = rJev?.not_chosen_resources || [];

              return (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider">
                      TypeSafe JEV v2 + RAG Pipeline
                    </div>
                    <span className="text-[9px] font-mono px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full border border-blue-200">
                      {activeReport.rag.pipeline || 'jev_llm'}
                    </span>
                  </div>

                  {/* Severity, Urgency, Priority Badge */}
                  {rJev && (
                    <div className="bg-slate-900 text-zinc-100 p-2.5 rounded-xl border border-slate-800 space-y-2">
                      <div className="flex justify-between items-center text-[10px] font-mono border-b border-slate-800 pb-1">
                        <span className="text-amber-400 font-bold">⚡ STAGE 1 JEV TRIAGE</span>
                        <span className="text-red-400 font-bold">{rJev.priority || 'P1'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                        <div className="bg-slate-800 p-1.5 rounded">
                          <span className="text-zinc-400 block font-mono text-[9px]">Severity:</span>
                          <span className="font-semibold text-zinc-200">{rJev.severity?.level || 'S2'} - {rJev.severity?.label || 'Severe'}</span>
                        </div>
                        <div className="bg-slate-800 p-1.5 rounded">
                          <span className="text-zinc-400 block font-mono text-[9px]">Urgency:</span>
                          <span className="font-semibold text-zinc-200">{rJev.urgency?.level || 'U3'} ({rJev.urgency?.window || '<1h'})</span>
                        </div>
                      </div>

                      {/* Census Context */}
                      {rJev.census_context?.district && (
                        <div className="text-[9px] text-zinc-300 bg-slate-800/80 p-1.5 rounded font-mono">
                          📍 District: {rJev.census_context.district} | Vuln: {(rJev.census_context.vulnerability_percentile * 100).toFixed(1)}th %ile
                        </div>
                      )}
                    </div>
                  )}

                  {/* Chosen Resources */}
                  <div className="space-y-1.5 bg-zinc-50 p-2.5 rounded-xl border border-zinc-200/60">
                    <div className="flex justify-between items-center text-[10px] font-bold text-zinc-700">
                      <span>✓ Chosen Resources ({chosen.length})</span>
                      <span className="font-mono text-emerald-600 text-[9px]">Active</span>
                    </div>
                    <div className="space-y-1">
                      {chosen.map((cItem, idx) => (
                        <div key={idx} className="flex justify-between items-center py-1 border-b border-zinc-200/40 text-[10px]">
                          <span className="flex items-center gap-1 font-medium text-zinc-800 truncate">
                            <span>{getResourceIcon(cItem.resource)}</span>
                            <span>{cItem.resource_label || cItem.resource}</span>
                          </span>
                          <span className="font-mono text-emerald-700 font-bold shrink-0">
                            {((cItem.probability || 0) * 100).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Excluded Resources */}
                  {notChosen.length > 0 && (
                    <div className="space-y-1.5 bg-zinc-50/50 p-2.5 rounded-xl border border-zinc-200/40 opacity-90">
                      <div className="flex justify-between items-center text-[10px] font-bold text-zinc-500">
                        <span>✗ Excluded Resources ({notChosen.length})</span>
                        <span className="font-mono text-zinc-400 text-[9px]">Below Cutoff</span>
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {notChosen.map((ncItem, idx) => (
                          <div key={idx} className="flex justify-between items-center py-0.5 text-[9px] text-zinc-500 font-mono">
                            <span className="truncate">{ncItem.resource_label || ncItem.resource}</span>
                            <span>{((ncItem.probability || 0) * 100).toFixed(1)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pipeline Latency Telemetry */}
                  {activeReport.rag.latency && (
                    <div className="text-[9px] font-mono text-zinc-400 border-t border-zinc-100 pt-2 flex justify-between">
                      <span>Classification: {activeReport.rag.latency.classification_ms || 0}ms</span>
                      <span>Retrieval: {activeReport.rag.latency.retrieval_ms || 0}ms</span>
                      <span>Generation: {activeReport.rag.latency.generation_ms || 0}ms</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Fallback when no reports */}
            {!activeReport.disaster && !activeReport.similarity && !activeReport.rag && (
              <div className="text-xs text-zinc-400 italic">No analysis data available.</div>
            )}
          </div>
        </div>
      )}

      {/* Camera Clicker Overlay Modal */}
      {showCamera && (
        <CameraCapture 
          onCapture={(dataUrl) => handleImageCaptured(dataUrl)}
          onClose={() => setShowCamera(false)}
        />
      )}

      {/* ── Clear Conversations Confirmation Modal ── */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => !isClearing && setShowClearModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-md border overflow-hidden flex flex-col"
            style={{ borderColor: 'var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 pb-3 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-rose-50 text-rose-600 border border-rose-100">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-sm" style={{ color: 'var(--heading-text)', fontFamily: 'var(--font-headline)' }}>
                  Clear Conversation History?
                </h3>
                <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--body-text)' }}>
                  This will remove your past chat history and user-facing emergency reports from this conversation list.
                </p>
                <div className="mt-3 p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-100/80 text-[11px] text-indigo-900 leading-normal">
                  <strong className="font-semibold">Note:</strong> Active dispatches and operational emergency records remain safely on file with emergency dispatch services for coordination.
                </div>
                {clearError && (
                  <div className="mt-2.5 p-2 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {clearError}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 pt-2 bg-zinc-50 border-t flex items-center justify-end gap-2" style={{ borderColor: 'var(--border)' }}>
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setShowClearModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-600 hover:bg-zinc-200/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={handleClearConversations}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isClearing ? (
                  <>
                    <svg className="animate-spin w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                    </svg>
                    <span>Clearing...</span>
                  </>
                ) : (
                  <span>Clear All Conversations</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
