import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const {
  AioncoreIntegrityError,
  extractArchive,
  getAssetName,
  parseAioncoreChecksum,
  prepareAioncore,
  resolveActionsSource,
  selectActionsArtifact,
  verifyAioncoreChecksum,
  verifyDownloadedAioncoreRelease,
} = require('../../../packages/shared-scripts/src/prepare-aioncore.js');

const temporaryDirectories: string[] = [];

function createRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'prepare-aioncore-test-'));
  temporaryDirectories.push(root);
  return root;
}

afterEach(() => {
  temporaryDirectories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

describe('AionCore release asset mapping', () => {
  it.each([
    ['win32', 'x64', 'aioncore-v0.2.14-x86_64-pc-windows-msvc.zip'],
    ['win32', 'arm64', 'aioncore-v0.2.14-aarch64-pc-windows-msvc.zip'],
    ['darwin', 'x64', 'aioncore-v0.2.14-x86_64-apple-darwin.tar.gz'],
    ['darwin', 'arm64', 'aioncore-v0.2.14-aarch64-apple-darwin.tar.gz'],
    ['linux', 'x64', 'aioncore-v0.2.14-x86_64-unknown-linux-gnu.tar.gz'],
    ['linux', 'arm64', 'aioncore-v0.2.14-aarch64-unknown-linux-gnu.tar.gz'],
  ])('maps %s-%s to its release asset', (platform, arch, expected) => {
    expect(getAssetName(platform, arch, 'v0.2.14')).toBe(expected);
  });

  it('rejects unsupported targets', () => {
    expect(getAssetName('freebsd', 'x64', 'v0.2.14')).toBeNull();
  });
});

describe('AionCore checksum verification', () => {
  it('parses GNU text and binary checksum rows by exact asset name', () => {
    const hash = 'a'.repeat(64);
    expect(parseAioncoreChecksum(`${hash}  *aioncore.zip\n`, 'aioncore.zip')).toBe(hash);
  });

  it('rejects missing and mismatched checksums', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    writeFileSync(archive, 'archive');
    expect(() => parseAioncoreChecksum(`${'a'.repeat(64)}  other.zip\n`, 'aioncore.zip')).toThrow('Checksum entry');
    expect(() => verifyAioncoreChecksum(archive, '0'.repeat(64))).toThrow('checksum mismatch');
  });

  it('fails closed for a missing checksum file', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    writeFileSync(archive, 'archive');

    expect(() =>
      verifyDownloadedAioncoreRelease(path.join(root, 'missing-checksums.txt'), archive, 'aioncore.zip')
    ).toThrow(AioncoreIntegrityError);
  });

  it('fails closed for a missing artifact row and invalid checksum format', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    const checksums = path.join(root, 'aioncore-checksums.txt');
    writeFileSync(archive, 'archive');

    writeFileSync(checksums, `${'a'.repeat(64)}  other.zip\n`);
    expect(() => verifyDownloadedAioncoreRelease(checksums, archive, 'aioncore.zip')).toThrow(AioncoreIntegrityError);

    writeFileSync(checksums, `not-a-sha256  aioncore.zip\n`);
    expect(() => verifyDownloadedAioncoreRelease(checksums, archive, 'aioncore.zip')).toThrow(AioncoreIntegrityError);
  });

  it('does not fall back to an unverified local binary after an integrity failure', () => {
    const root = createRoot();
    const localBinary = path.join(root, 'aioncore.exe');
    writeFileSync(localBinary, 'unverified local fallback');
    const previousLocalBinary = process.env.CSBU_WORKMATE_BACKEND_LOCAL_BINARY;
    process.env.CSBU_WORKMATE_BACKEND_LOCAL_BINARY = localBinary;

    try {
      expect(() =>
        prepareAioncore({
          projectRoot: root,
          platform: 'win32',
          arch: 'x64',
          version: 'v0.2.14',
          downloadRelease: () => {
            throw new AioncoreIntegrityError('checksum file missing');
          },
        })
      ).toThrow('checksum file missing');
    } finally {
      if (previousLocalBinary === undefined) delete process.env.CSBU_WORKMATE_BACKEND_LOCAL_BINARY;
      else process.env.CSBU_WORKMATE_BACKEND_LOCAL_BINARY = previousLocalBinary;
    }
  });

  it('accepts the exact archive digest', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    writeFileSync(archive, 'archive');
    const expected = createHash('sha256').update('archive').digest('hex');
    expect(verifyAioncoreChecksum(archive, expected)).toBe(expected);
  });
});

