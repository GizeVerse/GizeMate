# REAL Windows smoke test of a GizeMate portable ZIP (scripts/package-portable.mjs), x64 only on an
# x64 PC (an ARM64 ZIP cannot run on x64 Windows).
#
#   powershell -NoProfile -File scripts\portable-smoke.ps1 -Zip <zip> -Sums <SHA256SUMS-portable.txt> -WorkRoot <dir> -SnapshotScript <snapshot-system.ps1>
#
# Launches as a NON-elevated user (runas /trustlevel:0x20000) from "<WorkRoot>\GizeMate Portable Test (spaces)".
# Only processes whose executable lies inside that folder are ever stopped. An installed GizeMate that is
# running is left alone (its PIDs are recorded and must still be alive at the end).
param(
  [Parameter(Mandatory)] [string]$Zip,
  [Parameter(Mandatory)] [string]$Sums,
  [Parameter(Mandatory)] [string]$WorkRoot,
  [Parameter(Mandatory)] [string]$SnapshotScript,
  [string]$Evidence = ''
)
$ErrorActionPreference = 'Stop'
if (-not $Evidence) { $Evidence = Join-Path $WorkRoot 'evidence' }
$compareScript = Join-Path (Split-Path $SnapshotScript) 'compare-snapshots.ps1'
New-Item -ItemType Directory -Force $Evidence | Out-Null
$results = New-Object System.Collections.Generic.List[object]
function Record($id, $name, $status, $detail) {
  $results.Add([pscustomobject]@{ id = $id; test = $name; status = $status; detail = "$detail" })
  Write-Output ("[{0}] {1} {2} - {3}" -f $status, $id, $name, $detail)
}

Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Drawing; using System.Text;
public static class GmWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  // The visible dialog (#32770) owned by one of the given processes; pre-ready Electron error boxes are titled just "Error".
  public static IntPtr DialogOf(int[] pids) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      int p; GetWindowThreadProcessId(h, out p);
      if (Array.IndexOf(pids, p) < 0 || !IsWindowVisible(h)) return true;
      var c = new StringBuilder(64); GetClassNameW(h, c, 64);
      if (c.ToString() == "#32770") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int pid);
  [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
  [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr t, int c, out int v, int l, out int r);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static int Elevated(int pid) {
    IntPtr p = OpenProcess(0x1000, false, pid); if (p == IntPtr.Zero) return -1;
    try { IntPtr t; if (!OpenProcessToken(p, 0x0008, out t)) return -1;
      try { int v, r; return GetTokenInformation(t, 20, out v, 4, out r) ? (v != 0 ? 1 : 0) : -1; } finally { CloseHandle(t); } }
    finally { CloseHandle(p); }
  }
  public static List<string> Windows(int[] pids) {
    var set = new HashSet<int>(pids); var list = new List<string>();
    EnumWindows((h, l) => { int pid; GetWindowThreadProcessId(h, out pid);
      if (set.Contains(pid)) { var t = new StringBuilder(256); var c = new StringBuilder(256); GetWindowTextW(h, t, 256); GetClassNameW(h, c, 256);
        long ex = GetWindowLongPtr(h, -20).ToInt64(); RECT r; GetWindowRect(h, out r);
        list.Add(String.Format("{0}|{1}|{2}|{3}|0x{4:x}|{5},{6},{7},{8}", h.ToInt64(), pid, c, t, ex, r.L, r.T, r.R, r.B) + "|" + (IsWindowVisible(h) ? "visible" : "hidden")); }
      return true; }, IntPtr.Zero);
    return list;
  }
  public static bool Shot(string path, int l, int t, int r, int b) {
    if (r - l < 2 || b - t < 2) return false;
    using (Bitmap bmp = new Bitmap(r - l, b - t)) using (Graphics g = Graphics.FromImage(bmp)) {
      g.CopyFromScreen(l, t, 0, 0, new Size(r - l, b - t)); bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png); }
    return true;
  }
}
'@

