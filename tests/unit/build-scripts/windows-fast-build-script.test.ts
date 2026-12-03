import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { parse, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  scripts: Record<string, string>;
};
const buildScript = readFileSync('scripts/build-with-builder.js', 'utf8');
const nativeRebuildScript = readFileSync('scripts/rebuildNativeModules.js', 'utf8');
const installerStateScript = resolve('resources/windows/support/installer-state.ps1');

describe('Windows fast build scripts', () => {
  it('provides an x64 fast installer build that preserves executable version resources', () => {
    const script = packageJson.scripts['build-win:x64:fast'];

    expect(script).toBeTypeOf('string');
    expect(script).toContain('ELECTRON_BUILDER_COMPRESSION_LEVEL=1');
    expect(script).toContain('node scripts/build-with-builder.js x64 --win --x64');
    expect(script).not.toContain('signAndEditExecutable=false');
    expect(buildScript).not.toContain('signAndEditExecutable=false');
  });

  it('retries only the transient Windows unpack directory race without disabling metadata editing', () => {
    expect(buildScript).toContain('buildWithTransientWindowsUnpackRetry(builderCommand, targetArch)');
    expect(buildScript).toContain("path.join(outDir, 'win-unpacked.tmp')");
    expect(buildScript).toContain("path.join(outDir, 'win-unpacked')");
    expect(buildScript).toContain('WINDOWS_UNPACK_RETRY_MAX = 1');
    expect(buildScript).not.toContain('signAndEditExecutable=false');
  });

  it('propagates --skip-native to the afterPack hook', () => {
    const afterPackScript = readFileSync('scripts/afterPack.js', 'utf8');

    expect(buildScript).toContain("process.env.SKIP_NATIVE_REBUILD = 'true'");
    expect(afterPackScript).toContain("process.env.SKIP_NATIVE_REBUILD === 'true'");
    expect(afterPackScript).toContain('if (skipNativeRebuild)');
  });

  it('uses lockfile-resolved native rebuild tools instead of downloading latest CLIs', () => {
    expect(nativeRebuildScript).toContain("require.resolve('@electron/rebuild'");
    expect(nativeRebuildScript).toContain("require.resolve('prebuild-install'");
    expect(nativeRebuildScript).toContain('runPinnedNodeCli({');
    expect(nativeRebuildScript).not.toContain("'--yes'");
    expect(nativeRebuildScript).not.toContain('bun x');
  });

  it('uses builder metadata without patching Windows executable branding', () => {
    const afterPackScript = readFileSync('scripts/afterPack.js', 'utf8');
    const builderConfig = readFileSync('packages/desktop/electron-builder.yml', 'utf8');

    expect(builderConfig).toContain('productName: CSBU WorkMate');
    expect(builderConfig).toContain('copyright: Copyright © 2026 CSBU');
    expect(afterPackScript).not.toContain('setWindowsExecutableMetadata');
    expect(buildScript).not.toContain('锐捷Codex');
  });

  it.runIf(process.platform === 'win32')(
    'round-trips registry-free installer state atomically',
    () => {
      const tempDirectory = mkdtempSync(resolve(tmpdir(), 'csbu-installer-state-'));
      const localAppData = resolve(tempDirectory, 'local-app-data');
      const installDirectory = resolve(tempDirectory, 'custom-install');
      const uninstallerPath = resolve(installDirectory, 'Uninstall CSBU WorkMate.exe');

      try {
        mkdirSync(installDirectory, { recursive: true });
        writeFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'application');
        writeFileSync(uninstallerPath, 'uninstaller');
        execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            installerStateScript,
            '-Action',
            'write',
            '-ExpectedArch',
            'x64',
            '-InstallDir',
            installDirectory,
            '-Version',
            '2.1.50',
            '-UninstallerPath',
            uninstallerPath,
            '-StateRoot',
            localAppData,
          ],
          {}
        );

        const statePath = resolve(localAppData, 'CSBU WorkMate', 'installer-state.ini');
        expect(readFileSync(statePath, 'utf8')).toContain('AppId=com.csbu.workmate');
        expect(
          spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-ExecutionPolicy',
              'Bypass',
              '-File',
              installerStateScript,
              '-Action',
              'read',
              '-ExpectedArch',
              'x64',
              '-StateRoot',
              localAppData,
            ],
            {}
          ).status
        ).toBe(0);

        execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            installerStateScript,
            '-Action',
            'delete',
            '-StateRoot',
            localAppData,
          ],
          {}
        );
        expect(() => readFileSync(statePath)).toThrow();
      } finally {
        rmSync(tempDirectory, { force: true, recursive: true });
      }
    },
    60_000
  );

  it.runIf(process.platform === 'win32')('rejects an installer state that targets a broad directory', () => {
    const tempDirectory = mkdtempSync(resolve(tmpdir(), 'csbu-installer-state-invalid-'));
    const localAppData = resolve(tempDirectory, 'local-app-data');
    const broadRoot = parse(tempDirectory).root;
    const result = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        installerStateScript,
        '-Action',
        'write',
        '-ExpectedArch',
        'x64',
        '-InstallDir',
        broadRoot,
        '-Version',
        '2.1.50',
        '-UninstallerPath',
        resolve(broadRoot, 'Uninstall CSBU WorkMate.exe'),
        '-StateRoot',
        localAppData,
      ],
      { encoding: 'utf8' }
    );

    rmSync(tempDirectory, { force: true, recursive: true });
    expect(result.status).toBe(11);
  });

  it.runIf(process.platform === 'win32')(
    'commits a registry-free migration from an atomic staging directory',
    () => {
      const tempDirectory = mkdtempSync(resolve(tmpdir(), 'csbu-installer-migration-'));
      const localAppData = resolve(tempDirectory, 'local-app-data');
      const installDirectory = resolve(tempDirectory, 'custom-install');
      const stagingDirectory = `${installDirectory}.__csbu-migration`;
      const uninstallerPath = resolve(installDirectory, 'Uninstall CSBU WorkMate.exe');
      const stateArguments = ['-ExpectedArch', 'x64', '-StateRoot', localAppData];

      try {
        mkdirSync(installDirectory, { recursive: true });
        writeFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'legacy-application');
        writeFileSync(uninstallerPath, 'legacy-uninstaller');
        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'write',
          ...stateArguments,
          '-InstallDir',
          installDirectory,
          '-Version',
          '2.1.51',
          '-UninstallerPath',
          uninstallerPath,
        ]);

        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'prepare-migration',
          ...stateArguments,
        ]);
        expect(readFileSync(resolve(stagingDirectory, 'CSBU WorkMate.exe'), 'utf8')).toBe('legacy-application');

        writeFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'current-application');
        writeFileSync(uninstallerPath, 'current-uninstaller');
        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'commit-migration',
          ...stateArguments,
        ]);

        expect(readFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'utf8')).toBe('current-application');
        expect(existsSync(stagingDirectory)).toBe(false);
      } finally {
        rmSync(tempDirectory, { force: true, recursive: true });
      }
    },
    60_000
  );

  it.runIf(process.platform === 'win32')(
    'rolls back an interrupted registry-free migration',
    () => {
      const tempDirectory = mkdtempSync(resolve(tmpdir(), 'csbu-installer-rollback-'));
      const localAppData = resolve(tempDirectory, 'local-app-data');
      const installDirectory = resolve(tempDirectory, 'custom-install');
      const uninstallerPath = resolve(installDirectory, 'Uninstall CSBU WorkMate.exe');
      const stateArguments = ['-ExpectedArch', 'x64', '-StateRoot', localAppData];

      try {
        mkdirSync(installDirectory, { recursive: true });
        writeFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'legacy-application');
        writeFileSync(uninstallerPath, 'legacy-uninstaller');
        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'write',
          ...stateArguments,
          '-InstallDir',
          installDirectory,
          '-Version',
          '2.1.51',
          '-UninstallerPath',
          uninstallerPath,
        ]);
        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'prepare-migration',
          ...stateArguments,
        ]);
        writeFileSync(resolve(installDirectory, 'partial-file'), 'partial');

        execFileSync('powershell', [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          installerStateScript,
          '-Action',
          'rollback-migration',
          ...stateArguments,
        ]);

        expect(readFileSync(resolve(installDirectory, 'CSBU WorkMate.exe'), 'utf8')).toBe('legacy-application');
        expect(existsSync(resolve(installDirectory, 'partial-file'))).toBe(false);
      } finally {
        rmSync(tempDirectory, { force: true, recursive: true });
      }
    },
    60_000
  );

  it('supports a temporary build-time auto-update version override', () => {
    expect(buildScript).toContain(
      "DEBUG_AUTO_UPDATE_CURRENT_VERSION_ENV = 'CSBU_WORKMATE_DEBUG_AUTO_UPDATE_CURRENT_VERSION'"
    );
    expect(buildScript).toContain('applyDebugAutoUpdateVersionOverride(packageJsonPath)');
    expect(buildScript).toContain('const originalPackageJsonText = fs.readFileSync(packageJsonPath,');
    expect(buildScript).toContain('packageJson.version = debugAutoUpdateCurrentVersion');
    expect(buildScript).toContain('fs.writeFileSync(packageJsonPath, originalPackageJsonText)');
    expect(buildScript).toMatch(/finally\s*{[\s\S]*restorePackageVersionOverride\(\);[\s\S]*}/);
  });
});

