// The cat simulation, the movement layer above the characters: everything a character's movement
// profile (CharacterModule.movement) changes about the way its body lives. The body-move scripts of
// the signature actions (free flight, rocket, grips on the screen top and under windows, portals,
// crawling, sniffing, patrols, big jumps, indirect approaches), a flyer's altitude, personal space, a
// ghost's size and transparency and its harmless scare, a slime's temporary trail, a rabbit's hops,
// watching the cursor and seeking the hand after a pet.
//
// Everything is selected by profile fields, never by a character id, and runs on the one sim tick:
// no timers, nothing for a character that is not active. The cat has no profile: every override
// returns what the layer below returned, draws nothing and adds no output field, so a seeded cat is
// byte-identical. The layer owns its own random stream.
import type { AnimClip, BodyEffectMark, BodyStance } from '../../shared/cat';
import { MAX_BODY_EFFECTS } from '../../shared/cat';
import type { MovementProfile, SignatureAction } from '../../shared/characters/types';
import type { Point, Rect } from '../../shared/geometry';
import { clamp } from '../../shared/geometry';
import type { SimOutput } from '../../shared/sim';
import type { Underside } from '../../shared/surfaces';
import type { HangTarget } from '../movement/modes';
import type { LandingInfo, MoverConfig, MoverStep, Pace, RoutePreference } from '../movement/mover';
import type { SurfacePoint } from '../movement/world';
import type { Activity } from './activity';
import { mulberry32 } from './random';
import { SimCharacter, seedOf } from './simCharacter';
import { CALM_STATES, PHYSICAL_STATES } from './states';

/** Most window undersides looked at in one go (a bound, far above a real desk). */
const MAX_UNDERSIDES = 64;
/** Undersides and ledges with less confidence than this are stale. */
const MIN_CONFIDENCE = 0.25;
/** A walk to the start of a move may take this long. */
const APPROACH_DEADLINE_MS = 20_000;
/** A flight to a point may take this long. */
const FLY_DEADLINE_MS = 14_000;
/** A grip run ends (lets go) after this long whatever happens. */
const HANG_DEADLINE_MS = 40_000;
/** The cursor moving faster than this (DIP/s) toward a shy body's space makes it back off. */
const SPACE_STARTLE_SPEED_DIP = 420;
/** A patrol's stops are this many body widths apart, and it looks about for this long at each. */
export const PATROL_STEP_BODY_WIDTHS = 2.4;
export const PATROL_SCAN_MS = 1600;
/** Pause between two retreats out of the way of the cursor. */
const SPACE_RETREAT_GAP_MS = 9000;
/** A pet this recent keeps a shy body near. */
const SPACE_PET_TRUST_MS = 20_000;
/** A scare at most this often. */
const SCARE_GAP_MS = 7000;
const SCARE_MS = 1100;
const RECOIL_MS = 900;
/** Time constant of the size and transparency changes, ms (calmer under reduced motion). */
const SHAPE_TAU_MS = 380;
const SHAPE_TAU_CALM_MS = 1100;
/** Largest size change under reduced motion. */
const CALM_SIZE_RANGE = 0.12;
/** One hop of a hopping gait lasts at least this long when it has to finish in place, ms. */
const HOP_SETTLE_MS = 220;
/** Trail blots are bounded by the profile and by this. */
const MAX_TRAIL_MARKS = MAX_BODY_EFFECTS - 2;
/** Alpha steps of the marks: the output list only changes when a step does. */
const ALPHA_STEPS = 16;

type MoveStage = 'approach' | 'go' | 'hang' | 'wait' | 'pause';

interface MoveRun {
  def: SignatureAction;
  stage: MoveStage;
  stageAt: number;
  deadline: number;
  /** Where the current walk or flight goes. */
  goal: Point | null;
  pace: Pace;
  hang: HangTarget | null;
  /** Traverses, sniffs, jumps or waypoints still to do. */
  left: number;
  until: number;
  spots: Point[];
}

interface TrailMark {
  x: number;
  y: number;
  at: number;
  size: number;
  /** The listed ledge the blot lies on (null: the floor). */
  surfaceId: string | null;
}

interface Hop {
  phase: number;
  heightDip: number;
  lengthDip: number;
  rate: number;
}

const NO_MARKS: readonly BodyEffectMark[] = Object.freeze([]);

const quantize = (v: number, steps: number): number => Math.round(clamp(v, 0, 1) * steps) / steps;

export abstract class SimMoves extends SimCharacter {
  /** This layer's own stream: the shared one and the signature one never move because of it. */
  private readonly moveRandom = mulberry32(seedOf('moves', this.character.id, this.cat.catId));
  private move: MoveRun | null = null;
  private calmApplied = false;
  // -- shape (size and transparency)
  private sizeNow = 1;
  private alphaNow = 1;
  private sizeBase = 1;
  private alphaBase = 1;
  private shapeDriftAt = 0;
  private scareAt = -Infinity;
  private shapeMoving = false;
  // -- trail
  private readonly marks: TrailMark[] = [];
  private markCache: BodyEffectMark[] = [];
  private worldSeen = -1;
  // -- hops
  private hop: Hop | null = null;
  private hopX: number | null = null;
  // -- personal space and affection
  private retreatAt = -Infinity;
  private pettedAt = -Infinity;
  private nuzzle: { at: number; flop: boolean } | null = null;
  private recoverAt: number | null = null;
  private cruiseGoalX: number | null = null;

  private get profileOf(): MovementProfile | undefined {
    return this.character.movement;
  }

  // ---- the body ------------------------------------------------------------------------------------

