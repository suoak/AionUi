# UI screenshot baseline

`capture.mjs` takes screenshots of the key 3.0 screens from a running WebUI, with a real Core behind it. It covers each locale, light and dark appearance, and two window widths. Reviewers use the output to check layout, translations, RTL and small-window behaviour before a release.

This is a **review baseline**, not a pixel-diff gate. Each shot shows live data from that Core, such as conversation titles, timestamps, unread counts and installed plugin panels, so two runs never match pixel for pixel. Compare runs by eye, or with the `index.html` contact sheet. The colour-contrast checks for the default themes are covered elsewhere, by `tests/unit/theme/design/defaultThemes.test.ts` in CI.

## Running

1. Start a WebUI against a real Core, for example with `npm run webui`. Use a disposable data directory with at least one non-team conversation.
2. Run:

   ```bash
   WM_BASELINE_USER=… WM_BASELINE_PASSWORD=… \
     npm run ui:baseline -- --base http://127.0.0.1:33100 --out .tmp/ui-baseline
   ```

   The credentials are only needed when the WebUI redirects to `/login`. The session is then cached in `<out>/.storage.json`. Keep credentials in environment variables. Never put them in scripts, docs or commits.

3. Open `<out>/index.html`.

The default output directory, `.tmp/ui-baseline`, is git-ignored. **Do not commit the PNGs.** Store them with the review instead.

Useful options (`--help` lists them all):

| Option           | Default              | Notes                                                                             |
| ---------------- | -------------------- | --------------------------------------------------------------------------------- |
| `--locales`      | `zh-CN,en-US,fa-IR`  | Any of the 13 shipped locales. `fa-IR` is checked for `dir="rtl"`.                |
| `--themes`       | `light,dark`         |                                                                                   |
| `--widths`       | `1280,900`           | 900 px is the narrow-window case. The height is set by `--height` (default 800).  |
| `--screens`      | all                  | `home,tasks,conversation,settings,command-palette,empty-scheduled,empty-archived` |
| `--conversation` | most recent non-team | The conversation used for the Details rail shot.                                  |
| `--chrome`       | Playwright Chromium  | Path to a system Chrome, for example `/usr/bin/google-chrome`.                    |
| `--strict`       | off                  | Exit 1 if any screen fails or reports a problem.                                  |

## How it keeps Core untouched

The language and appearance are set inside the browser and never saved to Core:

- The `GET /api/settings/client` response is intercepted, and its `language` and `theme.activeId` are overridden.
- Every write to `/api/settings/client` gets a local `200` response, so nothing is persisted.
- The `i18nextLng` and theme localStorage hints are seeded in the same way.

The script only reads conversations. It does not send messages or create, archive or delete anything.

## What each shot checks

| Screen            | Route                  | State                                          |
| ----------------- | ---------------------- | ---------------------------------------------- |
| `home`            | `/guid`                | Composer ready.                                |
| `tasks`           | `/tasks`               | Task board.                                    |
| `conversation`    | `/conversation/:id`    | The Details tab of the workspace rail is open. |
| `settings`        | `/settings/appearance` |                                                |
| `command-palette` | `/guid` + Ctrl+K       | Palette open.                                  |
| `empty-scheduled` | `/scheduled`           | Empty if the Core has no scheduled tasks.      |
| `empty-archived`  | `/settings/archived`   | Empty if nothing is archived.                  |

For each shot, `manifest.json` records:

- the git HEAD it was taken from;
- the document direction;
- any visible text that looks like an unresolved i18n key, such as `settings.foo.bar`;
- a failure if a screen did not reach its ready state.

Problems are also shown on the contact sheet.

Text that the WebUI build does not translate, such as panel names from third-party plugins, shows up in the shots. Review it by eye.
