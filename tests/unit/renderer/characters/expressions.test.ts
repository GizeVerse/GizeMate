// Expressions and life across all the characters: eyes that follow the pointer, a still sleep that
// lets the frame rate fall, and the individual touches (the cat's slow blink, wide and cross faces,
// the slime's resting games, no see-through fox leg).
import { describe, expect, it } from 'vitest';
import type { AnimClip, CatRenderState } from '../../../../src/shared/cat';
import { CHARACTER_IDS, type CharacterId } from '../../../../src/shared/characters/registry';
import { CatAnimator, type AnimInput } from '../../../../src/renderer/overlay/cat/animator';
import { seededRandom } from '../../../../src/renderer/overlay/cat/math';
import { createCharacterRenderer } from '../../../../src/renderer/overlay/characters/registry';
import { FoxRenderer } from '../../../../src/renderer/overlay/characters/fox';
import { nearLegLift } from '../../../../src/renderer/overlay/characters/fox/draw';
import { RabbitRenderer } from '../../../../src/renderer/overlay/characters/rabbit';
import { createSlimeRenderer } from '../../../../src/renderer/overlay/characters/slime';
import { CatScene } from '../../../../src/renderer/overlay/scene';
import { slow } from '../../../helpers/slowTimeout';
import { createMockCtx } from '../mockCtx';

const DT = 1000 / 60;

function input(clip: AnimClip, extra: Partial<AnimInput> = {}): AnimInput {
  return { clip, clipStartedAt: 0, sleeping: clip === 'sleep', speed: 0, vy: 0, lookX: 0, lookY: 0, hasLook: false, arousal: 0.2, contentment: 0.5, animSpeed: 1, ...extra };
}

function state(character: CharacterId, clip: AnimClip, t: number): CatRenderState {
  return { seq: 1, t, x: 400, y: 300, snap: false, scale: 1, facing: 1, state: clip === 'sleep' ? 'sleeping' : 'idle', clip, clipStartedAt: 0, speed: 0, vy: 0, look: null, arousal: 0.2, contentment: 0.6, emote: null, emoteStartedAt: 0, opacity: 1, visible: true, skin: '', style: 'smooth', shadow: true, animSpeed: 1, character };
}

describe.each(CHARACTER_IDS.map((id) => [id] as const))('%s', (id) => {
  it('draws differently when the pointer is up ahead and when it is low behind', () => {
    const drawn = (lookX: number, lookY: number): string => {
      const r = createCharacterRenderer(id, seededRandom(3));
      for (let t = 0; t <= 1500; t += DT) r.advance(input('stand', { hasLook: true, lookX, lookY }), t, t === 0 ? 0 : DT, 0, 0);
      const m = createMockCtx();
      r.draw(m.ctx, { outline: 1.6, shadow: false, pixelsPerUnit: 1, skin: '' });
      return JSON.stringify(m.calls.map((c) => c.args.map((a) => (typeof a === 'number' ? Math.round(a * 10) : a))));
    };
    expect(drawn(220, -180)).not.toBe(drawn(-180, 0));
  });

  it('asleep, it lets the frame rate fall to the quiet rate', () => {
    const scene = new CatScene(seededRandom(5));
    for (let t = 0; t <= 20_000; t += 50) {
      const s = state(id, 'sleep', t);
      scene.update({ x: s.x, y: s.y, state: s, simTime: t, dtMs: t === 0 ? 0 : 50, snapped: t === 0 });
      if (t > 8000) expect(scene.frameIntervalMs(s.x, s.y, s), `@${t}`).toBeGreaterThanOrEqual(50);
    }
  }, slow(30_000));
});

describe('the cat', () => {
  /** The longest the eyes stayed shut (s) over five minutes of standing. */
  const longestBlink = (contentment: number): number => {
    const anim = new CatAnimator(seededRandom(42));
    let since: number | null = null;
    let longest = 0;
    for (let t = 0; t < 300_000; t += DT) {
      const shut = anim.update(input('stand', { contentment }), t, DT, 0).eyeOpen < 0.3;
      if (shut) since ??= t;
      else if (since !== null) {
        longest = Math.max(longest, (t - since) / 1000);
        since = null;
      }
    }
    return longest;
  };

  it('closes its eyes slowly now and then when content, and only then', () => {
    expect(longestBlink(0.9)).toBeGreaterThan(0.25);
    expect(longestBlink(0.9)).toBeLessThan(0.8);
    expect(longestBlink(0.2)).toBeLessThan(0.2);
  });
});

describe('surprised and cross faces', () => {
  it('the fox and the rabbit widen their eyes when startled', () => {
    for (const r of [new FoxRenderer(seededRandom(2)), new RabbitRenderer(seededRandom(2))]) {
      const pose = (): { eyeWide: number } => ('anim' in r ? r.anim.pose : r.pose);
      for (let t = 0; t <= 200; t += DT) r.advance(input('stand'), t, t === 0 ? 0 : DT, 0, 0);
      expect(pose().eyeWide, r.id).toBeLessThan(0.1);
      for (let t = 210; t <= 500; t += DT) r.advance(input('startle', { clipStartedAt: 210, mood: 'startled' }), t, DT, 0, 0);
      expect(pose().eyeWide, r.id).toBeGreaterThan(0.6);
    }
  });

  it('an annoyed rabbit draws brows', () => {
    const r = new RabbitRenderer(seededRandom(2));
    for (let t = 0; t <= 900; t += DT) r.advance(input('annoyed'), t, t === 0 ? 0 : DT, 0, 0);
    expect(r.anim.pose.brow).toBeGreaterThan(0.9);
  });

  it('a fox paw is either behind the chest or in front of it while rising and falling', () => {
    const r = new FoxRenderer(seededRandom(2));
    for (const clip of ['jump', 'fall'] as const) {
      for (let t = 0; t <= 900; t += DT) r.advance(input(clip, { vy: clip === 'jump' ? -300 : 300 }), t, t === 0 ? 0 : DT, 0, 0);
      for (const leg of r.rig.legs) expect([0, 1], clip).toContain(nearLegLift(leg.fy));
    }
  });
});

describe('the slime at rest', () => {
  /** The distinct face drawings over two idle minutes, sampled once a second. */
  const faces = (hasLook: boolean): { faces: number; reacted: boolean } => {
    const r = createSlimeRenderer(seededRandom(12));
    const seen = new Set<string>();
    let reacted = false;
    for (let t = 0, i = 0; t < 120_000; t += DT, i++) {
      r.advance(input('stand', { hasLook, lookX: 40, lookY: -20 }), t, t === 0 ? 0 : DT, 0, 0);
      reacted ||= r.reacting;
      if (i % 60 !== 0 || t < 3000) continue;
      const m = createMockCtx();
      r.draw(m.ctx, { outline: 1.6, shadow: false, pixelsPerUnit: 1, skin: 'lime' });
      // Happy arcs are drawn with `arc` where open eyes use ellipses.
      seen.add(String(m.calls.filter((c) => c.name === 'arc').length));
    }
    return { faces: seen.size, reacted };
  };

  it('plays little games (a happy squint among them) without asking for the full frame rate, and not while watching the pointer', () => {
    const idle = faces(false);
    expect(idle.faces).toBeGreaterThan(faces(true).faces);
    expect(idle.reacted).toBe(false);
  }, slow(60_000));
});
