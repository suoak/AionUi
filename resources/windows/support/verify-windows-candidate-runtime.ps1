# SPDX-License-Identifier: Apache-2.0
# Dot-sourced by the isolated fresh installer smoke test, not an end-user installer.

function Write-WindowsCandidateEvidence {
  $candidateEvidence | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $DiagnosticsDirectory 'windows-candidate-runtime.json') -Encoding utf8
}

function Assert-WindowsCandidateInstaller {
  if ($CandidateCoreSha256 -notmatch '^[a-fA-F0-9]{64}$' -or $CandidateCoreRunId -notmatch '^[1-9][0-9]*$' -or
      $CandidateCoreCommit -cnotmatch '^[a-f0-9]{40}$') {
    throw 'Invalid Windows candidate inputs'
  }
  $expectedCoreRepository = if ($CandidateCoreRepository) { $CandidateCoreRepository.ToLowerInvariant() } else { 'suoak/aioncore' }
  if ($expectedCoreRepository -notmatch '^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9_.-]{1,100}$' -or
      ($expectedCoreRepository.Split('/')[1] -in @('.', '..'))) { throw 'Invalid Core repository for candidate verification' }
  $nativeArch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
  if ($nativeArch -ne $Arch) { throw 'The Windows runner architecture is different from the candidate target' }
  $artifactDir = Split-Path -Parent $CurrentInstaller
  $installers = @(Get-ChildItem -LiteralPath $artifactDir -File -Filter '*.exe')
  if ($installers.Count -ne 1) { throw 'The candidate artifact must contain exactly one EXE' }
  $receipt = Get-Content -LiteralPath (Join-Path $artifactDir 'windows-candidate-build.json') -Raw | ConvertFrom-Json
  $uiCommit = git rev-parse HEAD
  if ($LASTEXITCODE -ne 0 -or $receipt.schemaVersion -ne 1 -or $receipt.uiCommit -ne $uiCommit -or
      $receipt.arch -ne $Arch -or $receipt.coreRunId -ne $CandidateCoreRunId -or
      $receipt.coreRepository -ne $expectedCoreRepository -or
      $receipt.coreCommit -cne $CandidateCoreCommit -or $receipt.coreRunAttempt -notmatch '^[1-9][0-9]*$' -or
      $receipt.coreArchiveSha256 -cnotmatch '^[a-f0-9]{64}$' -or
      $receipt.coreArtifact -ne "aioncore-manual-windows-$Arch" -or $receipt.coreSha256 -ne $CandidateCoreSha256 -or
      $receipt.installer -ne $installers[0].Name) {
    throw 'Windows candidate receipt does not match the pinned build inputs'
  }
  $installerHash = (Get-FileHash -LiteralPath $CurrentInstaller -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($installerHash -ne $receipt.installerSha256) { throw 'Candidate installer SHA-256 mismatch' }
  $signature = Get-AuthenticodeSignature -LiteralPath $CurrentInstaller
  $script:candidateEvidence = [ordered]@{
    schemaVersion = 1
    uiCommit = $uiCommit
    coreRunId = $CandidateCoreRunId
    coreRepository = $expectedCoreRepository
    coreCommit = $CandidateCoreCommit
    coreRunAttempt = $receipt.coreRunAttempt
    coreArchiveSha256 = $receipt.coreArchiveSha256
    arch = $Arch
    windowsVersion = [Environment]::OSVersion.Version.ToString()
    installerSha256 = $installerHash
    signature = $signature.Status.ToString()
    signaturePolicy = $(if ($CandidateAllowUnsignedInstaller) { 'allow-unsigned-ci' } else { 'require-valid' })
    signerThumbprint = $signature.SignerCertificate.Thumbprint
    expectedCoreSha256 = $CandidateCoreSha256.ToLowerInvariant()
    observedCoreSha256 = $null
    coreRelativePath = $null
    windowObserved = $false
    coreHealth = $false
    messageRoundtrip = 'not-tested'
    runtime = 'not-started'
  }
  Write-WindowsCandidateEvidence
  if ($signature.Status -eq 'Valid') { return }
  if ($CandidateAllowUnsignedInstaller -and $signature.Status -eq 'NotSigned') {
    Write-Warning 'Installer is unsigned; running isolated CI install/runtime checks only.'
    return
  }
  throw "Candidate installer signature is not valid: $($signature.Status)"
}

function Test-InstalledWindowsCandidate {
  param([Parameter(Mandatory = $true)][string]$Application)

  $root = Split-Path -Parent $Application
  $relativeCore = "resources\bundled-aioncore\win32-$Arch\aioncore.exe"
  $core = [IO.Path]::GetFullPath((Join-Path $root $relativeCore))
  $profileDir = Join-Path $TemporaryDirectory ("workmate-runtime-smoke-" + [guid]::NewGuid().ToString('N'))
  $proc = $null
  $candidateEvidence.runtime = 'failed'
  try {
    $sha = (Get-FileHash -LiteralPath $core -Algorithm SHA256).Hash.ToLowerInvariant()
    $candidateEvidence.observedCoreSha256 = $sha
    if ($sha -ne $candidateEvidence.expectedCoreSha256) { throw 'Installed AionCore SHA-256 mismatch' }
    New-Item -ItemType Directory -Path $profileDir | Out-Null
    $startup = [Diagnostics.ProcessStartInfo]::new($Application)
    $startup.UseShellExecute = $false
    $startup.WorkingDirectory = $root
    $startup.Environment.Remove('AIONUI_BACKEND_BIN') | Out-Null
    $startup.Environment.Remove('AIONUI_BUNDLED_MANAGED_RESOURCES') | Out-Null
    $startup.Environment.Remove('CSBU_WORKMATE_E2E_PATH_PREPEND') | Out-Null
    $startup.Environment['CSBU_WORKMATE_E2E_TEST'] = '1'
    $startup.Environment['CSBU_WORKMATE_E2E_USER_DATA_DIR'] = $profileDir
    $startup.Environment['CSBU_WORKMATE_DISABLE_AUTO_UPDATE'] = '1'
    $startup.Environment['CSBU_WORKMATE_DISABLE_DEVTOOLS'] = '1'
    $proc = [Diagnostics.Process]::Start($startup)
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    $healthySince = $null
    $healthyPid = $null
    while ([DateTime]::UtcNow -lt $deadline) {
      $proc.Refresh()
      if ($proc.HasExited) { throw "Installed WorkMate exited before passing the runtime check (exit $($proc.ExitCode))" }
      $window = $proc.MainWindowHandle -ne [IntPtr]::Zero
      $candidateEvidence.windowObserved = $candidateEvidence.windowObserved -or $window
      $workers = @(Get-CimInstance -ClassName Win32_Process -Filter "ParentProcessId = $($proc.Id) AND Name = 'aioncore.exe'")
      if ($workers.Count -gt 1) { throw 'Multiple AionCore children were found' }
      $healthy = $false
      $child = $null
      if ($workers.Count -eq 1 -and $workers[0].ExecutablePath) {
        $child = $workers[0]
        if (-not [string]::Equals($child.ExecutablePath, $core, [StringComparison]::OrdinalIgnoreCase)) {
          throw 'Installed WorkMate launched a Core other than its verified bundled executable'
        }
        $candidateEvidence.coreRelativePath = $relativeCore
        $endpoints = @(Get-NetTCPConnection -OwningProcess $child.ProcessId -State Listen -ErrorAction SilentlyContinue |
          Where-Object { $_.LocalAddress -eq '127.0.0.1' })
        foreach ($endpoint in $endpoints) {
          try {
            $health = Invoke-RestMethod -Uri "http://127.0.0.1:$($endpoint.LocalPort)/health" -TimeoutSec 2 -NoProxy -MaximumRedirection 0
            if ($health.status -eq 'ok') { $healthy = $true; break }
          } catch {
            # The child can bind before health is ready. Retry within the deadline.
          }
        }
      }
      if ($window -and $healthy) {
        if ($healthyPid -ne $child.ProcessId) {
          $healthyPid = $child.ProcessId
          $healthySince = [DateTime]::UtcNow
        }
        if (([DateTime]::UtcNow - $healthySince).TotalSeconds -ge 3) {
          $candidateEvidence.observedCoreSha256 = (Get-FileHash -LiteralPath $child.ExecutablePath -Algorithm SHA256).Hash.ToLowerInvariant()
          if ($candidateEvidence.observedCoreSha256 -ne $candidateEvidence.expectedCoreSha256) {
            throw 'Running AionCore executable SHA-256 mismatch'
          }
          $candidateEvidence.coreHealth = $true
          $candidateEvidence.runtime = 'passed'
          return
        }
      } else {
        $healthyPid = $null
        $healthySince = $null
      }
      Start-Sleep -Milliseconds 750
    }
    throw 'Installed WorkMate did not show a window and healthy bundled Core before timeout'
  } finally {
    try {
      if ($proc) {
        $proc.Refresh()
        if (-not $proc.HasExited) {
          if (-not $proc.CloseMainWindow() -or -not $proc.WaitForExit(8000)) {
            if (-not $proc.HasExited) { $proc.Kill($true) }
            if (-not $proc.WaitForExit(8000)) { throw 'Could not stop the isolated WorkMate runtime probe' }
          }
        }
      }
    } catch {
      $candidateEvidence.runtime = 'cleanup-failed'
      throw
    } finally {
      if ($proc) { $proc.Dispose() }
      Write-WindowsCandidateEvidence
      if (Test-Path -LiteralPath $profileDir) {
        Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }
}