describe('pinned Windows candidate build evidence', () => {
  const expectedCoreCommit = 'c'.repeat(40);
  const coreArchiveSha256 = 'd'.repeat(64);
  const {
    sha256,
    verifyCore,
    writeEvidence,
  } = require('../../../resources/windows/support/windows-candidate-evidence.cjs');

  function withCandidate(check: (root: string, coreSha256: string) => void, arch = 'x64') {
    const root = mkdtempSync(resolve(tmpdir(), 'workmate-windows-evidence-'));
    try {
      mkdirSync(resolve(root, 'managed-resources'));
      const executable = Buffer.alloc(80);
      executable.writeUInt16LE(0x5a4d, 0);
      executable.writeUInt32LE(64, 60);
      executable.writeUInt32LE(0x4550, 64);
      executable.writeUInt16LE(arch === 'arm64' ? 0xaa64 : 0x8664, 68);
      writeFileSync(resolve(root, 'aioncore.exe'), executable);
      writeFileSync(
        resolve(root, 'manifest.json'),
        JSON.stringify({
          platform: 'win32',
          arch,
          sourceType: 'actions-artifact',
          source: {
            runId: '123',
            repository: 'suoak/aioncore',
            commit: expectedCoreCommit,
            runAttempt: '2',
            archiveSha256: coreArchiveSha256,
            artifactName: `aioncore-manual-windows-${arch}`,
          },
        })
      );
      writeFileSync(
        resolve(root, 'managed-resources', 'manifest.json'),
        JSON.stringify({
          schemaVersion: 2,
          runtimeKey: `win32-${arch}`,
        })
      );
      check(root, sha256(resolve(root, 'aioncore.exe')));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  it('keeps packaged Core bytes without disabling installer or desktop signing', async () => {
    const { createRequire } = require('node:module');
    const builderRequire = createRequire(require.resolve('electron-builder/package.json'));
    builderRequire('app-builder-lib');
    const { getConfig } = builderRequire('app-builder-lib/out/util/config/config.js');
    const { WinPackager } = builderRequire('app-builder-lib/out/winPackager.js');
    const config = await getConfig(process.cwd(), 'packages/desktop/electron-builder.windows-candidate.yml');
    expect(config.productName).toBe('CSBU WorkMate');
    expect(config.win.target).toEqual(['nsis']);
    const shouldSign = (name: string) =>
      WinPackager.prototype.shouldSignFile.call({ platformSpecificBuildOptions: config.win }, name, true);
    expect(shouldSign('resources/bundled-aioncore/win32-x64/aioncore.exe')).toBe(false);
    expect(shouldSign('CSBU WorkMate.exe')).toBe(true);
    expect(shouldSign('CSBU-WorkMate-2.0.0-win-x64.exe')).toBe(true);
  });

  it.each(['x64', 'arm64'])('binds the actual %s bytes, provenance and installer', (arch) => {
    withCandidate((directory, expectedCoreSha256) => {
      const core = verifyCore({ directory, arch, runId: '123', expectedCoreCommit, expectedCoreSha256 });
      const outputDir = resolve(directory, 'out');
      const uiCommit = 'a'.repeat(40);
      mkdirSync(outputDir);
      const installer = resolve(outputDir, 'WorkMate candidate.exe');
      writeFileSync(installer, 'candidate installer');
      const expected = {
        schemaVersion: 1,
        uiCommit,
        arch,
        coreRepository: 'suoak/aioncore',
        coreRunId: '123',
        coreCommit: expectedCoreCommit,
        coreRunAttempt: '2',
        coreArchiveSha256,
        coreArtifact: `aioncore-manual-windows-${arch}`,
        coreSha256: expectedCoreSha256,
        installer: 'WorkMate candidate.exe',
        installerSha256: sha256(installer),
      };
      expect(writeEvidence({ outputDir, uiCommit, arch, core })).toEqual(expected);
      expect(JSON.parse(readFileSync(resolve(outputDir, 'windows-candidate-build.json'), 'utf8'))).toEqual(expected);
      writeFileSync(resolve(outputDir, 'stale.exe'), 'not this installer');
      expect(() => writeEvidence({ outputDir, uiCommit, arch, core })).toThrow(/exactly one/);
    }, arch);
  });

  it('rejects the wrong run, target, digest or a local-bundle fallback', () => {
    withCandidate((directory, expectedCoreSha256) => {
      const options = { directory, arch: 'x64', runId: '123', expectedCoreCommit, expectedCoreSha256 };
      expect(() => verifyCore({ ...options, runId: '124' })).toThrow(/Actions source/);
      expect(() => verifyCore({ ...options, expectedCoreCommit: 'e'.repeat(40) })).toThrow(/Actions source/);
      expect(() => verifyCore({ ...options, arch: 'arm64' })).toThrow(/Actions source/);
      expect(() => verifyCore({ ...options, expectedCoreSha256: 'f'.repeat(64) })).toThrow(/SHA-256 mismatch/);
      const manifest = resolve(directory, 'manifest.json');
      const current = JSON.parse(readFileSync(manifest, 'utf8'));
      writeFileSync(manifest, JSON.stringify({ ...current, sourceType: 'local-bundle' }));
      expect(() => verifyCore(options)).toThrow(/Actions source/);
    });
  });

  it('binds the repository even when run ID and binary digest match', () => {
    withCandidate((directory, expectedCoreSha256) => {
      const options = { directory, arch: 'x64', runId: '123', expectedCoreCommit, expectedCoreSha256 };
      expect(() => verifyCore({ ...options, repository: 'private/workmate-core' })).toThrow(/Actions source/);
      const manifest = resolve(directory, 'manifest.json');
      const current = JSON.parse(readFileSync(manifest, 'utf8'));
      current.source.repository = 'private/workmate-core';
      writeFileSync(manifest, JSON.stringify(current));
      expect(verifyCore({ ...options, repository: 'Private/WorkMate-Core' }).coreRepository).toBe(
        'private/workmate-core'
      );
    });
  });

  it('rejects managed resources from the wrong architecture even when the Core matches', () => {
    withCandidate((directory, expectedCoreSha256) => {
      writeFileSync(
        resolve(directory, 'managed-resources', 'manifest.json'),
        '{"schemaVersion":2,"runtimeKey":"win32-arm64"}'
      );
      expect(() =>
        verifyCore({ directory, arch: 'x64', runId: '123', expectedCoreCommit, expectedCoreSha256 })
      ).toThrow(/managed-resources/);
    });
  });

  it('rejects an ARM64 Core substituted into an x64 bundle even with a matching digest', () => {
    withCandidate((directory) => {
      const file = resolve(directory, 'aioncore.exe');
      const wrongMachine = readFileSync(file);
      wrongMachine.writeUInt16LE(0xaa64, 68);
      writeFileSync(file, wrongMachine);
      expect(() =>
        verifyCore({ directory, arch: 'x64', runId: '123', expectedCoreCommit, expectedCoreSha256: sha256(file) })
      ).toThrow(/PE machine/);
    });
  });

  it('fails on missing EXE, invalid commit and empty files', () => {
    withCandidate((directory, expectedCoreSha256) => {
      const core = verifyCore({ directory, arch: 'x64', runId: '123', expectedCoreCommit, expectedCoreSha256 });
      const outputDir = resolve(directory, 'out');
      mkdirSync(outputDir);
      expect(() => writeEvidence({ outputDir, uiCommit: 'branch', arch: 'x64', core })).toThrow(/full checked-out/);
      expect(() => writeEvidence({ outputDir, uiCommit: 'b'.repeat(40), arch: 'x64', core })).toThrow(/exactly one/);
      writeFileSync(resolve(outputDir, 'broken.exe'), '');
      expect(() => writeEvidence({ outputDir, uiCommit: 'b'.repeat(40), arch: 'x64', core })).toThrow(/empty/);
    });
  });
});