  /** The movement engine's configuration with the character's own physics (the cat: unchanged). */
  protected override moverConfig(): MoverConfig {
    const base = super.moverConfig();
    // Also runs while the base class is being constructed: only fields of the base may be read here.
    const p = this.character.movement;
    if (!p) return base;
    const flyer = p.flight?.kind === 'hover' ? { speedDip: p.flight.speedDip, accelDip: p.flight.accelDip } : null;
    return {
      ...base,
      body: { widthDip: this.character.body.widthDip, heightDip: this.character.body.heightDip },
      ...(p.jump?.upScale !== undefined ? { jumpUpScale: p.jump.upScale } : {}),
      ...(p.jump?.clearance ? { jumpClearance: p.jump.clearance, seed: seedOf('jump', this.character.id, this.cat.catId) } : {}),
      ...(p.agility !== undefined ? { agility: p.agility } : {}),
      ...(p.climbScale !== undefined ? { climbScale: p.climbScale } : {}),
      // A flyer needs no window, side or edge to get anywhere.
      ...(flyer ? { hover: flyer, perchOnWindows: false, walls: false, tabStrips: false, screenEdges: false } : {}),
      ...(p.stick ? { stick: { holdMs: p.stick.holdMs, slideDip: p.stick.slideDip } } : {}),
      ...(this.reducedNow() ? { calm: true } : {}),
    };
  }

  // ---- per tick ------------------------------------------------------------------------------------

  protected override updateActivity(): void {
    super.updateActivity();
    const p = this.profileOf;
    if (!p) return;
    const calm = this.reducedNow();
    if (calm !== this.calmApplied) {
      this.calmApplied = calm;
      if (this.mover.setConfig(this.moverConfig())) this.snapNext = true;
    }
    this.watchGrip();
    if (p.shape) this.stepShape(p.shape);
    if (p.space) this.keepSpace(p.space.keepBodyWidths);
    if (p.observes) this.watchTheCursor();
    this.stepAffection();
  }

  protected override onMoverStep(step: MoverStep): void {
    super.onMoverStep(step);
    const p = this.profileOf;
    if (!p) return;
    if (p.trail) this.stepTrail(p.trail, step);
    if (p.hops) this.stepHops(p.hops);
    if (p.stick && step.landed && step.landed.thrown) this.recoverAt = this.now + 300;
    // A slime thrown against a side clings: it recovers with a puddle once it has peeled off and landed.
    if (p.stick && this.mover.stuckOn !== null) this.recoverAt = Number.POSITIVE_INFINITY;
    else if (p.stick && step.landed && this.recoverAt === Number.POSITIVE_INFINITY) this.recoverAt = this.now + 300;
  }

  // ---- goals: a flyer's altitude and a shy body's distance ---------------------------------------------

  protected override goTo(p: Point, pace: Pace, allowJump: boolean, arriveRadiusPx?: number, opts: { route?: RoutePreference; literal?: boolean; surfaceId?: string } = {}): void {
    const profile = this.profileOf;
    if (!profile) {
      super.goTo(p, pace, allowJump, arriveRadiusPx, opts);
      return;
    }
    let target = p;
    if (profile.space) target = this.spacedGoal(p, profile.space.keepBodyWidths);
    if (this.mover.hovering && opts.literal !== true) this.chooseAltitude(target.x);
    super.goTo(target, pace, allowJump, arriveRadiusPx, opts);
  }

  /** A goal near the cursor stops short of it, on the side the body already is (not in Laser Mode). */
  private spacedGoal(p: Point, keepBodyWidths: number): Point {
    const c = this.env?.cursor;
    const m = this.mover;
    if (!c || !Number.isFinite(c.x) || this.laserModeOn() || Math.abs(c.y - (m.y - m.bodyHeight / 2)) > 3 * m.bodyHeight) return p;
    const keep = keepBodyWidths * m.bodyWidth;
    if (Math.abs(p.x - c.x) >= keep) return p;
    const side = m.x >= c.x ? 1 : -1;
    const r = m.walkRange;
    let x = c.x + side * keep;
    if (r && (x < r.x0 || x > r.x1)) x = clamp(x, r.x0, r.x1);
    return { x, y: p.y };
  }

  /** A flyer picks a new height with every new leg: often low, sometimes high up the screen. */
  private chooseAltitude(x: number): void {
    const m = this.mover;
    if (this.cruiseGoalX !== null && Math.abs(x - this.cruiseGoalX) < 2 * m.bodyWidth) return;
    this.cruiseGoalX = x;
    const wa = m.fullWorldModel.display(m.displayId)?.workAreaPx;
    if (!wa) return;
    const low = this.moveRandom() < (this.reducedNow() ? 0.7 : 0.3);
    const top = wa.y + m.bodyHeight * this.sizeNow;
    m.setCruise(low ? null : top + this.moveRandom() * Math.max(0, wa.y + wa.height - top));
  }

  protected override travelGoal(def: SignatureAction): number | null {
    const x = super.travelGoal(def);
    const space = this.profileOf?.space;
    if (x === null || !space || def.movement !== 'toward-cursor') return x;
    const c = this.env?.cursor;
    if (!c) return x;
    const keep = space.keepBodyWidths * this.mover.bodyWidth;
    return Math.abs(x - c.x) >= keep ? x : c.x + (this.mover.x >= c.x ? 1 : -1) * keep;
  }

  /** A flyer wanders to somewhere else on the screen (its height is chosen with the leg). */
  protected override wanderTarget(): Point | null {
    const m = this.mover;
    if (!m.hovering) return super.wanderTarget();
    const x = this.spotAlong(2, 8);
    return x === null ? null : { x, y: m.world.floorYAt(x) ?? m.y };
  }

  protected override cornerTarget(): Point | null {
    const m = this.mover;
    if (!m.hovering) return super.cornerTarget();
    const r = m.walkRange;
    if (!r) return null;
    const x = m.x - r.x0 > r.x1 - m.x ? r.x0 + 0.6 * m.bodyWidth : r.x1 - 0.6 * m.bodyWidth;
    return Math.abs(x - m.x) >= 3 * m.bodyWidth ? { x, y: m.world.floorYAt(x) ?? m.y } : null;
  }

  // ---- body moves ------------------------------------------------------------------------------------

  protected override allowedOnStay(def: SignatureAction): boolean {
    // A portal and a rocket leave from a window top as well as from the floor.
    if (def.movement === 'rocket' && this.profileOf?.flight?.kind === 'rocket') return true;
    return super.allowedOnStay(def) || (this.usesPortal() && (def.movement === 'portal' || def.movement === 'teleport'));
  }

