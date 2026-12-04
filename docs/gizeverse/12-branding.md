# Naming and frozen identifiers (GizeMate, GizeVerse)

The only user-facing product name is **GizeMate**; **GizeVerse** is the platform and organisation. Persistent identifiers are technical names: they are frozen so that existing installs keep their data, and they are never presented as a product name. Design: [ADR 0004 §9](../adr/0004-gizeverse-platform.md).

## What users see

Window titles, page headings, all strings, the tray and menus, dialogs and notices, the installer and the shortcuts, the Apps list, Task Manager, the Android launcher and notification, the web app's name and the release file names all say GizeMate. Display text comes from [src/shared/brand.ts](../../src/shared/brand.ts); `tests/unit/shared/formerNames.test.ts` fails when an earlier display name appears where a user can read it.

`BRAND.installedName` holds the name Windows lists for the installed app, separately from the product name, so the two can be staged apart if a rename ever has to be. The status notes below that name a version describe that version.

## Frozen identifiers (unchanged, pinned by tests)

Each value lives in [src/shared/identity.ts](../../src/shared/identity.ts) with the reason it is frozen. `tests/unit/shared/identity.test.ts` compares each against its source of truth: package.json, electron-builder.yml, build/installer.nsh and the code that uses it.
- **App identity.** appId and AppUserModelID `io.github.enesiltas.desktopcat`, which is also the Run value name. The package `name` `desktop-cat`.
- **The `productName` `Desktop Cat`.** It is Electron's app name. It names:
  - the userData folder;
  - the single-instance lock;
  - the macOS Keychain item `Desktop Cat Safe Storage`;
  - the Linux os_crypt name.
- **Install markers and kinds.** The executables `DesktopCat` (Windows) and `desktop-cat` (Linux); the uninstall marker; the sidecar kind `desktop-cat-opt-outs`; the diagnostics kind `desktop-cat-diagnostics`; the lock key `desktop-cat:second-instance`.
- **Process surface.** The `DESKTOP_CAT_*` environment variables, the `desktop-cat://` scheme, the preload globals, `DesktopCatUia.exe`, and the log file name.

**userData pin.** Without an override, the app now sets userData to `<appData>/Desktop Cat` before taking the single-instance lock. That is exactly today's default, so nothing moves today, and a later productName change can never move users' cats, settings, API keys or the lock. The startup test fails when the pin is removed (REAL: checked by disabling it).

## 1.4.0 file names (release candidate)

| Where | 1.3.0 | 1.4.0 |
|---|---|---|
| Windows installer file | `Desktop-Cat-Setup-<version>.exe` | **`Desktop-Cat-Setup-<version>-x64.exe`** and **`Desktop-Cat-Setup-<version>-arm64.exe`** (one per architecture; `artifactName` in electron-builder.yml). The installer file prefix changed in 1.6.0 (below). |
| Windows shortcuts, Apps entry, install folder | The internal technical name | Unchanged. The NSIS GUID derives from the appId, so the per-arch names do not affect upgrades. |
| macOS artifacts | `package:mac` was never built | Developer ID signed and notarized: `GizeCat-<version>-mac-<x64, arm64, universal>.dmg` / `.zip`. Ad-hoc signed, never notarized: `GizeCat-<version>-mac-<arch>-adhoc.zip` (WSL or container route), and `-adhoc-macrunner.dmg` / `.zip` from the workflow |
| macOS app bundle | `Desktop Cat.app` | Unchanged (frozen: the Keychain item and login items are keyed by the bundle and its id) |
| macOS menus and Settings | — | "About", "Quit" and "Show in the Dock" items carrying the product name |
| Web app | — | Product name in the manifest, icons generated from `build/icon.png`; `GizeCat-web-<version>.zip` |
| Android app | — | Launcher name from the product name (the trial build adds "(trial)"); `GizeCat-<version>-android.apk` / `.aab` when signed, `GizeCat-<version>-android-unsigned.apk` / `.aab` otherwise, `GizeCat-<version>-android-trial-debugsigned.apk` for the trial |

**New frozen identifiers in 1.4.0** (in `src/shared/identity.ts`, pinned by `tests/unit/shared/identity.test.ts`, written and not run in 1.4.0):
- `androidApplicationId` = `io.github.gizeverse.gizecat`: permanent once published on Google Play. It differs from the desktop appId.
- `androidWebOrigin` = `https://appassets.androidplatform.net`: the Android cat's storage is keyed by it ([14-android-app.md](14-android-app.md)).
- `profileKind` = `gizeverse-character-profile`: the tag of the portable profile file.

