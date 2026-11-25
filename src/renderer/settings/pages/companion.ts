// Companion: how the cat is right now (live status from main) and the things you do to the running
// cat: call it, show or hide it, pause it and laser mode. Starting and quitting is the app itself
// (General). Everything tolerates a view state from an older build without `companion`.
import type { CompanionStatus } from '../../../shared/ipc';
import { callRow, keepInSync, pauseRow, visibilityRow } from '../companionControls';
import { moodLabel, personalityLine } from '../companionView';
import type { PageContext, PageView } from '../context';
import { button, group, keyValues, page, row, runAction, setButtonLabel, setNote } from '../controls';
import { h, icon } from '../dom';
import { behaviorStateLabel } from '../format';
import { pagePoll } from '../livePoll';
import { S } from '../strings';

const C = S.companion;
const G = S.general;

/** Sets text only when it changed, so a live region is not re-announced by every refresh. */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

export function companionPage(ctx: PageContext): PageView {
  const intro = h('p', { class: 'page-note' }, [icon('info'), h('span', { text: C.intro })]);

  // ---- live status --------------------------------------------------------------------------
  const moodValue = h('span');
  const activityValue = h('span');
  const personalityValue = h('span');
  const statusList = keyValues([
    [C.moodTitle, moodValue],
    [C.activityTitle, activityValue],
    [C.personalityTitle, personalityValue],
  ]);
  const unavailable = h('p', { class: 'muted', text: C.statusUnavailable, hidden: true });
  const autoNote = h('p', { class: 'muted', text: C.personalityAutoNote, hidden: true });
  // The only live region of the status: it speaks when the mood changes, not on every refresh.
  const announcer = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const statusBlock = h('div', { class: 'row row-block' }, [statusList, unavailable, autoNote, announcer]);

  // ---- rows that act on the cat -------------------------------------------------------------
  const call = callRow(ctx);
  const visibility = visibilityRow(ctx);
  const pause = pauseRow(ctx, { title: G.pauseTitle, desc: G.pauseDesc, pause: G.pause, resume: G.resume, pausedNow: G.pausedNow });
  keepInSync(ctx, [call, visibility, pause]);

  const laser = row({ title: C.laserTitle, desc: C.laserDesc, icon: 'mouse' });
  const laserBtn = button(C.laserStart);
  laser.control.append(laserBtn);
  setNote(laser.note, C.laserLearnMore, 'info');
  laserBtn.addEventListener('click', () => {
    const on = ctx.store.view.companion?.laserActive === true;
    void runAction(ctx, on ? 'stopLaserMode' : 'startLaserMode', laserBtn, laser.error);
  });

  const element = page(C.title, [
    intro,
    group(C.groupStatus, [statusBlock]),
    group(C.groupCat, [call.parts.row, visibility.parts.row, pause.parts.row]),
    group(C.groupPlay, [laser.row]),
  ]);

  let announced: string | null = null;
  const render = (): void => {
    const view = ctx.store.view;
    const c: CompanionStatus | undefined = view.companion;
    unavailable.hidden = c !== undefined;
    autoNote.hidden = !(c?.personalityIsAuto === true);
    laserBtn.disabled = c === undefined;
    if (!c) {
      for (const el of [moodValue, activityValue, personalityValue]) setText(el, S.common.notAvailable);
      setButtonLabel(laserBtn, C.laserStart);
      return;
    }
    const mood = moodLabel(c.mood);
    setText(moodValue, mood);
    setText(activityValue, behaviorStateLabel(c.activity));
    setText(personalityValue, personalityLine(c));
    setButtonLabel(laserBtn, c.laserActive ? C.laserStop : C.laserStart);
    setNote(laser.note, c.laserActive ? C.laserOn : C.laserLearnMore, 'info');
    if (announced !== null && announced !== c.mood) setText(announcer, C.announce(mood, behaviorStateLabel(c.activity)));
    announced = c.mood;
  };
  ctx.store.subscribe(render);

  // Mood and activity change without a broadcast from main, so the view is re-read while shown.
  const poll = pagePoll(ctx, element);
  return {
    id: 'companion',
    title: C.title,
    element,
    onShow() {
      render();
      poll.start();
    },
    onHide: () => poll.stop(),
  };
}