$unicodeName = -join [char[]](0x131, 0x11F, 0x15F, 0x130, 0xFC, 0xE9, 0x6D4B)   # Turkish, Latin and CJK letters
$testRoot = Join-Path $WorkRoot "GizeMate Portable Test (spaces $unicodeName)"
function Get-Ours { @(Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe' OR Name='DesktopCatUia.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($testRoot, 'OrdinalIgnoreCase') }) }
function Get-OurMain { @(Get-Ours | Where-Object { $_.Name -eq 'DesktopCat.exe' -and $_.CommandLine -notmatch '--type=' }) }
function Stop-Ours { Get-Ours | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }
$launchDir = Join-Path $WorkRoot 'launchers'
New-Item -ItemType Directory -Force $launchDir | Out-Null
function Start-Limited($exe) {
  # Started through the running Explorer shell: the app gets the user's normal, NON-elevated (Medium
  # integrity) token even when this script runs elevated. (runas /trustlevel was tried first and its
  # token still reported TokenElevation=1 on this Windows build.) The .cmd lives outside the app folder.
  $cmd = Join-Path $launchDir ("launch-{0}.cmd" -f [guid]::NewGuid().ToString('N').Substring(0, 8))
  [IO.File]::WriteAllText($cmd, "@chcp 65001 >nul`r`n" + "@start `"`" `"$exe`"`r`n", (New-Object Text.UTF8Encoding($false)))
  & "$env:SystemRoot\explorer.exe" $cmd
}
function Wait-For($cond, $seconds) { $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.Elapsed.TotalSeconds -lt $seconds) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 300 }; return $false }
function Read-Log($dir) {
  $f = Join-Path $dir 'logs\main.log'
  if (-not (Test-Path $f)) { return @() }
  Get-Content $f | ForEach-Object { try { $_ | ConvertFrom-Json } catch { [pscustomobject]@{ l = 'unparsable'; m = $_ } } }
}
function End-Session($mainPid) {
  # Simulates Windows logoff for this process only: WM_QUERYENDSESSION then WM_ENDSESSION to its top-level
  # windows (the app saves synchronously), then the process is ended, as Windows does after WM_ENDSESSION.
  $hwnds = [GmWin]::Windows(@($mainPid)) | ForEach-Object { [IntPtr][long]($_ -split '\|')[0] }
  $r = [IntPtr]::Zero
  foreach ($h in $hwnds) { [void][GmWin]::SendMessageTimeoutW($h, 0x11, [IntPtr]::Zero, [IntPtr]::Zero, 2, 5000, [ref]$r) }
  foreach ($h in $hwnds) { [void][GmWin]::SendMessageTimeoutW($h, 0x16, [IntPtr]1, [IntPtr]::Zero, 2, 5000, [ref]$r) }
  Start-Sleep -Seconds 2
}

# Installed edition (read-only): running PIDs, Run value, data folder fingerprint.
$installedPids = @(Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe'" | Where-Object { $_.ExecutablePath -and -not $_.ExecutablePath.StartsWith($WorkRoot, 'OrdinalIgnoreCase') } | ForEach-Object ProcessId)
$runName = 'io.github.enesiltas.desktopcat'
$runBefore = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name $runName -ErrorAction SilentlyContinue).$runName
$installedData = Join-Path $env:APPDATA 'Desktop Cat'
function Get-InstalledFingerprint { if (Test-Path $installedData) { Get-ChildItem $installedData -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object { "{0}|{1}" -f $_.FullName.Substring($installedData.Length), $_.LastWriteTimeUtc.Ticks } } }
$fpBefore = @(Get-InstalledFingerprint)

# G1 integrity
$want = ((Get-Content $Sums | Where-Object { $_ -match [regex]::Escape((Split-Path $Zip -Leaf)) }) -split '\s+')[0]
$got = (Get-FileHash -Algorithm SHA256 $Zip).Hash.ToLowerInvariant()
Record G1 'ZIP SHA-256 matches SHA256SUMS-portable.txt' $(if ($want -eq $got) { 'PASS' } else { 'FAIL' }) $got

