GizeMate for Windows - portable edition
=======================================

What this is
  GizeMate without an installer. Everything it needs is in this folder.
  The program file is DesktopCat.exe (GizeMate's original technical name).

Which ZIP
  ...-win-x64-...    64-bit Intel/AMD PCs (most PCs).
  ...-win-arm64-...  Windows on ARM PCs (Snapdragon). It will not start on
                     an Intel/AMD PC, and the x64 ZIP is not built for ARM.
  Windows 11 (Windows 10 should work but has not been tested with this
  package). No administrator rights needed.

Start
  1. Extract the whole ZIP to a folder you can write to, for example
     Documents\GizeMate Portable or a USB drive. Do not run it from inside
     the ZIP viewer, and do not put it in C:\Program Files: GizeMate
     Portable keeps its data next to the program and tells you if it
     cannot write there.
  2. Double-click DesktopCat.exe. Your companion appears on the desktop
     and GizeMate has an icon in the notification area (tray).
  Starting DesktopCat.exe again while it runs brings the companion back;
  it does not start a second copy.

Close
  Right-click the GizeMate tray icon > Quit.

Your data
  Everything GizeMate saves is in the GizeMate-Data folder next to
  DesktopCat.exe: settings, your companion's state and characters, logs,
  and (only if you set up a cloud AI provider) your API keys. API keys are
  encrypted with Windows (DPAPI) for your Windows account on this PC: if
  you copy GizeMate-Data to another PC or another user account, the keys
  cannot be decrypted there and must be entered again. Everything else
  moves with the folder.
  Back up: quit GizeMate, copy the GizeMate-Data folder.
  Reset:   quit GizeMate, delete GizeMate-Data.
  Remove:  quit GizeMate, delete the whole folder. That is all; the
           portable edition adds no startup entry, shortcuts, services,
           scheduled tasks or firewall rules.
  Windows itself may keep small traces, as for any program you run: the
  notification-area icon history and Windows' temporary files.

Installed GizeMate on the same PC
  The two are independent: separate data, and both can run at the same
  time (you will then see two companions). The portable edition never
  reads or changes the installed edition's data (%APPDATA%\Desktop Cat)
  and never touches its "start with Windows" entry. There is no automatic
  import or export between them. To move your companion over, use the
  profile export/import in GizeMate's settings, in both directions.

Not available in the portable edition
  "Start with Windows": the setting is shown as not available in this
  build. If you want GizeMate at sign-in, use the installer.
  There are no automatic updates in any edition: download a new ZIP,
  quit GizeMate, replace the folder and keep your GizeMate-Data folder.

Keep GizeMate-Portable.txt
  That file switches portable mode on. Without it, this copy uses
  %APPDATA%\Desktop Cat, the same data as an installed GizeMate.

Network
  GizeMate opens no network ports. It only connects anywhere if you turn
  on AI perception yourself: by default to a local model on this PC
  (Ollama or LM Studio), or to a cloud provider only after you allow it.

Security
  DesktopCat.exe is not code-signed. Windows SmartScreen may say "Windows
  protected your PC" for a file downloaded from the internet; check the
  ZIP's SHA-256 against the published checksum before you choose
  "More info > Run anyway". MANIFEST.sha256 lists the SHA-256 of every
  file in this folder. Do not turn off antivirus to run GizeMate.