  protected override moveFeasible(def: SignatureAction): boolean {
    const p = this.profileOf;
    if (!p) return false;
    const m = this.mover;
    const standing = m.mode === 'ground';
    switch (def.movement) {
      case 'fly':
        return m.hovering;
      case 'fly-cursor':
        return m.hovering && this.cursorPoint() !== null;
      case 'rocket':
        return p.flight?.kind === 'rocket' && standing && !this.disabled.has('perchOnWindows');
      case 'hang-top':
        return p.hang?.screenTop === true && standing && !this.disabled.has('screenEdges') && !this.disabled.has('climbWindows') && m.screenTopTargets(p.hang.cornerClearDip).length > 0;
      case 'hang-under':
        return p.hang?.undersides === true && standing && !this.disabled.has('climbWindows') && !this.disabled.has('perchOnWindows') && this.undersideTargets(p.hang.reachDip).length > 0;
      case 'portal':
        return p.portal !== undefined && standing && this.portalLedges().length > 0;
      case 'teleport':
        return p.portal !== undefined && standing;
      case 'crawl':
      case 'sniff':
      case 'patrol': {
        const r = m.walkRange;
        return standing && r !== null && r.x1 - r.x0 >= 3 * m.bodyWidth;
      }
      case 'big-jump':
        return standing && m.balance <= 0;
      case 'circle': {
        const c = this.cursorPoint();
        return c !== null && m.grounded && Math.abs(c.x - m.x) < 14 * m.bodyWidth && m.walkRange !== null;
      }
      default:
        return false;
    }
  }

