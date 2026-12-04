# Startup and historical conversation benchmark

Run from the checkout whose app you are measuring, with a display session and the project's pinned AionCore available. For an unpacked developer build, put the pinned binary on `PATH` or set `AIONUI_BACKEND_BIN` to its absolute path. `node scripts/prepareAioncore.js` prepares the repository-pinned binary under `resources/bundled-aioncore/<platform>-<arch>/`.

```sh
bun run package
bun run bench:startup --iterations 5 --with-history --output ./bench-startup-smoke.json
```

Append `--with-history` for a separate navigation sample after the normal startup milestones. In a fresh temporary profile, Core imports 500 synthetic question/answer pairs through its existing journal API. No real profile is used, and no request to a model is sent. Setup and establishing a fixed 1280×800 CSS viewport are outside the history timer. History measures route navigation until the latest answer is actually in the timeline viewport. It does not measure send readiness, cellular/remote model latency, or an app launch with an already populated profile.

Use five runs as a smoke check and at least 20 for matched comparisons on the same OS, hardware and pinned Core. The report retains failed iterations and identifies the artifact. A history setup or viewport failure is reported separately and does not discard successful startup timings. History measurements use the imported-journal hydration path; do not interpret them as numbers for ordinary SQLite message pagination.

## Ordinary SQLite history (not journal recovery)

With Node.js 22.13 or newer and the pinned Core explicitly configured, run:

```sh
bun run bench:startup --iterations 5 --with-sqlite-history --output ./bench-sqlite-smoke.json
```

This scenario writes 1,000 ordinary text rows into a new synthetic conversation in the runner's disposable DB. It verifies that the latest reply is initially visible and that a specific older reply is not already mounted. It then scrolls to the top and measures when that older reply attaches via cursor pagination. Fixture writes and deliberately pre-opening profile steps are outside the history measurement. Both history modes are opt-in and mutually exclusive. The measured database is neither the user's DB nor a production copy.

On Linux, add `--verify-linux-core` to a binary-only A/B run
with an absolute `AIONUI_BACKEND_BIN`. The report records the candidate's
expected SHA-256 and the SHA-256 read from the actual Electron child for each
successful sample. Missing or mismatched processes fail the run. This does not
verify an installation package.

The SQLite response milestone is measured from the scroll to the matching
successful `GET /api/conversations/:id/messages?before=…` response headers.
It includes scheduling and loopback transport, not just SQL. The full page
milestone waits for the older message to attach in the renderer.

Per-sample `sqlitePagePhases` separates scroll-to-request dispatch,
dispatch-to-headers, headers-to-body, and body-to-old-row attachment. All phases
share Playwright's monotonic observer clock and match the same GET request.
They include driver/observer overhead and are not direct SQL or paint timings.
A reordered attachment observation is reported as `null`, not a negative interval.

### Foreground SQLite input comparison

In a real desktop session, use the **same built app and Core**, a fresh profile
per trial, and no headless wrapper:

```sh
node --import tsx scripts/benchmark-startup.ts --iterations 5 --with-sqlite-history --require-foreground --sqlite-input script --output sqlite-script.json
node --import tsx scripts/benchmark-startup.ts --iterations 5 --with-sqlite-history --require-foreground --sqlite-input wheel --output sqlite-wheel.json
node --import tsx scripts/benchmark-startup.ts --iterations 5 --with-sqlite-history --require-foreground --sqlite-input manual --output sqlite-manual.json
```

Only `manual` uses a physical wheel; keep the test window focused, place the
pointer in the message list and scroll upward once at the prompt. The wait for
a human is included in the Node observer's wall timings, **not** in the
renderer input-to-threshold or input-to-attachment durations. `wheel` is Playwright synthetic wheel
input and `script` sets the scroll position. Each trial starts just beyond
the 160 px boundary and records the first qualifying scroll that led to
pagination, the older row attachment on the same renderer clock, and an existing message's offset change after the older row
attaches and two animation frames. Signed offset changes are observational,
not pass/fail tolerances (manual wheel momentum and layout can still move
the anchor). The foreground guard checks native window visibility and focus
and renderer focus before and after the sample; it does not silently
substitute headless. On Linux `--verify-linux-core` can also pin the actual
Core child. On other systems record the exact binary and its SHA-256
separately when collecting comparison data.
