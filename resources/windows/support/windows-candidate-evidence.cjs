// SPDX-License-Identifier: Apache-2.0
// Bind the Windows Manual Build output to an independently supplied Core digest.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeActionsRepository,
  windowsMachine,
} = require('../../../packages/shared-scripts/src/prepare-aioncore.js');

function sha256(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(1024 * 1024);
    let size = 0;
    for (let bytes; (bytes = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0; ) {
      hash.update(buffer.subarray(0, bytes));
      size += bytes;
    }
    if (!size) throw new Error('Candidate file is empty');
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function verifyCore({ directory, arch, runId, expectedCoreSha256, repository, expectedCoreCommit }) {
  const coreRepository = normalizeActionsRepository(repository || undefined);
  if (!['x64', 'arm64'].includes(arch) || !/^[1-9][0-9]*$/.test(runId ?? '')) {
    throw new Error('A candidate requires one Windows architecture and a numeric AionCore run ID');
  }
  if (!/^[a-f0-9]{64}$/i.test(expectedCoreSha256 ?? '')) throw new Error('Invalid expected AionCore SHA-256');
  if (!/^[a-f0-9]{40}$/.test(expectedCoreCommit ?? '')) throw new Error('Expected the full AionCore commit');
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
  const artifact = `aioncore-manual-windows-${arch}`;
  if (
    manifest.platform !== 'win32' ||
    manifest.arch !== arch ||
    manifest.sourceType !== 'actions-artifact' ||
    manifest.source?.runId !== runId ||
    manifest.source?.repository !== coreRepository ||
    manifest.source?.commit !== expectedCoreCommit ||
    !/^[1-9][0-9]*$/.test(manifest.source?.runAttempt ?? '') ||
    !/^[a-f0-9]{64}$/.test(manifest.source?.archiveSha256 ?? '') ||
    manifest.source?.artifactName !== artifact
  ) {
    throw new Error('Prepared AionCore does not match the requested Actions source');
  }
  const managed = JSON.parse(fs.readFileSync(path.join(directory, 'managed-resources', 'manifest.json'), 'utf8'));
  if (managed.schemaVersion !== 2 || managed.runtimeKey !== `win32-${arch}`) {
    throw new Error('Prepared managed-resources does not match the requested Windows architecture');
  }
  const corePath = path.join(directory, 'aioncore.exe');
  if (windowsMachine(corePath) !== (arch === 'arm64' ? 0xaa64 : 0x8664)) {
    throw new Error('AionCore Windows PE machine does not match the requested architecture');
  }
  const coreSha256 = sha256(corePath);
  if (expectedCoreSha256.toLowerCase() !== coreSha256) throw new Error('Prepared AionCore SHA-256 mismatch');
  return {
    coreRepository,
    coreRunId: runId,
    coreRunAttempt: manifest.source.runAttempt,
    coreCommit: expectedCoreCommit,
    coreArchiveSha256: manifest.source.archiveSha256,
    coreArtifact: artifact,
    coreSha256,
  };
}

function writeEvidence({ outputDir, uiCommit, arch, core }) {
  if (!/^[a-f0-9]{40}$/.test(uiCommit ?? '')) throw new Error('Expected the full checked-out UI commit');
  const installers = fs
    .readdirSync(outputDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.exe$/i.test(entry.name));
  if (installers.length !== 1) throw new Error('Expected exactly one candidate EXE installer');
  const installer = installers[0].name;
  const evidence = {
    schemaVersion: 1,
    uiCommit,
    arch,
    ...core,
    installer,
    installerSha256: sha256(path.join(outputDir, installer)),
  };
  fs.writeFileSync(path.join(outputDir, 'windows-candidate-build.json'), JSON.stringify(evidence, null, 2) + '\n');
  return evidence;
}

if (require.main === module) {
  try {
    const [mode, arch, uiCommit] = process.argv.slice(2);
    if (mode !== 'prepare' && mode !== 'record') throw new Error('Expected prepare or record mode');
    const core = verifyCore({
      directory: path.join('resources', 'bundled-aioncore', `win32-${arch}`),
      arch,
      runId: process.env.CSBU_WORKMATE_BACKEND_RUN_ID,
      expectedCoreSha256: process.env.CSBU_WORKMATE_EXPECTED_CORE_SHA256,
      repository: process.env.CSBU_WORKMATE_BACKEND_ACTIONS_REPOSITORY,
      expectedCoreCommit: process.env.CSBU_WORKMATE_EXPECTED_CORE_COMMIT,
    });
    if (mode === 'record') writeEvidence({ outputDir: 'out', uiCommit, arch, core });
    console.log(`Windows candidate Core verified: ${core.coreArtifact} ${core.coreSha256}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { sha256, verifyCore, writeEvidence };
