# SPDX-License-Identifier: Apache-2.0
import base64
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZIP_STORED, ZipFile


SCRIPT = Path(__file__).with_name("build-windows-candidate.py")
spec = spec_from_file_location("build_candidate", SCRIPT)
runner = module_from_spec(spec)
spec.loader.exec_module(runner)
CORE = "fixture/core"
UI = "fixture/ui"
CORE_COMMIT = "a" * 40
UI_COMMIT = "b" * 40
CORE_REF_SHA = "c" * 40
UI_REF_SHA = "d" * 40
STARTED = "2026-12-03T10:00:00Z"
UPLOADED = "2026-12-03T10:10:00Z"


def zipped(files):
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=ZIP_STORED) as archive:
        for name, payload in files.items():
            archive.writestr(name, payload if isinstance(payload, bytes) else json.dumps(payload))
    return buffer.getvalue()


def digest(value):
    return sha256(value).hexdigest()


class FixtureGitHub:
    def __init__(self, arch="x64", scenario="ok"):
        self.arch = arch
        self.scenario = scenario
        self.posted = []
        self.calls = []
        self.ui_polls = 0
        self.payload = {}
        self.plan = {
            "arch": arch, "core": {"repo": CORE, "ref": "candidate/ci", "commit": CORE_COMMIT},
            "ui": {"repo": UI, "ref": "candidate/ci", "commit": UI_COMMIT},
        }
        self.make_artifacts()

    def make_artifacts(self):
        target = runner.TARGETS[self.arch]
        binary = b"synthetic Core executable"
        inner = zipped({"aioncore.exe": binary})
        name = f"aioncore-{CORE_COMMIT[:9]}-{target}.zip"
        commit = "e" * 40 if self.scenario == "wrong-core-commit" else CORE_COMMIT
        receipt = {
            "schemaVersion": 1, "repository": CORE, "runId": "101", "runAttempt": "2",
            "commit": commit, "target": target, "archive": {"name": name, "sha256": digest(inner)},
            "binary": {"name": "aioncore.exe", "sha256": digest(binary)},
        }
        self.payload["301"] = zipped({"aioncore-build.json": receipt, name: inner})
        artifact_name = f"aioncore-manual-windows-{self.arch}"
        core = {
            "coreRepository": CORE, "coreRunId": "101", "coreRunAttempt": "2",
            "coreCommit": CORE_COMMIT, "coreArchiveSha256": digest(inner), "coreArtifact": artifact_name,
        }
        installer = b"synthetic Windows installer"
        name = "CSBU-WorkMate-2.1.80-win-" + self.arch + ".exe"
        build = {
            "schemaVersion": 1, **core, "uiCommit": UI_COMMIT, "arch": self.arch, "coreSha256": digest(binary),
            "installer": name, "installerSha256": digest(installer),
        }
        smoke = {
            "schemaVersion": 1, **core, "uiCommit": UI_COMMIT, "arch": self.arch,
            "expectedCoreSha256": digest(binary), "observedCoreSha256": digest(binary),
            "installerSha256": digest(installer), "runtime": "passed", "signature": "Valid",
            "signerThumbprint": "a" * 40, "windowObserved": True, "coreHealth": True, "messageRoundtrip": "not-tested",
            "coreRelativePath": rf"resources\bundled-aioncore\win32-{self.arch}\aioncore.exe",
        }
        if self.scenario == "unsigned":
            smoke["signature"] = "NotSigned"
        if self.scenario == "changed-exe":
            installer = installer.upper()
        self.payload["302"] = zipped({"windows-candidate-build.json": build, name: installer})
        self.payload["303"] = zipped({"windows-candidate-runtime.json": smoke})

    def json(self, path, method="GET", body=None):
        self.calls.append((path, method))
        core = path.startswith(f"repos/{CORE}/")
        repo = CORE if core else UI
        sha = CORE_REF_SHA if core else UI_REF_SHA
        run = "101" if core else "102"
        base = f"repos/{repo}/actions/runs/{run}"
        if "/commits/" in path:
            if path.endswith("candidate%2Fci"):
                return {"sha": sha}
            return {"sha": CORE_COMMIT if core else UI_COMMIT}
        if "/contents/" in path:
            text = ("write-windows-core-receipt.py dist/aioncore-build.json" if core
                    else "aioncore_commit: windows_candidate_core_sha256:")
            if not core and self.scenario == "old-workflow":
                text = "branch: platform:"
            return {"encoding": "base64", "content": base64.b64encode(text.encode()).decode()}
        if path.endswith("/dispatches"):
            assert method == "POST"
            self.posted.append((repo, body))
            return {} if self.scenario == "ambiguous" else {"workflow_run_id": int(run)}
        if path == base:
            if not core:
                self.ui_polls += 1
            observed_sha = "e" * 40 if self.scenario == "moved-workflow" else sha
            return {
                "id": int(run), "head_sha": observed_sha, "event": "workflow_dispatch", "path": runner.WORKFLOW_PATH,
                "repository": {"full_name": repo},
                "status": "in_progress" if core and self.scenario == "pending-core" else "completed",
                "conclusion": "failure" if core and self.scenario == "failed-core" else "success",
                "run_attempt": 3 if self.scenario == "rerun" and self.ui_polls > 1 else 2,
            }
        if "/attempts/2/jobs" in path:
            label = f"Build windows-{self.arch}"
            step = "Package binary (Windows)" if core else "Upload Windows build artifacts before installer smoke tests"
            jobs = [self.job(label if core else "build-pipeline / " + label, step)]
            if not core:
                conclusion = "failure" if self.scenario == "smoke-failed" else "success"
                jobs.append(self.job(f"build-pipeline / Installer Smoke windows-{self.arch} (fresh)",
                                     "Verify fresh Windows installation", conclusion))
            return {"total_count": len(jobs), "jobs": jobs}
        if "/artifacts?" in path:
            ids = ["301"] if core else ["302", "303"]
            names = [f"aioncore-manual-windows-{self.arch}"] if core else [
                f"windows-build-{self.arch}-{UI_COMMIT[:7]}",
                f"windows-installer-diagnostics-{self.arch}-fresh-{UI_COMMIT[:7]}",
            ]
            items = [{
                "id": int(key), "name": label, "expired": False,
                "created_at": "2026-12-01T10:10:00Z" if self.scenario == "stale-artifact" else UPLOADED,
                "expires_at": "2026-12-10T10:10:00Z", "workflow_run": {"id": int(run)},
                "size_in_bytes": len(self.payload[key]), "digest": "sha256:" + digest(self.payload[key]),
            } for key, label in zip(ids, names)]
            return {"total_count": len(items), "artifacts": items}
        raise AssertionError(f"Unexpected API path: {path}")

    @staticmethod
    def job(name, step, conclusion="success"):
        return {
            "name": name, "started_at": STARTED, "conclusion": conclusion,
            "steps": [{"name": step, "conclusion": conclusion}],
        }

    def download(self, repo, key, destination):
        assert repo == (CORE if key == "301" else UI)
        value = self.payload[key]
        if self.scenario == "bad-download":
            value = bytes([value[0] ^ 1]) + value[1:]
        destination.write_bytes(value)


class CandidateTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.output = Path(temp.name)
        self.state = {"dispatching": None}

    def coordinate(self, api):
        return runner.coordinate(api, api.plan, self.output, self.state, 0)

    def test_success_both_architectures(self):
        for arch in ("x64", "arm64"):
            with self.subTest(arch=arch), tempfile.TemporaryDirectory() as folder:
                fixture = FixtureGitHub(arch)
                output = Path(folder)
                result = runner.coordinate(fixture, fixture.plan, output, {"dispatching": None}, 0)
                self.assertEqual([repo for repo, _ in fixture.posted], [CORE, UI])
                self.assertEqual(fixture.posted[1][1]["inputs"]["aioncore_run_id"], "101")
                self.assertEqual(fixture.posted[1][1]["inputs"]["aioncore_commit"], CORE_COMMIT)
                self.assertTrue((output / "handoff" / result["installer"]).is_file())
                self.assertEqual(result["windowsRealMachineAcceptance"], "pending")
                self.assertEqual(result["smokeArtifactId"], "303")
                self.assertFalse(any(output.glob(".candidate-*")))

    def test_core_failures_prevent_ui_dispatch(self):
        for scenario, reason, dispatches in (
            ("old-workflow", "missing the paired-build checks", []),
            ("failed-core", "did not succeed", [CORE]),
            ("moved-workflow", "workflow ref changed", [CORE]),
            ("wrong-core-commit", "Core receipt does not match", [CORE]),
            ("stale-artifact", "nonexpired artifact", [CORE]),
            ("bad-download", "GitHub artifact digest mismatch", [CORE]),
        ):
            with self.subTest(scenario=scenario), tempfile.TemporaryDirectory() as folder:
                fixture = FixtureGitHub(scenario=scenario)
                with self.assertRaisesRegex(runner.GuardError, reason):
                    runner.coordinate(fixture, fixture.plan, Path(folder), {"dispatching": None}, 0)
                self.assertEqual([repo for repo, _ in fixture.posted], dispatches)
                self.assertFalse((Path(folder) / "handoff").exists())

    def test_ui_failures_never_deliver_installer(self):
        for scenario, reason in (
            ("smoke-failed", "Required job did not succeed"),
            ("unsigned", "runtime, signature"),
            ("changed-exe", "installer digest mismatch"),
            ("rerun", "rerun while collecting"),
        ):
            with self.subTest(scenario=scenario), tempfile.TemporaryDirectory() as folder:
                fixture = FixtureGitHub(scenario=scenario)
                with self.assertRaisesRegex(runner.GuardError, reason):
                    runner.coordinate(fixture, fixture.plan, Path(folder), {"dispatching": None}, 0)
                self.assertEqual([repo for repo, _ in fixture.posted], [CORE, UI])
                self.assertFalse((Path(folder) / "handoff").exists())
                self.assertFalse(any(Path(folder).rglob("*.exe")))

    def test_wait_resume_keeps_exact_run(self):
        fixture = FixtureGitHub(scenario="pending-core")
        with self.assertRaisesRegex(runner.GuardError, "resume without redispatch"):
            self.coordinate(fixture)
        self.state = json.loads((self.output / "build-state.json").read_text())
        self.assertEqual(self.state["core"]["id"], "101")
        fixture.scenario = "ok"
        self.assertEqual(self.coordinate(fixture)["uiRun"], "102")
        self.assertEqual([repo for repo, _ in fixture.posted], [CORE, UI])

    def test_unconfirmed_dispatch_never_retries(self):
        fixture = FixtureGitHub(scenario="ambiguous")
        with self.assertRaisesRegex(runner.GuardError, "did not confirm a run ID"):
            self.coordinate(fixture)
        self.state = json.loads((self.output / "build-state.json").read_text())
        with self.assertRaisesRegex(runner.GuardError, "Previous dispatch is ambiguous"):
            self.coordinate(fixture)
        self.assertEqual(len(fixture.posted), 1)

    def test_gh_dispatch_uses_exact_post_and_workflow_run_id_from_json(self):
        args = {}

        def fake_run(argv, **kwargs):
            args.update({"argv": argv, **kwargs})
            return subprocess.CompletedProcess(argv, 0, b'{"workflow_run_id": 101}', b"")

        fixture = FixtureGitHub()
        path = f"repos/{CORE}/actions/workflows/{runner.WORKFLOW}/dispatches"
        with patch.object(runner.subprocess, "run", fake_run):
            result = runner.GitHub().json(path, "POST", runner.body_for(fixture.plan, "core"))
        self.assertEqual(result["workflow_run_id"], 101)
        self.assertEqual(args["argv"][:6], ["gh", "api", "--hostname", "github.com", "-X", "POST"])
        self.assertIn("X-GitHub-Api-Version: 2026-03-10", args["argv"])
        self.assertEqual(args["argv"][-3:], [path, "--input", "-"])
        self.assertEqual(json.loads(args["input"])["inputs"]["branch"], CORE_COMMIT)

    def test_plan_needs_no_gh_or_output_directory(self):
        destination = self.output / "must-not-be-created"
        result = subprocess.run([
            sys.executable, str(SCRIPT),
            "--core-repo", CORE, "--core-ref", "candidate/ci", "--core-commit", CORE_COMMIT,
            "--ui-repo", UI, "--ui-ref", "candidate/ci", "--ui-commit", UI_COMMIT,
            "--arch", "x64", "--output", str(destination),
        ], env={**os.environ, "PATH": ""}, capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(result.stdout)["mode"], "plan-only")
        self.assertFalse(destination.exists())


if __name__ == "__main__":
    unittest.main()
