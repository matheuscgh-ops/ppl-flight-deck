"""Runs every test suite for PPL Progress and prints one summary.

Setup (once):   pip install playwright && python -m playwright install chromium
Run:            python tests/run_all.py
"""
import os, re, subprocess, sys, json
import sportys_track  # this suite is about the Sporty's track
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__))
summary = []

# 1) unit tests built into each HTML file (selfTest)
with sync_playwright() as p:
    b = getattr(p, os.environ.get("PPL_BROWSER", "chromium")).launch()
    for f in ['index.html', 'demo.html']:
        pg = b.new_page(); pg.goto('file://' + os.path.join(ROOT, f)); pg.wait_for_timeout(400)
        r = pg.evaluate('selfTest()'); fails = [x for x in r if not x['pass']]
        summary.append((f'Unit tests ({f})', len(r) - len(fails), len(r)))
        for x in fails: print(f'FAIL [unit {f}] {x["group"]}: {x["name"]} → {x["detail"]}')
    b.close()
if '--unit-only' in sys.argv:
    for t, ok, n in summary: print(f'{"✅" if ok == n else "❌"} {t}: {ok}/{n}')
    sys.exit(0 if all(ok == n for _, ok, n in summary) else 1)

# 2) end-to-end, sync, isolation and mobile suites
suites = [('End-to-end (index.html)', ['test_e2e.py', os.path.join(ROOT, 'index.html')]),
          ('Sync with GitHub Gist, mocked (index.html)', ['test_sync.py', os.path.join(ROOT, 'index.html')]),
          ('Demo ↔ personal isolation', ['test_isolation.py']),
          ('Mobile, tablet & desktop layouts', ['test_mobile.py']),
          ('Calendar, streak & day summary', ['test_calendar.py']),
          ('Study volume chart', ['test_volume.py']),
          ('Spaced-repetition intervals', ['test_srrange.py']),
          ('Exam forecast & daily plan', ['test_forecast_plan.py']),
          ('Practice tests', ['test_practice_tests.py']),
          ('Spaced repetition everywhere', ['test_sr_consistency.py']),
          ('Chart hover (mouse and touch)', ['test_hover.py']),
          ('Dashboard preview carousel', ['test_carousel.py']),
          ('Statistics layout, heat map, needs-recall carousel', ['test_heatmap.py']),
          ('Saved plans, wizard & Kanban sync', ['test_plans.py']),
          ('Kanban: drop a card where you want it', ['test_board_order.py']),
          ('Adaptive plan: sizes, refresh, checks, week/day, done-today tick', ['test_plan_adaptive.py']),
          ('Errors tab and spreadsheet import', ['test_errors.py']),
          ('Exam phases, readiness checklist & forecast track record', ['test_exam_ready.py']),
          ('Next-up bar & focus mode', ['test_focus.py']),
          ('Phone dashboard: streak, training log, spaced-repetition cards', ['test_phone_dash.py']),
          ('Score from right answers of the planned questions', ['test_score_right.py']),
          ('Your pace and the dynamic Refresh plan', ['test_plan_pace.py']),
          ('Settings', ['test_settings.py']),
          ('Demo guided tour', ['test_tour.py']),
          ('User guide, docs button & tour link', ['test_docs.py']),
          ('Whole-app audit (text, layout, same numbers everywhere)', ['test_audit.py']),
          ('Design layer: glass header and tab bar, palette, logo', ['test_next.py']),
          ('28 topics and the ASA Prepware chapter', ['test_asa.py']),
          ('The study day runs past midnight', ['test_study_day.py']),
          ('Planner v2: evidence, ACS shares, one policy, energy and time, AI test import', ['test_planner_v2.py']),
          ("Jeppesen track: the wall, statistics recomputed, Questions tab, sync, layout", ['test_jeppesen.py']),
          ('Build (single source)', ['test_build.py'])]
for title, args in suites:
    out = subprocess.run([sys.executable, os.path.join(HERE, args[0]), *args[1:]], capture_output=True, text=True, cwd=ROOT).stdout
    m = re.search(r'(\d+)/(\d+) [^\n]*passed', out)
    summary.append((title, int(m.group(1)) if m else 0, int(m.group(2)) if m else 1))
    for line in out.splitlines():
        if line.startswith('FAIL') or line.strip().startswith('→'): print(line)

print('\n' + '=' * 60)
total_ok = sum(s[1] for s in summary); total = sum(s[2] for s in summary)
for t, ok, n in summary: print(f'{"✅" if ok == n else "❌"} {t}: {ok}/{n}')
print('=' * 60 + f'\nTOTAL: {total_ok}/{total} passed')
sys.exit(0 if total_ok == total else 1)
