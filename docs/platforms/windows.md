# GizeMate on Windows (1.4.0 release candidate)

Windows 10/11 is the only platform where GizeMate has been validated on hardware, through release 1.3.0 on a Windows 11 x64 PC ([test report](../TEST_REPORT.md)). 1.4.0 is a release candidate: it adds an installer for Windows on Arm PCs. **The 1.4.0 installers have not been installed or run on any PC.** Statuses use the 1.4.0 vocabulary in [README.md](README.md#status-vocabulary-for-140).

## Which installer

| Your PC | Installer | Status |
|---|---|---|
| Almost every Windows PC (Intel or AMD processor) | `Desktop-Cat-Setup-1.4.0-x64.exe` | COMPILED_OR_PACKAGED; not run for 1.4.0 |
| A Windows on Arm PC (for example one with a Snapdragon processor) | `Desktop-Cat-Setup-1.4.0-arm64.exe` | COMPILED_OR_PACKAGED; checked statically; runtime THEORETICALLY_COMPATIBLE_NOT_EXECUTED |

To check your PC: **Settings → System → About**, then look at **System type**. "x64-based processor" means x64. "ARM-based processor" means ARM64.

- The x64 installer also installs on Windows 11 on Arm. The app then runs under Windows' x64 emulation (THEORETICALLY_COMPATIBLE_NOT_EXECUTED).
- Windows 10 on Arm has no x64 emulation, so the x64 build cannot run there (BLOCKED_BY_PLATFORM). The ARM64 build has not been tried on Windows 10 on Arm.
- If you start the ARM64 installer on a PC that is not Windows on Arm, it shows a message saying that it is for Windows on Arm (ARM64) PCs and naming the x64 installer to use instead, and stops without installing anything. A silent run (`/S`) stops with exit code 1.

In 1.4.0 the installer, the shortcuts and the Apps entry used the app's internal technical name; since 1.6.0 they are named **GizeMate** ([naming](../gizeverse/12-branding.md)).

## Install, step by step

1. Download the installer for your PC and `SHA256SUMS.txt` from the release page on GitHub (<https://github.com/GizeVerse/GizeMate/releases>).
2. Check the download. In PowerShell, in your Downloads folder: `Get-FileHash .\Desktop-Cat-Setup-1.4.0-x64.exe -Algorithm SHA256`. The hash must match the line for that file in `SHA256SUMS.txt`.
3. Quit a running GizeMate first: right-click its tray icon, then **Quit**.
4. Run the installer. It installs for your Windows account only, into `%LOCALAPPDATA%\Programs\DesktopCat`. No administrator rights are needed.
5. The installer is **not code-signed**, so SmartScreen may say "Windows protected your PC". Choose **More info → Run anyway** if the hash matched. When Smart App Control is on, it can block unsigned installers, and it has no per-app exception ([what to do](troubleshooting.md#smart-app-control-blocks-the-installer)).
6. The cat appears at the bottom of your screen, and a Welcome page explains the controls. If it does not: [troubleshooting](troubleshooting.md#the-cat-does-not-appear).

## Upgrading and switching architecture

- Your cat and settings live in `%APPDATA%\Desktop Cat`, which every version uses. 1.4.0 keeps the same app identity, so installing it over 1.3.0 is an upgrade that keeps them. For 1.3.0, the upgrade from 1.2.0 was tested on a disposable machine; **the upgrade to 1.4.0 has not been run** (THEORETICALLY_COMPATIBLE_NOT_EXECUTED).
- To switch between x64 and ARM64, install the other installer over the existing app. It is the same app, so the installer treats it as an upgrade: the install folder, the Apps entry and your data stay (THEORETICALLY_COMPATIBLE_NOT_EXECUTED).
- To move your cat to another device, save it to a file: **Settings → Personality → Take your cat to another device** ([guide](profile-transfer.md)).

## Permissions

- **No administrator rights** and no elevation.
- **Starts when you sign in**, on by default. The first start shows a one-time notice. Turn it off in Settings → General, or in Task Manager → Startup apps; the app never overrides a Task Manager disable.
- **Screen analysis is off by default.** Only the consent dialog can turn it on ([privacy](../PRIVACY.md)).
- 1.4.0 adds no permission and no new data. The ARM64 installer is the same app with the ARM64 build of its one native library (koffi).

## What works and what does not

What the Windows app does (validated on Windows 11 x64 through 1.3.0; meant to be unchanged in 1.4.0, which has not run):
- the cat in transparent overlays on every display; only its body takes clicks;
- window tops and sides, the auto-hiding taskbar, and Edge and Chrome tab strips as places to walk;
- petting, clicking, dragging and throwing; the tray menu; the `Ctrl+Alt+Shift+C` shortcut;
- optional screen analysis (local statistics or AI vision), off by default.

On Windows on Arm, all of this exists in the ARM64 build but has never run. The tab-strip helper (`DesktopCatUia.exe`) is a .NET Framework "any CPU" program; by Microsoft's documentation, as read by the design pass, it runs under x64 emulation on Windows 11 on Arm (THEORETICALLY_COMPATIBLE_NOT_EXECUTED).

What it does not do:
- appear above exclusive-fullscreen games, the lock screen or UAC prompts, or take input over windows of apps running as administrator (Windows rules);
- walk on top, left or right taskbars, or on Firefox tab strips.

## Living Companion on Windows (1.5.0 release candidate)

1.5.0 is not published; the published Windows release is 1.3.0. Installers: `Desktop-Cat-Setup-1.5.0-x64.exe` and `Desktop-Cat-Setup-1.5.0-arm64.exe` in `release/1.5.0/windows/` (NSIS, **unsigned**: SmartScreen warns and Smart App Control may block them; nothing claims a verified publisher). **Nothing in 1.5.0 has been run**: the Windows features below are IMPLEMENTED, COMPILED_OR_PACKAGED where packaged, statically verified, and NOT RUN. The 1.3.0 baseline ran on Windows 11 hardware; the 1.4.0 Preview and 1.5.0 builds never ran.

- Seven personalities plus Auto (Settings → Personality), a derived mood and deeper sleep, and the Companion, Audio and Accessibility & Focus pages in Settings.
- World events and the Cat Journal of 1.5.0 and 1.6.0 were removed in 1.7.0.
- Laser Mode: a red dot drawn at your real pointer position on the overlay. The system cursor is untouched and the position is never stored or sent. It is off at every start. Start it from Settings → Companion, the tray menu or the cat's right-click menu; stop it from the same places (the tray and the cat's menu show **Stop laser mode** while it is on). The dot is not drawn over a display with a full-screen app in front, unless the full-screen setting is Carry on.
- No new permission, no new network use, no keyboard hook. Window titles still never leave `src/main/win32`.
- Windows on Arm: the ARM64 installer carries the same code and has never run on Arm hardware.

## Characters and Turkish (unreleased 1.6.0, GizeMate)

Not part of any published installer. The unreleased work adds six more characters (one active at a time), a Language setting (Automatic, English, Turkish) and a Home, Characters, Customize, Settings layout. Windows is the platform the work is developed against, but **it has not been run in the real app**. The data folder keeps its internal technical name; other characters' saved state goes in `characters\<id>.json` inside the app's data folder (**Settings → About** shows its location), beside `cat-state.json`. See [docs/characters/](../characters/README.md) and the [changelog](../../CHANGELOG.md).

## Limitations

- Windows 10 and multi-monitor or mixed-DPI setups have not been tested on hardware.
- Nothing ARM64 has run on hardware.
- There is no automatic update. Install a new version over the old one.

## Signing and store status

| Item | Status |
|---|---|
| Unsigned installers, x64 and ARM64 | COMPILED_OR_PACKAGED. SmartScreen warns, and Smart App Control may block them |
| Code-signed installers (fewer SmartScreen warnings; Smart App Control) | REQUIRES_OWNER_CREDENTIALS (SignPath acceptance or a code-signing certificate). Two paths exist, never run: the manual `release.yml` workflow with `windows_signing: signpath`, and `scripts/sign-windows.ps1` for a token or cloud-HSM certificate ([Windows signing](windows-signing.md)). Signing does not by itself remove SmartScreen warnings |
| Signing with a key held only on a hardware token or cloud HSM | NOT_IMPLEMENTED |
| Microsoft Store listing | NOT_IMPLEMENTED |

## Uninstall

1. Quit the cat from its tray menu.
2. **Settings → Apps → Installed apps → GizeMate → Uninstall** (versions before 1.6.0 are listed as `Desktop Cat`). This also removes the startup entry.
3. Your cat is kept in the app's data folder (**Settings → About** shows its location; note it before you uninstall), so a reinstall brings it back. Delete that folder to remove it completely.

## Feedback

Open an issue at <https://github.com/GizeVerse/GizeMate/issues>. Use **Platform report** for Windows on Arm, Windows 10 or multi-monitor results, and **Bug report** for problems. Settings → Diagnostics → Export diagnostics writes a JSON file you can read before you attach it; it contains no API keys or window titles. If the overlay ever blocks clicks, quit GizeMate (tray menu, or Task Manager) and say so first in your report.