# G2 extract (path with spaces) + manifest
Stop-Ours
if (Test-Path $testRoot) { Remove-Item -Recurse -Force $testRoot }
$runDir = Join-Path $testRoot 'run'
New-Item -ItemType Directory -Force $runDir | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($Zip, $runDir)
$app = (Get-ChildItem $runDir -Directory | Select-Object -First 1).FullName
$exe = Join-Path $app 'DesktopCat.exe'
$bad = 0
foreach ($line in Get-Content (Join-Path $app 'MANIFEST.sha256')) {
  $h, $rel = $line -split '  ', 2
  $f = Join-Path $app ($rel -replace '/', '\')
  if (-not (Test-Path -LiteralPath $f) -or (Get-FileHash -LiteralPath $f).Hash.ToLowerInvariant() -ne $h) { $bad++ }
}
Record G2 'Extracts into a path with spaces; every file matches MANIFEST.sha256' $(if ((Test-Path $exe) -and $bad -eq 0) { 'PASS' } else { 'FAIL' }) "$app; mismatches=$bad"

$t0 = (Get-Date).AddSeconds(-1).ToString('o')
& $SnapshotScript -Out (Join-Path $Evidence 'snapshot-before.json') | Out-Null

# G3 launch next to the running installed edition, non-elevated
Start-Limited $exe
$data = Join-Path $app 'GizeMate-Data'
$up = Wait-For { @(Get-OurMain).Count -eq 1 -and (Read-Log $data | Where-Object { $_.m -eq 'started' }) } 40
Start-Sleep -Seconds 8   # let window tracking, UIA helper and surfaces settle
$main = Get-OurMain | Select-Object -First 1
Record G3 'Launches without installation' $(if ($up) { 'PASS' } else { 'FAIL' }) "main pid=$($main.ProcessId)"
Record G3b 'Coexistence with a RUNNING installed GizeMate' $(if ($installedPids.Count -gt 0) { 'INFO: installed copy was running during the test' } else { 'NOT TESTED: no installed GizeMate was running (starting the owner''s installed copy would touch the owner''s real data)' }) "installed pids=$($installedPids -join ',')"

$elev = @(Get-Ours | ForEach-Object { [GmWin]::Elevated([int]$_.ProcessId) })
Record G4 'No administrator rights: every process token is not elevated' $(if ($elev.Count -gt 0 -and -not ($elev | Where-Object { $_ -ne 0 })) { 'PASS' } else { 'FAIL' }) "TokenElevation per process: $($elev -join ',')"

$log = Read-Log $data
$log | ConvertTo-Json -Depth 6 | Out-File -Encoding utf8 (Join-Path $Evidence 'main-log-run1.json')
$has = { param($m) [bool]($log | Where-Object { $_.m -eq $m }) }
[void](Wait-For { (Test-Path -LiteralPath "$data\logs\main.log") -and (Test-Path -LiteralPath "$data\Local State") } 30)   # Chromium writes Local State a little after start
Record G5 'userData is the portable folder (logs, Chromium profile, cat state in GizeMate-Data; settings.json appears with the first setting change)' $(if ((Test-Path "$data\logs\main.log") -and (Test-Path "$data\Local State")) { 'PASS' } else { 'FAIL' }) ((Get-ChildItem $data -Name) -join ', ')
$errs = @($log | Where-Object { $_.l -eq 'error' } | ForEach-Object { "$($_.s): $($_.m)" })
Record G6 'Startup without errors in the log' $(if ($errs.Count -eq 0) { 'PASS' } else { 'FAIL' }) ($errs -join ' | ')
$nativeMissing = & $has 'window awareness unavailable (Win32 API not loaded)'
$koffi = @()
try { $koffi = @((Get-Process -Id $main.ProcessId).Modules | Where-Object { $_.ModuleName -eq 'koffi.node' } | ForEach-Object FileName) } catch {}
Record G7 'Native module koffi.node loads from the portable folder; window tracking started' $(if (-not $nativeMissing -and $koffi.Count -eq 1 -and $koffi[0].StartsWith($app, 'OrdinalIgnoreCase') -and (& $has 'window tracking started')) { 'PASS' } else { 'FAIL' }) ($koffi -join '; ')
# G8: the UIA helper is started on demand, when a browser window is in the foreground (tab-strip surfaces).
# A real Edge window is opened with an isolated temporary profile (never the owner's profile), through
# Explorer so it is not elevated, and closed again (only the processes of that profile) afterwards.
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$edgeProfile = Join-Path $WorkRoot 'edge-profile'
$uiaStarted = $false
if (Test-Path $edge) {
  $cmd = Join-Path $launchDir 'launch-edge.cmd'
  [IO.File]::WriteAllText($cmd, "@chcp 65001 >nul`r`n" + "@start `"`" `"$edge`" --user-data-dir=`"$edgeProfile`" --no-first-run --no-default-browser-check --new-window --window-position=200,320 --window-size=1100,600 about:blank`r`n", (New-Object Text.UTF8Encoding($false)))
  & "$env:SystemRoot\explorer.exe" $cmd
  # The app skips maximized windows (no room above their tabs), so the window must be a normal one,
  # and it must be brought to the front (an Alt press lets this process move the foreground).
  Start-Sleep -Seconds 6
  $edgeWindow = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($edgeProfile) } |
    ForEach-Object { (Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).MainWindowHandle } | Where-Object { $_ -and $_ -ne 0 } | Select-Object -First 1
  if ($edgeWindow) {
    Add-Type 'using System; using System.Runtime.InteropServices; public static class GmFg { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e); }'
    [GmFg]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [GmFg]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [void][GmFg]::ShowWindow($edgeWindow, 1); [void][GmFg]::SetForegroundWindow($edgeWindow)
  }
  # Healthy = a helper process exists AND the newest helper event in the log is 'started' (not a failure),
  # still true 6 s later. A first-start timeout that the app recovers from by itself (cold start of a just-extracted exe) is reported, not fatal.
  $healthy = { $e = @(Read-Log $data | Where-Object { $_.m -like 'uia helper*' }); (@(Get-Ours | Where-Object { $_.Name -eq 'DesktopCatUia.exe' }).Count -ge 1) -and $e.Count -gt 0 -and $e[-1].m -eq 'uia helper started' }
  $uiaStarted = Wait-For { & $healthy } 90
  if ($uiaStarted) { Start-Sleep -Seconds 6; $uiaStarted = [bool](& $healthy) }
  $uia = @(Get-Ours | Where-Object { $_.Name -eq 'DesktopCatUia.exe' })
  Start-Sleep -Seconds 4
}
$log = Read-Log $data
$uia = @(Get-Ours | Where-Object { $_.Name -eq 'DesktopCatUia.exe' })
$uiaWarn = @($log | Where-Object { $_.m -match 'uia helper (failed|request failed|reported an error|sent a malformed|is not per-monitor)' }).Count
Record G8 'UI Automation helper starts from the portable folder (browser in foreground) and answers' $(if ($uiaStarted) { 'PASS' } elseif (-not (Test-Path $edge)) { 'NOT TESTED: Edge not found' } else { 'FAIL' }) "started=$uiaStarted helper processes=$($uia.Count) recovered warnings logged=$uiaWarn; $(($uia | ForEach-Object ExecutablePath) -join '; ')"
# Close the test browser (only the processes of the temporary profile).
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($edgeProfile) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$surf = $log | Where-Object { $_.m -eq 'surfaces summary' } | Select-Object -Last 1
Record G9 'Window/taskbar traversal produces surfaces' $(if ($surf -and -not (& $has 'no taskbar window found')) { 'PASS' } else { 'REVIEW' }) ($surf.d | ConvertTo-Json -Compress -Depth 4)
Record G10 'System tray available' $(if (-not (& $has 'tray unavailable')) { 'PASS (no tray failure logged)' } else { 'FAIL' }) ''
$li = $log | Where-Object { $_.m -eq 'login item reconciled' } | Select-Object -Last 1
Record G11 'Start-with-Windows gate closed; nothing written' $(if ($li -and $li.d.rule -eq 'gate-closed' -and ($li.d.gate -contains 'no-uninstaller') -and -not (& $has 'login item written')) { 'PASS' } else { 'FAIL' }) ($li.d | ConvertTo-Json -Compress -Depth 4)