type ExtractExecCall = { command: string; args: string[] };

function usedBrokenPowershellExpandArchive(calls: ExtractExecCall[]): boolean {
  return calls.some(
    (call) =>
      call.command === 'powershell' && call.args.some((arg) => arg.includes('Expand-Archive') && arg.includes('-Force'))
  );
}

describe('AionCore archive extraction', () => {
  it('extracts win32 zip archives with tar -xf', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    const outputDir = path.join(root, 'out');
    writeFileSync(archive, 'archive');
    const calls: ExtractExecCall[] = [];

    extractArchive(archive, outputDir, 'win32', {
      execFileSync: (command: string, args: string[]) => {
        calls.push({ command, args });
      },
    });

    expect(calls).toEqual([{ command: 'tar', args: ['-xf', archive, '-C', outputDir] }]);
    expect(usedBrokenPowershellExpandArchive(calls)).toBe(false);
  });

  it('falls back to pwsh when tar cannot extract a win32 zip, without powershell Expand-Archive -Force', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    const outputDir = path.join(root, 'out');
    writeFileSync(archive, 'archive');
    const calls: ExtractExecCall[] = [];

    extractArchive(archive, outputDir, 'win32', {
      execFileSync: (command: string, args: string[]) => {
        calls.push({ command, args });
        if (command === 'tar') throw new Error('tar unavailable');
      },
    });

    expect(calls[0]).toEqual({ command: 'tar', args: ['-xf', archive, '-C', outputDir] });
    expect(calls[1]?.command).toBe('pwsh');
    expect(calls.some((call) => call.command === 'powershell')).toBe(false);
    expect(usedBrokenPowershellExpandArchive(calls)).toBe(false);
  });

  it('falls back to .NET ZipFile when tar and pwsh fail, without powershell Expand-Archive -Force', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    const outputDir = path.join(root, 'out');
    writeFileSync(archive, 'archive');
    const calls: ExtractExecCall[] = [];

    extractArchive(archive, outputDir, 'win32', {
      execFileSync: (command: string, args: string[]) => {
        calls.push({ command, args });
        if (command === 'tar' || command === 'pwsh') throw new Error(`${command} unavailable`);
      },
    });

    expect(calls.map((call) => call.command)).toEqual(['tar', 'pwsh', 'powershell']);
    expect(calls[2]?.args.some((arg) => arg.includes('ZipFile') && arg.includes('ExtractToDirectory'))).toBe(true);
    expect(usedBrokenPowershellExpandArchive(calls)).toBe(false);
  });

  it('extracts non-win32 zip archives with unzip', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.zip');
    const outputDir = path.join(root, 'out');
    writeFileSync(archive, 'archive');
    const calls: ExtractExecCall[] = [];

    extractArchive(archive, outputDir, 'darwin', {
      execFileSync: (command: string, args: string[]) => {
        calls.push({ command, args });
      },
    });

    expect(calls).toEqual([{ command: 'unzip', args: ['-o', archive, '-d', outputDir] }]);
  });

  it('extracts tar.gz archives with tar -xzf', () => {
    const root = createRoot();
    const archive = path.join(root, 'aioncore.tar.gz');
    const outputDir = path.join(root, 'out');
    writeFileSync(archive, 'archive');
    const calls: ExtractExecCall[] = [];

    extractArchive(archive, outputDir, 'linux', {
      execFileSync: (command: string, args: string[]) => {
        calls.push({ command, args });
      },
    });

    expect(calls).toEqual([{ command: 'tar', args: ['-xzf', archive, '-C', outputDir] }]);
  });
});

