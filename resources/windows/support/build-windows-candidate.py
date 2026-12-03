#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Coordinate approved WorkMate Actions builds. Default: print a plan, with no network calls."""
import argparse
from base64 import b64decode
from datetime import datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote
from zipfile import BadZipFile, ZipFile


WORKFLOW = "build-manual.yml"
WORKFLOW_PATH = f".github/workflows/{WORKFLOW}"
API_VERSION = "2026-03-10"
MAX_BINARY = 2 * 1024**3
TARGETS = {"x64": "x86_64-pc-windows-msvc", "arm64": "aarch64-pc-windows-msvc"}


class GuardError(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise GuardError(reason)


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def sha_text(value):
    return matches(r"[a-f0-9]{64}", value)


def commit_text(value):
    return matches(r"[a-f0-9]{40}", value)


def run_id(value):
    return str(value) if matches(r"[1-9][0-9]*", str(value)) else None


def github_path(repo, suffix):
    return f"repos/{repo}/{suffix}"


class GitHub:
    @staticmethod
    def command(path, method, body, target=None):
        args = [
            "gh", "api", "--hostname", "github.com", "-X", method,
            "-H", f"X-GitHub-Api-Version: {API_VERSION}", path,
        ]
        if body is not None:
            args.extend(["--input", "-"])
        env = {**os.environ, "GH_HOST": "github.com", "GH_PROMPT_DISABLED": "1"}
        try:
            result = subprocess.run(
                args, input=None if body is None else json.dumps(body).encode(),
                stdout=target if target is not None else subprocess.PIPE,
                stderr=subprocess.PIPE, env=env, timeout=600 if target is not None else 60, check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise GuardError(f"Could not complete GitHub {method} {path}") from error
        require(result.returncode == 0, f"GitHub {method} {path} failed; check access and the selected ref/run")
        return result.stdout

    def json(self, path, method="GET", body=None):
        try:
            document = json.loads(self.command(path, method, body))
        except (ValueError, TypeError) as error:
            raise GuardError(f"Missing or invalid GitHub response for {path}") from error
        require(isinstance(document, dict), f"Unexpected GitHub response for {path}")
        return document

    def download(self, repo, artifact_id, destination):
        path = github_path(repo, f"actions/artifacts/{artifact_id}/zip")
        with destination.open("xb") as file:
            self.command(path, "GET", None, file)


def save_json(path, value):
    staging = path.with_suffix(".tmp")
    with staging.open("w", encoding="utf-8") as file:
        json.dump(value, file, indent=2)
        file.write("\n")
    staging.replace(path)


def plan_from_args(args):
    result = {"arch": args.arch}
    for role in ("core", "ui"):
        repo, ref, source = (getattr(args, f"{role}_{suffix}") for suffix in ("repo", "ref", "commit"))
        require(matches(r"[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}", repo)
                and repo.split("/")[1] not in (".", ".."), f"Invalid {role} GitHub owner/repository")
        require(matches(r"[a-zA-Z0-9_][a-zA-Z0-9_./-]{0,199}", ref)
                and all(part not in ("", ".", "..") for part in ref.split("/")), f"Invalid {role} workflow ref")
        require(commit_text(source), f"{role} source requires a full lowercase 40-character Git commit")
        result[role] = {"repo": repo.lower(), "ref": ref, "commit": source}
    require(result["core"]["repo"] != result["ui"]["repo"], "Core and UI must select their own repositories")
    return result


def body_for(plan, role, core=None):
    entry = plan[role]
    inputs = {"branch": entry["commit"], "platform": f"windows-{plan['arch']}"}
    if role == "ui":
        inputs.update({
            "skip_code_quality": False,
            "aioncore_repository": plan["core"]["repo"],
            "aioncore_run_id": core["coreRunId"],
            "aioncore_commit": core["coreCommit"],
            "windows_candidate_core_sha256": core["coreSha256"],
        })
    return {"ref": entry["ref"], "inputs": inputs}


def resolve_ref(api, entry):
    return api.json(github_path(entry["repo"], "commits/" + quote(entry["ref"], safe=""))).get("sha")


def preflight(api, plan):
    pinned = {}
    for role, required in (
        ("core", ("write-windows-core-receipt.py", "dist/aioncore-build.json")),
        ("ui", ("aioncore_commit:", "windows_candidate_core_sha256:")),
    ):
        entry = plan[role]
        workflow_sha = resolve_ref(api, entry)
        require(commit_text(workflow_sha), f"Could not resolve {role} workflow ref")
        response = api.json(github_path(entry["repo"], f"contents/{WORKFLOW_PATH}?ref={workflow_sha}"))
        encoding = response.get("encoding")
        content = response.get("content")
        require(encoding == "base64" and isinstance(content, str), f"Could not read {role} workflow definition")
        source = b64decode(content).decode("utf-8")
        require(all(marker in source for marker in required), f"{role} workflow ref is missing the paired-build checks")
        actual = api.json(github_path(entry["repo"], f"commits/{entry['commit']}")).get("sha")
        require(actual == entry["commit"], f"Could not resolve {role} pinned source commit")
        pinned[role] = workflow_sha
    return pinned


def enqueue(api, plan, state, state_path, role, core):
    record = state.get(role)
    if record:
        return record
    entry = plan[role]
    repo = entry["repo"]
    workflow_sha = state["workflowShas"][role]
    require(resolve_ref(api, entry) == workflow_sha, f"{role} workflow ref moved after preflight")
    # Mark intent before dispatch. An ambiguous response must not cause an automatic second dispatch.
    state["dispatching"] = role
    save_json(state_path, state)
    response = api.json(github_path(repo, f"actions/workflows/{WORKFLOW}/dispatches"),
                        "POST", body_for(plan, role, core))
    selected = run_id(response.get("workflow_run_id"))
    require(selected, f"{role} dispatch did not confirm a run ID; inspect Actions before retrying")
    record = {"id": selected, "workflowSha": workflow_sha}
    state[role] = record
    state["dispatching"] = None
    save_json(state_path, state)
    print(f"{role}: https://github.com/{repo}/actions/runs/{selected}", flush=True)
    return record


def await_run(api, repo, record, wait_seconds, sleep=time.sleep):
    deadline = time.monotonic() + wait_seconds
    while True:
        run = api.json(github_path(repo, f"actions/runs/{record['id']}"))
        require(run_id(run.get("id")) == record["id"] and run.get("head_sha") == record["workflowSha"]
                and run.get("event") == "workflow_dispatch" and isinstance(run.get("path"), str)
                and run["path"].split("@")[0] == WORKFLOW_PATH
                and (run.get("repository") or {}).get("full_name", "").lower() == repo,
                "GitHub returned a different run, repository, or workflow ref changed before dispatch")
        if run.get("status") == "completed":
            require(run.get("conclusion") == "success", f"{repo} run {record['id']} did not succeed")
            attempt = run_id(run.get("run_attempt"))
            require(attempt, "GitHub run did not report its attempt")
            return attempt
        require(time.monotonic() < deadline, f"Timed out waiting for {repo} run {record['id']}; resume without redispatch")
        sleep(min(15, max(0, deadline - time.monotonic())))


def rows(api, path, key):
    document = api.json(path + "?per_page=100")
    result = document.get(key)
    require(isinstance(result, list) and type(document.get("total_count")) is int
            and document["total_count"] == len(result), f"Incomplete {key} result")
    return result


def select_job(api, repo, run, attempt, label, required_step=None):
    job_list = rows(api, github_path(repo, f"actions/runs/{run}/attempts/{attempt}/jobs"), "jobs")
    selected = [job for job in job_list if job.get("name", "").split(" / ")[-1] == label]
    require(len(selected) == 1 and selected[0].get("conclusion") == "success",
            f"Required job did not succeed: {label}")
    job = selected[0]
    if required_step:
        require(any(step.get("name") == required_step and step.get("conclusion") == "success"
                    for step in job.get("steps", [])), f"Required step did not succeed: {required_step}")
    return timestamp(job.get("started_at"))


def timestamp(value):
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        require(parsed.tzinfo is not None, "Expected a GitHub timestamp with timezone")
        return parsed
    except (AttributeError, ValueError, TypeError) as error:
        raise GuardError("Missing or malformed GitHub timestamp") from error


def artifact(api, repo, run, name_ok, started):
    listed = rows(api, github_path(repo, f"actions/runs/{run}/artifacts"), "artifacts")
    selected = [item for item in listed if item.get("expired") is False
                and name_ok(item.get("name", "")) and timestamp(item.get("created_at")) >= started]
    require(len(selected) == 1, "Expected exactly one nonexpired artifact from this successful attempt")
    item = selected[0]
    require(type(item.get("size_in_bytes")) is int and 0 < item["size_in_bytes"] <= MAX_BINARY,
            "Artifact size is invalid or exceeds the download limit")
    require(run_id(item.get("id")) and run_id((item.get("workflow_run") or {}).get("id")) == run,
            "GitHub artifact does not identify the expected run")
    return item


def download_verified(api, repo, metadata, destination):
    digest = metadata.get("digest")
    require(matches(r"sha256:[a-f0-9]{64}", digest), "GitHub did not report the artifact SHA-256")
    api.download(repo, run_id(metadata["id"]), destination)
    require(destination.stat().st_size == metadata["size_in_bytes"], "Downloaded artifact size mismatch")
    with destination.open("rb") as file:
        require(stream_hash(file) == digest.removeprefix("sha256:"), "Downloaded GitHub artifact digest mismatch")


def member(zip_file, name, limit):
    entries = [entry for entry in zip_file.infolist() if entry.filename == name and not entry.is_dir()]
    require(len(entries) == 1 and 0 < entries[0].file_size <= limit, f"Missing, duplicate or oversized archive entry: {name}")
    return zip_file.open(entries[0])


def report(zip_file, name):
    with member(zip_file, name, 65536) as item:
        result = json.loads(item.read().decode("utf-8-sig"))
    require(isinstance(result, dict) and result.get("schemaVersion") == 1, f"Invalid schema: {name}")
    return result


def stream_hash(source, destination=None):
    digest = sha256()
    for chunk in iter(lambda: source.read(1024 * 1024), b""):
        digest.update(chunk)
        if destination is not None:
            destination.write(chunk)
    return digest.hexdigest()


def verify_core(zip_path, plan, run, attempt, scratch):
    arch, target = plan["arch"], TARGETS[plan["arch"]]
    with ZipFile(zip_path) as files:
        receipt = report(files, "aioncore-build.json")
        identity = (receipt.get("repository"), receipt.get("commit"), receipt.get("runId"),
                    receipt.get("runAttempt"), receipt.get("target"))
        require(identity == (plan["core"]["repo"], plan["core"]["commit"], run, attempt, target),
                "Core receipt does not match repository, source commit, run, attempt, or target")
        archive, binary = receipt.get("archive", {}), receipt.get("binary", {})
        name = archive.get("name")
        match = re.fullmatch(rf"aioncore-([a-f0-9]{{7,40}})-{target}\.zip", name or "")
        require(match and plan["core"]["commit"].startswith(match[1]) and sha_text(archive.get("sha256"))
                and binary.get("name") == "aioncore.exe" and sha_text(binary.get("sha256")),
                "Core receipt has an invalid archive or executable identity")
        inner = scratch / "core-inner.zip"
        with member(files, name, MAX_BINARY) as source, inner.open("xb") as destination:
            require(stream_hash(source, destination) == archive["sha256"], "Core ZIP digest mismatch")
    with ZipFile(inner) as files:
        require(files.namelist() == ["aioncore.exe"], "Core ZIP did not contain exactly the expected executable")
        with member(files, "aioncore.exe", MAX_BINARY) as source:
            require(stream_hash(source) == binary["sha256"], "Core executable digest mismatch")
    return {
        "coreRepository": plan["core"]["repo"], "coreRunId": run, "coreRunAttempt": attempt,
        "coreCommit": plan["core"]["commit"], "coreArchiveSha256": archive["sha256"],
        "coreArtifact": f"aioncore-manual-windows-{arch}", "coreSha256": binary["sha256"],
    }


def verify_ui(build_zip, smoke_zip, plan, core, stage):
    with ZipFile(smoke_zip) as files:
        smoke = report(files, "windows-candidate-runtime.json")
    with ZipFile(build_zip) as files:
        build = report(files, "windows-candidate-build.json")
        shared = {"uiCommit": plan["ui"]["commit"], "arch": plan["arch"]}
        require(all(build.get(key) == val and smoke.get(key) == val for key, val in shared.items()),
                "UI build and runtime do not match the pinned UI commit or architecture")
        require(all(build.get(key) == value for key, value in core.items()), "UI build did not embed the verified Core")
        require(all(smoke.get(key) == core[key] for key in (
            "coreRepository", "coreRunId", "coreRunAttempt", "coreCommit", "coreArchiveSha256")
        ), "Runtime evidence refers to another Core build")
        require(smoke.get("runtime") == "passed" and smoke.get("signature") == "Valid"
                and matches(r"[a-fA-F0-9]{40}", smoke.get("signerThumbprint"))
                and smoke.get("windowObserved") is True and smoke.get("coreHealth") is True
                and smoke.get("messageRoundtrip") == "not-tested"
                and smoke.get("coreRelativePath") == rf"resources\bundled-aioncore\win32-{plan['arch']}\aioncore.exe"
                and smoke.get("expectedCoreSha256") == smoke.get("observedCoreSha256") == core["coreSha256"],
                "Windows installed runtime, signature, or bundled Core was not verified")
        installer = build.get("installer")
        require(matches(r"[A-Za-z0-9][A-Za-z0-9 ._-]{0,140}\.exe", installer)
                and [name for name in files.namelist() if name.lower().endswith(".exe")] == [installer]
                and sha_text(build.get("installerSha256")) and build["installerSha256"] == smoke.get("installerSha256"),
                "Installer file/digest does not match the smoke-tested installer")
        with member(files, installer, MAX_BINARY) as source, (stage / installer).open("xb") as destination:
            require(stream_hash(source, destination) == build["installerSha256"], "Downloaded installer digest mismatch")
    return installer, build, smoke


def coordinate(api, plan, output, state, wait_seconds, sleep=time.sleep):
    state_path = output / "build-state.json"
    require(not state.get("dispatching"), "Previous dispatch is ambiguous; inspect Actions before retrying")
    require(not (output / "handoff").exists(), "A verified handoff already exists")
    if "workflowShas" not in state:
        state["workflowShas"] = preflight(api, plan)
        save_json(state_path, state)
    with tempfile.TemporaryDirectory(prefix=".candidate-", dir=output) as name:
        scratch = Path(name)
        core_repo, ui_repo, arch = plan["core"]["repo"], plan["ui"]["repo"], plan["arch"]
        core_record = enqueue(api, plan, state, state_path, "core", None)
        core_id = core_record["id"]
        core_attempt = await_run(api, core_repo, core_record, wait_seconds, sleep)
        core_started = select_job(api, core_repo, core_id, core_attempt, f"Build windows-{arch}", "Package binary (Windows)")
        core_artifact = artifact(api, core_repo, core_id, lambda value: value == f"aioncore-manual-windows-{arch}", core_started)
        core_zip = scratch / "core.zip"
        download_verified(api, core_repo, core_artifact, core_zip)
        core = verify_core(core_zip, plan, core_id, core_attempt, scratch)

        ui_record = enqueue(api, plan, state, state_path, "ui", core)
        ui_id = ui_record["id"]
        ui_attempt = await_run(api, ui_repo, ui_record, wait_seconds, sleep)
        build_started = select_job(api, ui_repo, ui_id, ui_attempt, f"Build windows-{arch}",
                                   "Upload Windows build artifacts before installer smoke tests")
        smoke_started = select_job(api, ui_repo, ui_id, ui_attempt, f"Installer Smoke windows-{arch} (fresh)",
                                   "Verify fresh Windows installation")
        build_suffix = f"windows-build-{arch}-"
        def matching_build(value):
            short = value.removeprefix(build_suffix)
            return value.startswith(build_suffix) and matches(r"[a-f0-9]{7,40}", short) and plan["ui"]["commit"].startswith(short)
        built = artifact(api, ui_repo, ui_id, matching_build, build_started)
        smoke_name = f"windows-installer-diagnostics-{arch}-fresh-" + built["name"].removeprefix(build_suffix)
        smoked = artifact(api, ui_repo, ui_id, lambda value: value == smoke_name, smoke_started)
        build_zip, smoke_zip = scratch / "ui.zip", scratch / "smoke.zip"
        download_verified(api, ui_repo, built, build_zip)
        download_verified(api, ui_repo, smoked, smoke_zip)
        stage = scratch / "verified"
        stage.mkdir()
        installer, build_evidence, smoke_evidence = verify_ui(build_zip, smoke_zip, plan, core, stage)
        require(await_run(api, ui_repo, ui_record, 0, sleep) == ui_attempt
                and await_run(api, core_repo, core_record, 0, sleep) == core_attempt,
                "A workflow was rerun while collecting the handoff; inspect current Actions before continuing")
        save_json(stage / "windows-candidate-build.json", build_evidence)
        save_json(stage / "windows-candidate-runtime.json", smoke_evidence)
        result = {
            "installer": installer, "installerSha256": build_evidence["installerSha256"],
            "uiRun": ui_id, "uiRunAttempt": ui_attempt, "uiRepository": ui_repo,
            "coreArtifactId": run_id(core_artifact["id"]), "uiArtifactId": run_id(built["id"]),
            "smokeArtifactId": run_id(smoked["id"]), "artifactExpiresAt": built.get("expires_at"),
            "core": core, "windowsRealMachineAcceptance": "pending",
        }
        save_json(stage / "handoff.json", result)
        stage.rename(output / "handoff")
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for role in ("core", "ui"):
        for suffix in ("repo", "ref", "commit"):
            parser.add_argument(f"--{role}-{suffix}", required=True)
    parser.add_argument("--arch", choices=tuple(TARGETS), required=True)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--wait-minutes", type=int, default=90)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--execute", action="store_true", help="Dispatch builds in the explicitly selected repositories")
    mode.add_argument("--resume", action="store_true", help="Resume exact run IDs from an existing build-state.json")
    args = parser.parse_args()
    try:
        plan = plan_from_args(args)
        if not (args.execute or args.resume):
            print(json.dumps({"mode": "plan-only", **plan}, indent=2))
            return 0
        require(args.output is not None and 1 <= args.wait_minutes <= 240, "Specify --output and a 1–240 minute wait")
        output = args.output.resolve()
        path = output / "build-state.json"
        if args.resume:
            state = json.loads(path.read_text(encoding="utf-8"))
            require(state.get("plan") == plan, "Resume parameters do not match the recorded repositories/refs/commits")
        else:
            output.mkdir(mode=0o700)
            state = {"plan": plan, "dispatching": None}
            save_json(path, state)
        # Prevent two resume invocations from dispatching concurrently.
        lock = output / "run.lock"
        with lock.open("x", encoding="utf-8"):
            pass
        try:
            if args.resume:
                state = json.loads(path.read_text(encoding="utf-8"))
            result = coordinate(GitHub(), plan, output, state, args.wait_minutes * 60)
            print(json.dumps(result, indent=2))
        finally:
            lock.unlink()
        return 0
    except (GuardError, OSError, BadZipFile, ValueError, KeyError, TypeError, AttributeError) as error:
        print(f"Candidate not delivered: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
