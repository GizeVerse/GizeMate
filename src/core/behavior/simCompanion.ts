// The cat simulation, layer 9: the Living Companion. It derives the temporary mood and the sleep depth
// and applies the chosen personality's traits and knobs (the knobs are neutral for 'auto', so those cats
// behave exactly as before). It draws nothing from any random stream and never takes the cat's body.
import type { Mood, PersonalityId } from '../../shared/companion';
import type { CatSimOptions } from '../../shared/sim';
import { moodFor, sleepDepthFor } from './mood';
import { effectiveTraits, knobsFor, nearestPersonality } from './personalityProfiles';
import { SimActivities } from './simActivities';
import type { SimHooks } from './simCore';
import { ASLEEP_STATES } from './states';

/** The effective traits and knobs are recomputed this often (counters drift slowly: minutes are plenty). */
export const PERSONALITY_RECHECK_MS = 3 * 60_000;

export abstract class SimCompanion extends SimActivities {
  protected mood: Mood = 'relaxed';
  protected sleepDepth = 0;
  private asleepSince: number | null = null;
  private personalityAt = -Infinity;
  private personalityKey = '';

  constructor(opts: CatSimOptions, hooks: SimHooks = {}) {
    super(opts, hooks);
    this.syncPersonality();
  }

  // ---- personality ------------------------------------------------------------------------------

  /**
   * Recomputes the traits and knobs the sim acts on from the chosen personality: 'auto' keeps the born
   * traits (effTraits null, neutral knobs); a named one gets its profile's traits plus the bounded drift
   * of the cat's experience. The persisted traits and the user's choice are never touched.
   */
  protected syncPersonality(): void {
    const choice = this.settings.companion.personality;
    this.personalityAt = this.now;
    this.knobs = knobsFor(choice);
    this.effTraits = choice === 'auto' ? null : effectiveTraits(choice, this.cat.traits, this.cat.memory.counters);
    const key = choice === 'auto' ? 'auto' : `${choice}:${Object.values(this.effTraits ?? {}).map((v) => Math.round(v * 1000)).join(',')}`;
    if (key === this.personalityKey) return;
    this.personalityKey = key;
    // Route preferences and effort follow the traits; a trait change never moves the cat (only a size change does).
    if (this.mover.setConfig(this.moverConfig())) this.snapNext = true;
  }

  /** A different cat (profile import, reset) is now the cat: its personality replaces the old one. */
  protected onCatReplaced(): void {
    this.personalityKey = '';
    this.syncPersonality();
  }

  // ---- the CatSim accessors ----------------------------------------------------------------------

  companionStatus(): { mood: Mood; nearestPersonality: PersonalityId; personalityIsAuto: boolean } {
    const choice = this.settings.companion.personality;
    return {
      mood: this.mood,
      nearestPersonality: choice === 'auto' ? nearestPersonality(this.cat.traits) : choice,
      personalityIsAuto: choice === 'auto',
    };
  }

  // ---- the per-tick step ---------------------------------------------------------------------------------

  /** Once per tick, before the activity is updated: the personality recheck, the sleep depth and the mood. */
  protected stepCompanion(): void {
    if (!this.env) return;
    if (this.now - this.personalityAt >= PERSONALITY_RECHECK_MS) this.syncPersonality();
    this.updateSleepDepth();
    this.mood = moodFor({ stats: this.cat.stats, drives: this.cat.drives, state: this.act.state, previous: this.mood });
  }

  private updateSleepDepth(): void {
    const asleep = ASLEEP_STATES.has(this.act.state) || (this.mode === 'away' && this.awayWasAsleep && this.act.state === 'away');
    if (!asleep) {
      this.asleepSince = null;
      this.sleepDepth = 0;
      return;
    }
    this.asleepSince ??= this.now;
    this.sleepDepth = sleepDepthFor({ asleepMs: this.now - this.asleepSince, sleepiness: this.zEffNow(), energy: this.cat.stats.energy });
  }
}