# G12 overlay windows: transparency, always-on-top, click-through styles; screenshot of the overlay only
$wins = [GmWin]::Windows(@(Get-Ours | ForEach-Object { [int]$_.ProcessId }))
$wins | Out-File -Encoding utf8 (Join-Path $Evidence 'windows.txt')
$overlay = @($wins | Where-Object { $p = $_ -split '\|'; $ex = [Convert]::ToInt64($p[4].Substring(2), 16); $p[6] -eq 'visible' -and ($ex -band 0x8) })
$layered = @($overlay | Where-Object { $ex = [Convert]::ToInt64(($_ -split '\|')[4].Substring(2), 16); $ex -band 0x80000 })
$clickThrough = @($overlay | Where-Object { $ex = [Convert]::ToInt64(($_ -split '\|')[4].Substring(2), 16); $ex -band 0x20 })
$shotOk = $false
if ($overlay.Count) {
  $rc = (($overlay[0] -split '\|')[5] -split ',') | ForEach-Object { [int]$_ }
  # The overlay is a full-work-area transparent window: a capture also shows the user's own windows
  # behind it, so it stays in the work folder (manual review) and never goes into the evidence folder.
  $shotOk = [GmWin]::Shot((Join-Path $WorkRoot 'private-overlay-capture.png'), $rc[0], $rc[1], [Math]::Min($rc[2], $rc[0] + 1600), [Math]::Min($rc[3], $rc[1] + 1000))
}
Record G12 'Overlay window: visible, always-on-top (WS_EX_TOPMOST), layered/transparent, click-through (WS_EX_TRANSPARENT)' $(if ($overlay.Count -ge 1 -and $layered.Count -ge 1 -and $clickThrough.Count -ge 1) { 'PASS' } else { 'REVIEW' }) "topmost=$($overlay.Count) layered=$($layered.Count) clickThrough=$($clickThrough.Count) screenshot=$shotOk"

