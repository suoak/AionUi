/**
 * Prepare aioncore binary for packaging.
 *
 * Resolution order:
 *  1. GitHub Actions artifact download when CSBU_WORKMATE_BACKEND_RUN_ID is set
 *  2. GitHub release download (requires version or defaults to "latest")
 *  3. Complete local bundle from CSBU_WORKMATE_BACKEND_LOCAL_BUNDLE_DIR
 *  4. Local binary fallback from CSBU_WORKMATE_BACKEND_LOCAL_BINARY
 *
 * Output: {projectRoot}/resources/bundled-aioncore/{platform}-{arch}/
 *   - aioncore[.exe]
 *   - manifest.json
 *   - managed-resources/...
 *
 * @module prepare-aioncore
 */

const { execSync, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { extractArchive } = require('./extract-archive');
const { verifyBundledAioncoreResources } = require('./verify-bundled-aioncore-resources');

const GITHUB_OWNER = 'suoak';
const GITHUB_REPO = 'AionCore';
const DEFAULT_ACTIONS_REPOSITORY = `${GITHUB_OWNER}/${GITHUB_REPO}`;

function normalizeActionsRepository(value = DEFAULT_ACTIONS_REPOSITORY) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(value)) {
    throw new Error('AionCore Actions repository must be a GitHub owner/repository slug');
  }
  const [, repo] = value.split('/');
  if (repo === '.' || repo === '..') throw new Error('Invalid AionCore Actions repository name');
  return value.toLowerCase();
}

function resolveActionsSource({ platform, arch, env }) {
  const runId = (env.CSBU_WORKMATE_BACKEND_RUN_ID || '').trim();
  const expectedDigest = (env.CSBU_WORKMATE_EXPECTED_CORE_SHA256 || '').trim().toLowerCase();
  const expectedCommit = env.CSBU_WORKMATE_EXPECTED_CORE_COMMIT || '';
  const explicitRepo = env.CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY || '';
  const candidate = Boolean(expectedDigest);
  if (expectedCommit && !candidate) throw new Error('AionCore commit pin is only for verified Windows candidates');
  if (candidate && !/^[a-f0-9]{40}$/.test(expectedCommit)) {
    throw new Error('Windows candidate requires the full expected AionCore commit');
  }
  if (explicitRepo && !candidate)
    throw new Error('AionCore repository override is only for verified Windows candidates');
  if (
    candidate &&
    (platform !== 'win32' || !['x64', 'arm64'].includes(arch) || !/^[a-f0-9]{64}$/.test(expectedDigest))
  ) {
    throw new Error('AionCore candidate requires one Windows architecture and a valid expected SHA-256');
  }
  if (candidate || runId) {
    if (!/^[1-9][0-9]*$/.test(runId)) throw new Error('AionCore Actions run ID must be a positive number');
    const repository = normalizeActionsRepository(explicitRepo || undefined);
    if (repository !== normalizeActionsRepository() && !env.AIONCORE_ARTIFACT_READ_TOKEN?.trim()) {
      throw new Error('A different AionCore repository requires an explicit Actions-read credential in CI');
    }
    return { runId, repository, expectedDigest, expectedCommit, candidate };
  }
  return null;
}

class AioncoreIntegrityError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'AioncoreIntegrityError';
  }
}

