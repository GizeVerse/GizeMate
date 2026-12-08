# GizeMate for Windows, portable edition

A second Windows download next to the NSIS installers (`GizeMate-Setup-<v>-x64.exe` / `-arm64.exe`), which are built exactly as before and stay the default choice.

## What it is

The portable edition is a ZIP of the electron-builder unpacked build (`release/win-unpacked` or `release/win-arm64-unpacked`) plus three additions:
- a marker file, `GizeMate-Portable.txt`;
- `README-PORTABLE.txt`;
- `MANIFEST.sha256`.

You extract it and run `DesktopCat.exe`. There is no installer and you don't need administrator rights.

| | NSIS install | Portable ZIP |
|---|---|---|
| userData (settings, cat state, characters, `secrets.json`, logs, Chromium profile) | `%APPDATA%\Desktop Cat` | `<folder>\GizeMate-Data` |
| Single instance | Lock keyed on userData | Its own lock, because its userData differs. An installed and a portable copy can run side by side. |
| Start with Windows | HKCU Run `io.github.enesiltas.desktopcat` (gated, on by default) | **Never written.** The write gate is closed (`no-uninstaller`, forced by `portable`), and Settings shows "not available in this build". |
| Uninstall | `Uninstall DesktopCat.exe` (also removes the Run value) | Delete the folder |
| Shortcuts / AppUserModelID shortcut | Start menu and desktop | None. Taskbar grouping still uses the AppUserModelID. |
| Updates | None (no updater in any edition) | None |

## How it works

`src/main/lifecycle/portable.ts` turns portable mode on only when all of these hold:
- the build is **packaged**;
- it runs **on Windows**;
- the **marker file sits next to the exe**.

When it is on:
- `src/main/index.ts` sets userData to `<exe folder>\GizeMate-Data` before the single-instance lock is taken.
- If that folder can't be created or written (Program Files, read-only media, inside a ZIP viewer), the app shows a dialog, "GizeMate Portable cannot save its data", and exits with code 1. It never falls back silently to `%APPDATA%`.
- An explicit `DESKTOP_CAT_USER_DATA` or `--user-data-dir=` still takes precedence (tests, power users).
- `src/main/lifecycle/loginItem.ts` receives `portable: true`, which keeps the startup write gate closed even if an `Uninstall DesktopCat.exe` happens to sit next to the exe.

Frozen identifiers are untouched: appId, productName, the `Desktop Cat` userData folder of installed copies, `DesktopCat.exe` and the Run value name.

## Data, backup and removal

- **Backup:** quit GizeMate, then copy `GizeMate-Data`.
- **Reset:** quit, then delete `GizeMate-Data`.
- **Remove:** quit, then delete the folder.
- **API keys:** `secrets.json` is encrypted through Electron `safeStorage`. The key is DPAPI-protected and lives in `GizeMate-Data\Local State`. Moving the folder to another Windows account or PC makes stored API keys unreadable there (logged as "stored secret could not be decrypted"); everything else moves with it. This is the same protection as in the installed edition, not weakened.
- **No import or migration** happens between the portable and installed editions. Use the profile export and import in Settings.

## Building it (reproducible procedure)

Use Windows x64, Node 22+/26 and the .NET Framework 4 `csc.exe` (for the UIA helper), the same requirements as the installers.

```powershell
npm ci --ignore-scripts
npm run package:win:portable
# = stage-koffi-arch arm64 -> build.mjs -> electron-builder --win dir --x64 --arm64 -> package-portable x64 + arm64
# or, from existing unpacked builds:
node scripts/package-portable.mjs --arch x64   [--dir release/win-unpacked]       [--out <dir>]
node scripts/package-portable.mjs --arch arm64 [--dir release/win-arm64-unpacked] [--out <dir>]
```

`scripts/package-portable.mjs` refuses to package when:
- the asar version is not the repository version;
- the exe's PE machine doesn't match `--arch`;
- the folder contains an uninstaller (it is an installed copy);
- the git tree has uncommitted changes (`--allow-dirty` marks the package `-dirty`; never release it).

It copies the folder and adds the marker, README, `LICENSE.txt`, `THIRD_PARTY_NOTICES.md`, `BUILD-INFO.txt` (version, commit, tag, Electron) and `MANIFEST.sha256`. The ZIP is written in a fixed order with the commit time (`scripts/lib/deterministic-zip.mjs`), so identical files give an identical ZIP.

Rebuilding is not quite bit-for-bit: `resources/native/DesktopCatUia.exe` is compiled by the .NET Framework compiler, which stamps every build. All other files are identical.

## The installer next to a portable copy

The NSIS installer and uninstaller close only processes whose path starts with the install folder, so a portable copy elsewhere is not touched. Two edges: keep the portable folder out of the install folder (and out of a sibling folder whose name starts with the same path), and on a PC where PowerShell is unavailable the installer falls back to closing every `DesktopCat.exe` by name. Quit the portable copy before installing on such a PC. Uninstalling removes only the installed copy and its startup entry; `GizeMate-Data` is not affected.

## Validating it

`scripts/portable-smoke.ps1` is a REAL Windows test of the x64 ZIP. It launches the app non-elevated through Explorer, from a path containing spaces. It covers:
- integrity of the ZIP and of every file in it;
- no elevation, and the portable userData;
- a clean startup log;
- koffi native module loading;
- UIA helper startup (with a real browser window in the foreground, isolated temporary browser profile);
- window and taskbar traversal (surfaces);
- tray availability;
- the closed startup gate;
- overlay window styles (topmost, layered, click-through);
- a DPAPI-protected os_crypt key;
- single instance;
- session-end save;
- restart with persistence;
- an unwritable folder;
- a before/after system diff;
- the installed edition left untouched (its startup entry and data; run it with the installed copy running to also exercise coexistence, which the recorded run did not).

The snapshot scripts are in the shared GizeVerse validation folder.

## Limitations

- **ARM64 ZIP:** it is built and checked statically (PE machine, koffi arm64, asar, fuses) but **never run**, because no Windows on ARM hardware was available. Running it on x64 Windows fails to start (there's no NSIS ARM64 guard in a ZIP).
- **"Start with Windows" is unavailable** by design. Use the installer for it.
- **Unsigned:** `DesktopCat.exe` and `DesktopCatUia.exe` aren't code-signed. SmartScreen and antivirus reputation warnings can appear for a downloaded ZIP, exactly as for the unsigned installer. Portable versus installer doesn't change that; only signing and reputation do.
- **`resources\elevate.exe`** is electron-builder's elevation helper, present in every unpacked build. The app never invokes it, and it's kept so the payload stays identical to what `check-win-payload.mjs` expects.
- **Two companions on screen:** a portable and an installed copy running at once show two companions. That's intended: they are independent.