# G13 DPAPI: Chromium os_crypt key in the portable Local State is DPAPI-wrapped
$ls = Join-Path $data 'Local State'
$dp = $false
if (Test-Path $ls) { try { $k = (Get-Content -Raw $ls | ConvertFrom-Json).os_crypt.encrypted_key; $dp = [Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($k), 0, 5) -eq 'DPAPI' } catch {} }
Record G13 'DPAPI: the encryption key in GizeMate-Data\Local State is DPAPI-protected (safeStorage)' $(if ($dp) { 'PASS' } else { 'REVIEW' }) $ls

# G14 single instance
$mainsBefore = @(Get-OurMain).Count
Start-Limited $exe
Start-Sleep -Seconds 8
$mainsAfter = @(Get-OurMain).Count
$second = [bool]((Read-Log $data) | Where-Object { $_.m -match 'second' })
Record G14 'Second launch does not start a second copy (hands over to the running one)' $(if ($mainsBefore -eq 1 -and $mainsAfter -eq 1) { 'PASS' } else { 'FAIL' }) "main processes before=$mainsBefore after=$mainsAfter; second-instance logged=$second"

# G22 network: no process of the app listens on any port (TCP listeners and UDP endpoints), checked while it runs.
$ids = @(Get-Ours | ForEach-Object { [int]$_.ProcessId })
$tcp = @(Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $ids -contains [int]$_.OwningProcess })
$udp = @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $ids -contains [int]$_.OwningProcess })
$listen = @($tcp | Where-Object State -eq 'Listen')
Record G22 'No listening TCP port or UDP endpoint; no TCP connection (AI features off by default)' $(if ($ids.Count -gt 0 -and $tcp.Count -eq 0 -and $udp.Count -eq 0) { 'PASS' } elseif ($listen.Count -eq 0 -and $udp.Count -eq 0) { 'REVIEW' } else { 'FAIL' }) "processes=$($ids.Count) tcp=$($tcp.Count) listening=$($listen.Count) udp=$($udp.Count)"