const ACTIONS_ARTIFACT_TARGETS = {
  'darwin-arm64': {
    artifactName: 'aioncore-manual-macos-arm64',
    manualPlatform: 'macos-arm64',
  },
  'darwin-x64': {
    artifactName: 'aioncore-manual-macos-x64',
    manualPlatform: 'macos-x64',
  },
  'linux-arm64': {
    artifactName: 'aioncore-manual-linux-arm64',
    manualPlatform: 'linux-arm64',
  },
  'linux-x64': {
    artifactName: 'aioncore-manual-linux-x64',
    manualPlatform: 'linux-x64',
  },
  'win32-arm64': {
    artifactName: 'aioncore-manual-windows-arm64',
    manualPlatform: 'windows-arm64',
  },
  'win32-x64': {
    artifactName: 'aioncore-manual-windows-x64',
    manualPlatform: 'windows-x64',
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ensureDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function removeDirectorySafe(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
}

function copyFileSafe(sourcePath, targetPath) {
  ensureDirectory(path.dirname(targetPath));
  fs.copyFileSync(sourcePath, targetPath);
}

function copyDirectorySafe(sourcePath, targetPath) {
  ensureDirectory(path.dirname(targetPath));
  fs.cpSync(sourcePath, targetPath, { recursive: true, force: true });
}

function ensureExecutableMode(filePath) {
  if (process.platform === 'win32') return;
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {}
}

function writeJson(filePath, payload) {
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
}

function getBinaryName(platform) {
  return platform === 'win32' ? 'aioncore.exe' : 'aioncore';
}

function getActionsTarget(platform, arch) {
  return ACTIONS_ARTIFACT_TARGETS[`${platform}-${arch}`] || null;
}

function getActionsArtifactName(platform, arch) {
  return getActionsTarget(platform, arch)?.artifactName || null;
}

function getActionsManualPlatform(platform, arch) {
  return getActionsTarget(platform, arch)?.manualPlatform || `${platform}-${arch}`;
}

function getActionsArtifactMissingMessage({ runId, platform, arch, expectedArtifactName, availableArtifactNames }) {
  const available =
    Array.isArray(availableArtifactNames) && availableArtifactNames.length > 0
      ? availableArtifactNames.join(', ')
      : '(none)';
  return [
    `AionCore run ${runId} does not contain artifact [ ${expectedArtifactName} ] required for [ ${platform}-${arch} ].`,
    `Available artifacts: ${available}.`,
    `Re-run AionCore Manual Build with platform [ ${getActionsManualPlatform(platform, arch)} ] or all.`,
  ].join(' ');
}

function prepareManagedResources(binaryPath, targetDir, candidate = false) {
  const bundleOut = path.join(targetDir, 'managed-resources');
  const dataDir = path.join(targetDir, '.prepare-data');

  removeDirectorySafe(bundleOut);
  removeDirectorySafe(dataDir);
  ensureDirectory(bundleOut);
  ensureDirectory(dataDir);

  console.log(`  Preparing managed resources under ${path.relative(process.cwd(), bundleOut)}`);
  const env = { ...process.env, AIONUI_BUNDLED_MANAGED_RESOURCES: '' };
  delete env.AIONCORE_ARTIFACT_READ_TOKEN;
  if (candidate) {
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
  }
  execFileSync(binaryPath, ['--data-dir', dataDir, 'prepare-managed-resources', '--bundle-out', bundleOut], {
    stdio: 'inherit',
    env,
  });

  removeDirectorySafe(dataDir);
  return bundleOut;
}

function verifyPreparedAioncoreBundle(projectRoot, platform, arch) {
  const result = verifyBundledAioncoreResources({
    resourcesDir: path.join(projectRoot, 'resources'),
    electronPlatformName: platform,
    targetArch: arch,
  });
  if (result.missing.length > 0 || result.failures.length > 0) {
    const summary = result.missing.length > 0 ? result.missing.join(', ') : JSON.stringify(result.failures);
    throw new Error(`Prepared aioncore bundle is missing required bundled resource(s): ${summary}`);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Source resolvers
// ---------------------------------------------------------------------------

/**
 * Resolve the actual version tag when "latest" is requested.
 * Uses GitHub API via `gh` CLI (needs GH_TOKEN in CI) or falls back to
 * `curl` with an optional Authorization header (GITHUB_TOKEN / GH_TOKEN).
 */
function resolveLatestTag() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';

  // 1. Try gh CLI (honours GH_TOKEN automatically)
  try {
    const out = execSync(`gh api repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest --jq .tag_name`, {
      encoding: 'utf-8',
      timeout: 15000,
    }).trim();
    if (out) return out;
  } catch {
    // gh CLI not available or no token — fall back to curl
  }

  // 2. Curl with optional token to avoid rate-limit 403
  try {
    const authArgs = token ? ['-H', `Authorization: token ${token}`] : [];
    const args = ['-fsSL', ...authArgs, `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`];
    const out = execFileSync('curl', args, { encoding: 'utf-8', timeout: 15000 });
    const tag = JSON.parse(out).tag_name;
    if (tag) return tag;
  } catch {
    // network issue or rate-limited
  }

  return null;
}

/**
 * Build the release asset filename for the given platform/arch/tag.
 *
 * Expected asset naming convention:
 *   aioncore-v0.1.0-aarch64-apple-darwin.tar.gz
 */
function getAssetName(platform, arch, tag) {
  const archMap = { x64: 'x86_64', arm64: 'aarch64' };
  const platformMap = {
    darwin: 'apple-darwin',
    linux: 'unknown-linux-gnu',
    win32: 'pc-windows-msvc',
  };
  const normalizedArch = archMap[arch];
  const normalizedPlatform = platformMap[platform];
  if (!normalizedArch || !normalizedPlatform) return null;
  const ext = platform === 'win32' ? '.zip' : '.tar.gz';
  return `aioncore-${tag}-${normalizedArch}-${normalizedPlatform}${ext}`;
}

function getDownloadUrl(assetName, tag) {
  return `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${tag}/${assetName}`;
}

function parseAioncoreChecksum(checksums, assetName) {
  for (const line of checksums.split(/\r?\n/)) {
    const match = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (match?.[2] === assetName) return match[1].toLowerCase();
  }
  throw new Error(`Checksum entry not found for ${assetName}`);
}

function windowsMachine(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const dos = Buffer.alloc(64);
    if (fs.readSync(fd, dos, 0, dos.length, 0) !== dos.length || dos.readUInt16LE(0) !== 0x5a4d) {
      throw new Error('Expected a Windows PE executable (missing DOS header)');
    }
    const offset = dos.readUInt32LE(60);
    const pe = Buffer.alloc(6);
    if (
      offset < dos.length ||
      fs.readSync(fd, pe, 0, pe.length, offset) !== pe.length ||
      pe.readUInt32LE(0) !== 0x4550
    ) {
      throw new Error('Expected a Windows PE executable (missing PE header)');
    }
    return pe.readUInt16LE(4);
  } finally {
    fs.closeSync(fd);
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const descriptor = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(64 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(descriptor, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

function verifyAioncoreChecksum(filePath, expectedChecksum) {
  const actualChecksum = sha256File(filePath);
  if (actualChecksum !== expectedChecksum.toLowerCase()) {
    throw new Error(
      `AionCore checksum mismatch for ${path.basename(filePath)}: expected ${expectedChecksum}, got ${actualChecksum}`
    );
  }
  return actualChecksum;
}

function verifyDownloadedAioncoreRelease(checksumsPath, archivePath, assetName) {
  try {
    const checksums = fs.readFileSync(checksumsPath, 'utf8');
    const expectedChecksum = parseAioncoreChecksum(checksums, assetName);
    return verifyAioncoreChecksum(archivePath, expectedChecksum);
  } catch (error) {
    throw new AioncoreIntegrityError(`AionCore release integrity verification failed for ${assetName}`, {
      cause: error,
    });
  }
}

function downloadFile(url, outputPath) {
  console.log(`  Downloading aioncore from ${url}`);
  if (process.platform === 'win32') {
    const ps = `$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -Uri '${url}' -OutFile '${outputPath.replace(/'/g, "''")}'`;
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      timeout: 120000,
    });
    return;
  }
  try {
    execFileSync('curl', ['-L', '--fail', '--silent', '--show-error', '-o', outputPath, url], { timeout: 120000 });
  } catch {
    execFileSync('wget', ['-q', '-O', outputPath, url], { timeout: 120000 });
  }
}

function findBinaryInDir(dir, binaryName) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === binaryName) return fullPath;
    if (entry.isDirectory()) {
      const found = findBinaryInDir(fullPath, binaryName);
      if (found) return found;
    }
  }
  return null;
}

function findAioncoreArchiveInDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (
      entry.isFile() &&
      entry.name.startsWith('aioncore-') &&
      (entry.name.endsWith('.zip') || entry.name.endsWith('.tar.gz'))
    ) {
      return fullPath;
    }
    if (entry.isDirectory()) {
      const found = findAioncoreArchiveInDir(fullPath);
      if (found) return found;
    }
  }
  return null;
}

