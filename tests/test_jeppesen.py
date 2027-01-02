"""The Jeppesen track (core/track.js): the wall between it and the Sporty's track, the sessions transcribed from photos, the
statistics recomputed here from the raw data, the Questions tab and its practice, sync with one Gist file per track, and
the layout of every tab on desktop, laptop, iPad mini and iPhone in the three languages. Personal app only."""
import functools, http.server, json, math, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Q); threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}/'
SP, JP, SY = 'ppl-flight-deck-v13', 'ppl-flight-deck-jeppesen', 'ppl-flight-deck-sync'
results = []
def check(n, c, d=''): results.append((n, bool(c), str(d)[:400]))
near = lambda a, b, e=1e-6: abs(a - b) <= e

def lbeta(a, b): return math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)
def bb_tail(n, mu, sd, k):
    v = (sd / 100) ** 2; kap = max(2, mu * (1 - mu) / v - 1); a, b = mu * kap, (1 - mu) * kap
    return sum(math.exp(math.lgamma(n + 1) - math.lgamma(j + 1) - math.lgamma(n - j + 1) + lbeta(j + a, n - j + b) - lbeta(a, b)) for j in range(k, n + 1))

with sync_playwright() as p:
    b = getattr(p, os.environ.get('PPL_BROWSER', 'chromium')).launch()
    errs = []
    def page(ctx):
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: errs.append('dialog') or d.dismiss()); return pg
    ls = lambda pg, k: pg.evaluate(f"localStorage.getItem('{k}')")
    def switch(pg, name):
        with pg.expect_navigation(): pg.click(f'#trackBar [data-track="{name}"]')
        pg.wait_for_timeout(350)

    # ---------- the wall ----------
    c = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg = page(c); ev = pg.evaluate
    pg.goto(BASE + 'index.html'); pg.wait_for_timeout(400)
    check('a first visit opens on Jeppesen', ev("TRACK") == 'jeppesen' and pg.is_visible('.tabs [data-view=quiz]'))
    switch(pg, 'sportys'); p0 = page(c); p0.goto(BASE + 'index.html'); p0.wait_for_timeout(300)
    check("a new visit opens on Jeppesen again, whatever the last one ended on; a reload stays on the chosen one", p0.evaluate("TRACK") == 'jeppesen' and (pg.reload() or True) and ev("TRACK") == 'sportys'); p0.close()
    ev(f"localStorage.removeItem('{JP}')")
    check("Sporty's: the switch shows it, no Questions tab there", ev("TRACK") == 'sportys' and ev("TOPICS.length") == 28 and pg.is_visible('#trackBar .on[data-track=sportys]') and not pg.is_visible('.tabs [data-view=quiz]'))
    ev("commit(()=>{state.tests.push({id:'tX',date:todayISO(),q:60,score:97});state.deadline=addDays(todayISO(),60);state.paces=[{id:'p1',topic:0,date:todayISO(),n:10,min:9,est:10,src:'tick'}];state.lang='pt'},'x')")
    STAT = "JSON.stringify([forecast().mu,forecast().pass,blended().mu,blended().sd,srAll().map(m=>[m.i,m.R,m.S,m.mastery,m.next]),state.scores,counts(),volWeek.textContent,readiness().ok])"
    sp_stat, sp_raw = ev(STAT), ls(pg, SP)
    switch(pg, 'jeppesen')
    check('switching opens 30 sections in 10 chapters', ev("TRACK") == 'jeppesen' and ev("TOPICS.length") == 30 and ev("JEPP_CHAPTERS.every(c=>TOPICS.some(x=>x.chapter===c.n))"))
    check('it starts with no practice test, pace, plan or score from the other track', ev("[state.tests.length,state.paces.length,state.plans.length,state.scores.filter(x=>x!=null).length]") == [0, 0, 0, ev("new Set(JEPP_LOG.map(l=>l.section)).size")])
    check("the switch's tooltip still names both tracks on the Jeppesen track", 'Sporty' in ev("t('trackTitle')") and 'Jeppesen' in ev("t('trackTitle')"), ev("t('trackTitle')"))
    check('only the exam date and the language came along', ev("diffDays(todayISO(),state.deadline)") == 60 and ev("lang") == 'pt')
    jp_stat = ev(STAT)
    # wreck the Sporty's data: no Jeppesen statistic may move
    ev(f"""(()=>{{const o=JSON.parse(localStorage.getItem('{SP}'));o.scores=o.scores.map(()=>0);o.tests=[];for(let k=0;k<50;k++)o.events.push({{id:'z'+k,date:'2026-12-0'+(1+k%9),topic:k%28,kind:'study',score:5,total:40,right:2}});localStorage.setItem('{SP}',JSON.stringify(o))}})()""")
    pg.reload(); pg.wait_for_timeout(350)
    check("any change in the Sporty's data leaves every Jeppesen statistic identical", ev(STAT) == jp_stat)
    ev(f"localStorage.setItem('{SP}',{json.dumps(sp_raw)})")
    ev("commit(()=>{state.events.push({id:'e1',date:todayISO(),topic:3,kind:'study',score:10,total:40,right:4,attempt:'first'});state.scores[3]=10;state.tests.push({id:'j1',date:todayISO(),q:60,score:20});state.statuses[3]='Not Comfortable'},'x');moveCard(5,'Doing')")
    check('studying on the Jeppesen track changes its own numbers', ev(STAT) != jp_stat)
    check("… and not one byte of the Sporty's data", ls(pg, SP) == sp_raw)
    with pg.expect_download() as d: ev("document.getElementById('backup').click()")
    jb = d.value.path(); check('the backup is marked with its track', json.load(open(jb))['track'] == 'jeppesen' and 'Jeppesen' in d.value.suggested_filename)
    with pg.expect_download() as d: ev("document.getElementById('saveHtml').click()")
    saved = open(d.value.path(), encoding='utf-8').read()
    switch(pg, 'sportys')
    check("back on Sporty's every statistic is as it was", ev(STAT) == sp_stat)
    before = ls(pg, SP); pg.set_input_files('#file', jb); pg.wait_for_timeout(200)
    check("a Jeppesen backup is refused on the Sporty's track (and says why)", ls(pg, SP) == before and 'outra aba' in ev("document.getElementById('toast').textContent"))
    with pg.expect_download() as d: ev("document.getElementById('backup').click()")
    sb = d.value.path(); check("the Sporty's backup keeps its old format", 'track' not in json.load(open(sb)) and 'qlog' not in json.load(open(sb)))
    switch(pg, 'jeppesen'); before = ls(pg, JP); pg.set_input_files('#file', sb); pg.wait_for_timeout(200)
    check("a Sporty's backup is refused on the Jeppesen track", ls(pg, JP) == before)
    pg.goto(BASE + 'demo.html'); pg.wait_for_timeout(500)
    check('the demo has no track switch, even in a browser left on Jeppesen, and no book data', ev("TRACK") == 'sportys' and not pg.is_visible('#trackBar') and 'JEPP_LOG = [' not in open(os.path.join(ROOT, 'demo.html'), encoding='utf-8').read())
    c.close()
    path = os.path.join(ROOT, 'tests', '_saved_jepp.html'); open(path, 'w', encoding='utf-8').write(saved)
    try:
        c = b.new_context(); pg = page(c); pg.goto('file://' + path); pg.wait_for_timeout(400)
        check('a file made with Save HTML opens on its own track, with its data', pg.evaluate("[TRACK,state.scores[3]]") == ['jeppesen', 10]); c.close()
    finally: os.remove(path)

    # ---------- the transcribed sessions, and the statistics recomputed from the raw data ----------
    c = b.new_context(viewport={'width': 1440, 'height': 900}); pg = page(c); ev = pg.evaluate
    pg.goto(BASE + 'index.html'); ev("sessionStorage.setItem('ppl-flight-deck-track','jeppesen')"); pg.reload(); pg.wait_for_timeout(400)
    D = ev("({log:JEPP_LOG,bank:JEPP_QUESTIONS.map(q=>({id:q.id,s:q.section,n:q.options.length,u:new Set(q.options).size,r:q.read})),top:TOPICS.map(x=>({code:x.code,q:x.q,known:x.known,pages:x.pages,at:x.at,ch:x.chapter})),ev:state.events,sc:state.scores,today:todayISO(),dl:state.deadline})")
    T = D['top']; ix = {x['code']: i for i, x in enumerate(T)}
    check('the 30 sections cover 600 pages of the theory book', sum(x['pages'] for x in T) == 600)
    check('every known count matches the questions in the bank, numbered with no gap', all(len([q for q in D['bank'] if q['s'] == x['code']]) == x['known'] for x in T if x['known']) and all([int(q['id'].split('-')[1]) for q in D['bank'] if q['id'].split('-')[0] == str(c)] == list(range(1, sum(q['id'].split('-')[0] == str(c) for q in D['bank']) + 1)) for c in range(1, 11)) and all(q['id'].split('-')[0] == q['s'][0] for q in D['bank'] if q['s'][:2] != '10'))
    check('every question has 3 different options and a page inside its section', all(q['n'] == q['u'] == 3 and T[ix[q['s']]]['at'] <= q['r'][0] < T[ix[q['s']]]['at'] + T[ix[q['s']]]['pages'] for q in D['bank']), [q for q in D['bank'] if not (q['n'] == q['u'] == 3 and T[ix[q['s']]]['at'] <= q['r'][0] < T[ix[q['s']]]['at'] + T[ix[q['s']]]['pages'])])
    ok = True; right = total = 0
    for s in D['log']:
        a, z = [int(x.split('-')[1]) for x in s['asked'].split('/')]; n = z - a + 1; r = n - len(s['missed']); right += r; total += n
        e = [x for x in D['ev'] if x['id'] == s['id']]
        ok &= len(e) == 1 and (e[0]['right'], e[0]['total'], e[0]['score'], e[0]['topic'], e[0]['date']) == (r, n, round(100 * r / n), ix[s['section']], s['date'])
    check('each sheet is one scored session with its own count', ok, D['ev'])
    done = {s['section'] for s in D['log']}; pages = sum(T[ix[k]]['pages'] for k in done)
    check('dashboard: sections done and % of the pages', ev("$('#total').textContent") == f"{len(done)} of 30 sections · {round(100 * pages / 600)}% of the pages", ev("$('#total').textContent"))
    check('dashboard: the questions of the week are the ones answered (not the size of the section)', ev("volPanel && $('#volWeek').textContent") == str(sum(e['total'] for e in D['ev'] if ev(f"diffDays('{e['date']}',todayISO())") < 7)))
    # independent model: mastery of each section after one session, recall, chance, forecast
    one = {e['topic']: e for e in D['ev']}
    if len(one) == len(D['ev']):   # one session per section so far
        num = sum(e['total'] * e['score'] / 100 for e in one.values()); den = sum(e['total'] for e in one.values())
        pbar = (num + 15) / (den + 30); Q = sum(x['q'] for x in T); mu = 0
        for i, x in enumerate(T):
            m, R = pbar, 1
            if i in one:
                e = one[i]; m = (e['total'] * e['score'] / 100 + 4 * pbar) / (e['total'] + 4)
                S = 2 if e['score'] >= 85 else 1.5 if e['score'] >= 70 else 1
                R = 1 / (1 + ev(f"diffDays('{e['date']}',todayISO())") / (9 * S))
            mu += x['q'] / Q * (m * R + (1 - R) / 3)
        f = ev("(()=>{const f=forecast();return [f.mu,f.pass,f.goal,f.sd]})()")
        check('expected score = Σ share × chance, recomputed here', near(f[0], mu), (f[0], mu))
        check('chance to pass and to reach the goal = beta-binomial, recomputed here', near(f[1], bb_tail(60, mu, 6, 42), 1e-5) and near(f[2], bb_tail(60, mu, 6, 51), 1e-5), (f, bb_tail(60, mu, 6, 42)))
        check('with no practice test the overall forecast is the model alone', near(ev("blended().mu"), mu) and ev("blended().n") == 0)
    check('shares add up to 100%, by section and by chapter', near(ev("TOPICS.reduce((a,_,i)=>a+examShare(i).share,0)"), 1) and near(ev("ACS_AREAS.reduce((a,x)=>a+x.share,0)"), 100))
    ev("goView('sr')"); pg.wait_for_timeout(200)
    check('the same expected score on Statistics, the mini card and the model', ev("Math.round(blended().mu*100)+'%'") == ev("$('#fcMiniVal').textContent") and str(ev("Math.round(blended().mu*100)+'%'")) in ev("$('#fcOverall').textContent"))
    check('heat map: a row per chapter and its value is the mean of its sections', ev("document.querySelectorAll('#heatNow .hchap').length") == 10 and ev("""JEPP_CHAPTERS.every((c,k)=>{const h=TOPICS.map((x,i)=>x.chapter===c.n?heatAt(i,todayISO()):null).filter(Boolean).map(x=>x.heat);
        return document.querySelectorAll('#heatNow .hchd b')[k].textContent===(h.length?String(Math.round(h.reduce((a,b)=>a+b,0)/h.length)):'—')})"""))
    ev("openHeat()"); pg.wait_for_timeout(150); check('heat history: 30 sections under 10 chapter rows', ev("[document.querySelectorAll('#heatGrid .hmrow:not(.hmhead):not(.hmchap)').length,document.querySelectorAll('#heatGrid .hmchap').length]") == [30, 10]); ev("closeHeat()")
    nxt = ev("buildPlan(planDay().energy).items.find(x=>x.kind==='topic').i") if ev("Array.isArray(buildPlan(planDay().energy).items)") else ev("topicCands(todayISO(),{minutesFor:()=>({answer:1,review:1})}).sort((a,b)=>b.value/b.per-a.value/a.per).find(x=>x.reason==='new').i")
    started = {T[ix[k]]['ch'] for k in done}; openCh = any(x['ch'] in started and x['code'] not in done for x in T)
    check('the plan finishes the chapter in progress before a new one', not openCh or T[nxt]['ch'] in started, T[nxt])

    # ---------- a session you delete stays deleted; the log never overrides what you did since ----------
    first = D['log'][0]
    ev(f"commit(()=>{{state.events=state.events.filter(e=>e.id!=='{first['id']}');state.statuses[{ix[D['log'][1]['section']]}]='To review'}},'x')"); pg.reload(); pg.wait_for_timeout(350)
    check('a deleted sheet does not come back, a moved card stays where you put it', not ev(f"state.events.some(e=>e.id==='{first['id']}')") and ev(f"state.statuses[{ix[D['log'][1]['section']]}]") == 'To review')

    # ---------- the Questions tab and the practice ----------
    ev("goView('quiz')"); pg.wait_for_timeout(150)
    miss = ev("JEPP_QUESTIONS.filter(q=>questionState(q.id).st==='miss').map(q=>q.id)")
    check('misses listed with where to read', ev("document.querySelectorAll('#qzHard .qzrow').length") == len(miss) and ev("[...document.querySelectorAll('#qzHard small')].every(x=>/p\\. \\d+/.test(x.textContent))"))
    ev0 = ev("state.events.length"); sc0 = ev("state.scores.join()")
    pg.click('#qzMiss')
    for k in range(len(miss)):
        pg.click(f'#quizBody [data-o="{0 if k else 1}"]'); pg.wait_for_timeout(30); pg.click('#quizNext'); pg.wait_for_timeout(30)
    check('the summary counts the right answers and lists the miss', ev("$('#quizTitle').textContent") == f'{len(miss) - 1} of {len(miss)} right' and ev("document.querySelectorAll('.quizmiss').length") == 1)
    pg.click('#quizNext'); pg.wait_for_timeout(100)
    check('right now → fixed; wrong again → still to fix, counted twice', ev(f"{json.dumps(miss)}.map(q=>questionState(q).st).filter(x=>x==='fixed').length") == len(miss) - 1 and ev("Math.max(...JEPP_QUESTIONS.map(q=>questionState(q.id).wrong))") == 2)
    check('a short practice is not a session, and the card keeps its score', ev("state.events.length") == ev0 and ev("state.scores.join()") == sc0)
    pg.click('[data-psec="6B"]')
    for k in range(9): pg.click('#quizBody [data-o="0"]'); pg.wait_for_timeout(15); pg.click('#quizNext'); pg.wait_for_timeout(15)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    last = ev("state.events.at(-1)"); check('8 or more answers in a section are a review with the weight of a repeat (closing half way keeps them)', ev("state.events.length") == ev0 + 1 and (last['right'], last['total'], last['attempt'], last['kind']) == (9, 9, 'repeat', 'review') and ev("state.scores.join()") == sc0, last)
    pg.reload(); pg.wait_for_timeout(300); check('the answers are saved', ev("state.qlog.length") == len(miss) + 9)
    c.close()

    # ---------- stage check: the draw, the test, and what its score does ----------
    c = b.new_context(viewport={'width': 1440, 'height': 900}); pg = page(c); ev = pg.evaluate
    pg.goto(BASE + 'index.html'); pg.wait_for_timeout(350); POOL = ev("stagePool().length")
    check('it draws only from the sections already studied', POOL == len([q for q in D['bank'] if q['s'] in done]) and ev("stagePick(500).length") == POOL and ev("new Set(stagePick(500).map(q=>q.id)).size") == POOL)
    sim = ev("""(()=>{const n=10,R=1500,c={},s={};let bad=0;for(let k=0;k<R;k++){const L=stagePick(n);if(L.length!==n||new Set(L.map(q=>q.id)).size!==n)bad++;const has=new Set();L.forEach(q=>{c[q.id]=(c[q.id]||0)+1;has.add(q.section)});has.forEach(x=>s[x]=(s[x]||0)+1)}
      const rate=st=>{const l=stagePool().filter(q=>q.section==='6B'&&questionState(q.id).st===st);return l.reduce((a,q)=>a+(c[q.id]||0),0)/l.length/R};return {bad,miss:rate('miss'),ok:rate('ok'),all:Object.values(s).every(x=>x===R),seen:Object.keys(c).length}})()""")
    check('every draw has the size asked, no repeats, and every covered section', sim['bad'] == 0 and sim['all'], sim)
    check('missed questions come up clearly more, yet every question can come up', sim['miss'] > 1.8 * sim['ok'] and sim['seen'] == POOL, sim)
    n = ev("""(()=>{const q=stagePool().find(q=>questionState(q.id).st==='ok'),a=stageNeed(q),e=JSON.stringify(state);const t=todayISO();
      state.qlog=[{id:'x',q:q.id,ok:true,date:t,at:1}];const today=stageNeed(q,t);const later=stageNeed(q,addDays(t,20));state=JSON.parse(e);clearModels();return [today,later]})()""")
    check('a question not seen for weeks weighs more than one answered today', n[1] > 2 * n[0], n)
    ev("goView('tests')"); pg.wait_for_timeout(150)
    check('the card is on the Practice tests tab, with sizes that fit the bank', pg.is_visible('#stageGo') and ev("[...document.querySelectorAll('#stageBody [data-sz]')].every(x=>+x.dataset.sz<=stagePool().length)"))
    pg.click('#stageBody [data-sz="10"]'); f0 = ev("[blended().mu,forecast().mu,readiness().checks.find(c=>c.k==='tests').ok,forecastRecord().n]"); sc0 = ev("state.scores.join()"); e0 = ev("state.events.length"); q0 = ev("(state.qlog||[]).length")
    pg.click('#stageGo'); pg.wait_for_timeout(100)
    check('no feedback while answering', pg.locator('#stBody .right, #stBody .wrong, #stBody .yes').count() == 0 and ev("document.querySelectorAll('.stnav button').length") == 10)
    for k in range(4): pg.click('#stBody [data-a="0"]'); pg.click('#stNext')
    pg.click('#stFlag'); pg.reload(); pg.wait_for_timeout(350); ev("goView('tests')"); pg.click('#stageGo'); pg.wait_for_timeout(100)
    check('a reload in the middle loses nothing (answers, mark, place)', ev("document.querySelectorAll('.stnav .done').length") == 4 and ev("document.querySelectorAll('.stnav .flag').length") == 1 and ev("$('#stBody .cur, .stnav .cur').textContent") == '5')
    pg.click('.stnav [data-k="0"]'); pg.click('#stBody [data-a="1"]'); check('an answer can be changed', ev("$('#stBody .sel').dataset.a") == '1'); pg.click('#stBody [data-a="0"]')
    for k in range(4, 8): pg.click(f'.stnav [data-k="{k}"]'); pg.click(f'#stBody [data-a="{0 if k < 7 else 2}"]')
    pg.click('.stnav [data-k="9"]'); pg.click('#stNext'); pg.wait_for_timeout(100)
    check('unanswered questions are announced before finishing', '2 questions' in ev("$('#askbg').textContent")); pg.click('#askYes'); pg.wait_for_timeout(200)
    x = ev("[state.tests.at(-1),state.exams.at(-1)]")
    check('the score goes to the practice tests: 7 of 10, blanks count as wrong', (x[0]['score'], x[0]['q'], x[0]['right'], x[0]['stage']) == (70, 10, 7, True) and sum(t['total'] for t in x[1]['topics']) == 10 and len(x[1]['misses']) == 3, x)
    check('the result shows the sections and the 3 misses with where to read', ev("document.querySelectorAll('#stBody .quizmiss').length") == 3 and '70%' in ev("$('#stBody').textContent")); pg.click('#stNext')
    check('every answer is in the history of its question; no session or card score was made up', ev("state.qlog.length") == q0 + 10 and ev("state.events.length") == e0 and ev("state.scores.join()") == sc0)
    f1 = ev("[blended().mu,forecast().mu,readiness().checks.find(c=>c.k==='tests').ok,forecastRecord().n,blended().n]")
    check('a partial one is evidence for its sections only: not in the blend, the track record or the readiness check', near(f1[0], f1[1]) and f1[1] != f0[1] and f1[2] == f0[2] and f1[3] == 0 and f1[4] == 0, (f0, f1))
    check('its evidence weighs as a repeat', ev("evidenceOf(17,todayISO()).filter(o=>o.src==='exam').every(o=>o.attempt==='repeat')"))
    w = ev("""(()=>{state.tests.push({id:'F',date:todayISO(),q:60,score:88,right:53,exam:'zz',stage:true,cover:0.85,secs:1});clearModels();const r=[blended().n,Math.round(blended().testsAvg*100)];state.tests.pop();clearModels();return r})()""")
    check('60 questions over 80% of the guide count as a complete practice test', w == [1, 88], w)
    check('volume and calendar count its 10 questions, not 60', ev("(()=>{renderVolume();return +$('#volWeek').textContent})()") == sum(e['total'] for e in D['ev']) + 10)
    pl = ev("(()=>{const c=testCand(addDays(todayISO(),9),'medium',settings(),true);return c&&c.n})()"); check('a practice test in the plan has the size of the bank', pl == min(60, POOL), pl)
    check('with today\'s test done the next one is another day, and the interval is a number', 'today' not in ev("$('#tsNext').textContent").lower() and ev("!/\\bN\\b/.test($('#tsNext').textContent)"), ev("$('#tsNext').textContent"))
    ev("goView('dash')"); pg.click('#ptStat'); pg.wait_for_timeout(100); check('the + of the dashboard opens the stage check', pg.is_visible('#stageGo'))
    pg.click('#tsList [data-stage]'); check('a past stage check can be seen again', '70%' in ev("$('#stBody').textContent")); pg.click('#stNext')
    pg.click('#tsList [data-delpt]'); pg.wait_for_timeout(100); check('deleting it takes its section results too; Undo brings both back', ev("[state.tests.length,state.exams.length]") == [0, 0] and (pg.click('#toast button') or True) and ev("[state.tests.length,state.exams.length]") == [1, 1])
    o = ev("normalize(JSON.parse(JSON.stringify(state)))"); check('it survives saving, sync and backup', o['tests'][0]['stage'] and o['exams'][0]['stage'] and o['tests'][0]['cover'] > 0)
    c.close()

    # ---------- the pending stage check in the plan, the order of new sections ----------
    c = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/Los_Angeles'); pg = page(c); ev = pg.evaluate; pg.goto(BASE + 'index.html'); pg.wait_for_timeout(350)
    ev("""(()=>{const T=todayISO(),six=TOPICS.map((x,i)=>i).filter(i=>TOPICS[i].chapter===6);state.tests=[];state.exams=[];state.qlog=[];state.plans=[];state.plan=null;state.paces=[];
      state.events=state.events.filter(e=>six.includes(e.topic)).map(e=>({...e,date:addDays(T,-3)}));state.notes=state.notes.filter(n=>six.includes(n.topic));
      TOPICS.forEach((_,i)=>{if(!six.includes(i)){state.statuses[i]='Todo';state.scores[i]=null}});state.deadline=addDays(T,70);state.lang='en';save();render()})()""")
    PACK = lambda r, m='medium', on='undefined': ev(f"packDay(todayISO(),{r},'{m}',{on}).map(x=>({{k:x.kind,s:x.start,min:x.min,n:x.n,ch:x.ch||0,c:x.i==null?'':TOPICS[x.i].code,r:x.reason}}))")
    fits = lambda d, r: all(any(a <= x['s'] and x['s'] + x['min'] <= z for a, z in r) for x in d) and all(x['s'] + x['min'] <= y['s'] for x, y in zip(d, d[1:]))
    check('a finished chapter has a pending stage check', ev("stagePending().map(x=>[x.ch,x.n])") == [[6, 30]])
    R3 = [[1155, 1215], [1230, 1290], [1305, 1365]]; d = PACK(R3)
    check('it opens the day with 30 questions, and the review of its misses comes right after', (d[0]['k'], d[0]['ch'], d[0]['n'], d[0]['min']) == ('test', 6, 30, 30) and d[1]['k'] == 'reflect' and d[1]['s'] == 1185 and fits(d, R3), d)
    d2 = PACK([[1155, 1185], [1230, 1290]]); check('with a block just long enough for it, the review opens the next one', d2[0]['n'] == 30 and d2[1]['k'] == 'reflect' and d2[1]['s'] == 1230, d2)
    check('its chapter is not reviewed again that day, and the new section is the next of the calendar', [x['c'] for x in d if x['k'] == 'topic'][0] == '7B' and not any(x['c'][:1] == '6' for x in d), d)
    sizes = [next((x['n'] for x in PACK([[1155, 1155 + m]]) if x['k'] == 'test'), 0) for m in (60, 30, 15)]
    check('it shrinks to what fits with its review in the only block', sizes == [30, 20, 10], sizes)
    low, off, lowon = PACK(R3, 'low'), PACK(R3, 'high', 'false'), PACK(R3, 'low', 'true')
    check('low energy or your own choice leaves it out and the reviews due come back; you can also put it in', not any(x['k'] == 'test' for x in low + off) and {'6A', '6B'} <= {x['c'] for x in off} and lowon[0]['k'] == 'test')
    R1 = [[1155, 1335]]; d = PACK(R1, 'high')
    check('a 3-hour block runs straight through: the breaks are yours, between blocks', d[0]['min'] == 30 and {x['k'] for x in d} <= {'test', 'reflect', 'topic', 'notes'} and all(x['s'] + x['min'] == y['s'] for x, y in zip(d, d[1:])) and fits(d, R1), d)
    nw = [x['c'] for x in PACK(R1, 'high', 'false') if x['r'] == 'new']; check('in a long block too, the next section comes first and is finished before another', nw[0] == '7B' and sum(x['n'] for x in PACK(R1, 'high', 'false') if x['c'] == '7B') >= ev("TOPICS.find(x=>x.code==='7B').q") - 4 or nw == ['7B'], nw)
    check('the reviews due are not pushed out by a long new section, and no crumbs of another one are left', {'6A', '6B'} <= {x['c'] for x in PACK(R1, 'high', 'false')} and all(x['n'] >= 10 or x['n'] == ev(f"TOPICS.find(t=>t.code==='{x['c']}').q") for x in PACK(R1, 'high') + PACK(R1, 'high', 'false') if x['k'] == 'topic'))
    check('the error notes are read once a day', sum(x['k'] == 'notes' for x in off) == 1)
    wk = ev("""(()=>{const T=todayISO(),b={};for(let k=0;k<9;k++)b[addDays(T,k)]=[[1140,1200],[1210,1270]];const o=suggestDays(Object.keys(b),b,{});
      return Object.values(o).map(l=>l.map(x=>({k:x.kind,ch:x.ch||0,c:x.i==null?'':TOPICS[x.i].code,r:x.reason,n:x.n})))})()""")
    news = []; [news.append(x['c']) for l in wk for x in l if x['r'] == 'new' and x['c'] not in news]; order = ev("JEPP_ORDER.slice(3)"); tests = [(k, x['ch']) for k, l in enumerate(wk) for x in l if x['k'] == 'test' and x['ch']]
    last7 = max(k for k, l in enumerate(wk) for x in l if x['c'] in ('7B', '7C', '7D') and x['r'] == 'new')
    check('over a week new sections keep the order of the calendar', news == order[:len(news)] and len(news) >= 4, news)
    check('chapter 7, finished during that week, gets its stage check first thing the next day, once', tests[:2] == [(0, 6), (last7 + 1, 7)] and wk[last7 + 1][0]['k'] == 'test' and len({x[1] for x in tests}) == len(tests), (tests, last7))
    check('1 minute a concept question, 1.6 weather reports, 2 calculations and never more; a new section ×1.4', ev("[stagePerQ(6),stagePerQ(8),settings().qph,easeOf(null)]") == [1, 2, 60, 1.4] and near(ev("minutesSplit(TOPICS.findIndex(x=>x.code==='7B'),settings(),null,.5).answer"), 2.24))
    check('the old defaults are replaced once; 40 chosen later stays', ev("[normalize({...JSON.parse(JSON.stringify(state)),settings:{minutes:180,qph:40,testEvery:3}}).settings,normalize({...JSON.parse(JSON.stringify(state)),settings:{minutes:180,qph:40,testEvery:3,qphV:2}}).settings].map(s=>[s.qph,s.testEvery])") == [[60, 7], [40, 3]])
    ev("goView('dash')"); pg.wait_for_timeout(100)
    check("it is highlighted on top of today's list and of the Plan tab, not repeated as a row", ev("$('#stageTop .stpend b').textContent").endswith('Chapter 6') and ev("document.querySelectorAll('#stagePlan .stpend,#sugg [data-pt]').length") in (0, 1) and ev("document.querySelectorAll('#sugg [data-pt]').length") == 0)
    pg.set_viewport_size({'width': 390, 'height': 844}); ev("goView('plan')"); pg.wait_for_timeout(150)
    check('on a phone the card on the Plan tab has the full width', ev("$('#stagePlan .stpend').offsetWidth/$('#pwWeekBox').clientWidth") > 0.9); pg.set_viewport_size({'width': 1440, 'height': 900}); ev("goView('dash')"); pg.wait_for_timeout(150)
    pg.click('#stageTop [data-stday="0"]'); pg.wait_for_timeout(100)
    check('"Not today" takes it out of the plan but not off the list; a reload remembers', ev("todayPlan().items.some(x=>x.kind==='test')") is False and pg.is_visible('#stageTop .stpend.off') and (pg.reload() or pg.wait_for_timeout(300) or True) and pg.is_visible('#stageTop .stpend.off'))
    pg.click('#stageTop [data-stday="1"]'); pg.wait_for_timeout(100); check('and it can be put back', ev("todayPlan().items[0].kind") == 'test')
    ev("(()=>{const T=todayISO(),n=Math.ceil(nowMinutes()/15)*15,b={[T]:[[n,n+120]]};state.plans=[{id:'P',type:'daily',name:'',start:T,active:true,blocks:b,energy:{},items:suggestDays([T],b,{})[T],created:1,updated:1}];save();render()})()")
    a0 = ev("todayPlan().items[0].kind"); pg.click('#stageTop [data-stday="0"]'); pg.wait_for_timeout(150); a1 = ev("[todayPlan().items.some(x=>x.kind==='test'),state.plans[0].stage[todayISO()],normalize(JSON.parse(JSON.stringify(state))).plans[0].stage[todayISO()],todayPlan().items.length>0]")
    check('with a saved plan, today is planned again without it', a0 == 'test' and a1 == [False, False, False, True], (a0, a1))
    pg.click('#stageTop [data-stday="1"]'); pg.wait_for_timeout(150); check('and with it again', ev("todayPlan().items.some(x=>x.kind==='test'&&x.ch===6)"))
    ev("localStorage.setItem(STORE+'-stage',JSON.stringify({ids:JEPP_QUESTIONS.filter(q=>q.section==='6B').slice(0,10).map(q=>q.id),perm:{},ans:{},flag:{},k:0,acc:0}))"); pg.click('#stageTop [data-stgo]'); pg.wait_for_timeout(100)
    check('a test in progress that misses a section of the chapter says so; no size is offered twice', pg.is_visible('.ststale') and ev("(()=>{const l=[...document.querySelectorAll('#stageCard [data-sz]')].map(x=>x.dataset.sz);return new Set(l).size===l.length})()"))
    ev("localStorage.removeItem(STORE+'-stage')")
    ev("(()=>{const r=stageRecord(stagePick(60,6).map(q=>({q:q.id,ok:true})),60);state.tests=[r.test];state.exams=[r.exam];state.qlog=r.qlog;save();render()})()")
    check('done: no longer pending, and its block is done', ev("stagePending().length") == 0 and not pg.is_visible('.stpend') and ev("todayPlan().items.filter(x=>x.kind==='test').every(x=>x.done)"))
    ev("(()=>{state.events.push({id:'rv',date:addDays(todayISO(),0),topic:TOPICS.findIndex(x=>x.code==='6B'),kind:'review',score:90,from:null,to:null,partial:false,demo:false});save();render()})()")
    check('reviewing a section later does not ask for another one', ev("stagePending().length") == 0)
    ev("(()=>{state.tests=[];state.exams=[];state.qlog=[];state.plans=[];state.plan=null;save();render();openWizard({mode:'edit',plan:{id:'Q',type:'daily',name:'',start:todayISO(),active:false,blocks:{[todayISO()]:[[1380,1410],[1415,1535]]},energy:{},items:[]}})})()"); pg.wait_for_timeout(100)
    TIP = lambda r: ev(f"(()=>{{openWizard({{mode:'edit',plan:{{id:'Q',type:'daily',name:'',start:todayISO(),active:false,blocks:{{[todayISO()]:{r}}},energy:{{}},items:[]}}}});return $('.wztips').textContent}})()")
    a, z, n = TIP([[1380, 1425]]), TIP([[1380, 1410]]), TIP([[1380, 1395]])
    check('the time step says how long a complete stage check takes, and warns when the block is short', all('45 min' in x for x in (a, z, n)) and 'all 30' in a and '20 of 30' in z and '10 of 30' in n, (a, z, n))
    TIP([[1380, 1410]])
    pg.click('#wzNext'); pg.wait_for_timeout(100); w0 = ev("document.querySelectorAll('#wzBody .wzit.r-test').length"); pg.click('[data-wzst]'); pg.wait_for_timeout(100); w1 = ev("document.querySelectorAll('#wzBody .wzit.r-test').length"); pg.click('[data-wzst]'); pg.wait_for_timeout(100)
    check('the topics step repeats the warning', '20 of 30' in ev("$('#wzBody .wztips').textContent"))
    check('the topics step has a stage check button per day', [w0, w1, ev("document.querySelectorAll('#wzBody .wzit.r-test').length")] == [1, 0, 1], (w0, w1))
    c.close()

    # ---------- sync: one private Gist, a file per track ----------
    gist = {'files': {}, 'patches': []}
    def gh(r):
        u, m = r.request.url, r.request.method; H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
        if m == 'OPTIONS': return r.fulfill(status=204, headers=H)
        if u.endswith('/user'): return r.fulfill(status=200, body='{"login":"me"}', headers=H)
        if m in ('PATCH', 'POST'):
            f = json.loads(r.request.post_data)['files']; gist['patches'].append(list(f)); gist['files'].update({k: v['content'] for k, v in f.items()})
        body = {'id': 'g1', 'files': {k: {'content': v} for k, v in gist['files'].items()}}
        r.fulfill(status=200, body=json.dumps([body] if 'per_page' in u else body), headers=H)
    c = b.new_context(viewport={'width': 1440, 'height': 900}); c.route('https://api.github.com/**', gh); pg = page(c); ev = pg.evaluate
    pg.goto(BASE + 'index.html'); pg.wait_for_timeout(300); switch(pg, 'sportys'); ev(f"localStorage.removeItem('{JP}')"); ev("syncConnect('ghp_T')"); pg.wait_for_timeout(300)
    A, J = 'ppl-flight-deck.json', 'ppl-flight-deck-jeppesen.json'; sp_cloud = gist['files'][A]
    switch(pg, 'jeppesen'); pg.wait_for_timeout(600)
    check('the Jeppesen track syncs to its own file in the same Gist', J in gist['files'] and json.loads(gist['files'][J])['track'] == 'jeppesen')
    ev("moveCard(4,'Doing')"); pg.wait_for_timeout(1500)
    check("its pushes never write the Sporty's file", gist['files'][A] == sp_cloud and all(len(x) == 1 for x in gist['patches']))
    check('the token never goes to the Gist', 'ghp_T' not in json.dumps(gist['files']))
    c2 = b.new_context(viewport={'width': 1440, 'height': 900}); c2.route('https://api.github.com/**', gh); p2 = page(c2)
    p2.goto(BASE + 'index.html'); p2.evaluate(f"sessionStorage.setItem('ppl-flight-deck-track','jeppesen');localStorage.setItem('{SY}',JSON.stringify({{token:'ghp_T',gistId:'g1',login:'me'}}))"); p2.reload(); p2.wait_for_timeout(700)
    check('a second device gets the cards, with each sheet once', p2.evaluate("state.statuses[4]") == 'Doing' and p2.evaluate("new Set(state.events.map(e=>e.id)).size===state.events.length") and p2.evaluate(f"state.events.filter(e=>e.id.startsWith('jp:')).length") == len(D['log']))
    c.close(); c2.close()

    # ---------- an exam date in the past ----------
    c = b.new_context(viewport={'width': 1440, 'height': 900}); pg = page(c); ev = pg.evaluate
    for tr in ('sportys', 'jeppesen'):
        pg.goto(BASE + 'index.html'); ev(f"sessionStorage.setItem('ppl-flight-deck-track','{tr}')"); pg.reload(); pg.wait_for_timeout(300)
        ev("commit(()=>state.deadline=addDays(todayISO(),-30),'x');goView('sr')"); pg.wait_for_timeout(250)
        check(f'{tr}: exam date passed → no exam line on the charts, nothing drawn left of the axis', ev("document.querySelectorAll('#viewSR .cexam').length") == 0 and ev("[...document.querySelectorAll('#fcChart line,#fcChart circle')].every(l=>+(l.getAttribute('x1')??l.getAttribute('cx'))>=35)"))
    a = ev("(()=>{state.tests=[5,4,3,2,1].map(k=>({id:'t'+k,date:addDays(todayISO(),-k*6),q:60,score:60+k*5}));state.settings.halfLife=7;const x=forecastRecord().mae;state.settings.halfLife=21;return [x,forecastRecord().mae]})()")
    check('the forecast track record follows the half-life setting', a[0] != a[1], a); c.close()

    # ---------- layout ----------
    UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
    DEV = [('desktop', dict(viewport={'width': 2000, 'height': 1190})), ('laptop', dict(viewport={'width': 1440, 'height': 900})), ('small laptop', dict(viewport={'width': 1300, 'height': 800})),
           ('iPad mini', dict(viewport={'width': 744, 'height': 1133}, is_mobile=True, has_touch=True, user_agent=UA)), ('phone', dict(viewport={'width': 402, 'height': 874}, is_mobile=True, has_touch=True, user_agent=UA))]
    BAD = """()=>{const out=[];if(document.documentElement.scrollWidth>innerWidth+1)out.push('page wider than the screen by '+(document.documentElement.scrollWidth-innerWidth));
      const vis=e=>e.offsetParent&&getComputedStyle(e).visibility!=='hidden';
      document.querySelectorAll('.view:not([hidden]) button, header button, #trackBar button').forEach(e=>{if(vis(e)&&e.textContent.trim()&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow==='visible')out.push('text leaves the button: '+e.textContent.slice(0,40))});
      const seen=[...document.querySelectorAll('.view:not([hidden]) > .panel, .view:not([hidden]) > div > .panel')].filter(vis).map(e=>[e,e.getBoundingClientRect()]);
      seen.forEach(([a,r],k)=>seen.slice(k+1).forEach(([z,s])=>{if(!a.contains(z)&&!z.contains(a)&&Math.min(r.right,s.right)-Math.max(r.left,s.left)>3&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>3)out.push('panels overlap: '+(a.id||a.className)+' / '+(z.id||z.className))}));
      const b=document.querySelector('#viewDash:not([hidden]) .board');if(b){const r=b.getBoundingClientRect();document.querySelectorAll('.lane').forEach(l=>{if(l.getBoundingClientRect().bottom>r.bottom+2)out.push('a list leaves the board')})}
      if(/undefined|NaN|\\{[a-zA-Z]+\\}/.test(document.body.innerText))out.push('raw text: '+(document.body.innerText.match(/.{0,20}(undefined|NaN|\\{[a-zA-Z]+\\}).{0,20}/)||[''])[0]);
      return out}"""
    for name, o in DEV:
        c = b.new_context(**o); pg = page(c); pg.goto(BASE + 'index.html'); pg.evaluate("sessionStorage.setItem('ppl-flight-deck-track','jeppesen')"); pg.reload(); pg.wait_for_timeout(300); bad = []
        for lg in ('en', 'pt', 'ja'):
            pg.evaluate(f"document.querySelector('.flag[data-lang={lg}]').click()")
            for v in ('dash', 'plan', 'errors', 'quiz', 'tests', 'sr'):
                pg.evaluate(f"goView('{v}')"); pg.wait_for_timeout(120); bad += [f'{lg} {v}: {x}' for x in pg.evaluate(BAD)]
        check(f'{name}: every tab in 3 languages, nothing overflows, overlaps or shows raw text', not bad, bad); c.close()
    check('no JavaScript error or browser pop-up anywhere', not errs, errs)
    b.close()
ok = sum(r[1] for r in results)
for n, g, d in results: print(('PASS ' if g else 'FAIL ') + n + ('' if g else f'\n      → {d}'))
print(f'\n{ok}/{len(results)} Jeppesen tests passed\n')
sys.exit(0 if ok == len(results) else 1)