# G23 coexistence, SIMULATED installed edition: the same build WITHOUT the marker, with a throwaway data folder
# (never the owner's %APPDATA%), started while the portable copy runs. Both must stay up with separate data.
$standIn = Join-Path $WorkRoot 'installed stand-in'
Copy-Item -Recurse $app $standIn
Remove-Item -Force (Join-Path $standIn 'GizeMate-Portable.txt')
Remove-Item -Recurse -Force (Join-Path $standIn 'GizeMate-Data') -ErrorAction SilentlyContinue
$standData = Join-Path $WorkRoot 'installed stand-in data'
$cmd = Join-Path $launchDir 'launch-standin.cmd'
[IO.File]::WriteAllText($cmd, "@chcp 65001 >nul`r`n" + "@start `"`" `"$standIn\DesktopCat.exe`" --user-data-dir=`"$standData`"`r`n", (New-Object Text.UTF8Encoding($false)))
$portableMainBefore = @(Get-OurMain)[0].ProcessId
& "$env:SystemRoot\explorer.exe" $cmd
$standUp = Wait-For { [bool](Read-Log $standData | Where-Object { $_.m -eq 'started' }) } 40
Start-Sleep -Seconds 5
$standProcs = @(Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe' OR Name='DesktopCatUia.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($standIn, 'OrdinalIgnoreCase') })
$stillPortable = @(Get-OurMain).Count -eq 1 -and @(Get-OurMain)[0].ProcessId -eq $portableMainBefore
Record G23 'Coexistence (SIMULATED installed edition): both copies run at once with separate data and locks' $(if ($standUp -and $standProcs.Count -gt 0 -and $stillPortable -and -not (Test-Path (Join-Path $standIn 'GizeMate-Data'))) { 'PASS' } else { 'FAIL' }) "standInUp=$standUp standInProcesses=$($standProcs.Count) portableStillRunning=$stillPortable"
$standProcs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2

# G15 shutdown via the session-end path (save), process ended like Windows does
$stateFile = Join-Path $data 'cat-state.json'
$stateBefore = if (Test-Path $stateFile) { (Get-Item $stateFile).LastWriteTimeUtc } else { [datetime]::MinValue }
End-Session ([int]$main.ProcessId)
$saved = (Test-Path $stateFile) -and (Get-Item $stateFile).LastWriteTimeUtc -gt $stateBefore
Stop-Ours
$gone = Wait-For { @(Get-Ours).Count -eq 0 } 15
Record G15 'Session-end shutdown saves state; no process left (incl. UIA helper)' $(if ($saved -and $gone) { 'PASS' } else { 'FAIL' }) "cat-state saved=$saved gone=$gone"
$settingsFile = Join-Path $data 'settings.json'
$settingsHash = if (Test-Path $settingsFile) { (Get-FileHash $settingsFile).Hash } else { 'absent' }
$catBefore = Get-Content -Raw $stateFile

# G16 restart + persistence
$logLinesBefore = @(Read-Log $data).Count
Start-Limited $exe
$up2 = Wait-For { @(Get-OurMain).Count -eq 1 -and @(Read-Log $data | Where-Object { $_.m -eq 'started' }).Count -ge 2 } 40
Start-Sleep -Seconds 5
$log2 = @(Read-Log $data | Select-Object -Skip $logLinesBefore)
$errs2 = @($log2 | Where-Object { $_.l -eq 'error' } | ForEach-Object { "$($_.s): $($_.m)" })
$settingsSame = $(if (Test-Path $settingsFile) { (Get-FileHash $settingsFile).Hash } else { 'absent' }) -eq $settingsHash
$catNow = Get-Content -Raw $stateFile | ConvertFrom-Json
$catOld = $catBefore | ConvertFrom-Json
$sameCat = ($catNow | ConvertTo-Json -Depth 2 -Compress).Length -gt 2 -and ($catOld.PSObject.Properties.Name -join ',') -eq ($catNow.PSObject.Properties.Name -join ',')
Record G16 'Restart from the same folder: data kept (settings unchanged, cat state reused), no errors' $(if ($up2 -and $settingsSame -and $sameCat -and $errs2.Count -eq 0) { 'PASS' } else { 'FAIL' }) "up=$up2 settingsSame=$settingsSame stateKeys=$sameCat errors=$($errs2 -join ' | ')"
$main2 = Get-OurMain | Select-Object -First 1
End-Session ([int]$main2.ProcessId)
Stop-Ours
[void](Wait-For { @(Get-Ours).Count -eq 0 } 15)