function getGitHubToken() {
  return process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
}

function githubApiGetJson(apiPath) {
  const token = getGitHubToken();

  try {
    return JSON.parse(
      execFileSync('gh', ['api', apiPath], {
        encoding: 'utf-8',
        timeout: 15000,
        env: {
          ...process.env,
          GH_TOKEN: token || process.env.GH_TOKEN,
        },
      })
    );
  } catch {
    // gh CLI not available or failed — fall back to curl.
  }

  const headers = ['-H', 'Accept: application/vnd.github+json'];
  if (token) {
    headers.push('-H', `Authorization: Bearer ${token}`);
  }

  const url = `https://api.github.com/${apiPath}`;
  const out = execFileSync('curl', ['-fsSL', ...headers, url], {
    encoding: 'utf-8',
    timeout: 15000,
  });
  return JSON.parse(out);
}

function downloadFileWithAuth(url, outputPath) {
  const token = getGitHubToken();
  const headers = ['-H', 'Accept: application/vnd.github+json'];
  if (token) {
    headers.push('-H', `Authorization: Bearer ${token}`);
  }

  try {
    execFileSync('curl', ['-L', '--fail', '--silent', '--show-error', ...headers, '-o', outputPath, url], {
      timeout: 120000,
    });
    return;
  } catch {
    // curl may be unavailable in some local environments; try gh before failing.
  }

  execFileSync('gh', ['api', url, '--output', outputPath], {
    timeout: 120000,
    env: {
      ...process.env,
      GH_TOKEN: token || process.env.GH_TOKEN,
    },
  });
}

