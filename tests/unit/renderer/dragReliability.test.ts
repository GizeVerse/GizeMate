// Long-uptime interaction reliability (1.7.0), renderer side. Each test fails on the 1.6.0 code:
// the hit-region reporter compared a frame timestamp with a performance.now() send time, a withheld frame
// callback left the heartbeat re-certifying an old (or empty) region for ever, and pointer moves left only
// on a frame. MOCKED: window, canvas and frame callbacks are stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatRenderState } from '../../../src/shared/cat';
import type { HitRegion, OverlayApi, OverlayPointerEvent } from '../../../src/shared/ipc';
import { HitRegionReporter } from '../../../src/renderer/overlay/hitRegion';
import { attachPointerInput, MOVE_STALL_FLUSH_MS } from '../../../src/renderer/overlay/input';
import { FRAME_STALL_MS, OverlayRuntime } from '../../../src/renderer/overlay/runtime';
import { createMockCtx } from './mockCtx';

describe('hit-region reporter with a clock that is behind its last send', () => {
  const rect = (x: number) => [{ x, y: 10, width: 40, height: 40 }];

  it('still sends a moved region when `now` is earlier than the last send time', () => {
    const sent: HitRegion[] = [];
    const reporter = new HitRegionReporter((r) => sent.push(r));
    expect(reporter.update(rect(0), 1, 10_000)).toBe(true);
    // A caller whose clock lags (frame timestamps behind performance.now()) must not be silenced.
    expect(reporter.update(rect(200), 1, 9_000)).toBe(true);
    expect(sent.at(-1)!.rects[0]!.x).toBe(200);
    expect(reporter.refresh(5_000)).toBe(true);
  });
});

describe('overlay runtime when frame callbacks are withheld', () => {
  let onRender: ((s: CatRenderState) => void) | null = null;
  let runtime: OverlayRuntime | null = null;
  const regions: HitRegion[] = [];

  const snapshot = (seq: number, t: number): CatRenderState => ({
    seq, t, x: 400, y: 300, snap: seq === 1, scale: 1, facing: 1, state: 'idle', clip: 'stand', clipStartedAt: 0, speed: 0, vy: 0, look: null,
    arousal: 0.2, contentment: 0.5, emote: null, emoteStartedAt: 0, opacity: 1, visible: true, skin: 'ginger', style: 'smooth', shadow: true, animSpeed: 1,
  });

  beforeEach(() => {
    regions.length = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    vi.stubGlobal('window', { devicePixelRatio: 1, innerWidth: 800, innerHeight: 600, addEventListener: () => undefined, removeEventListener: () => undefined });
    // The compositor never calls the frame callback.
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => createMockCtx(800, 600).ctx }) });
    const mock = createMockCtx(800, 600);
    const canvas = { width: 1, height: 1, getContext: () => mock.ctx, addEventListener: () => undefined, removeEventListener: () => undefined, setPointerCapture: () => undefined };
    const api: OverlayApi = {
      onRender: (cb) => {
        onRender = cb;
        return () => undefined;
      },
      onConfig: () => () => undefined,
      onSurfaceLines: () => () => undefined,
      ready: () => undefined,
      sendPointer: () => undefined,
      sendHitRegion: (r) => regions.push(r),
      reportError: () => undefined,
    };
    runtime = new OverlayRuntime(canvas as unknown as HTMLCanvasElement, api);
    runtime.start();
  });

  afterEach(() => {
    runtime?.dispose();
    runtime = null;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('draws from the heartbeat timer, so the clickable region follows the character instead of going stale', () => {
    onRender!(snapshot(1, 10_000));
    vi.advanceTimersByTime(FRAME_STALL_MS + 600);
    const drawn = regions.filter((r) => r.rects.length > 0);
    expect(drawn.length).toBeGreaterThan(0);
    const first = drawn.at(-1)!.rects[0]!.x;
    // The character walks on; frames are still withheld.
    for (let i = 2; i <= 12; i++) {
      onRender!({ ...snapshot(i, 10_000 + i * 400), x: 400 + i * 25 });
      vi.advanceTimersByTime(400);
    }
    expect(regions.at(-1)!.rects[0]!.x).toBeGreaterThan(first + 100);
  });
});

describe('pointer moves without frame callbacks', () => {
  afterEach(() => vi.useRealTimers());

  it('a pending move is sent after a short delay, so a drag does not wait for the release', () => {
    vi.useFakeTimers();
    const listeners = new Map<string, (e: unknown) => void>();
    const target = {
      addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
      removeEventListener: () => undefined,
      setPointerCapture: () => undefined,
    } as unknown as HTMLElement;
    const sent: OverlayPointerEvent[] = [];
    const detach = attachPointerInput(target, (e) => sent.push(e), () => 7, () => undefined);
    const ev = (x: number) => ({ clientX: x, clientY: 5, button: 0, buttons: 1, pointerId: 1, preventDefault: () => undefined });
    listeners.get('pointerdown')!(ev(0));
    listeners.get('pointermove')!(ev(40));
    expect(sent.map((e) => e.kind)).toEqual(['down']);
    vi.advanceTimersByTime(MOVE_STALL_FLUSH_MS);
    expect(sent.map((e) => e.kind)).toEqual(['down', 'move']);
    expect(sent[1]!.x).toBe(40);
    detach();
    vi.advanceTimersByTime(1000);
    expect(sent).toHaveLength(2);
  });
});
