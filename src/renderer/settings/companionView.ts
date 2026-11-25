// DOM-free view logic of the Living Companion pages: the live status sentences. Everything here is
// total: a view state from an older build (no `companion`) or a missing field never throws.
import type { CompanionStatus } from '../../shared/ipc';
import { PERSONALITY_TEXT } from '../../shared/personalityText';
import type { FieldId } from './fields';
import { S } from './strings';

const C = S.companion;

/**
 * The settings of the companion section and where each has its control (tests check that none can be
 * added to the schema without one): personality on the Personality page and reduced motion on
 * Accessibility & Focus. The sound.cat switch is on the Audio page.
 */
export const COMPANION_FIELD_IDS: readonly FieldId[] = ['companion.personality', 'companion.reducedMotion'];

// ---------------------------------------------------------------------------
// Live status

const own = (labels: Readonly<Record<string, string>>, id: string): string | undefined => (Object.prototype.hasOwnProperty.call(labels, id) ? labels[id] : undefined);

export function moodLabel(mood: string): string {
  return own(C.moods, mood) ?? mood;
}

/** "Calm", or "Calm (nearest profile)" for a cat that keeps its born traits. */
export function personalityLine(status: Pick<CompanionStatus, 'personality' | 'personalityIsAuto'>): string {
  const known = Object.prototype.hasOwnProperty.call(PERSONALITY_TEXT, status.personality);
  const name = known ? PERSONALITY_TEXT[status.personality].name : String(status.personality);
  return status.personalityIsAuto ? C.personalityAuto(name) : C.personalityChosen(name);
}