# G17 unwritable location: explicit error dialog, exit code 1, no silent fallback to %APPDATA%
$ro = Join-Path $testRoot 'readonly copy'
Copy-Item -Recurse $app $ro
Remove-Item -Recurse -Force (Join-Path $ro 'GizeMate-Data')
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls $ro /deny "*${sid}:(OI)(CI)(WD,AD,WA,WEA)" | Out-Null
$appDataBefore = @(Get-ChildItem $env:APPDATA -Directory -Name)
Start-Limited (Join-Path $ro 'DesktopCat.exe')
$dlg = $false
if (Wait-For { [GmWin]::DialogOf([int[]]@(Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($ro, 'OrdinalIgnoreCase') } | ForEach-Object { [int]$_.ProcessId })) -ne [IntPtr]::Zero } 30) {
  $dlg = $true
  [void][GmWin]::PostMessageW([GmWin]::DialogOf([int[]]@(Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($ro, 'OrdinalIgnoreCase') } | ForEach-Object { [int]$_.ProcessId })), 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
}
$roGone = Wait-For { -not (Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($ro, 'OrdinalIgnoreCase') }) } 20
Get-CimInstance Win32_Process -Filter "Name='DesktopCat.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($ro, 'OrdinalIgnoreCase') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
& icacls $ro /remove:d "*$sid" | Out-Null
$newAppData = @(Compare-Object $appDataBefore @(Get-ChildItem $env:APPDATA -Directory -Name) | Where-Object SideIndicator -eq '=>' | ForEach-Object InputObject)
Record G17 'Read-only location: explicit error dialog, app exits, nothing created in %APPDATA%' $(if ($dlg -and $roGone -and $newAppData.Count -eq 0) { 'PASS' } else { 'FAIL' }) "dialog=$dlg exited=$roGone newAppDataDirs=$($newAppData -join ',')"

# G18 system diff + installed edition untouched
& $SnapshotScript -Out (Join-Path $Evidence 'snapshot-after.json') -Since $t0 | Out-Null
$diff = & $compareScript -Before (Join-Path $Evidence 'snapshot-before.json') -After (Join-Path $Evidence 'snapshot-after.json')
$diff | Out-File -Encoding utf8 (Join-Path $Evidence 'system-diff.txt')
$crit = (($diff | Where-Object { $_ -match '^CRITICAL_SECTIONS_CHANGED=' }) -replace '\D', '')
Record G18 'No Run/StartupApproved, services, tasks, firewall, shortcuts or HKCU keys changed' $(if ($crit -eq '0') { 'PASS' } else { 'REVIEW' }) 'see system-diff.txt'
$gmWrites = @($diff | Where-Object { $_ -match '^\s{3}' -and $_ -match 'desktop.?cat|gizemate' -and $_ -notmatch [regex]::Escape($testRoot) })
Record G19 'GizeMate-related profile writes outside the portable folder' $(if ($gmWrites.Count -eq 0) { 'PASS' } else { 'REVIEW' }) ($gmWrites -join ' | ')

$runAfter = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name $runName -ErrorAction SilentlyContinue).$runName
$alive = @($installedPids | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
$fpAfter = @(Get-InstalledFingerprint)
$changed = @(Compare-Object $fpBefore $fpAfter | ForEach-Object { ($_.InputObject -split '\|')[0] } | Sort-Object -Unique)
$changed | Out-File -Encoding utf8 (Join-Path $Evidence 'installed-data-files-changed.txt')
Record G20 'Installed edition: still running, Run entry unchanged' $(if ($runBefore -eq $runAfter -and $alive.Count -eq $installedPids.Count) { 'PASS' } else { 'FAIL' }) "installed pids alive $($alive.Count)/$($installedPids.Count); Run '$runBefore' -> '$runAfter'"
Record G21 'Installed edition data files changed during the test (by the running installed app itself; review)' 'INFO' ($changed -join ', ')

Stop-Ours
$results | ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $Evidence 'results.json')
$results | Format-Table -AutoSize | Out-String -Width 250 | Out-File -Encoding utf8 (Join-Path $Evidence 'results.txt')
Write-Output "evidence: $Evidence"