function candidateApiRequest(apiPath, outputPath, env = process.env) {
  const token = (env.AIONCORE_ARTIFACT_READ_TOKEN || env.GH_TOKEN || env.GITHUB_TOKEN || '').trim();
  if (token && !/^[a-zA-Z0-9_.-]+$/.test(token)) throw new Error('Invalid AionCore artifact credential format');
  // Do not put the token in process arguments. curl does not forward Authorization
  // to another origin on redirects unless --location-trusted is enabled.
  const config =
    'header = "Accept: application/vnd.github+json"\n' + (token ? `header = "Authorization: Bearer ${token}"\n` : '');
  const args = [
    '--disable',
    '--silent',
    '--show-error',
    '--fail',
    '--location',
    '--max-redirs',
    '3',
    '--proto',
    '=https',
    '--proto-redir',
    '=https',
    '--config',
    '-',
  ];
  if (outputPath) args.push('--output', outputPath);
  args.push(`https://api.github.com/${apiPath}`);
  const childEnv = { ...env };
  delete childEnv.AIONCORE_ARTIFACT_READ_TOKEN;
  delete childEnv.GH_TOKEN;
  delete childEnv.GITHUB_TOKEN;
  try {
    return execFileSync('curl', args, {
      input: config,
      env: childEnv,
      encoding: 'utf8',
      timeout: outputPath ? 120000 : 15000,
      windowsHide: true,
    });
  } catch {
    // The existence of a private run and any redirect URL/credentials are not diagnostic output.
    throw new Error(
      'Could not read the selected GitHub Actions artifact. Check the repository, run ID, Actions-read access, and artifact retention.'
    );
  }
}

function selectActionsArtifact({ source, platform, arch, list }) {
  const expectedArtifactName = getActionsArtifactName(platform, arch);
  if (!expectedArtifactName) throw new Error(`Unsupported AionCore Actions artifact target: ${platform}-${arch}`);
  const base = `repos/${source.repository}/actions`;
  const response = list(`${base}/runs/${source.runId}/artifacts?per_page=100`);
  const artifacts = Array.isArray(response?.artifacts) ? response.artifacts : [];
  if (source.candidate && response?.total_count > artifacts.length) {
    throw new Error('AionCore candidate run returned an incomplete artifact list');
  }
  const matches = artifacts.filter((artifact) => artifact?.name === expectedArtifactName && !artifact.expired);
  if (matches.length === 0) {
    throw new Error(
      getActionsArtifactMissingMessage({
        runId: `${source.repository}#${source.runId}`,
        platform,
        arch,
        expectedArtifactName,
        availableArtifactNames: artifacts
          .map((artifact) => artifact?.name)
          .filter(Boolean)
          .toSorted(),
      })
    );
  }
  if (matches.length !== 1)
    throw new Error('AionCore run has multiple active artifacts for the requested architecture');
  const artifact = matches[0];
  if (
    !Number.isSafeInteger(artifact.id) ||
    artifact.id < 1 ||
    (artifact.workflow_run?.id != null && String(artifact.workflow_run.id) !== source.runId)
  ) {
    throw new Error('AionCore artifact identity does not match the requested run');
  }
  // Use the same repository for list and download. Do not trust a response URL as a credential destination.
  return { artifactName: expectedArtifactName, apiPath: `${base}/artifacts/${artifact.id}/zip` };
}

