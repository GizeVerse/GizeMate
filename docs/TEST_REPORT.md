# Test report — GizeMate

Labels: **REAL** = executed and observed on the machine below; **MOCKED** = executed against fakes/mock servers; **SIMULATED** = real code driven with synthetic geometry/events; **UNVERIFIED** = not executed.

# v1.7.0 (released 2026-12-04): eight characters that move their own way, no world events, interaction fixes

Code: branch `feature/gizemate-1.7`, cut from release v1.6.0 (`d52e78d`). Machine: this Windows 11 PC (10.0.26200, one 1920×1200 display at 125 %), shared with other work; heavy runs went one at a time under the machine lock. The owner's installed copy kept running and was never touched. Nothing ran on macOS, Linux, Android or ARM64. Product code and the installers are those of commit `80d9844`; later commits change tests and documentation only.

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs fast` (typecheck, lint, unit) | **PASS** on the released tree `49e8a95` (merge `aad8dec`, tag `v1.7.0`): unit 5548 passed, 27 skipped, 1 todo (315 of 317 files); earlier on the owner-approved candidate `9a7e480` and on `608a32a`: 5549 passed, 26 skipped; run with `VITEST_TEST_TIMEOUT_MS=240000`. An earlier run on `80d9844` passed with 5546 (three packaging tests run only when built installers are present) |
| Playwright desktop suite (REAL app, own temporary profile, SIMULATED pointer input) | **84 passed, 1 failed, 22 skipped** (opt-in scenarios). The failure: the window-traversal test (`surfaces.spec.ts`, "REAL traversal"): after the test window closed, the cat was not back on the floor within 5 s. Where it was is not recorded; the diagnostic added since records it. The same test passed 6 of 6 in 1.6.0. The rerun with the diagnostic was **not run** before the release, so the cause is **not established** |
| Playwright web-host suite (Chromium, emulated devices) | **133 passed, 22 skipped** |
| Character suite, all eight, repeated (`characters.spec.ts`) | 85 of 86 (the failure was a test rest condition, fixed); hit-region tests repeated afterwards: 15 of 16 (the failure: the cat's drawing cut off at the screen edge, a limitation 1.6.0 already had) |

Before publication, a build-tooling dependency change (a `tar` 8 override and `cross-spawn` 7.1.2, to pass the CI security gate) was checked with `verify fast`, a clean-environment Windows packaging build, installer inspection, packaged smoke tests and real-app interaction tests. Details: [engineering report](releases/1.7.0-engineering-report.md). The published files predate it and are unchanged.

## Interaction reliability

The reported failure (clicks and drags stopping after a long uptime) was **not reproduced and no root cause is proven**. Four weaknesses on that path were fixed (`fb34d1a`), each with a test that fails on the 1.6.0 code (MOCKED): two clocks compared in the hit-region reporter, a stale region and a delayed drag when frames stall, a window above the overlay going unnoticed, and a press never ended on an overlay closed from outside.

| Soak (REAL app, SIMULATED input) | Result |
|---|---|
| 16 minutes, swapping through all eight characters and covering the character with another window | **PASS**: 174 of 174 gestures (tap, double tap, stroke, drag, slow drag, throw, slow throw, right click), nothing stuck, the overlay never took the mouse away from the character; 7 of 7 covers noticed and the overlay raised; time from press to held 94–111 ms median per character |
| 50 minutes, adding hide and show, pause, renderer freeze, suspend, lock, nap and CPU load (suspend and lock through the app's own handlers) | **PASS**: 557 gestures, no failure, no input set aside (8 refused by design); 582 presses, none lost; 6 of 6 covers noticed and raised; 5 of 5 renderer freezes recovered in 272–296 ms and none took the mouse while frozen; 113 of 113 probes found the character clickable and the desktop beside it free; no tick errors; press to held 94 ms median, 135 ms maximum; longest main-process stall 0.16 s; main heap 12.8 to 16.4 MB, renderer heap 3.1 to 6.4 MB. Only three character swaps came up (cat, monkey, fox, rabbit) |

An earlier 8-minute forced soak failed: 10 throws reached the page at 0 DIP/s with input gaps of 144–293 ms, and neither cover led to a repair. The cover step did not make sure its window lay above the overlay (fixed in the test). The slow input did not recur in four 3-minute comparison runs or in the 16-minute soak; its cause is **not established**. The 16-minute soak also had one main-process event-loop stall of 5.2 s in 72 samples (every other sample's 99th percentile at or under 23 ms), with no gesture failing around it; its cause is not established.

## Resources: v1.6.0 against 1.7.0

REAL measurements, `scripts/measure-resources.mjs`, the two builds measured alternately, two runs each, identical arguments (90 s per phase, 300 s soak at 12× simulation speed, switching through the seven characters both versions have), machine load 3–21 %. CPU is percent of one core, memory is private megabytes, both summed over the app's processes; the mean of the two runs is shown with the two values.

| Phase | CPU 1.6.0 | CPU 1.7.0 | Private MB 1.6.0 | Private MB 1.7.0 |
|---|---|---|---|---|
| Resting (asleep) | 0.58 (0.55, 0.60) | 0.53 (0.51, 0.55) | 295 (293, 297) | 277 (277, 277) |
| Awake, no input | 0.75 (0.54, 0.96) | 0.74 (0.93, 0.54) | 322 (314, 329) | 303 (308, 298) |
| Active (cursor and play) | 1.70 (1.22, 2.17) | 1.30 (1.29, 1.30) | 342 (336, 347) | 325 (327, 322) |
| After switching characters | 0.72 (0.55, 0.88) | 0.79 (0.94, 0.64) | 338 (332, 343) | 326 (325, 326) |
| Accelerated soak | 0.84 (0.74, 0.93) | 1.03 (1.32, 0.74) | 345 (336, 354) | 334 (342, 326) |
| After the soak | 0.51 (0.50, 0.51) | 0.84 (1.15, 0.53) | 347 (336, 357) | 341 (348, 333) |

Reading: private memory was lower in 1.7.0 in both pairs while resting, awake, active and after switching (about 12–18 MB, 4–6 %); after the soak it is mixed. **CPU shows no consistent difference**: the characters act on their own, so runs differ, and the higher 1.7.0 soak figures come from one run on a busier machine. Main-process heap (12–21 MB) and active timers (5) were the same. A swap took 17 ms on average in 1.7.0 and 18 and 84 ms in the two 1.6.0 runs. This is a few hours of accelerated behaviour, not days of use. The first 1.6.0 baseline (taken at 45–70 % machine load) is not comparable with these and is not used.

## Windows packages (built, not published, never executed)

| File | Size | SHA-256 | Signing |
|---|---|---|---|
| `GizeMate-Setup-1.7.0-x64.exe` | 121,720,576 bytes | `5031b7c39922c5486d6b7e4b907ebd5241fd94494797a5202f1e3cbd63daed4e` | unsigned |
| `GizeMate-Setup-1.7.0-arm64.exe` | 116,215,960 bytes | `6a71d5ee7352b7aad8f816dede1aae1f664b4ed648547b3d370f169e5fc0ae5c` | unsigned; never run on ARM hardware |

- **Static inspection** (`scripts/inspect-installer.mjs`, nothing executed): both pass. Application id, NSIS GUID, install folder and data folder match 1.6.0; uninstall does not delete user data. Its two warnings are the renamed Linux and macOS package files and a comment line in the installer script. The packaged `productName` (which names the data folder) is unchanged on both architectures.
- **Packaged x64 app, launched in isolation** (REAL): `smoke-packaged.mjs` passed (no error lines, second instance exits, no login-item writes); all eight characters start and stay up (`smoke-packaged-characters.mjs`; pixels not examined).

## Existing data

Settings, companion files and web storage saved by 1.6.0 load (fixtures in `tests/fixtures/v1.6.0`, MOCKED); removed keys are ignored and the journal history is dropped at the next save. Schema versions are unchanged. No upgrade install was run.

## Not verified in 1.7.0

See [1.7.0 known limitations](releases/1.7.0-known-limitations.md).

# v1.6.0 (GizeMate, released 2026-11-18): multi-character engine, localisation, new interface

Code: branch `feature/gizemate`, cut from release v1.5.0 (`3d247af`). Machine: this Windows 11 PC (Turkish system language), shared with other projects (their jobs held the machine lock for minutes at a time, which is why heavy runs took longer than the figures in earlier entries). Nothing in this entry was run on macOS, Android devices or emulators.

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs fast` on the final tree (typecheck, lint, unit) | **PASS**, not stale. Unit 5351 passed, 29 skipped, 1 todo (303 of 305 files); run with `VITEST_TEST_TIMEOUT_MS=240000` because the shared machine starves the long seeded simulations (see below) |
| Playwright desktop suite (real Electron app, own temporary profile) | **32 passed, 0 failed, 14 skipped** (the opt-in lively, soak and real-browser scenarios, unchanged) |
| Playwright web-host suite (Chromium, 5 emulated projects) | **76 passed, 1 failed, 18 skipped**; the failure is an intermittent touch-gesture test, see Known issues |
| Baseline on the unmodified v1.5.0 tree | typecheck and lint clean; unit **4723 passed, 13 failed** of 4766 (the first time the Living Companion tests were ever run) |

