# PPL Progress — notes for Claude Code

Study tracker for the FAA Private Pilot knowledge test. Two single-file apps are built from `src/`:
`index.html` (personal data, optional GitHub Gist sync) and `demo.html` (fictional data, sync off, guided tour),
plus `demo-next.html` (a copy of the demo, kept for an old link). Both apps carry the design layer: a palette map in
`build.py` + `src/next/` (styles under `html.nx`, `layout.js` moves the next-up bar into the header).

## Rules
- Code, comments, tests and internal files in English. Portuguese and Japanese exist only as app translations
  (`src/i18n/translations.js`); every new label needs en, pt and ja.
- Never edit `index.html`, `demo.html` or `demo-next.html` by hand: edit `src/`, then run `python3 build.py`.
- The GitHub token must never go into backups, Save HTML, the Gist, commits or logs.
- The demo must never touch personal data (it has its own storage key).
- No browser pop-ups (`alert`/`confirm`/`prompt`): use the in-page `ask()` dialog and toasts.
- Each JS file is one module (IIFE) with a small public API; shared state goes through `expose()`.
- Plan before large changes, and ask before anything that can't be undone.

## Commands
```bash
python3 build.py                                  # build index.html, demo.html and docs/ (user guide)
python3 tools/docs_screenshots.py                 # retake the guide's screenshots (en, pt, ja) after a UI change
cd tests && python3 run_all.py                    # all suites, desktop/laptop/iPad mini/iPhone, both files
python3 tests/test_plans.py                       # one suite
PPL_BROWSER=webkit python3 tests/test_mobile.py   # one suite in WebKit (Safari engine); CI runs these on every PR
PPL_FILES=demo python3 tests/test_mobile.py        # a suite against one file (default: index demo)
npx prettier --config .prettierrc.json --write "src/js/**/*.js" src/i18n/translations.js "src/styles/*.css"
```
Test setup (once, macOS): `python3 -m venv .venv && source .venv/bin/activate && pip install playwright && python -m playwright install chromium` (activate `.venv` before running tests).
The built-in unit tests run in the page: `selfTest()` (or open the app with `#selftest`).

## Before every commit
1. `python3 build.py` (tests/test_build.py fails if the built files are out of date).
2. Run the suites touched by the change, and `tests/test_audit.py` for any UI change.
3. Commit `src/`, `tests/`, `tools/`, `build.py`, `README.md`, `index.html`, `demo.html`, `demo-next.html` and `docs/` together.

## The Jeppesen track, and photos of answer sheets
Two tracks (`src/js/core/track.js`), same engine, separate data. Never let a statistic of one read the other's.
`selfTest()` is written for the Sporty's track; the Jeppesen one is covered by `tests/test_jeppesen.py`.
When the owner sends photos of a finished section (his answer sheet and the pages of the test guide):
1. Check every answer against the printed key, not only his ticks and crosses. Report any mark that disagrees with it.
2. `src/js/data/jeppesen-log.js`: one entry per section and day (study day: before 6:00 counts as the day before). It adds
   the scored session, a note per miss and the card's list. Never change the id of an old entry.
3. `src/js/data/jeppesen-questions.js`: one question per new question of the guide, same number and ACS code, IN OUR OWN WORDS
   (public repository: never paste the book's text or explanations), with the page of the theory PDF to read.
4. `JEPP_SECTIONS` in `core/track.js`: set `n` (the real number of questions) of the section.
   Stage checks (`model/stage-check.js`) draw from these questions as soon as the section has a session: nothing else to do.
5. Build, run `tests/test_jeppesen.py` and `tests/test_build.py`, then publish.

## Layout
- `src/index.html` markup (placeholders `@@CSS@@`, `@@JS@@`); `src/styles/` CSS in the order listed in `build.py`.
- `src/js/core` track, config, helpers, state · `src/js/model` spaced repetition, forecast, practice tests, plan, schedule
- `src/js/views` dashboard, plan (week view, wizard), statistics, heat map, volume, carousels
- `src/js/ui` charts, hover, dialogs/modal, navigation, header, settings · `src/js/sync` Gist sync
- `src/demo` demo data and tour · `tests/` Playwright suites + `run_all.py`
- `.github/workflows/tests.yml` CI: every suite in Chromium + touch/layout suites in WebKit (report-only)
- `src/docs` user guide (template + en/pt/ja content, same section ids) → built into `docs/`; screenshots in `docs/img/<lang>/`.
  A change to a workflow or the math also updates the guide in all three languages.

## Publishing
GitHub Pages serves `main` / root: https://matheuscgh-ops.github.io/ppl-flight-deck/ (demo: `/demo.html`, guide: `/docs/`).