function readWindowsCoreReceipt(directory, arch, source) {
  const receiptPath = path.join(directory, 'aioncore-build.json');
  let receipt;
  try {
    const stat = fs.lstatSync(receiptPath);
    if (!stat.isFile() || stat.size > 4096) throw new Error('Invalid receipt file');
    receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  } catch {
    throw new Error('Missing or invalid AionCore build receipt; rebuild Core with the current Manual Build workflow');
  }
  const target = arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  if (
    receipt?.schemaVersion !== 1 ||
    receipt.repository !== source.repository ||
    receipt.runId !== source.runId ||
    !/^[1-9][0-9]*$/.test(receipt.runAttempt ?? '') ||
    receipt.commit !== source.expectedCommit ||
    receipt.target !== target ||
    receipt.binary?.name !== 'aioncore.exe' ||
    receipt.binary.sha256 !== source.expectedDigest
  ) {
    throw new Error('AionCore build receipt does not match the pinned repository, run, commit, target or EXE SHA-256');
  }
  // Whitelist the archive filename before joining it to a local path.
  const match = /^aioncore-([a-f0-9]{7,40})-(.+)\.zip$/.exec(receipt.archive?.name ?? '');
  if (
    !match ||
    !source.expectedCommit.startsWith(match[1]) ||
    match[2] !== target ||
    !/^[a-f0-9]{64}$/.test(receipt.archive?.sha256 ?? '')
  ) {
    throw new Error('AionCore build receipt has an invalid archive identity');
  }
  const archivePath = path.join(directory, receipt.archive.name);
  if (!fs.lstatSync(archivePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('AionCore build receipt archive must be a regular file');
  }
  verifyAioncoreChecksum(archivePath, receipt.archive.sha256);
  return { archivePath, commit: receipt.commit, runAttempt: receipt.runAttempt, archiveSha256: receipt.archive.sha256 };
}

function downloadAndExtractActionsArtifact(platform, arch, source) {
  const list = source.candidate
    ? (apiPath) => {
        const body = candidateApiRequest(apiPath);
        try {
          return JSON.parse(body);
        } catch {
          throw new Error('Invalid artifact listing returned by GitHub Actions');
        }
      }
    : githubApiGetJson;
  const { artifactName, apiPath } = selectActionsArtifact({ source, platform, arch, list });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aioncore-actions-'));
  const artifactZipPath = path.join(tempDir, `${artifactName}.zip`);
  const artifactExtractDir = path.join(tempDir, 'artifact');
  const binaryExtractDir = path.join(tempDir, 'binary');
  const url = `https://api.github.com/${apiPath}`;
  try {
    console.log(`  Downloading aioncore from ${source.repository} run ${source.runId} artifact ${artifactName}`);
    if (source.candidate) candidateApiRequest(apiPath, artifactZipPath);
    else downloadFileWithAuth(url, artifactZipPath);
    extractArchive(artifactZipPath, artifactExtractDir, platform);

    const receipt = source.candidate ? readWindowsCoreReceipt(artifactExtractDir, arch, source) : null;
    const archivePath = receipt?.archivePath ?? findAioncoreArchiveInDir(artifactExtractDir);
    if (!archivePath) throw new Error(`AionCore artifact ${artifactName} does not contain an aioncore archive`);
    extractArchive(archivePath, binaryExtractDir, platform);

    const binaryName = getBinaryName(platform);
    const binaryPath = source.candidate
      ? path.join(binaryExtractDir, binaryName)
      : findBinaryInDir(binaryExtractDir, binaryName);
    if (!binaryPath) throw new Error(`Binary ${binaryName} not found in AionCore artifact ${artifactName}`);
    if (source.candidate) {
      if (!fs.lstatSync(binaryPath, { throwIfNoEntry: false })?.isFile())
        throw new Error('AionCore candidate executable must be a regular file');
      verifyAioncoreChecksum(binaryPath, source.expectedDigest);
      if (windowsMachine(binaryPath) !== (arch === 'arm64' ? 0xaa64 : 0x8664)) {
        throw new Error('AionCore Windows PE machine does not match the requested architecture');
      }
    }
    return { binaryPath, tempDir, artifactName, receipt, url };
  } catch (error) {
    removeDirectorySafe(tempDir);
    throw error;
  }
}

function downloadAndExtract(platform, arch, tag) {
  const assetName = getAssetName(platform, arch, tag);
  if (!assetName) {
    throw new Error(`Unsupported aioncore target: ${platform}-${arch}`);
  }

  const url = getDownloadUrl(assetName, tag);
  const tempDir = path.join(os.tmpdir(), 'aioncore-prepare', tag, `${platform}-${arch}`);
  const archivePath = path.join(tempDir, assetName);
  const checksumsPath = path.join(tempDir, 'aioncore-checksums.txt');
  const extractDir = path.join(tempDir, 'extracted');

  removeDirectorySafe(tempDir);
  ensureDirectory(tempDir);

  try {
    downloadFile(getDownloadUrl('aioncore-checksums.txt', tag), checksumsPath);
  } catch (error) {
    throw new AioncoreIntegrityError(`AionCore checksum file is unavailable for ${tag}`, { cause: error });
  }
  downloadFile(url, archivePath);
  verifyDownloadedAioncoreRelease(checksumsPath, archivePath, assetName);
  extractArchive(archivePath, extractDir, platform);

  const binaryName = getBinaryName(platform);
  const binaryPath = findBinaryInDir(extractDir, binaryName);
  if (!binaryPath) {
    throw new Error(`Binary ${binaryName} not found in downloaded archive`);
  }

  return { binaryPath, tempDir, url };
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Prepare aioncore binary for packaging.
 *
 * @param {object} options - Configuration options
 * @param {string} options.projectRoot - Project root directory
 * @param {string} options.platform - Target platform (process.platform)
 * @param {string} options.arch - Target architecture (process.arch)
 * @param {string} options.version - Backend version (default: 'latest')
 * @returns {{ prepared: true; dir: string; sourceType: string }}
 */
function prepareAioncore(options) {
  const { projectRoot, platform, arch, version = 'latest', downloadRelease = downloadAndExtract } = options;
  const runtimeKey = `${platform}-${arch}`;
  const actionsSource = resolveActionsSource({ platform, arch, env: process.env });
  const actionsRunId = actionsSource?.runId;

  let tag = null;
  if (!actionsRunId) {
    // Resolve the actual version tag — release asset filenames include the tag.
    if (version === 'latest') {
      const resolved = resolveLatestTag();
      if (!resolved) {
        throw new Error('Failed to resolve latest aioncore release tag from GitHub API');
      }
      tag = resolved;
      console.log(`Resolved aioncore "latest" → ${tag}`);
    } else {
      tag = version.startsWith('v') ? version : `v${version}`;
    }
  }

  const targetDir = path.join(projectRoot, 'resources', 'bundled-aioncore', runtimeKey);
  const binaryName = getBinaryName(platform);
  const targetBinaryPath = path.join(targetDir, binaryName);

  console.log(
    `Preparing aioncore for ${runtimeKey} (${actionsRunId ? `actions run: ${actionsRunId}` : `version: ${tag}`})`
  );

  const localBundleDir = (process.env.CSBU_WORKMATE_BACKEND_LOCAL_BUNDLE_DIR || '').trim();
  if (localBundleDir && actionsSource?.candidate) {
    throw new Error('Local bundle override cannot replace a pinned Windows Actions candidate');
  }
  removeDirectorySafe(targetDir);
  ensureDirectory(targetDir);

  if (localBundleDir) {
    const resolvedLocalBundleDir = path.resolve(localBundleDir);
    const localBinaryPath = path.join(resolvedLocalBundleDir, binaryName);
    const localManagedResourcesDir = path.join(resolvedLocalBundleDir, 'managed-resources');
    if (
      fs.existsSync(resolvedLocalBundleDir) &&
      fs.statSync(resolvedLocalBundleDir).isDirectory() &&
      fs.existsSync(localBinaryPath) &&
      fs.existsSync(localManagedResourcesDir)
    ) {
      copyDirectorySafe(resolvedLocalBundleDir, targetDir);
      ensureExecutableMode(targetBinaryPath);
      const manifest = {
        platform,
        arch,
        version: tag || `actions-run-${actionsRunId}` || 'local-bundle',
        generatedAt: new Date().toISOString(),
        sourceType: 'local-bundle',
        source: { path: resolvedLocalBundleDir },
        files: [binaryName, 'managed-resources/'],
      };
      writeJson(path.join(targetDir, 'manifest.json'), manifest);
      verifyPreparedAioncoreBundle(projectRoot, platform, arch);
      console.log(`  Using local aioncore bundle: ${resolvedLocalBundleDir}`);
      return { prepared: true, dir: targetDir, sourceType: 'local-bundle' };
    }
    console.warn(`  Local aioncore bundle is incomplete or missing: ${resolvedLocalBundleDir}`);
  }

  let sourcePath = null;
  let sourceType = 'none';
  let sourceDetail = {};
  let tempDir = null;

  // 1. Download from GitHub Actions artifacts when manual build run id is provided.
  if (actionsSource) {
    const result = downloadAndExtractActionsArtifact(platform, arch, actionsSource);
    sourcePath = result.binaryPath;
    tempDir = result.tempDir;
    sourceType = 'actions-artifact';
    sourceDetail = {
      runId: actionsRunId,
      repository: actionsSource.repository,
      artifactName: result.artifactName,
      url: result.url,
      ...(result.receipt && {
        commit: result.receipt.commit,
        runAttempt: result.receipt.runAttempt,
        archiveSha256: result.receipt.archiveSha256,
      }),
    };
    console.log(`  Downloaded from GitHub Actions artifact`);
  }

  // 2. Download from GitHub releases.
  if (!sourcePath && tag) {
    try {
      const result = downloadRelease(platform, arch, tag);
      sourcePath = result.binaryPath;
      tempDir = result.tempDir;
      sourceType = 'download';
      sourceDetail = { url: result.url };
      console.log(`  Downloaded from GitHub releases`);
    } catch (error) {
      if (error instanceof AioncoreIntegrityError) throw error;
      console.warn(`  Download failed: ${error.message}`);
    }
  }

  // 3. Use an explicitly supplied local cache when network download is unavailable.
  if (!sourcePath) {
    const localBinary = (process.env.CSBU_WORKMATE_BACKEND_LOCAL_BINARY || '').trim();
    if (localBinary) {
      const resolvedLocalBinary = path.resolve(localBinary);
      if (fs.existsSync(resolvedLocalBinary) && fs.statSync(resolvedLocalBinary).isFile()) {
        sourcePath = resolvedLocalBinary;
        sourceType = 'local-binary';
        sourceDetail = { path: resolvedLocalBinary };
        console.log(`  Using local aioncore binary: ${resolvedLocalBinary}`);
      } else {
        console.warn(`  Local aioncore binary not found: ${resolvedLocalBinary}`);
      }
    }
  }

  // Write result
  if (sourcePath) {
    try {
      copyFileSafe(sourcePath, targetBinaryPath);
      ensureExecutableMode(targetBinaryPath);
      const bundledManagedResourcesDir = prepareManagedResources(targetBinaryPath, targetDir, actionsSource?.candidate);

      // The release tag is the authoritative version — the aioncore
      // binary does not expose a --version flag (it has --app-version which
      // takes a value, not a self-report).
      const manifest = {
        platform,
        arch,
        version: tag || `actions-run-${actionsRunId}`,
        generatedAt: new Date().toISOString(),
        sourceType,
        source: sourceDetail,
        files: [binaryName, 'managed-resources/'],
      };

      writeJson(path.join(targetDir, 'manifest.json'), manifest);
      verifyPreparedAioncoreBundle(projectRoot, platform, arch);
      console.log(
        `  Bundled aioncore prepared: resources/bundled-aioncore/${runtimeKey}/${binaryName} [source=${sourceType}]`
      );
      console.log(`  Bundled managed resources prepared: ${bundledManagedResourcesDir}`);

      return { prepared: true, dir: targetDir, sourceType };
    } finally {
      if (tempDir) removeDirectorySafe(tempDir);
    }
  }

  throw new Error(`aioncore binary not found for ${runtimeKey} (tag: ${tag})`);
}

module.exports = {
  AioncoreIntegrityError,
  extractArchive,
  getActionsArtifactMissingMessage,
  getActionsArtifactName,
  getAssetName,
  normalizeActionsRepository,
  resolveActionsSource,
  selectActionsArtifact,
  parseAioncoreChecksum,
  prepareAioncore,
  verifyAioncoreChecksum,
  verifyDownloadedAioncoreRelease,
  windowsMachine,
  verifyPreparedAioncoreBundle,
};
