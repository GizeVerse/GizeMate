// Pieces of the settings view state that are pure data transformations.
import type { BehaviorState } from '../../shared/cat';
import { MOODS, PERSONALITY_IDS, type PersonalityChoice } from '../../shared/companion';
import type { CompanionStatus, PerceptionPreview } from '../../shared/ipc';
import type { VisualSummary } from '../../shared/perception';
import type { CatSim } from '../../shared/sim';

/** Maps the perception service's preview to the IPC shape; only data:image/ URLs pass. */
export function toPerceptionPreview(r: { ok: boolean; imageDataUrl?: string; summary?: VisualSummary; blockedReason?: string }): PerceptionPreview {
  const out: PerceptionPreview = { ok: r.ok };
  if (r.imageDataUrl && r.imageDataUrl.startsWith('data:image/')) out.imageDataUrl = r.imageDataUrl;
  if (r.summary) {
    out.features = r.summary.features;
    out.events = [...r.summary.events];
  }
  if (r.blockedReason) out.blockedReason = r.blockedReason;
  return out;
}

const MOOD_IDS: ReadonlySet<string> = new Set<string>(MOODS);
const PERSONALITIES: ReadonlySet<string> = new Set<string>(PERSONALITY_IDS);

/**
 * The live Companion status for the settings view, from the sim's own report plus the host's session
 * flags. The settings window must keep working when the sim cannot answer (an older or stubbed sim,
 * or a throw): then the field is simply absent. Content-free: ids and numbers only.
 */
export function buildCompanionStatus(
  sim: Pick<CatSim, 'companionStatus'>,
  activity: BehaviorState,
  choice: PersonalityChoice,
  session: { laserActive: boolean },
): CompanionStatus | undefined {
  if (typeof sim.companionStatus !== 'function') return undefined;
  let c: ReturnType<CatSim['companionStatus']>;
  try {
    c = sim.companionStatus();
  } catch {
    return undefined;
  }
  if (typeof c !== 'object' || c === null || !MOOD_IDS.has(c.mood)) return undefined;
  const chosen = choice !== 'auto' && PERSONALITIES.has(choice);
  const nearest = PERSONALITIES.has(c.nearestPersonality) ? c.nearestPersonality : null;
  if (!chosen && nearest === null) return undefined;
  return {
    mood: c.mood,
    activity,
    personality: chosen ? (choice) : (nearest as CompanionStatus['personality']),
    personalityIsAuto: !chosen && c.personalityIsAuto === true,
    laserActive: session.laserActive,
  };
}
