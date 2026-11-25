// Plain-language descriptions of the seven selectable personalities for the settings UIs. Data only
// (no DOM, no node, no zod), so the sandboxed settings renderer can bundle it without pulling the
// behaviour tables of src/core in. The numbers behind each line live in PERSONALITY_PROFILES
// (src/core/behavior/personalityProfiles.ts); a unit test checks that every line here still agrees with
// them, so retuning a profile without updating its words fails a test instead of misleading the user.
import type { PersonalityId } from './companion';

export interface PersonalityText {
  /** Display name. */
  name: string;
  /** One plain sentence: what this cat is like. */
  summary: string;
  /** Short "how it behaves" lines, each one a visible consequence of the profile's knobs. */
  behaves: readonly string[];
}

export const PERSONALITY_TEXT: Readonly<Record<PersonalityId, PersonalityText>> = {
  curious: {
    name: 'Curious',
    summary: 'Wants to know what everything is, and goes to look.',
    behaves: ['The most curious about what changes around it.', 'Often goes over to have a look.', 'Explores more than it rests.'],
  },
  playful: {
    name: 'Playful',
    summary: 'Turns almost anything into a game.',
    behaves: ['Stays with its games the longest.', 'Chases for a little longer than most.', 'Rests less than an average cat.'],
  },
  energetic: {
    name: 'Energetic',
    summary: 'Always on the move.',
    behaves: ['Moves around a lot and rests very little.', 'Chases for the longest of all.', 'Bold with new things.'],
  },
  lazy: {
    name: 'Lazy',
    summary: 'Happiest curled up somewhere comfortable.',
    behaves: ['Rests most of the time.', 'Rarely curious about what changes around it.', 'Keeps chases short and plays little.'],
  },
  shy: {
    name: 'Shy',
    summary: 'Careful with anything new.',
    behaves: ['Startles easily.', 'More likely to hide after a fright.'],
  },
  mischievous: {
    name: 'Mischievous',
    summary: 'Always up to something a little cheeky.',
    behaves: ['Quick to start a game.', 'Bold and sure of itself.', 'Hard to startle.'],
  },
  calm: {
    name: 'Calm',
    summary: 'Relaxed and composed, whatever happens.',
    behaves: ['Makes few sudden movements.', 'Very hard to startle.', 'Reacts to surprises with a quiet look.'],
  },
};