The 13 baseline failures were each root-caused: five code defects (Laser Mode could hunt the light and handed control back abruptly, the necklace chain collapsed or hung the wrong way at extreme poses, the secret-note helper needed a `document`), the rest stale test expectations (a v1.4 control list, a macOS Dock wording rule, a web allow-list entry, a touch-protocol timestamp, Storage Access Framework mime types, a macOS workflow pattern, mood-easing limits in the wrong unit, a drowsy-cat fixture).

## What was verified how

- **REAL (executed here):** the unit and E2E suites above; a golden hash of seeded cat simulation runs identical to v1.5.0; the cat renderer's bounds, hit rectangles, draw-call logs and frame pacing identical to v1.5.0 across every clip (a temporary parity test, removed afterwards); the preview contact sheets of all seven characters (viewed by the author: silhouettes, motion strips, hit regions, palettes on light and dark, the pendant).
- **SIMULATED:** character renderers driven by recording canvas contexts (bounds contain every painted point, hit rectangles cover the body, finite poses for every clip, both facings, every palette, pixel mode, reduced motion); simulations of every character over long seeded runs (liveness, signature rarity, teleports stay on screen).
- **UNVERIFIED:** how the characters feel at real frame rates in the live overlay over hours (soak not run for the new characters); sound by ear (recipes are checked structurally only); keyboard and screen-reader behaviour of the new settings window (no assistive technology was used); the Android panel and floating window (inspected, never run); Windows 10, multi-monitor and mixed DPI with the new characters.

## Known issues and limitations

- One character at a time (several at once would need a multi-host redesign; ADR 0005).
- Web E2E "touch: a finger stroking the cat pets it" fails intermittently on the emulated mobile and tablet projects (2 of 24 repeated runs): the failing runs took 35 s and 59 s against 3.5 s for the passing ones, i.e. they were starved by machine load; treated as a timing-sensitive gesture test, not a regression, but not proven.
- A web character swap or language change reloads the page.
- Android native notification text follows the device language, not the in-app setting.
- Installers are unsigned (Windows SmartScreen warns).

## Packaging and release artifacts (GitHub release v1.6.0)

Windows installers built from a clean tree at `94f7e72`, Android APK and AAB at `3e950f9`; later commits changed tests, documentation and verification scripts only. **The installers were never installed or executed**; the x64 app was launched in isolation from the unpacked build.

| File | Size | SHA-256 | Signing |
|---|---|---|---|
| `GizeMate-Setup-1.6.0-x64.exe` | 121,728,939 bytes | `df61d2b54b45b529c898521f5d2a4f3e6b7d9af40c307a61668772da134e5b93` | unsigned (NotSigned) |
| `GizeMate-Setup-1.6.0-arm64.exe` | 116,224,051 bytes | `c33310ff07a20ed2847ea9c6f95572f9ca56760cbdbf91b6b62d50bf80d06264` | unsigned (NotSigned); never run on ARM hardware |
| `GizeMate-1.6.0-android.apk` | 871,277 bytes | `0748d4c4b88caa963c632386c164ea9d60719209c4e899996e16aea8cbe7d33b` | release key, scheme v2; same certificate as 1.5.0 |
| `GizeMate-1.6.0-android.aab` | 865,112 bytes | `3ebf2b1dc6cc972dac0396d2769da7fc34d17bdf8af14b9610d16e72a3b3bf03` | release key (jarsigner) |

Test results for this release: `verify fast` pass; desktop E2E 79 passed with one test race fixed and the accessibility spec 50 of 50 over five repetitions; web E2E 133 passed and the touch tests 55 of 55 over five repetitions; the traversal test 6 of 6. Details and the evidence: [1.6.0 validation record](releases/1.6.0-validation-record.md); inventory: [1.6.0 artifact inventory](releases/1.6.0-artifact-inventory.md).

# v1.3.0 (2026-11-07): first public release; clicks, drags and throws over long runs