No new logos or artwork were made; every icon derives from `build/icon.png`.

## Character seam

[src/shared/character.ts](../../src/shared/character.ts): `CharacterDescriptor` and `CAT_CHARACTER`, built from the existing cat vocabularies (body size, clips, skins, reactions). It is the documented contract for a second GizeVerse character; nothing is persisted and no behaviour changes.

## Verification

- **Unit and type checks (REAL).**
  - The full vitest pass after the display-name change in the foundation phase: 3756 passed (agent run) and later 3785 passed in `verify fast`.
  - Typecheck and lint clean.
  - New tests: identity, brand, character, Settings branding, Settings platform view.
- **E2E (REAL in `verify full`).** The text assertions in tests/e2e/lifecycle.spec.ts are covered there; see the Windows regression report.
- **Visual check.** The layout of the About heading and of the Diagnostics › Platform section was not looked at by a person (UNVERIFIED).

## Remaining steps (owner)

1. **Upgrade check.** Run `scripts/upgrade-test.ps1` from an older installer on a disposable Windows user or VM, never on a machine with a real install. Since 1.4.0 the test takes `-Arch x64|arm64`.
2. **Logos.** No new logos or assets were created; the cat icon has no text and needs no change.

## 1.6.0 update: GizeMate is the installed name

Decided by the owner for 1.6.0 (final name; no longer provisional). What follows the new name and what deliberately does not:

| Surface | 1.6.0 |
|---|---|
| In-app names, window titles, tray, menus, About | GizeMate (`BRAND.product`) |
| Start menu and desktop shortcuts, Settings › Apps entry (`shortcutName`, `uninstallDisplayName`) | GizeMate (`BRAND.installedName`) |
| Exe version strings (FileDescription, ProductName: Task Manager › Startup apps) | GizeMate, set by `build/afterSign.cjs` (an `afterSign` hook: electron-builder rewrites the version strings after `afterPack`) |
| Installer file names | `GizeMate-Setup-<version>-<arch>.exe` |
| Android launcher and notification name, web app name | GizeMate |
| Android release file names | `GizeMate-<version>-android.apk` / `.aab` |
| **Unchanged (frozen identifiers)** | `productName` `Desktop Cat` (app.getName(), encrypted-key scope), `appId` `io.github.enesiltas.desktopcat`, install folder `%LOCALAPPDATA%\Programs\DesktopCat`, executable `DesktopCat.exe`, data folder `%APPDATA%\Desktop Cat`, Run-key value, NSIS GUID, Android `applicationId` `io.github.gizeverse.gizecat`, storage keys, the macOS bundle name |

Upgrade reasoning (read from electron-builder's NSIS behaviour and the installer scripts; **not observed by running an installer**): the installer keeps the same application id and install location, so an install over 1.5.0 or earlier is an in-place update; electron-builder runs the previous version's uninstaller first, which removes the earlier shortcuts, and the new installer creates the "GizeMate" ones. `deleteAppDataOnUninstall` stays false, so user data is untouched. The owner should confirm this once on a test PC (docs/releases/1.6.0-install-and-upgrade.md).

Not changed in 1.6.0: the macOS bundle (`Desktop Cat.app`, not part of that release) and the macOS and Linux artifact names.

## 1.7.0 update: the remaining surfaces

Changed in the source for 1.7.0. On Windows, a locally built x64 installer was inspected statically (display names, version resources, unchanged NSIS GUID and install folder name); it was not executed, so its windows and messages have not been seen. Nothing here has been run on macOS, Linux or Android.

| Surface | 1.7.0 |
|---|---|
| Windows installer and uninstaller: window title, branding line, "is running" messages, version resource | GizeMate. `build/afterSign.cjs` also gives electron-builder the display name as its in-memory product name before the NSIS target is built; paths, GUID and executable names do not come from it |
| UI Automation helper's version resource | Description and product name say GizeMate; the file name is unchanged |
| Suggested file names | `gizemate-<name>-<date>.json` (profile) and `gizemate-diagnostics-<stamp>.json`. Files saved earlier still import: the profile is recognised by its `kind`, not its name |
| macOS and Linux | Artifact names `GizeMate-<version>-...`; macOS `CFBundleDisplayName` and the Linux launcher entry say GizeMate. The macOS bundle folder name stays `Desktop Cat.app` (frozen) |

Still technical, and visible only where a system shows a path or a process file: the data folder, the install folder, the executable file names, the macOS bundle folder and its Keychain item.
