// 1.7.0: the personality cards were English even in the Turkish UI. The Turkish table mirrors the English one
// and the shared facade follows the UI language.
import { afterEach, describe, expect, it } from 'vitest';
import { PERSONALITY_IDS } from '../../../src/shared/companion';
import { PERSONALITY, PERSONALITY_TEXT, PERSONALITY_TEXT_TR } from '../../../src/shared/personalityText';
import { setLocale } from '../../../src/renderer/settings/strings';

describe('personality texts in both languages', () => {
  afterEach(() => setLocale('en'));

  it('has a Turkish text for every personality, with the same number of lines and nothing left in English', () => {
    for (const id of PERSONALITY_IDS) {
      const en = PERSONALITY_TEXT[id];
      const tr = PERSONALITY_TEXT_TR[id];
      expect(tr.behaves, id).toHaveLength(en.behaves.length);
      expect(tr.name, id).not.toBe(en.name);
      expect(tr.summary, id).not.toBe(en.summary);
      for (const [i, line] of tr.behaves.entries()) expect(line, `${id}/${i}`).not.toBe(en.behaves[i]);
    }
  });

  it("follows the settings window's language switch", () => {
    expect(PERSONALITY.curious.name).toBe('Curious');
    setLocale('tr');
    expect(PERSONALITY.curious.name).toBe('Meraklı');
    expect(PERSONALITY.calm.behaves[0]).toBe('Ani hareketi azdır.');
    setLocale('en');
    expect(PERSONALITY.calm.name).toBe('Calm');
  });
});