Code: branch `feat/gizeverse-foundation`, application code at `0ec2dd2` (later commits change tests and docs only; nothing that ships). Installer `release/1.3.0/Desktop-Cat-Setup-1.3.0.exe`, 121,530,241 bytes, SHA-256 `57BEC0A7DE46EE6A7178620EC43D74877120C120DC70F8EFF4CBA2B280B113C7`, unsigned. Same machine as v1.2.0 (Windows 11 Home 10.0.26200, one 1920×1200 display at 125 %, auto-hide bottom taskbar). Someone was using the desk during most runs. The owner's installed 1.2.0 kept running and was never touched. The report, root cause, fix and every run: [docs/gizeverse/13-interaction-reliability.md](gizeverse/13-interaction-reliability.md). Platform work since v1.2.0: [docs/gizeverse/](gizeverse/README.md).

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs full` on `4d00e38` plus this documentation | **PASS**, not stale: typecheck, lint, unit, build, e2e |
| Vitest (unit + integration) | **3884 passed, 26 skipped, 1 todo** (198 of 200 files). v1.2.0: 3645 passed |
| Playwright default suite (real app) | **32 passed, 14 skipped**: the 12 opt-in lively scenarios and the opt-in soak (run separately, below), and the opt-in real-browser test |

## The long-run interaction failure

| Check | Result | Label |
|---|---|---|
| Press-path tests against the 1.2.0 code (scratch copy, five press-path files reverted) | 36 of the 41 new tests fail: 30 on the old behaviour, 6 for calling new API; 5 controls pass on both. All pass on 1.3.0 | REAL run, SIMULATED input |
| 24 h simulated day, seeds 1–11 | pass; seed 1: 1,254 gestures, 59 recoveries, falls exactly the oracle's | REAL run, SIMULATED behaviour |
| Real-app soak, 120 min, all gestures and perturbations (delivered-input oracle, `c8402a9`) | **pass**: 1,251 of 1,251 judged gestures; 0 stuck; on-cat probes 272/272 interactive, 0 off-cat blocking (T8); 18 renderer freezes recovered in 282–338 ms; 660 Win32 "up" readings during a hold ended **no** press (each ended one in 1.2.0); 0 lost presses; 0 recreates; heap main 11.4 → 20.3 MB | app REAL, input SIMULATED |
| The earlier 120-minute run on the same app code (`ca7f0a2`) | full length; failed its gesture check, 29 of 1,203, on harness timing (flicks paused before the release by hook round trips; doc 13). Every app property held | app REAL, input SIMULATED |
| Lively throws through the real drag path | 10 of 10 thrown | app REAL, input SIMULATED |

## Real-Windows checks on the final code (REAL unless noted)

| Check | Result |
|---|---|
| Packaged smoke (`scripts/smoke-packaged.mjs`, `release/1.3.0/win-unpacked`) | pass: first instance stays up, second exits 0 quickly, 0 error lines, 0 login-item writes; the owner's running cat holds the shortcut (warning, as before) |
| Lively edge and covered (own windows) | **pass.** Covered support (`c8402a9`): cover up at 148 ms, guard at 253 ms, **0 wrong clicks**; on the floor afterwards the overlay takes the mouse (positive control, 28 of 30 checks). Screen edge: two runs on the loaded machine (the desk in use) made 0 click-through checks, because the cat climbed down from the cursor within about a second, before the test's slower loop could check. With the check's diagnostics (`4d00e38`), 3 of 3 runs passed: 26, 17 and 17 checks over the clinging cat, **0 wrong**, the overlay never behind the own window, no overlay re-created |

## Not verified in v1.3.0 (UNVERIFIED)

- **Installing 1.3.0 over 1.2.0, and the upgrade's data preservation, on a real install.** Not done here (the owner's install). What decides an upgrade is unchanged since 1.2.0: the installer script `build/installer.nsh` is identical, the builder configuration was restructured with a byte-identical Windows payload (144 of 144 files, REAL), and the appId, data folder and executable name are frozen and pinned by `identity.test.ts`. `.github/workflows/installer-check.yml` runs the real install, upgrade and uninstall on a disposable runner once the repository is public.
- **More than two hours of the real app, and a real hand.** The soak input is CDP events and an injected cursor. `GetAsyncKeyState` under real input and an elevated window in front (diagnosis trigger (a)) were not exercised. That the owner's failure was H1 needs the owner's own long session; the info-level log lines make it visible.
- **Known limit:** when Win32 never sees a press, moving the mouse during a renderer stall of 400 ms or more ends that press.
- Windows 10, multi-monitor, mixed DPI, other scales; macOS and Linux desktops (see the capability matrix).

# v1.2.0 (2026-11-05): a lively cat

Code: branch `feat/v1.2-lively`, application code at `d96c4ab` (later commits change a bench script and docs only; nothing that ships). Installer `release/Desktop-Cat-Setup-1.2.0.exe`, 121,515,413 bytes, SHA-256 `02C05826675D7F946BDDAB7A1C28DE59F644E1651915EEEC70507EC17B1657B3`, unsigned; `release/win-unpacked` is its payload from the same `npm run package`. Same machine: Windows 11 Home 10.0.26200, one 1920×1200 display at 125 %, auto-hide bottom taskbar, Edge 156.0.4314.50, Chrome 155.0.8059.79, Windows Terminal 1.24.12741.0. The owner was at the desk during several runs, usually with a maximized window in front. Design: ADR 0003. Why the cat was passive and left tab strips early: [docs/research/v1.2/diagnosis.md](research/v1.2/diagnosis.md).

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs full` at `d96c4ab` | **PASS**, not stale: typecheck, lint, unit, build, e2e |
| Vitest (unit + integration) | **3645 passed, 26 skipped, 1 todo** (177 of 179 files; the skips are opt-in real-browser tests, the long band tier and one marker) |
| Playwright default suite (real app) | **30 passed, 15 skipped**: 12 opt-in lively scenarios (run separately, below), the v1.1 opt-in browser test, and 2 environment preconditions (a maximized window in front of the taskbar or probe, as in v1.1) |
| Band matrix (`scripts/behavior-profile.mjs`, 8 seeds × 3 sim-h per cell; SIMULATED: real Sim, Mover and host loop, synthetic user) | every band passes except 3 narrow checks, below. Raw: `docs/research/v1.2/profile-v12.json` |

## Before and after (SIMULATED, same harness; baseline = v1.1.1 behaviour, `profile-baseline.json`)