  protected override startMove(def: SignatureAction): boolean {
    const p = this.profileOf;
    if (!p || !this.moveFeasible(def)) return false;
    const m = this.mover;
    const run: MoveRun = { def, stage: 'go', stageAt: this.now, deadline: this.now + FLY_DEADLINE_MS, goal: null, pace: 'walk', hang: null, left: 0, until: 0, spots: [] };
    switch (def.movement) {
      case 'fly': {
        run.goal = this.flightSpot();
        run.pace = this.moveRandom() < 0.3 ? 'run' : 'walk';
        run.left = this.moveRandom() < 0.5 ? 1 : 0;
        break;
      }
      case 'fly-cursor': {
        const c = this.cursorPoint() as Point;
        const side = m.x >= c.x ? 1 : -1;
        run.goal = m.flightClamp({ x: c.x + side * 2.4 * m.bodyWidth, y: c.y + 0.6 * m.bodyHeight });
        run.pace = 'slow';
        break;
      }
      case 'rocket': {
        const dest = this.landingSpotFor(0.7);
        if (!dest || !m.startRocket(dest, { speedDip: p.flight?.speedDip ?? 400 }, this.now)) return false;
        this.stop();
        run.stage = 'wait';
        break;
      }
      case 'hang-top': {
        const options = m.screenTopTargets(p.hang?.cornerClearDip ?? 0);
        // The nearer side, as a rule.
        options.sort((a, b) => Math.abs(a.standX - m.x) - Math.abs(b.standX - m.x));
        const pick = options[this.moveRandom() < 0.75 ? 0 : options.length - 1];
        if (!pick) return false;
        run.stage = 'approach';
        run.hang = pick.target;
        run.goal = { x: pick.standX, y: m.y };
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      case 'hang-under': {
        const options = this.undersideTargets(p.hang?.reachDip ?? 0);
        const pick = options[Math.floor(this.moveRandom() * options.length)];
        if (!pick) return false;
        run.stage = 'approach';
        run.hang = pick.target;
        run.goal = { x: pick.standX, y: m.y };
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      case 'portal':
      case 'teleport': {
        const dest = def.movement === 'portal' ? this.landingSpotFor(1) : this.landingSpotFor(0.4);
        const times = p.portal;
        if (!dest || !times || !m.startPortal(dest, times, this.now)) return false;
        this.stop();
        this.playSound(this.character.sound.cues.voice, true);
        run.stage = 'wait';
        break;
      }
      case 'crawl': {
        const x = this.spotAlong(2, 4.5);
        if (x === null) return false;
        run.goal = { x, y: m.y };
        run.pace = 'stalk';
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      case 'sniff': {
        run.left = 2 + (this.moveRandom() < 0.5 ? 1 : 0);
        const x = this.sniffSpot();
        if (x === null) return false;
        run.goal = { x, y: m.y };
        run.stage = 'approach';
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      case 'patrol': {
        const spots = this.patrolSpots();
        const first = spots.shift();
        if (!first) return false;
        run.goal = first;
        run.spots = spots;
        run.stage = 'approach';
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      case 'big-jump': {
        run.stage = 'pause';
        run.left = 1 + Math.floor(this.moveRandom() * 3);
        run.until = this.now;
        run.deadline = this.now + 12_000;
        break;
      }
      case 'circle': {
        const spots = this.circleSpots(p.space?.keepBodyWidths ?? 3);
        if (spots.length === 0) return false;
        run.goal = spots.shift() as Point;
        run.spots = spots;
        run.pace = 'stalk';
        run.stage = 'approach';
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        break;
      }
      default:
        return false;
    }
    this.move = run;
    if (run.goal) this.headFor(run);
    return true;
  }

  private headFor(run: MoveRun): void {
    if (!run.goal) return;
    this.act.goalStatus = 'none';
    this.goTo(run.goal, run.pace, false, undefined, this.mover.hovering ? { literal: true } : {});
  }

  protected override moveRunning(): boolean {
    const run = this.move;
    if (!run) return false;
    if (this.now >= run.deadline) return false;
    const m = this.mover;
    const arrived = this.act.goalStatus === 'arrived' || this.act.goalStatus === 'unreachable';
    // A hold-still pause dropped the goal: on again once it is over.
    if ((run.stage === 'go' || run.stage === 'approach') && run.goal && !m.hasGoal && !arrived) this.headFor(run);
    switch (run.stage) {
      case 'go': {
        if (!arrived) return true;
        if (run.left > 0) {
          run.left--;
          run.goal = this.flightSpot();
          this.headFor(run);
          return true;
        }
        return false;
      }
      case 'approach': {
        if (!arrived) return true;
        if (run.def.movement === 'sniff' || run.def.movement === 'circle' || run.def.movement === 'patrol') {
          this.stop();
          run.stage = 'pause';
          // A patrol keeps exact time; the others linger as long as they like.
          run.until = this.now + (run.def.movement === 'patrol' ? PATROL_SCAN_MS : 1200 + this.moveRandom() * 1400);
          return true;
        }
        const t = run.hang;
        const hang = this.profileOf?.hang;
        if (!t || !hang || !run.goal || Math.abs(m.x - run.goal.x) > 0.7 * m.bodyWidth) return false;
        // The window may have moved while it walked over: take the edge as it is now.
        let target: HangTarget = t;
        if (t.on === 'underside') {
          const fresh = this.undersideTargets(hang.reachDip).find((o) => o.target.id === t.id);
          if (!fresh) return false;
          target = fresh.target;
        }
        this.stop();
        if (!m.startGrip(target, { climbDip: hang.climbDip, traverseDip: hang.traverseDip }, this.now)) return false;
        this.pose = 'hang';
        run.stage = 'hang';
        // Under a window it may roam a bit; along the whole top of the screen one or two crossings are plenty.
        run.left = 1 + Math.floor(this.moveRandom() * (target.on === 'screenTop' ? 2 : 3));
        run.until = 0;
        run.deadline = this.now + HANG_DEADLINE_MS;
        return true;
      }
      case 'hang': {
        const view = m.hangView;
        if (!view) {
          // It let go (or fell): wait for the landing.
          run.stage = 'wait';
          run.deadline = this.now + 8000;
          return true;
        }
        if (!m.hangResting) {
          run.until = 0;
          return true;
        }
        if (run.until === 0) {
          run.until = this.now + 1500 + this.moveRandom() * 3000;
          this.pose = this.pickGrip(view.on);
          if (this.moveRandom() < 0.4) this.emotes.show(this.moveRandom() < 0.5 ? 'note' : 'sparkle', this.now);
          return true;
        }
        if (this.now < run.until) return true;
        run.until = 0;
        this.pose = 'hang';
        if (run.left > 0 && this.now < run.deadline - 12_000) {
          run.left--;
          const span = view.x1 - view.x0;
          let x = view.x0 + this.moveRandom() * span;
          if (Math.abs(x - m.x) < m.bodyWidth) x = m.x - view.x0 > view.x1 - m.x ? view.x0 + 0.2 * span : view.x1 - 0.2 * span;
          m.hangTo(x);
          return true;
        }
        // Down again: climb from the top of the screen; from under a window swing off or drop.
        m.hangRelease(view.on === 'screenTop' ? 'climbDown' : this.moveRandom() < 0.5 ? 'fling' : 'drop', this.now);
        return true;
      }
      case 'pause': {
        if (run.def.movement === 'big-jump') {
          if (m.mode !== 'ground' || this.now < run.until) return true;
          if (run.left <= 0) return false;
          run.left--;
          run.until = this.now + 900;
          const j = this.profileOf?.hops?.heightDip ?? [20, 60];
          if (!m.leap(this.now, (j[0] + this.moveRandom() * (j[1] - j[0])) * 2.6, (this.moveRandom() - 0.5) * 0.8 * m.bodyWidth)) return false;
          return true;
        }
        // A patrol and a sniff look ahead of themselves; the indirect approach watches the cursor.
        const look = run.def.movement === 'circle' ? this.cursorPoint() : { x: m.x + m.facing * m.bodyWidth, y: run.def.movement === 'patrol' ? m.y - 0.6 * m.bodyHeight : m.y };
        if (look) {
          m.faceToward(look.x, this.now);
          this.setGlance(look, 300);
        }
        if (this.now < run.until) return true;
        if (run.def.movement === 'sniff') {
          if (--run.left <= 0) return false;
          const x = this.sniffSpot();
          if (x === null) return false;
          run.goal = { x, y: m.y };
        } else {
          const next = run.spots.shift();
          if (!next) return false;
          run.goal = next;
          run.pace = 'walk';
        }
        run.stage = 'approach';
        run.deadline = this.now + APPROACH_DEADLINE_MS;
        this.headFor(run);
        return true;
      }
      case 'wait':
        return m.busy || m.mode !== 'ground' ? true : false;
    }
  }

  protected override endMove(interrupted: boolean): void {
    const run = this.move;
    this.move = null;
    if (!run) return;
    this.stop();
    const m = this.mover;
    if (!m.busy) return;
    if (m.rocketPhase !== null) m.abortRocket(this.now);
    else if (m.portalView !== null) m.abortPortal();
    // A grip holds still (a pet up there); watchGrip lets go once nothing asks it to stay.
    else if (m.hangView !== null) {
      m.hangTo(null);
      if (!interrupted) this.letGo();
    }
  }

  private letGo(): void {
    const view = this.mover.hangView;
    if (view) this.mover.hangRelease(view.on === 'screenTop' ? 'climbDown' : 'drop', this.now);
  }

  /** Nobody asks it to hang any more (the script ended, the pet is over, a mode change): it comes down. */
  private watchGrip(): void {
    if (this.mover.hangView === null || this.move !== null) return;
    const s = this.act.state;
    if (s === 'beingPetted' || s === 'held') return;
    this.letGo();
  }

  // ---- targets ---------------------------------------------------------------------------------------

  private cursorPoint(): Point | null {
    const c = this.env?.cursor;
    return c && Number.isFinite(c.x) && Number.isFinite(c.y) ? { x: c.x, y: c.y } : null;
  }

  private workArea(): Rect | null {
    const m = this.mover;
    return m.fullWorldModel.display(m.displayId)?.workAreaPx ?? null;
  }

  /** A spot anywhere in the air of a display it may use, well away from where it is. */
  private flightSpot(): Point {
    const m = this.mover;
    const displays = m.world.displays.filter((d) => !m.isOffLimits(d.id));
    const d = displays.length > 1 && this.moveRandom() < 0.25 ? displays[Math.floor(this.moveRandom() * displays.length)] : (m.world.display(m.displayId) ?? displays[0]);
    const wa = d?.workAreaPx ?? { x: m.x, y: m.y, width: 1, height: 1 };
    let best: Point = { x: m.x, y: m.y };
    for (let i = 0; i < 3; i++) {
      const p = m.flightClamp({ x: wa.x + this.moveRandom() * wa.width, y: wa.y + this.moveRandom() * wa.height });
      best = p;
      if (Math.hypot(p.x - m.x, p.y - m.y) > 4 * m.bodyWidth) break;
    }
    return best;
  }

  /** An x on the surface it stands on, `lo`..`hi` body widths away. */
  private spotAlong(lo: number, hi: number): number | null {
    const m = this.mover;
    const r = m.walkRange;
    if (!r) return null;
    let dir = this.moveRandom() < 0.5 ? -1 : 1;
    const dist = (lo + this.moveRandom() * (hi - lo)) * m.bodyWidth;
    if (m.x + dir * dist < r.x0 || m.x + dir * dist > r.x1) dir = -dir;
    const x = clamp(m.x + dir * dist, r.x0, r.x1);
    return Math.abs(x - m.x) >= 0.8 * m.bodyWidth ? x : null;
  }

  /** Something worth a sniff: under the front window's corner, near (not at) the cursor, or just over there. */
  private sniffSpot(): number | null {
    const m = this.mover;
    const r = m.walkRange;
    if (!r) return null;
    const fg = this.watchableForeground();
    const u = this.moveRandom();
    let x: number | null = null;
    if (u < 0.3 && fg) x = fg.rect.x + (this.moveRandom() < 0.5 ? 0 : fg.rect.width);
    else if (u < 0.5) {
      const c = this.cursorPoint();
      if (c) x = c.x + (m.x >= c.x ? 1 : -1) * 1.4 * m.bodyWidth;
    }
    if (x === null) return this.spotAlong(1.2, 3.5);
    x = clamp(m.x + clamp(x - m.x, -6 * m.bodyWidth, 6 * m.bodyWidth), r.x0, r.x1);
    return Math.abs(x - m.x) >= 0.8 * m.bodyWidth ? x : this.spotAlong(1.2, 3.5);
  }

  /** A patrol's stops: two evenly spaced ones toward the side with more room, then back to the start. */
  private patrolSpots(): Point[] {
    const m = this.mover;
    const r = m.walkRange;
    if (!r) return [];
    const dir = r.x1 - m.x >= m.x - r.x0 ? 1 : -1;
    const room = dir > 0 ? r.x1 - m.x : m.x - r.x0;
    const step = Math.min(PATROL_STEP_BODY_WIDTHS * m.bodyWidth, room / 2);
    if (step < 0.8 * m.bodyWidth) return [];
    const x0 = m.x;
    return [x0 + dir * step, x0 + 2 * dir * step, x0].map((x) => ({ x: clamp(x, r.x0, r.x1), y: m.y }));
  }

  /** Waypoints around the cursor that never come inside the personal space. */
  private circleSpots(keepBodyWidths: number): Point[] {
    const m = this.mover;
    const r = m.walkRange;
    const c = this.cursorPoint();
    if (!r || !c) return [];
    const bw = m.bodyWidth;
    const keep = keepBodyWidths * bw;
    const side = m.x >= c.x ? 1 : -1;
    // With the cursor high up it may pass underneath to the other side; low down it stays on its own.
    const high = m.y - c.y > keep;
    const xs = [c.x + side * keep * 1.9, high ? c.x - side * keep * 1.4 : c.x + side * keep * 1.15];
    const out: Point[] = [];
    for (const raw of xs) {
      const x = clamp(raw, r.x0, r.x1);
      if (!high && Math.abs(x - c.x) < keep) continue;
      if (Math.abs(x - (out[out.length - 1]?.x ?? m.x)) >= 0.6 * bw) out.push({ x, y: m.y });
    }
    return out;
  }

  /** Window tops and tab strips a portal or a rocket may reach (never private or leaving ones, never the one under it). */
  private portalLedges(): Array<{ key: string; x0: number; x1: number; y: number }> {
    const m = this.mover;
    if (this.disabled.has('perchOnWindows')) return [];
    const here = m.attachedSurface?.surfaceId ?? null;
    return m.ledgeSurfaces.filter(
      (l) => l.key !== here && (l.surfaceKind === 'windowTop' || l.surfaceKind === 'tabStrip') && l.phase !== 'leaving' && !(l.ownerId !== null && this.excludedWindows.has(l.ownerId)),
    );
  }

  /** Where to travel to: a ledge with probability `ledgeShare` (when there is one), else a floor spot. */
  private landingSpotFor(ledgeShare: number): SurfacePoint | null {
    const m = this.mover;
    const ledges = this.portalLedges();
    const surfaces = m.ledgeSurfaces;
    if (ledges.length > 0 && this.moveRandom() < ledgeShare) {
      const l = ledges[Math.floor(this.moveRandom() * ledges.length)] as (typeof ledges)[number];
      const surface = surfaces.find((s) => s.key === l.key);
      if (surface) {
        const x = surface.x0 + this.moveRandom() * (surface.x1 - surface.x0);
        return { surface, x, y: surface.y };
      }
    }
    const wa = this.workArea();
    if (!wa) return null;
    const floor = m.world.floorFor(m.displayId);
    if (!floor) return null;
    for (let i = 0; i < 4; i++) {
      const p = m.world.floorPoint(floor, wa.x + this.moveRandom() * wa.width);
      if (Math.abs(p.x - m.x) >= 3 * m.bodyWidth || m.attachedSurface !== null) return p;
    }
    return null;
  }

  private undersideTargets(reachDip: number): Array<{ target: Extract<HangTarget, { on: 'underside' }>; standX: number }> {
    const list: readonly Underside[] = this.env?.undersides ?? [];
    const out: Array<{ target: Extract<HangTarget, { on: 'underside' }>; standX: number }> = [];
    for (let i = 0; i < list.length && i < MAX_UNDERSIDES; i++) {
      const u = list[i] as Underside;
      if (!u || u.excluded === true || this.excludedWindows.has(u.ownerId) || (typeof u.confidence === 'number' && u.confidence < MIN_CONFIDENCE)) continue;
      const t = this.mover.undersideTarget(u, reachDip);
      if (t) out.push(t);
    }
    return out;
  }

  // ---- grips, poses and stances ------------------------------------------------------------------------

  private pose: BodyStance = 'hang';

  private pickGrip(on: 'screenTop' | 'underside'): BodyStance {
    if (this.reducedNow()) return 'hang-still';
    const u = this.moveRandom();
    // Upside down needs the long drop under the top of the screen to read well.
    if (on === 'screenTop' && u > 0.7) return 'hang-flip';
    return u < 0.4 ? 'hang' : u < 0.75 ? 'hang-one' : 'hang-flip';
  }

  /** The clip the body itself dictates (a manoeuvre, a scare), or null for what the activity chose. */
  protected override bodyClip(): AnimClip | null {
    if (!this.profileOf) return null;
    const m = this.mover;
    const view = m.portalView;
    if (view) return view.phase === 'enter' || view.phase === 'transit' ? 'vanish' : view.phase === 'exit' ? 'appear' : 'stand';
    const hang = m.hangView;
    if (hang) return hang.below ? 'swing' : hang.phase === 'leap' ? 'jump' : 'climb';
    const rocket = m.rocketPhase;
    if (rocket) return rocket === 'ignite' ? 'crouch' : rocket === 'burst' ? 'jump' : 'fall';
    if (m.stuckOn !== null) return 'squish';
    if (this.scaring()) return 'beam';
    if (this.move?.stage === 'pause' && this.move.def.movement === 'sniff') return 'stand';
    if (this.move?.stage === 'pause' && this.move.def.movement === 'patrol' && !PHYSICAL_STATES.has(this.act.state)) return 'scan';
    return null;
  }

  private scaring(): boolean {
    return this.now - this.scareAt < SCARE_MS && !this.mover.held && !this.mover.airborne;
  }

  private stance(): BodyStance | null {
    const m = this.mover;
    if (m.rocketPhase !== null) return 'rocket';
    if (m.hangView) {
      if (m.hangView.phase !== 'grip') return m.hangView.below ? 'hang' : null;
      if (this.act.state === 'beingPetted' || this.reducedNow()) return 'hang-still';
      // The poses are for resting there: on the move it goes hand over hand.
      return m.hangResting ? this.pose : 'hang';
    }
    if (m.stuckOn !== null) return 'stick';
    if (this.scaring()) return 'scare';
    const run = this.move;
    if (run && !PHYSICAL_STATES.has(this.act.state)) {
      if (run.def.movement === 'crawl') return 'crawl';
      if (run.def.movement === 'sniff' && run.stage === 'pause') return 'sniff';
      if (run.def.movement === 'circle' && run.stage === 'pause') return 'observe';
    }
    if (this.profileOf?.observes && CALM_STATES.has(this.act.state) && this.observing) return 'observe';
    return null;
  }

  // ---- watching the cursor -------------------------------------------------------------------------------

  private observing = false;

  /** Eyes and face follow the pointer while it sits about: looking only, nothing is read or kept. */
  private watchTheCursor(): void {
    const c = this.cursorPoint();
    const m = this.mover;
    this.observing = c !== null && this.mode === 'normal' && CALM_STATES.has(this.act.state) && this.act.state !== 'resting' && Math.hypot(c.x - m.x, c.y - m.y) < 10 * m.bodyWidth;
    if (this.observing && c) m.faceToward(c.x, this.now);
  }

  protected override lookForState(): Point | null {
    if (this.observing && this.profileOf?.observes) {
      const c = this.cursorPoint();
      if (c) return c;
    }
    return super.lookForState();
  }

  // ---- personal space and affection ------------------------------------------------------------------------

  /** A quick approach into its space makes it step away; a slow, gentle hand is let near. */
  private keepSpace(keepBodyWidths: number): void {
    const c = this.env?.cursor;
    const m = this.mover;
    if (!c || this.mode !== 'normal' || !m.grounded || this.laserModeOn() || this.env?.cursorOverCat === true) return;
    if (this.now - this.retreatAt < SPACE_RETREAT_GAP_MS || this.now - this.pettedAt < SPACE_PET_TRUST_MS) return;
    const s = this.act.state;
    if (!(CALM_STATES.has(s) || s === 'walking') || this.move !== null) return;
    const keep = keepBodyWidths * m.bodyWidth;
    const dx = m.x - c.x;
    if (Math.hypot(dx, m.y - m.bodyHeight / 2 - c.y) > keep || (Number.isFinite(c.speed) ? c.speed : 0) / m.scale < SPACE_STARTLE_SPEED_DIP) return;
    const r = m.walkRange;
    if (!r) return;
    let dir = dx >= 0 ? 1 : -1;
    let x = clamp(c.x + dir * keep * (1.4 + 0.8 * this.moveRandom()), r.x0, r.x1);
    // Cornered: it slips past to the other side.
    if (Math.abs(x - c.x) < keep) {
      dir = -dir;
      x = clamp(c.x + dir * keep * 1.6, r.x0, r.x1);
    }
    if (Math.abs(x - m.x) < 0.8 * m.bodyWidth) return;
    if (this.request('walking', 'stimulus', { variant: 'wander', target: { x, y: m.y } }) === 'ok') {
      this.retreatAt = this.now;
      this.setGlance({ x: c.x, y: c.y }, 1200);
    }
  }

  private stepAffection(): void {
    const m = this.mover;
    if (this.recoverAt !== null && this.now >= this.recoverAt && m.mode === 'ground' && CALM_STATES.has(this.act.state)) {
      // The distinctive recovery: it lies flat a moment, then wobbles back into shape.
      this.recoverAt = null;
      this.playOneShot(this.reducedNow() ? 'squish' : 'hide', this.reducedNow() ? 600 : 1300);
    }
    const n = this.nuzzle;
    if (!n || this.now < n.at) return;
    if (this.mode !== 'normal' || m.mode !== 'ground' || !CALM_STATES.has(this.act.state)) {
      if (this.now - n.at > 6000) this.nuzzle = null;
      return;
    }
    if (!n.flop) {
      // A little hop toward the hand, then a flop beside it.
      const c = this.cursorPoint();
      const dx = c ? clamp(c.x - m.x, -0.8 * m.bodyWidth, 0.8 * m.bodyWidth) : 0;
      this.emotes.show('heart', this.now, true);
      if (!this.reducedNow()) m.leap(this.now, 34, dx);
      this.nuzzle = { at: this.now + 900, flop: true };
      return;
    }
    this.nuzzle = null;
    this.playOneShot('loaf', 2800);
  }

  protected override enterActivity(a: Activity): void {
    super.enterActivity(a);
    const p = this.profileOf;
    if (!p) return;
    if (a.state === 'beingPetted') this.pettedAt = this.now;
    // Irritated: the harmless boo.
    if (p.shape && (a.state === 'annoyed' || a.state === 'startled') && this.now - this.scareAt >= SCARE_GAP_MS) {
      this.scareAt = this.now;
      this.emotes.show('exclaim', this.now, true);
      this.playSound(this.character.sound.cues.startled, true);
    }
  }

  /**
   * A flyer never hits the ground, so a toss or a rough drag has no landing to answer: the reaction
   * the others have on landing comes as it catches itself in the air.
   */
  protected override enterLanding(a: Activity): void {
    const release = this.pendingRelease;
    super.enterLanding(a);
    if (a.landing || !release || !this.mover.hovering || this.mode !== 'normal') return;
    this.discardSuspended();
    const caught: LandingInfo = { impactDip: 0, thrown: release.trigger === 'throw', intentional: false, fallHeightDip: 0, forced: false, impact: 'medium', jumpKind: null, slipped: false, plannedSupportId: null, plannedOutcome: null };
    a.then = this.rollThrowReaction(caught, release.trigger, release.speedDip);
  }

  protected override exitActivity(a: Activity): void {
    super.exitActivity(a);
    if (this.profileOf?.nuzzles && a.state === 'beingPetted') {
      this.pettedAt = this.now;
      this.nuzzle = { at: this.now + 500, flop: false };
    }
  }

  // ---- shape --------------------------------------------------------------------------------------------------

  private stepShape(shape: NonNullable<MovementProfile['shape']>): void {
    const calm = this.reducedNow();
    const [a0, a1] = shape.alpha;
    const s0 = calm ? Math.max(shape.scale[0], 1 - CALM_SIZE_RANGE) : shape.scale[0];
    const s1 = calm ? Math.min(shape.scale[1], 1 + CALM_SIZE_RANGE) : shape.scale[1];
    if (this.now >= this.shapeDriftAt) {
      // Now and then it drifts a little more or less solid, a little bigger or smaller.
      this.shapeDriftAt = this.now + 8000 + this.moveRandom() * 16_000;
      this.alphaBase = this.moveRandom() < 0.6 ? a1 : a0 + (a1 - a0) * (0.35 + 0.65 * this.moveRandom());
      this.sizeBase = clamp(0.9 + 0.2 * this.moveRandom(), s0, s1);
    }
    let size = this.sizeBase;
    let alpha = this.alphaBase;
    const s = this.act.state;
    const effect = this.runningSignature()?.effect;
    const sinceScare = this.now - this.scareAt;
    if (this.mover.held) {
      size = 1;
      alpha = a1;
    } else if (sinceScare < SCARE_MS) {
      size = calm ? s1 : shape.scare;
      alpha = a1;
    } else if (sinceScare < SCARE_MS + RECOIL_MS) {
      size = Math.max(s0, 0.84);
      alpha = a1;
    } else if (s === 'beingPetted') {
      size = Math.min(s1, 1.08);
      alpha = a1;
    } else if (effect === 'fade') alpha = a0;
    else if (effect === 'grow') size = s1;
    else if (effect === 'shrink') size = s0;
    else if (s === 'sleeping' || s === 'fallingAsleep') {
      size = Math.max(s0, 0.92);
      alpha = a0 + (a1 - a0) * 0.55;
    }
    const k = 1 - Math.exp(-this.dt / (calm ? SHAPE_TAU_CALM_MS : sinceScare < SCARE_MS ? SHAPE_TAU_MS / 3 : SHAPE_TAU_MS));
    this.sizeNow = Math.abs(size - this.sizeNow) < 0.006 ? size : this.sizeNow + (size - this.sizeNow) * k;
    this.alphaNow = Math.abs(alpha - this.alphaNow) < 0.012 ? alpha : this.alphaNow + (alpha - this.alphaNow) * k;
    this.shapeMoving = this.sizeNow !== size || this.alphaNow !== alpha;
    this.mover.setSizeFactor(this.sizeNow);
  }

  // ---- trail ------------------------------------------------------------------------------------------------

  private stepTrail(trail: NonNullable<MovementProfile['trail']>, step: MoverStep): void {
    const m = this.mover;
    const version = m.fullWorldModel.version;
    if (version !== this.worldSeen) {
      this.worldSeen = version;
      this.marks.length = 0;
    }
    // Blots expire, and go with a window that closed or moved under them.
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mark = this.marks[i] as TrailMark;
      let gone = this.now - mark.at >= trail.lifeMs;
      if (!gone && mark.surfaceId !== null) {
        const s = this.surfaceIndex.get(mark.surfaceId);
        gone = !s || s.orientation !== 'ledge' || Math.abs(s.y - mark.y) > 1 || mark.x < s.x0 - 1 || mark.x > s.x1 + 1;
      }
      if (gone) this.marks.splice(i, 1);
    }
    if (m.mode !== 'ground' || this.mode !== 'normal') return;
    const landed = step.landed !== null;
    const spacing = trail.spacingDip * m.scale * (this.reducedNow() ? 2 : 1);
    const last = this.marks[this.marks.length - 1];
    const moving = m.groundSpeed > 4 * m.scale;
    if (!landed && (!moving || (last !== undefined && Math.hypot(m.x - last.x, m.y - last.y) < spacing))) return;
    const on = m.attachedSurface;
    const crawl = this.move?.def.movement === 'crawl';
    this.marks.push({ x: m.x - m.facing * 0.2 * m.bodyWidth, y: m.y, at: this.now, size: trail.sizeDip * (landed ? 1.7 : crawl ? 1.25 : 0.8 + 0.4 * this.moveRandom()), surfaceId: on ? on.surfaceId : null });
    const max = Math.min(trail.max, MAX_TRAIL_MARKS);
    while (this.marks.length > max) this.marks.shift();
  }

  /** The blots as the output shows them; the same list again until a blot or an alpha step changes. */
  private trailEffects(lifeMs: number): readonly BodyEffectMark[] {
    const marks = this.marks;
    const alphaOf = (mark: TrailMark): number => quantize((lifeMs - (this.now - mark.at)) / (lifeMs * 0.6), ALPHA_STEPS);
    let same = this.markCache.length === marks.length;
    for (let i = 0; same && i < marks.length; i++) {
      const mark = marks[i] as TrailMark;
      const shown = this.markCache[i] as BodyEffectMark;
      same = shown.x === mark.x && shown.y === mark.y && shown.alpha === alphaOf(mark);
    }
    if (!same) this.markCache = marks.map((mark) => ({ kind: 'trail' as const, x: mark.x, y: mark.y, size: mark.size, alpha: alphaOf(mark) }));
    return this.markCache;
  }

  // ---- hops ---------------------------------------------------------------------------------------------------

  /** A hopping gait: each hop has its own height and length, and its phase follows the ground covered. */
  private stepHops(hops: NonNullable<MovementProfile['hops']>): void {
    const m = this.mover;
    const dx = this.hopX === null ? 0 : Math.abs(m.x - this.hopX);
    this.hopX = m.x;
    if (m.mode !== 'ground') {
      this.hop = null;
      return;
    }
    const speed = m.groundSpeed;
    const moving = speed > 6 * m.scale;
    const draw = (): Hop => {
      const quick = clamp((speed / m.scale - 60) / 240, 0, 1);
      const u = this.moveRandom();
      const calm = this.reducedNow() ? 0.4 : 1;
      return {
        phase: 0,
        heightDip: (hops.heightDip[0] + (hops.heightDip[1] - hops.heightDip[0]) * u * u * (1 - 0.3 * quick)) * calm,
        lengthDip: hops.lengthDip[0] + (hops.lengthDip[1] - hops.lengthDip[0]) * clamp(0.6 * this.moveRandom() + 0.4 * u + 0.5 * quick, 0, 1),
        rate: 0,
      };
    };
    if (!this.hop) {
      if (!moving) return;
      this.hop = draw();
    }
    const h = this.hop;
    const length = h.lengthDip * m.scale;
    if (moving) {
      h.rate = clamp(speed / length, 0.8, 4.5);
      h.phase += clamp(Math.min(dx / length, (h.rate * this.dt) / 1000 * 1.5), 0, 0.5);
      if (h.phase >= 1) {
        const carry = h.phase - Math.floor(h.phase);
        this.hop = { ...draw(), phase: carry, rate: h.rate };
      }
    } else {
      // Stopped mid-hop: it lands where it is.
      h.rate = 1000 / HOP_SETTLE_MS;
      h.phase += this.dt / HOP_SETTLE_MS;
      if (h.phase >= 1) this.hop = null;
    }
  }

  // ---- output -----------------------------------------------------------------------------------------------

  /** Adds what the character's movement shows to the tick's output. */
  protected override decorate(out: SimOutput): void {
    const p = this.profileOf;
    if (!p) return;
    const m = this.mover;
    if (!out.visible) return;
    const stance = this.stance();
    if (stance) out.stance = stance;
    let effects: readonly BodyEffectMark[] = NO_MARKS;
    if (p.trail) effects = this.trailEffects(p.trail.lifeMs);
    let size = 1;
    let alpha = 1;
    if (p.shape) {
      size = this.sizeNow;
      alpha = this.alphaNow;
    }
    const portal = m.portalView;
    if (portal) {
      size *= portal.bodyScale;
      alpha *= portal.bodyAlpha;
      const half = this.character.body.heightDip * 0.55;
      const ends: BodyEffectMark[] = [];
      if (portal.entryOpen > 0.02) ends.push({ kind: 'portal', x: portal.entry.x, y: portal.entry.y, size: half, alpha: quantize(portal.entryOpen, ALPHA_STEPS) });
      if (portal.exitOpen > 0.02) ends.push({ kind: 'portal', x: portal.exit.x, y: portal.exit.y, size: half, alpha: quantize(portal.exitOpen, ALPHA_STEPS) });
      effects = [...effects, ...ends];
    }
    if (effects.length > 0) out.effects = effects as BodyEffectMark[];
    if (p.shape || portal) {
      out.bodyScale = Math.round(size * 200) / 200;
      out.bodyAlpha = Math.round(alpha * 100) / 100;
      // The bounds (hit fallback, presence) follow the drawn size; nothing to click while it is not there.
      const b = out.boundsPx;
      const gone = alpha < 0.15;
      const w = gone ? 0 : b.width * size;
      const h = gone ? 0 : b.height * size;
      out.boundsPx = { x: m.x - (m.x - b.x) * (gone ? 0 : size), y: m.y - (m.y - b.y) * (gone ? 0 : size), width: w, height: h };
    }
    if (this.hop && m.mode === 'ground') out.hop = { phase: Math.round(clamp(this.hop.phase, 0, 1) * 1000) / 1000, height: Math.round(this.hop.heightDip * 10) / 10, rate: Math.round(this.hop.rate * 100) / 100 };
    const hang = m.hangView;
    if (hang) out.speed = Math.hypot(m.vx, m.vy) / m.bodyWidth;
    // A little faster while something of it changes; at rest the pace drops as ever.
    const changing = m.busy || this.hop !== null || (p.shape !== undefined && (this.scaring() || this.shapeMoving));
    if (changing) out.nextTickMs = Math.min(out.nextTickMs, 33);
    else if (effects.length > 0) out.nextTickMs = Math.min(out.nextTickMs, 100);
  }
}