describe('Windows candidate Actions source', () => {
  const candidate = {
    CSBU_WORKMATE_BACKEND_RUN_ID: '123',
    CSBU_WORKMATE_EXPECTED_CORE_SHA256: 'a'.repeat(64),
    CSBU_WORKMATE_EXPECTED_CORE_COMMIT: 'c'.repeat(40),
    CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY: 'Private/Core',
    AIONCORE_ARTIFACT_READ_TOKEN: 'fixture_read_token',
  };
  const resolveCandidate = (env = candidate, platform = 'win32') =>
    resolveActionsSource({ platform, arch: 'x64', env });

  it('keeps the existing default and requires explicit scoped credentials for alternate repositories', () => {
    expect(
      resolveCandidate({ ...candidate, CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY: '', AIONCORE_ARTIFACT_READ_TOKEN: '' })
    ).toMatchObject({ repository: 'suoak/aioncore', candidate: true });
    expect(resolveCandidate()).toMatchObject({ repository: 'private/core', candidate: true });
    expect(() => resolveCandidate({ ...candidate, AIONCORE_ARTIFACT_READ_TOKEN: '' })).toThrow(/Actions-read/);
    expect(() => resolveCandidate({ ...candidate, CSBU_WORKMATE_EXPECTED_CORE_SHA256: '' })).toThrow(
      /only for verified/
    );
    expect(() => resolveCandidate({ ...candidate, CSBU_WORKMATE_BACKEND_RUN_ID: '' })).toThrow(/positive number/);
    expect(() => resolveCandidate(candidate, 'linux')).toThrow(/Windows architecture/);
    expect(resolveActionsSource({ platform: 'linux', arch: 'arm64', env: {} })).toBeNull();
  });

  it.each([
    'https://host/Core',
    'Private/..',
    'Private/Core?x=1',
    'Private/%2e%2e',
    'Private/Core/other',
    'Private/Core\n',
  ])('rejects a non-slug repository %j', (slug) =>
    expect(() => resolveCandidate({ ...candidate, CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY: slug })).toThrow(
      /slug|repository name/
    )
  );

  it('uses one repository for both calls and ignores an untrusted archive URL', () => {
    const calls: string[] = [];
    const result = selectActionsArtifact({
      source: resolveCandidate(),
      platform: 'win32',
      arch: 'x64',
      list: (endpoint: string) => {
        calls.push(endpoint);
        return {
          total_count: 1,
          artifacts: [
            {
              id: 83,
              name: 'aioncore-manual-windows-x64',
              expired: false,
              workflow_run: { id: 123 },
              archive_download_url: 'https://not-github.invalid/test',
            },
          ],
        };
      },
    });
    expect(calls).toEqual(['repos/private/core/actions/runs/123/artifacts?per_page=100']);
    expect(result.apiPath).toBe('repos/private/core/actions/artifacts/83/zip');
  });

  it('rejects an expired, ambiguous or mismatched artifact rather than picking another', () => {
    const entry = { id: 83, name: 'aioncore-manual-windows-x64', expired: false, workflow_run: { id: 123 } };
    const select = (artifacts: unknown[]) =>
      selectActionsArtifact({
        source: resolveCandidate(),
        platform: 'win32',
        arch: 'x64',
        list: () => ({ artifacts }),
      });
    expect(() => select([{ ...entry, expired: true }])).toThrow(/does not contain artifact/);
    expect(() => select([entry, { ...entry, id: 84 }])).toThrow(/multiple/);
    expect(() => select([{ ...entry, workflow_run: { id: 999 } }])).toThrow(/does not match/);
    expect(() => select([{ ...entry, id: '83/zip' }])).toThrow(/does not match/);
  });

  it.each([
    'success',
    'wrong-digest',
    'wrong-machine',
    'denied',
    'local-fallback',
    'missing-receipt',
    'wrong-commit',
    'wrong-archive-digest',
    'wrong-receipt-run',
  ] as const)('gates the real preparation entry point: %s', (variant) => {
    const root = createRoot();
    const runner = `
        const assert = require('node:assert/strict');
        const fs = require('node:fs');
        const path = require('node:path');
        const crypto = require('node:crypto');
        const cp = require('node:child_process');
        const [root, variant, resolver] = process.argv.slice(1);
        const binary = Buffer.alloc(80);
        binary.writeUInt16LE(0x5a4d, 0);
        binary.writeUInt32LE(64, 60);
        binary.writeUInt32LE(0x4550, 64);
        binary.writeUInt16LE(variant === 'wrong-machine' ? 0xaa64 : 0x8664, 68);
        const sha256 = crypto.createHash('sha256').update(binary).digest('hex');
        const archiveBody = 'inner archive';
        const archiveSha = crypto.createHash('sha256').update(archiveBody).digest('hex');
        const expectedCoreCommit = 'c'.repeat(40);
        const token = 'fixture-read-only-token';
        const calls = [];
        let coreInvocations = 0;
        process.env.CSBU_WORKMATE_BACKEND_RUN_ID = '123';
        process.env.CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY = 'Private/WorkMate-Core';
        process.env.CSBU_WORKMATE_EXPECTED_CORE_COMMIT = expectedCoreCommit;
        process.env.CSBU_WORKMATE_EXPECTED_CORE_SHA256 = variant === 'wrong-digest' ? 'f'.repeat(64) : sha256;
        process.env.AIONCORE_ARTIFACT_READ_TOKEN = token;
        process.env.GH_TOKEN = 'fixture-not-preferred';
        process.env.GITHUB_TOKEN = 'fixture-not-preferred';
        if (variant === 'local-fallback') process.env.CSBU_WORKMATE_BACKEND_LOCAL_BUNDLE_DIR = root;
        else delete process.env.CSBU_WORKMATE_BACKEND_LOCAL_BUNDLE_DIR;
        cp.execFileSync = (command, args, opts) => {
          if (command === 'curl') {
            assert.equal(args[0], '--disable');
            assert(!args.includes('--location-trusted'));
            assert(!args.join(' ').includes(token));
            assert(opts.input.includes('Authorization: Bearer ' + token));
            assert(!opts.input.includes('fixture-not-preferred'));
            assert(!('AIONCORE_ARTIFACT_READ_TOKEN' in opts.env));
            assert(!('GH_TOKEN' in opts.env));
            assert(!('GITHUB_TOKEN' in opts.env));
            const url = args.at(-1);
            calls.push(url);
            if (variant === 'denied') throw new Error('internal fake failure ' + token);
            if (args.includes('--output')) {
              fs.writeFileSync(args[args.indexOf('--output') + 1], 'outer archive');
              return '';
            }
            return JSON.stringify({ total_count: 1, artifacts: [{
              id: 83, name: 'aioncore-manual-windows-x64', expired: false, workflow_run: { id: 123 },
              archive_download_url: 'https://not-github.invalid/fake',
            }] });
          }
          if (command === 'tar') {
            const dest = args[3];
            if (path.basename(dest) === 'artifact') {
              const target = 'x86_64-pc-windows-msvc';
              const name = 'aioncore-ccccccc-' + target + '.zip';
              fs.writeFileSync(path.join(dest, name), archiveBody);
              if (variant !== 'missing-receipt') fs.writeFileSync(path.join(dest, 'aioncore-build.json'), JSON.stringify({
                schemaVersion: 1, repository: 'private/workmate-core',
                runId: variant === 'wrong-receipt-run' ? '456' : '123', runAttempt: '2',
                commit: variant === 'wrong-commit' ? 'd'.repeat(40) : expectedCoreCommit, target,
                archive: { name, sha256: variant === 'wrong-archive-digest' ? 'e'.repeat(64) : archiveSha },
                binary: { name: 'aioncore.exe', sha256: process.env.CSBU_WORKMATE_EXPECTED_CORE_SHA256 },
              }));
            } else fs.writeFileSync(path.join(dest, 'aioncore.exe'), binary);
            return '';
          }
          assert(command.endsWith('aioncore.exe'), command);
          assert(!('AIONCORE_ARTIFACT_READ_TOKEN' in opts.env));
          assert(!('GH_TOKEN' in opts.env));
          assert(!('GITHUB_TOKEN' in opts.env));
          coreInvocations++;
          // Simulate only the verified PE's managed-resource subprocess on Linux.
          const managed = args[args.indexOf('--bundle-out') + 1];
          fs.mkdirSync(path.join(managed, 'node'));
          fs.writeFileSync(path.join(managed, 'node', 'node.exe'), 'fake node');
          fs.writeFileSync(path.join(managed, 'manifest.json'), JSON.stringify({
            schemaVersion: 2, runtimeKey: 'win32-x64',
            node: { version: 'test', root: 'node', executable: 'node.exe' }, clis: [],
          }));
          return '';
        };
        const { prepareAioncore } = require(resolver);
        const expected = {
          'wrong-digest': /checksum mismatch/,
          'wrong-machine': /PE machine/,
          denied: /Could not read the selected GitHub Actions artifact/,
          'local-fallback': /Local bundle override/,
          'missing-receipt': /Missing or invalid AionCore build receipt/,
          'wrong-commit': /receipt does not match/,
          'wrong-receipt-run': /receipt does not match/,
          'wrong-archive-digest': /checksum mismatch/,
        }[variant];
        const prepare = () => prepareAioncore({ projectRoot: root, platform: 'win32', arch: 'x64' });
        if (variant === 'success') {
          const prepared = prepare();
          const manifest = JSON.parse(fs.readFileSync(path.join(prepared.dir, 'manifest.json'), 'utf8'));
          assert.equal(manifest.source.repository, 'private/workmate-core');
          assert.equal(manifest.source.runId, '123');
          assert.deepEqual(fs.readFileSync(path.join(prepared.dir, 'aioncore.exe')), binary);
          assert(!JSON.stringify(manifest).includes(token));
          const { verifyCore } = require(path.resolve('resources/windows/support/windows-candidate-evidence.cjs'));
          assert.deepEqual(verifyCore({
            directory: prepared.dir, arch: 'x64', runId: '123',
            expectedCoreSha256: sha256, expectedCoreCommit, repository: 'Private/WorkMate-Core',
          }), {
            coreRepository: 'private/workmate-core', coreArtifact: 'aioncore-manual-windows-x64',
            coreRunId: '123', coreCommit: expectedCoreCommit, coreRunAttempt: '2', coreArchiveSha256: archiveSha, coreSha256: sha256,
          });
        } else {
          assert.throws(prepare, (err) => {
            assert.match(err.message, expected);
            assert(!err.message.includes(token));
            return true;
          });
        }
        assert.equal(coreInvocations, variant === 'success' ? 1 : 0);
        assert(!fs.readdirSync(root).some((entry) => entry.startsWith('aioncore-actions-')));
        const base = 'https://api.github.com/repos/private/workmate-core/actions';
        assert.deepEqual(calls, variant === 'local-fallback' ? [] : [
          base + '/runs/123/artifacts?per_page=100',
          ...(variant === 'denied' ? [] : [base + '/artifacts/83/zip']),
        ]);
      `;
    expect(() =>
      execFileSync(
        process.execPath,
        ['-e', runner, root, variant, path.resolve('packages/shared-scripts/src/prepare-aioncore.js')],
        { env: { ...process.env, TMPDIR: root, TEMP: root, TMP: root }, stdio: 'pipe' }
      )
    ).not.toThrow();
  });
});