| Metric | P1 (the owner's cat and settings), floating browser | P2 (defaults), floating browser |
|---|---|---|
| Active share of awake time | 19.0 % → **31.8 %** | 12.9 % → **27.1 %** |
| Median stay up there (Kaplan–Meier) | 74 s → **177 s** | 89 s → **170 s** |
| Stays over 5 min | 3.7 % → **29.4 %** | 1.5 % → **26.8 %** |
| Cursor chases (v1.1.1) or hunts (v1.2) per hour, ordinary use | 1.04 → **1.92** | 0.29 → **1.92** |
| Pounces per hour, ordinary use (baseline from the diagnosis's older user model) | 0.08 → **0.92** | 0 → **0.83** |
| Hides after a hard throw | 81 % → **15.9 %** | 57 % → **14.5 %** |
| Own trips up per hour | 12.8 → 6.8 (longer stays) | 10.1 → 7.1 |
| Physics-error falls, stuck resets | 0, 0 | 0, 0 |

Also: playing with the pointer 6.6–7.2 hunts and 4.2–5.0 pounces per hour, smallest gap 247 s; 0 hunts while typing; throws give 9 reaction kinds, none above about 25 %, moods recover (160/160); two windows give 4 ways off, none above 37 %; nothing to climb but screen edges 3.1–3.7 visits per hour, 0 with the setting off or without the host's edge bands; a cat nobody pets keeps its stays (142 s experienced median) since the review.

**Bands not met, narrowly:** hunts while working with the mouse 1.38/h against ≤ 1 on one cell (pounces near a press stay 0); window climbs 12.3/h against ≤ 12 on the window-churn cell; one seed of "active share with a maximized window ≤ the same seed's floating window". **Changed by lead decision, with the measurements in ADR 0003 §14:** asleep floor 5 % instead of 8 % (the real handling rate ends most naps); typing excursion ratio up to 0.9; P(> 15 min) monitored, not gated; leave variety measured on a two-window layout; the short band budget is a runaway guard, not 20 s (about 5 s alone, 32.8 s of CPU in the loaded suite on this shared hybrid CPU).

## Real-Windows checks on the final code (REAL unless noted)

Own throwaway windows and browsers only, closed afterwards; the owner's windows and installed app were never touched. Sim-seconds are at time ×8–12 through the test hook.

| Scenario | Result |
|---|---|
| **Packaged build** (`scripts/qa-traversal-packaged.mjs`, no test hooks, real time, typical window) | up by itself within about 1 min (seen on a side, then the top); 3 stays: 36.8 s (ended by someone dragging the cat at the desk), 299.3 s (arrived carried) and 65.2 s (arrived by climbing), the last two ended by a climb-and-leap; window closed → back on the floor; 0 error lines; `DESKTOP_CAT_TEST=1` ignored. Raw: `docs/research/v1.2/qa-traversal-packaged.json` |
| Window (dev build) | fresh cat, 3 stays of 136, 72 and 413 sim-s, 1,170–4,559 px walked, each left by itself (climb down, climb and leap); window closed with the cat up → on the floor in about 1 s; 0 falls, 0 stuck |
| **Edge 156 dwell** (own instance, floating) | strip found on the floor; 5 stays of 70–614 sim-s, median 166, all ended by the cat's own choice (climb down 2, climb and leap 3), through up to 21 ordinary geometry updates (new tabs, moves, resizes of the own window); stays followed their plan closely; 0 lost to an update |
| **Chrome 155 dwell** (same) | 5 stays of 68–326 sim-s, median 301, all its own choice (climb down 2, climb and leap 3), through up to 11 updates |
| Hunting (cursor injected: input SIMULATED, app REAL) | stalk, crouch, pounce and bat seen; 9 of 10 runs passed with 93 strikes, 0 with the overlay taking the mouse, smallest clearance 45.4 DIP. **One earlier run saw the overlay interactive in 2 of 25 strike samples** (smallest strike clearance there 88 DIP). Renderer hit rects arriving late at a high time scale is a hypothesis; it did not recur in 9 runs with extra logging, so the cause is UNVERIFIED |
| Throws (real drag path, input SIMULATED) | 10 throws: grumpy 3, flight 2, hide 2, defensive 1, shrug 1, startled jump 1; fear back to 0, cat walking again |
| Screen edge beside an own maximized window | peeks only (6.6 s, 160 px high, ended by itself); 24 click-through checks over the clinging cat, 0 wrong; setting off: 0 climbs |
| Covered support | an own window maximized over the cat: guard up within about 93 ms of the cover, 0 wrong clicks, a jump, no free fall; on the floor afterwards the overlay takes the mouse (positive control) |
| Sound | a throw's cue opened an audio context; switching sound off closed it |
| Windows Terminal | helper probe on an own window passed: protocol 2, 2 tabs, 1.34 ms per read (max 2.49), owner memory +0.2 MB, helper 23.8 MB private, a new tab raised an event in 97 ms. **The cat walking a Terminal strip in the real app: UNVERIFIED**: the E2E skipped because the owner's Terminal shares the process, so its own window cannot be isolated (SIMULATED through the real pipeline only) |
| Packaged app | smoke: first instance stays up, second launch exits 0, 0 errors, 0 Run writes (1 warning: the owner's running cat holds the shortcut); fuses unchanged; helper protocol 2, per-monitor-v2 |

**Real bugs only the desktop showed, fixed with regression tests:** a cursor or typing during the mount left the cat 24 s on a screen edge (decisions waited out a hold); strip stays of 0 s right after a real one (a trip now names the surface its target lies on); a cat on the floor near a screen side could not be clicked, petted or grabbed over a window (found by review, RES-1).

## Adversarial review (REAL)

5 dimensions against the brief's failure list, each finding independently verified: **26 findings, 25 confirmed (2 high, 7 medium, 16 low), 1 refuted**. All fixed with regression tests, except that a cue playing when the cat is paused or sound goes off keeps a tail of at most 2.4 s (documented). The two high ones: a cat nobody pets had every stay cut to about 60 s (the bands assumed heavy handling; a hands-off band cell now gates it), and RES-1 above. Details in ADR 0003, "As built".

## Resource benchmark (REAL, `scripts/bench.mjs --phase-sec=90 --lively`)

CPU in % of one core over all app processes. Raw: `docs/bench/bench-2026-11-05T09-12-54-630Z.json`. Gate B12 passes.

| Phase | v1.1.1 | v1.2.0 avg (max) | Private MB | Timers / handles |
|---|---|---|---|---|
| Awake | 1.05 % | **0.91 %** (1.23 %) | 336 → 340 | 5 → 5 / 7 → 7 |
| Asleep | 0.66 % | 0.63 % (0.91 %) | 342 → 328 | 5 → 5 / 7 → 7 |
| Hidden | 0.03 % | **0.02 %** (0.03 %) | 333 → 334 | 5 → 5 / 7 → 7 |
| Paused | 0.58 % | 0.57 % (0.59 %) | 329 → 330 | 5 → 5 / 7 → 7 |
| Lively (own windows, injected cursor) | n/a | 1.06–1.13 % (1.56 %) | 345 → 355 | 5 → 5 / 11 → 7 |

0 tick errors, 0 errors, 1 warning (the owner's running cat holds the shortcut). Machine load differed between the runs. **Not measured:** the tab-strip helper's sustained CPU inside the app (the bench's sampler found no helper in its lively runs, whether idle or missed is UNVERIFIED) and the cost while the cat stays on a surface specifically. Upper bound from the REAL probe: at most about one read per second at about 1.3 ms, plus 23.8 MB private while it runs.

## Not verified in v1.2 (UNVERIFIED)

- **Installing 1.2.0 over the owner's running 1.1.1**: not done here (the NSIS installer would replace the running app; `install-test.ps1` also refuses while the production startup entry exists). Same installer configuration whose install, upgrade and uninstall passed REAL for 1.1.0. The settings v2 → v3 migration and the 1.1.1 downgrade round trip are tested on files (SIMULATED), not on the owner's install.
- The cat on a real Windows Terminal strip; File Explorer tab strips ship **off** (its soak was not run); Notepad, VS Code and other Electron apps and Firefox are never queried; maximized windows offer nothing to climb.
- The owner's own browsers (profiles, extensions, toolbar layouts); long runs (hours) of the lively behaviour; a real user throwing the cat (input SIMULATED through the real drag path).
- Sound quality (nobody has listened to it); new poses reviewed in preview sheets by the renderer engineer, not on a live desktop by a person.
- Multi-monitor, mixed DPI hardware, Windows 10, a docked always-visible taskbar, scales other than 125 %.
- Earlier items still open: a real reboot or sign-in start, the cat riding a physically revealed taskbar, a standard-user token.

# v1.1.1 (2026-10-29): the cat never left the floor

Code: branch `feat/v1.1-surfaces`, application code at `19cd1dd` (later commits change tests, scripts and docs only; nothing that ships). Installer `release/Desktop-Cat-Setup-1.1.1.exe`, 121,464,882 bytes, SHA-256 `D7B52F171FC0DA1C726AFE39A23EE67814236B63978D5B709D3B431DBB8EF36D`, unsigned; `release/win-unpacked` is its payload from the same `npm run package`. Same machine as below: Windows 11 Home 10.0.26200, one 1920×1200 display at 125 %, auto-hide bottom taskbar, Edge 156.0.4314.50, Chrome 155.0.8059.79. The user was working at the desk during the runs (maximized windows in front much of the time; they dragged test windows and the test cat in early runs).

## Reported failure, reproduced (REAL)

- The installed 1.1.0 (`%LOCALAPPDATA%\Programs\DesktopCat`) is byte-identical to the release build (`app.asar`, `DesktopCatUia.exe` SHA-256). Its own records after ~23.5 min awake: `windowsInspected 0`, no favourite spots, support `floor`, boredom 0.02; nothing disabled in settings. `main.log` had no surface counts at all — the failure was invisible.
- Window layout snapshot (geometry/class/exe only, no titles): three maximized windows (one in front) cover the whole screen; the floating windows end 82–485 px above the floor with tops 907–1095 px above it.
- Dev build with test hooks, own userData and own throwaway windows (time ×8): a typical window `[308,140,1284,892]` was never reached (0/913 samples over 1920 sim-s); an own floating Edge window was never measured (tab strips *idle* 43/43 checks, like the user's log); a small window within jump reach was reached only after raising boredom to 0.6.
- Headless replay of the real geometry through the real provider/world/graph/sim (SIMULATED): 0 surfaces with the maximized window in front; 0 edges from the floor to any floating window; browser climbs reversed at the corner (0/25 reached a top).

Root causes RC1–RC7 and why the tests missed them: [docs/research/v1.1.1-floor-only-diagnosis.md](research/v1.1.1-floor-only-diagnosis.md). Design: ADR 0002 §4.

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs full` (final tree) | **PASS** — typecheck, lint, unit, build, e2e (final run on the committed tree, not stale) |
| Vitest (unit + integration) | **3078 passed, 2 skipped** (139 files; the 2 skipped are the opt-in real-browser UIA tests) |
| Playwright E2E (real app) | **30 passed, 3 skipped** of 33: the opt-in browser test (run separately below) and two environment preconditions that held because a maximized window was in front of the taskbar/probe (*taskbar topmost before start*, *small probe really topmost*), as in v1.1.0 |
| Opt-in real-browser E2E (`DESKTOP_CAT_REAL_BROWSER=1`, `…_KIND=chrome`) | Edge and Chrome: **passed** (REAL, below) |

New coverage: leap edges for side feet 40–480 px above the floor at 100/125/150 % with the app's floor inset (and their absence beyond reach); the user's five real window frames reached end to end; continuous leap physics (bounded per-tick motion, exact parabola), cling, climb, pull-up, walk; tab strip replacing the top mid-climb (and the reverse), window closed mid-climb, side vanishing mid-leap, drag/throw mid-leap and mid-climb; landing spans (pull-up beside a strip, walk-in, no stall/snap/glide on drops, dismounts, lifts); tab-strip interest for far visible browsers, top fallback, top held while clinging; selection beyond the nearest candidates, retry cooldowns, explore urge (personality, typing, reset), liveness with the user's profile (≥ 90 % of 20 seeds up within 10 sim-min; 3–15 trips/sim-h; ≥ 1/sim-h while typing heavily; 0 with nothing reachable); diagnostics producers, verdict (every branch incl. `frontMaximized`, `noWayUp`), schema, IPC sender checks, session-only outlines (DIP conversion, ≤ 4 Hz, suppressed while hidden/fullscreen), summary log rate limit; an integration suite composing the app's real pipeline on a virtual clock (32 tests; 28 of them fail on the pre-fix code, 11 on the stage-1 code without the behaviour fix).

## Real-Windows checks (REAL)

| Area | Check | Result |
|---|---|---|
| **Packaged build traversal** | `scripts/qa-traversal-packaged.mjs`: `release/win-unpacked/DesktopCat.exe` (fuses on, no test hooks), own userData, real time; own always-on-top window of typical size `[297,180,1334×832]` (top 1015 px above the floor, bottom 183 px above); observed through the app's own `surfaces summary` log lines | 10 s: on the floor, verdict *exploring*, 1 top + 2 sides reachable; **2 min 20 s: on the window's side; 3 min 20 s: on its top (excursion 1)**; then down by itself; window closed → back on the floor; 0 errors; `DESKTOP_CAT_TEST=1` ignored (boot `packaged:true, test:false`). Raw: `docs/research/v1.1.1-evidence/qa-traversal-packaged.json` |
| Diagnostics, user's situation | first attempt of the same check: the test window had not reached the topmost band (fixed by re-asserting `HWND_TOPMOST` on it) and sat behind the user's maximized window | the packaged app logged verdict `frontMaximized`, 0 surfaces, for 10 min — exactly the user's situation, now visible in the log and on the Diagnostics page |
| Dev build traversal (E2E) | `surfaces.spec.ts` "REAL traversal", fresh cat, time ×12 | two full runs: first on a side at 128.9 / 165.2 sim-s, on the top at 137.8 / 174.2 sim-s (11.5 / 14.5 s wall) via 1 leap + 1 pull-up, walked 404 / 482 px along it; window closed → on the floor 110 / 239 ms later |
| Edge 156 tab strip (E2E, opt-in) | own Edge, temp profile, floating `[296,180,1328×832]`, not maximized | strip measured 9 ms after start while the cat was on the floor (`land` 306–1614 around the strip 403–1190); cat on the strip at 153 sim-s (1 leap, 1 pull-up), walked 366 px; Edge closed gracefully, profile deleted |
| Chrome 155 tab strip (E2E, opt-in) | own Chrome, temp profile, same size | strip measured 15 ms after start; cat on the strip at 273 sim-s (1 leap, 1 pull-up), walked 846 px; Chrome closed gracefully, profile deleted |
| Packaged app | `npm run package`, `@electron/fuses read`, `smoke-packaged.mjs`, helper `--version`, asar contents | fuses unchanged (RunAsNode/NODE_OPTIONS/inspect off, asar integrity + only-from-asar on); smoke: first instance stays up, second launch exits 0, 0 errors, login item gate closed, 0 Run writes (1 warning: the global shortcut is held by the user's running 1.1.0); helper protocol 1, per-monitor-v2 (helper source unchanged since 1.1.0; the rebuilt exe differs only by compiler-embedded ids); `app.asar` contains the v1.1.1 code |
| Resource benchmark | below | |

## Resource benchmark (REAL, `scripts/bench.mjs --phase-sec=90`)

Dev build of the same code. CPU in % of one core over all app processes. Raw: `docs/bench/bench-2026-10-29T14-55-28-100Z.json`. No browser was open, so the tab-strip helper did not run (it is sampled now when it does).

| Phase | CPU avg (max) | Private MB | Timers / handles |
|---|---|---|---|
| Awake, kept active (33 % of samples napping) | 1.05 % (1.23 %) | 335 → 355 | 5 → 5 / 7 → 7 |
| Asleep | 0.66 % (1.05 %) | 364 → 357 | 5 → 5 / 7 → 7 |
| Hidden | **0.03 %** (0.07 %) | 301 → 301 | 5 → 5 / 7 → 7 |
| Paused | 0.58 % (0.60 %) | 311 → 316 | 5 → 5 / 7 → 7 |

Against v1.1.0 (0.95 / 0.58 / 0.02 / 0.54 %) about +0.04–0.10 % of a core (the 2 s look-around for reachable targets, the 10 s summary-log check — the 5th timer); machine load differed between the runs. 0 tick errors, 0 errors, 1 warning (the shortcut held by the user's running cat).

## Adversarial review (REAL)

5 dimensions (movement, behaviour, provider/tab strips, security/privacy, performance) over the v1.1.1 diff, each with an independent verifier: **13 findings, 12 confirmed (3 medium, 9 low), 1 refuted, 0 critical/high**. All 12 fixed with regression tests (each fix reverted once to confirm its test fails): a drop from beside a tab strip stalled or snapped the cat; dismounts/lifts onto a landing span glided or snapped; a too-narrow strip left a browser without a top; the verdict said *exploring* when only dead-end sides were reachable; "heading for" reported look targets; the helper never idled while a floating browser was visible (even with the cat asleep) and far browsers were re-described at 50 ms; useless browsers took far slots; outlines stayed drawn while the cat was hidden or over fullscreen apps.

## Not verified in v1.1.1 (UNVERIFIED)

- **Installing 1.1.1 over the user's running 1.1.0** on this machine: not done. The user's cat is running, and the NSIS installer first uninstalls the registered installation, which would replace the user's running app; `install-test.ps1` also refuses to run while the production startup entry exists. The installer uses the same electron-builder/NSIS configuration whose install, upgrade (1.0 → 1.1), startup registration and uninstall passed REAL for 1.1.0 (below); the 1.1.0 → 1.1.1 upgrade itself was not observed.
- The user's own browsers (their profiles, extensions, toolbar layouts) — only own instances with temp profiles were used; the user's own windows were never moved, focused or clicked.
- Maximized windows: by design nothing to climb (reported as such).
- Multi-monitor, mixed DPI hardware, Windows 10, a docked (always shown) taskbar, scales other than 125 % (100/150 % SIMULATED only), Firefox and vertical tabs (not supported).
- Long runs (hours), and the tab-strip helper's cost while resident for long periods (its per-read cost and memory were measured REAL in v1.1: 0.8–1.7 ms per read, ~22 MB private).
- A user dragging or throwing the cat mid-leap on the real desktop (SIMULATED and covered by unit/integration tests).
- Earlier v1.1 items still open: a real reboot/sign-in start, the cat riding a physically revealed taskbar, the one-time tray notice actually appearing, a standard-user token.

# v1.1.0 (2026-10-29)

Code: branch `feat/v1.1-surfaces`. The install, upgrade and probe runs below used an installer built from `9b5314c`; the final `release/Desktop-Cat-Setup-1.1.0.exe` was rebuilt from `b4a339b` (identical application code — that commit only changed documentation and the shipped `THIRD_PARTY_NOTICES.md`) and passed the packaged smoke test again. SHA-256 `73D24CB942912A018D82AD2EDFE216EC29C93999B714FD5C0455E9F85926F870`, 115.8 MB, unsigned. Same machine as v1.0 (below): Windows 11 Home 10.0.26200, one 1920×1200 display at 125 %, auto-hide **bottom** taskbar, Edge 156.0.4314.50, Chrome 155.0.8059.79. During the final runs the user had a full-monitor Chrome window in front (this strips the taskbar's topmost flag — a Windows behaviour, see below).

## Automated suites

| Tier | Result |
|---|---|
| `node .claude/scripts/verify.mjs full` | **PASS** — typecheck 0 errors (node + web), lint 0 problems, unit, build, e2e |
| Vitest (unit + integration) | **2834 passed, 2 skipped** (118 files). The 2 skipped are real-browser tests gated by `DESKTOP_CAT_REAL_BROWSER=1`; run with the flag they passed (REAL, Edge + Chrome) |
| Playwright E2E (real app) | **28 passed, 2 skipped** of 30 (6 + 1 new spec files). The 2 skips are environment preconditions that held during the final run: *taskbar topmost before start* and *probe window really topmost* — both were false because of the user's full-monitor Chrome window (verified with a read-only check: taskbar `WS_EX_TOPMOST` already cleared with the app not running; Windows' hit-test at the probe's edge returned another window). Both tests passed REAL earlier in the session (30/30 at `0413285`) when no fullscreen window was in front |

New coverage (all deterministic): login-item reconcile tables, a FakeWindowsLogin mirroring Electron's quoting/StartupApproved rules, migration v1→v2 (true/false/missing/corrupt, opt-out evidence), property test "no automatic re-enable after an opt-out"; taskbar discovery/state machine/cadence/click guard (incl. hidden secondary taskbars, Explorer restart, flapping); surface provider (occlusion, rounded-corner insets at 100/125/150 %, riding through fast drags/resizes, calm drops when covered, private windows, tab-strip replacement); surface graph, climbing, pull-up, lifting/lowering ledges, retraction without fear, 50 taskbar flaps in 10 s, fuzz with dynamic taskbars/walls/tab strips (invariant: a visible cat never stays inside a shown taskbar); UIA protocol client (timeouts, malformed/oversized lines, crash/stall budgets, per-window quarantine), segment math; climb clip poses, hit rects (paws only past the wall line), presence margins.

## Real-Windows checks (REAL)

| Area | Check | Result |
|---|---|---|
| Launch at sign-in | `scripts/install-test.ps1` with the 1.1.0 installer, installed into `%TEMP%\dcat install <rand>` (path with a space) | exit 0, `ok: true`: first start registered exactly `"…\dcat install ad852307\DesktopCat.exe" --launched-at-login` and no StartupApproved value; a stale path was **repaired**; a Task Manager disable (`03`+FILETIME) was **left untouched** (rule `windows-disabled`); upgrade kept both values; uninstall (`Uninstall DesktopCat.exe`) removed both and wrote the reinstall marker; cleanup left nothing |
| Upgrade 1.0 → 1.1 | `scripts/upgrade-test.ps1 -OldInstaller …1.0.0.exe` with a v1-shaped `settings.json` (`launchAtLogin:false`) | exit 0, `ok: true`: both installers exit 0, one uninstall entry (1.1.0); settings migrated to schema 2 (name and coat kept, `launchAtLogin` removed, `loginItem` = unset/default with `v1Value:false`); startup registered with the exact installed path; uninstall removed Run + StartupApproved |
| Registry/quoting | `scripts/login-item-probe.mjs`, `tests/integration/win32/registry.real.test.ts`, NSIS `customUnInstall` harness (makensis 3.0.4.1) | all pass: byte-exact match with Electron's quoting incl. spaces/non-ASCII (149-char golden string); StartupApproved rule agrees with Electron on 6 byte patterns; 7 registry and 11 uninstaller cases; unique test value names, cleanup confirmed |
| Packaged app | `npm run package`, fuses, `smoke-packaged.mjs` | `release/Desktop-Cat-Setup-1.1.0.exe` (115.8 MB, unsigned); fuses as v1.0; `resources/native/DesktopCatUia.exe --version` → protocol 1, per-monitor-v2; smoke: 0 errors/warnings, second launch exits 0, login item gate closed (`DESKTOP_CAT_LOGIN_ITEM=off`, no uninstaller next to win-unpacked) |
| Taskbar vs overlay | `scripts/taskbar-probe.mjs` (earlier in the session, no fullscreen window in front) | with `NonRudeHWND` the taskbar kept `WS_EX_TOPMOST` in 41/41 samples and the bottom reveal row hit-tested as the taskbar; **control** without the fix: topmost lost after 63 ms and the reveal strip stopped hit-testing — the v1.0 overlay had this defect |
| Taskbar transition | observed passively (no synthetic input): a first-run Welcome window started from a background process revealed the auto-hide taskbar | Explorer slid it in over ~190 ms in ~9 visible steps and out over ~400 ms; the real tracker followed showing → shown → hiding → hidden, the ledge appeared at 54 % shown, one `taskbar.shown` and one `taskbar.hidden` event. The reveal was caused by a refused focus request and pinned the taskbar open (36/38 samples); fixed — the app-initiated Welcome window opens inactive: 0/38 (`scripts/qa-taskbar-firstrun.mjs`) |
| Window surfaces | own throwaway topmost window (separate Electron process) | `windowTop` at the DWM frame top (rounded corners inset ≥ 10 px), left/right walls; a programmatic move followed within 5 s; minimize removed its surfaces |
| Tab strips | `scripts/uia-probe.mjs --browsers edge,chrome` with own throwaway instances (temp profiles) | Edge 156 and Chrome 155: strip, 3 tabs, new-tab/caption buttons located; walkable segment excludes them; `tabs.changed added` ~180 ms after a new tab; helper 22 MB private / 31 MB working set; **no web-accessibility activation** (browser growth +0.1–0.3 MB) while a positive control with a naive query was detected (+75–78 MB); maximize removes the strip; instances closed gracefully, profiles deleted. A suspended (hung) own Edge for 45 s: 2 timeouts, feature stayed available, strip back after resume |
| Climbing art | preview sheets (`render-preview.cjs --only=climb*`) | all skins, both facings, smooth/pixel, transitions walk → climb → pull-up → stand reviewed visually |

## Resource benchmark (REAL, `scripts/bench.mjs --phase-sec=90`)

Code at `0413285` (before the review fixes, which only lowered taskbar sampling further). CPU in % of one core summed over all processes. Raw data: `docs/bench/bench-2026-10-29T04-41-25-454Z.json`.

| Phase | CPU avg (max) | Private MB | Timers / handles |
|---|---|---|---|
| Awake, kept active (grooming, resting; 44 % of samples napping on this idle machine) | 0.95 % (1.06 %) | 338 → 383 | 4 → 4 / 6 → 6 |
| Asleep | 0.58 % (0.79 %) | 388 → 369 | 4 → 4 / 6 → 6 |
| Hidden | **0.02 %** (0.04 %) | 314 → 312 | 4 → 4 / 6 → 6 |
| Paused | 0.54 % (0.56 %) | 323 → 329 | 4 → 4 / 6 → 6 |

Compared with v1.0 (asleep 0.55 %, hidden 0.03 %, paused 0.53 %), the new observers cost ≈ 0.03 % of a core at rest. 0 warnings/errors, 0 tick errors. Main heap 12 → 15 MB over ~7 min (within GC noise for this duration; longer runs UNVERIFIED).

## Adversarial review (REAL)

7 dimensions over the v1.1 diff with an independent verifier each: **57 findings, 48 confirmed, 9 refuted, 0 critical/high**. All 36 code findings fixed with regression tests (mutation-checked by the fix agents); 12 documentation findings corrected. Notable: the cat on the auto-hide floor made the reveal strip interactive; a perched cat fell when its window was dragged fast or covered, or when the browser's tab strip was discovered; one hung browser disabled tab strips for the session; the diagnostics export leaked the Windows user name through the registered path; status stayed wrong after re-enabling in Task Manager.

## Not verified in v1.1 (UNVERIFIED)

- An actual **reboot / sign-in** that starts the app from the Run key (registration, quoting and repair were verified on a real install; the start by Windows was not observed).
- The cat **riding a physically revealed taskbar** under a real mouse (the reveal itself was observed; riding was SIMULATED through the real app with injected geometry).
- The one-time tray notification actually appearing (its delivery is tested against a mocked Electron; `noticeShown` stayed false in the upgrade run).
- Standard-user (non-elevated) token: this session ran with a high-integrity token; no step requires elevation by design (`asInvoker`, HKCU only).
- Multiple monitors, secondary taskbars, top/left/right taskbars (not ledges by design), mixed DPI hardware, Windows 10, Firefox (not supported), vertical tabs, long runs beyond ~7 minutes.

# v1.0.0 (2026-10-28)

Code: branch `feat/desktop-cat-v1`, installer built from commit `6ca2bec`.

## Environment

Windows 11 Home 10.0.26200 x64 · one display 1920×1200 at 125 % (1536×960 DIP) · auto-hide taskbar (work area = full screen) · Node 26.4.0 (host tools) · Electron 44.9.3 (Chromium 152, Node 24.22) · shared PC: every heavy run went through the machine-wide lock (`scripts/with-lock.mjs`).

## Static checks — REAL

| Check | Result |
|---|---|
| `tsc -p tsconfig.node.json` and `tsconfig.web.json` (TS 6.0.3 strict, `noUncheckedIndexedAccess`) | 0 errors |
| `eslint .` (typescript-eslint type-checked rules, no-floating-promises, import boundaries for core/shared/renderer) | 0 problems |
| `npm audit --audit-level=high` (all dependencies, incl. Electron and zod) | 0 vulnerabilities |

## Unit and integration tests (Vitest 5) — REAL / MOCKED

`npx vitest run` → **88 files, 1128 tests, all passed**.

| Area | Highlights |
|---|---|
| Behaviour & movement (`tests/unit/core/behavior`, `movement`; 20 files, 201 tests) | transition-table validity; 200k-tick randomized fuzz (no illegal transition, dwell/cooldown/thrash invariants, finite outputs, always inside the world); every behaviour toggle honoured individually and together; physics (exact jump arcs, landing without tunnelling at 250 ms ticks, perch riding, platform loss, throws, pounce); multi-monitor with mixed DPI/negative coordinates/display removal; never walks onto a fullscreen display; quit → `quitReady` ≤ 900 ms; sim time tracks real time with timer lateness; wake-up stretch on every start; tap reactions; capped ignored calls; playful dodge; private windows never followed or perched on; calmer with windowed video; persistence round-trip and corrupt-state recovery; 2-hour behaviour mix × 6 seeds (91 % calm states, 1.3 % active) |
| Win32 & awareness (`tests/unit/win32`, `tests/integration/win32`) | tracker coalescing/bounded queues/reconcile/polling fallback; platforms with z-order occlusion (excluded windows filtered); fullscreen rules incl. auto-hide taskbar; privacy masks cover dialogs/tool windows/popups; titles read only while analysis is enabled; activity heuristics; **REAL koffi calls in plain Node** (structural assertions only, no titles printed) |
| Display & interaction (`tests/unit/core/display`, `interaction`) | DIP↔px conversion for mixed DPI and negative origins; floor inset; gesture recogniser (tap, double tap, drag velocity, pet strokes); click-through gate hysteresis/staleness |
| Perception & AI (`tests/unit/core/perception`, `tests/unit/perception`, `tests/integration/perception`) | analysis on synthetic frames; 3-frame burst motion, video-like/new-element labels; privacy-gate matrix incl. loopback tricks, real-foreground verdict, full-region masks; consent/pause/lock/exclusion blocks; post-capture mask re-check; masking before resize; no lingering display images; cloud-model detection fail-closed; limits and circuit breaker; AI-output fuzz (fences, prose, injection text, schema violations); adapters against **MOCKED** `node:http` servers (success, 500, malformed, slow → timeout, oversized, redirect) |
| Main shell (`tests/unit/main`) | atomic JSON store (backup, quarantine, ENOENT vs read errors), secrets never backed up, settings/cat stores, startup state, logger redaction and resilience, crash guard, quit sequencing, shortcut validation, render mapping, IPC validation and rate limits, host loop timing and catch-up |
| Renderer (`tests/unit/renderer`) | every clip × skin × detail level produces finite poses (MOCKED canvas); blending continuity; reactions (ear flick, tail flick, head tilt); 60/30/20 fps policy; tail stability under extreme dt; interpolation; hit regions; settings UI logic (patches, validation, live polling, truthful privacy copy, memory-label drift) |
| Shared (`tests/unit/shared`) | settings schema defaults/recovery/migration, strict patches, consent-bypass guard |

## End-to-end (Playwright 1.64 driving the real Electron app) — REAL

`npm run build && npx playwright test` → **22 passed** (6 spec files, ~60 s). Each test uses its own temp userData.

- One overlay per display: transparent background, non-focusable, topmost, tool window, ignoring the mouse by default (window styles read back from Windows).
- OS hit-testing (`WindowFromPoint` via koffi from the test process) passes through the overlay away from the cat and hits it only where the cat is interactive; interactions-off keeps everything click-through.
- A hung overlay renderer (infinite loop) is made click-through and recreated within ~11 s; live overlays never flagged over 10 s.
- Malformed and flooding IPC dropped without crashing; IPC from an unregistered window refused; nothing secret echoed.
- Settings persist across restart; quit saves the cat and a restart restores its position; corrupt settings/cat files quarantined; truncated cat file falls back to `.bak`; start state *hidden* and *as I left it (paused)* survive a restart.
- Single instance: second launch exits 0 and the first surfaces the cat.
- First run shows Welcome; pause, hide, show, resume, quit (exit 0, no error log lines).
- Stress: 25 rapid pause/hide/show/resume cycles → no growth in IPC/power/screen listeners, timers or handles, overlay count unchanged, 0 errors; 3 close/reopen rounds → one cat each time, exit 0, no error log lines.
- Perception off by default and never captures; API key stored encrypted, never echoed, logged or exported.

## Desktop and platform checks — REAL

| Check | Result |
|---|---|
| Feasibility spike (`scripts/spike-overlay`): full-work-area transparent overlay at 59 fps | GPU process ≈0.4 % CPU, renderer ≈0.2 %; idle overlay 0 %; WinEvent hooks delivered on Electron's main thread; `WindowFromPoint` passes through when ignoring the mouse |
| `scripts/qa-desktop.mjs` — real app on the real desktop | cat composited with per-pixel transparency over the window beneath (visually inspected; captures deleted); starts with the intro nap and wake-up stretch; 0 tick errors, 0 warnings/errors, window awareness `event-hooks`, exit 0 |
| `scripts/qa-settings.mjs` — settings window against the real main process | 10 pages × light/dark: 0 console errors/CSP violations, no horizontal overflow, 0 log problems |
| `scripts/win32-probe.cjs` (Electron) | 31/31 checks: hook mode active, per-monitor DPI awareness, one event per change of its own test window (shown/minimised/restored/closed, 150–182 ms latency), own windows not private, `WindowFromPoint` skips the click-through overlay, DIP↔px matches Electron's conversion to 0 px |
| Finding | `SHQueryUserNotificationState` reports `busy` while our full-work-area overlay is up → treated only as a soft signal |
| Art preview sheets (`scripts/render-preview.cjs`) | every clip, skin, style, scale on light/dark backgrounds visually reviewed; render cost 0.10 ms/frame smooth, 0.32 ms pixel (software raster, JS side) |

## Resource benchmark — REAL

`node scripts/bench.mjs --phase-sec=90 --sample-sec=10` (real app, dev build, test hooks used only to switch phases). CPU is `app.getAppMetrics()` summed over all app processes, in % of **one** core. Working set is summed over processes (shared pages counted more than once); private bytes are the non-shared part. Raw data: `docs/bench/`.

**Run 2 — final code (30 fps when calm), `docs/bench/bench-2026-10-28T17-26-30-369Z.json`:**

| Phase | States seen | CPU avg (max) | Private MB | Working set MB | Main heap | Timers / handles |
|---|---|---|---|---|---|---|
| Free (cat chooses) | resting, sleeping (44 % of samples asleep) | 0.70 % (1.02 %) | 340 → 351 | 565 → 582 | 11 → 11 MB | 4 → 4 / 6 → 6 |
| Asleep | sleeping (100 %) | 0.55 % (0.69 %) | 360 → 373 | 590 → 605 | 11 → 12 MB | 4 → 4 / 6 → 6 |
| Hidden | away | **0.03 %** (0.05 %) | 315 → 314 | 550 → 549 | 11 → 12 MB | 4 → 4 / 6 → 6 |
| Paused | sleeping (100 %) | 0.53 % (0.55 %) | 325 → 331 | 559 → 565 | 12 → 12 MB | 4 → 4 / 6 → 6 |

**Run 1 — before the frame-rate policy (always ~60 fps), `docs/bench/bench-2026-10-28T16-21-21-774Z.json`:** active phase (idle, resting, grooming, playing) **1.27 %** (max 1.41 %), mostly the GPU process (0.92 %); hidden 0.03 %; paused 0.82 %.

Both runs: 0 warnings, 0 errors, 0 tick errors, clean exit; no growth of main heap, timers or handles. The second renderer process in the samples is the Welcome/settings window opened on first run (0 % CPU).

Budgets set for this stack: active < 2 % of one core, hidden < 0.2 %, no monotonic growth of main heap/timers/handles → **met**. Run 2's free phase was partly asleep, so the cleanest "active" figure is run 1's 1.27 % (an upper bound, measured at 60 fps). Runs longer than ~7 minutes are UNVERIFIED for the real app; the sim was fuzzed for 200k ticks (≈343 simulated minutes).

## Packaging — REAL

| Check | Result |
|---|---|
| `npm run package` (electron-builder 26.18.1) at `6ca2bec` | `release/Desktop-Cat-Setup-1.0.0.exe`, 115.8 MB, NSIS per-user, SHA-256 `9DF908DF1C94CCBFEB0C5448A6703A97D105FF3B183F89564EC2C8633AF3FB3E`; **unsigned** (no certificate) |
| Fuses (`@electron/fuses read`) | RunAsNode off, NODE_OPTIONS off, inspect off, cookie encryption on, ASAR integrity on, only-load-from-ASAR on, file-protocol extra privileges off |
| Contents | koffi native module unpacked (`app.asar.unpacked/node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node`); `LICENSE` and `THIRD_PARTY_NOTICES.md` in the asar |
| `scripts/smoke-packaged.mjs` | packaged exe runs, 0 errors/warnings in log, second launch exits 0, first survives |
| `scripts/install-test.ps1` (exit 0, `ok: true`) | silent install → exe, Start Menu + desktop shortcuts, uninstall entry v1.0.0; installed exe passes smoke; **upgrade in place** (install over the existing install) exit 0, one uninstall entry, user data intact; silent uninstall exit 0 → exe, shortcuts and uninstall entry removed, user data kept (by design); marker data folder removed afterwards |

## Adversarial review and completeness critique — REAL

1. **Review**: 7 dimensions (security, privacy, lifecycle, Win32, behaviour, renderer, settings integration), each followed by an independent verifier instructed to refute → 63 findings, 53 confirmed, 10 refuted; 0 critical, 8 high. All 53 fixed with regression tests (fix agents confirmed the new tests fail on the pre-fix code). Notable: server-forwarded cloud models could receive frames without "Allow cloud"; owned dialogs of excluded apps were not masked; window titles were read with analysis off; a removed API key survived in a backup file; cross-monitor drag dropped the cat; pixel-style ghost pixels; opacity applied twice; hung renderers not detected; the cat could walk onto a fullscreen display.
2. **Completeness critique** against the product brief: 35 gaps (behaviour depth, perception burst/labels, settings, release evidence, doc accuracy) → behaviour/renderer/settings/perception gaps implemented with tests; doc and release items corrected (this report, README, ADR, PRIVACY, THREAT_MODEL, CI, checklist).

## Not verified (UNVERIFIED)

- Windows 10; multiple physical monitors and mixed-DPI hardware (logic unit-tested with synthetic layouts only); a visible (non-auto-hide) taskbar — the test machine hides its taskbar, so the "floor on top of the taskbar" case was only unit-tested.
- Real Ollama, LM Studio/llama.cpp and Anthropic endpoints (adapters tested against mock servers; no keys available; the machine's Ollama was off-limits).
- Real user input paths that need synthetic OS input, which was deliberately not sent: tray left/right click, native right-click menu on the cat, the global shortcut keypress, the diagnostics save dialog, petting/dragging with a physical mouse (gesture recognition and routing are covered by unit tests and IPC-level E2E).
- Real logoff/shutdown (`session-end`), suspend/resume; hook delivery for move/size of other apps' windows (needs a user drag).
- Long-running stability beyond the benchmark (~7 min) for the real app; exclusive-fullscreen games.
- The GitHub Actions workflow (`.github/workflows/ci.yml`) has never run (no remote; Actions unavailable on this account) — it mirrors the local commands above.
- Code signing (no identity).
