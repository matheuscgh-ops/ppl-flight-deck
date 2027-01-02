/* ===== module StageCheckView (js/views/stage-check.js) — Jeppesen track =====
   public: renderStage, openStage, stageBanner
   The Stage check card on the Practice tests tab (what it will draw from, size, start) and the test itself: no feedback
   until the end, answers can be changed, questions flagged and visited in any order. The test in progress is kept in this
   browser, so closing the page or locking the phone loses nothing. The rules are in StageCheckModel. */
const StageCheckView = (() => {
  const KEY = STORE + '-stage';
  let scope = 0 /* 0 = everything covered, else a chapter */,
    size = 0 /* 0 = the suggested one */,
    run = null /* { ids, perm: { id: [option order] }, ans: { id: option }, flag: { id: true }, k, acc, since } */,
    clock = null;
  const load = () => {
    try {
      const r = JSON.parse(localStorage.getItem(KEY));
      return r && Array.isArray(r.ids) && r.ids.every(id => JEPP_QUESTIONS.some(q => q.id === id)) ? r : null;
    } catch (e) {
      return null;
    }
  };
  const store = r => {
    try {
      if (r) localStorage.setItem(KEY, JSON.stringify({ ...r, since: 0, acc: spent(r) }));
      else localStorage.removeItem(KEY);
    } catch (e) {}
  };
  const spent = r => r.acc + (r.since ? Date.now() - r.since : 0);
  const mmss = ms => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const qOf = id => JEPP_QUESTIONS.find(q => q.id === id);

  /* ---------- the card ---------- */
  function renderStage() {
    const box = $('#stageCard');
    box.hidden = !JEPP;
    if (!JEPP) return;
    const chs = stageChapters();
    if (scope && !chs.includes(scope)) scope = 0;
    const pool = stagePool(scope),
      n = Math.min(size || suggested(), pool.length),
      saved = load(),
      m = stageMix(pool),
      seg = (list, cur, attr) =>
        `<div class="seg stseg">${list.map(([v, l]) => `<button type="button" data-${attr}="${v}" class="${v === cur ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
    if (!pool.length) {
      $('#stageBody').innerHTML = `<p class="muted">${esc(t('stEmpty'))}</p>`;
      return;
    }
    const most = Math.min(60, pool.length),
      sizes = [...STAGE_SIZES.filter(x => x < most), most],
      done = stagePending(),
      /* the test in progress was started before a chapter now pending was finished */
      stale =
        saved &&
        done.find(c =>
          JEPP_SECTIONS.some(s => s.chapter === c.ch && !saved.ids.some(id => qOf(id).section === s.code))
        );
    $('#stageBody').innerHTML =
      (done.length
        ? `<p class="stready">${esc(t('stChapDone').replace('{c}', done.map(c => c.ch).join(', ')))}</p>`
        : '') +
      `<div class="stagerow"><span class="flabel">${esc(t('stScope'))}</span>${seg([[0, t('stAll')], ...(chs.length > 1 ? chs.map(c => [c, t('stChap').replace('{c}', c)]) : [])], scope, 'sc')}</div>` +
      `<div class="stagerow"><span class="flabel">${esc(t('stSize'))}</span>${seg(
        sizes.map(x => [x, String(x)]),
        n,
        'sz'
      )}</div>` +
      `<p class="muted">${esc(
        t('stMix')
          .replace('{n}', m.total)
          .replace('{s}', new Set(pool.map(q => q.section)).size)
          .replace('{m}', m.miss)
          .replace('{o}', m.old)
      )}</p>` +
      (stale ? `<p class="ststale">${esc(t('stStale').replace('{c}', stale.ch))}</p>` : '') +
      `<div class="mbtns"><button type="button" class="primary" id="stageGo">${esc(t(saved ? 'stResume' : 'stStart').replace('{n}', saved ? Object.keys(saved.ans).length + '/' + saved.ids.length : n))}</button>${saved ? `<button type="button" id="stageDrop">${esc(t('stDrop'))}</button>` : ''}</div>`;
  }
  /* a chapter (chosen, or the only one studied) gets a light sample; everything covered, a full test */
  const suggested = () => (scope || stageChapters().length === 1 ? CHAPTER_Q : 60);
  /* ch, n: the chapter and the size the plan asked for */
  function openStage(ch, n) {
    scope = ch && stageChapters().length > 1 ? ch : 0;
    size = n && [...STAGE_SIZES, Math.min(60, stagePool(scope).length)].includes(n) ? n : 0;
    goView('tests');
    renderStage();
    $('#stageCard').scrollIntoView({ block: 'start' });
    $('#stageGo')?.focus();
  }

  /* the pending stage check, on top of today's list and of the Plan tab: start it, or leave it for another day */
  function stageBanner() {
    const p = JEPP && stagePending()[0];
    if (!p || examPhase() === 'lastday') return '';
    const T = todayPlan(),
      it = T.items.find(x => x.kind === 'test' && !x.done),
      n = (it && it.n) || p.n,
      min = Math.round(n * stagePerQ(p.ch));
    return `<div class="stpend${it ? '' : ' off'}"><span><b>${esc(t('stPend').replace('{c}', p.ch))}</b><small>${esc(
      t(it ? 'stPendFirst' : 'stPendOff')
        .replace('{n}', n)
        .replace('{t}', fmtMin(min))
    )}</small></span><button type="button" class="primary" data-stgo="${p.ch}" data-stn="${n}">${esc(t('stPendGo'))}</button><button type="button" data-stday="${it ? 0 : 1}">${esc(t(it ? 'stPendSkip' : 'stPendAdd'))}</button></div>`;
  }
  /* in or out for today: in the suggestion, or in the saved plan that drives today (only today is planned again) */
  function setStageDay(on) {
    const T = todayPlan(),
      d = todayISO();
    if (T.source === 'suggested') {
      state.plan = { ...planDay(), stage: on, ...(on ? {} : { test: false }) };
      save();
      render();
      return;
    }
    commit(
      () => {
        const p = state.plans.find(x => x.id === T.plan.id);
        p.stage = { ...(p.stage || {}), [d]: on };
        p.items = p.items.filter(x => !(x.date === d && x.kind === 'test' && !itemDone(x)));
        refreshPlans(d);
      },
      t(on ? 'stPendAdded' : 'stPendSkipped')
    );
    if (on && !todayPlan().items.some(x => x.kind === 'test' && !x.done)) toast(t('stPendNoRoom'));
  }
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-stgo]'),
      day = e.target.closest('[data-stday]');
    if (go) openStage(+go.dataset.stgo, +go.dataset.stn);
    else if (day) setStageDay(day.dataset.stday === '1');
  });

  /* ---------- the test ---------- */
  function begin() {
    run = load();
    if (!run) {
      const list = stagePick(Math.min(size || suggested(), stagePool(scope).length), scope);
      run = { ids: list.map(q => q.id), perm: {}, ans: {}, flag: {}, k: 0, acc: 0, since: 0 };
      list.forEach(q => (run.perm[q.id] = [0, 1, 2].sort(() => Math.random() - 0.5)));
    }
    run.since = Date.now();
    draw();
    stageDialog.open('#stBody [data-a]');
    clearInterval(clock);
    clock = setInterval(() => run && ($('#stClock').textContent = mmss(spent(run))), 1000);
  }
  function draw() {
    const q = qOf(run.ids[run.k]);
    store(run);
    $('#stTitle').textContent = `${run.k + 1} / ${run.ids.length}`;
    $('#stClock').textContent = mmss(spent(run));
    $('#stBody').innerHTML =
      `<p class="quizq" lang="en">${esc(q.q)}</p><div class="quizopts" lang="en">${run.perm[q.id]
        .map(
          o =>
            `<button type="button" data-a="${o}" class="${run.ans[q.id] === o ? 'sel' : ''}" aria-pressed="${run.ans[q.id] === o}">${esc(q.options[o])}</button>`
        )
        .join('')}</div>` +
      `<div class="stnav">${run.ids.map((id, k) => `<button type="button" data-k="${k}" class="${id in run.ans ? 'done' : ''}${run.flag[id] ? ' flag' : ''}${k === run.k ? ' cur' : ''}" aria-label="${k + 1}">${k + 1}</button>`).join('')}</div>`;
    $('#stPrev').disabled = !run.k;
    $('#stPrev').textContent = t('stPrev');
    $('#stFlag').textContent = t(run.flag[q.id] ? 'stUnflag' : 'stFlag');
    $('#stFlag').hidden = $('#stPrev').hidden = false;
    const all = run.ids.every(id => id in run.ans);
    $('#stNext').textContent = t(run.k + 1 < run.ids.length ? 'qzNext' : 'stFinish');
    $('#stFinish').hidden = run.k + 1 === run.ids.length || !all;
    $('#stFinish').textContent = t('stFinish');
  }
  async function finish() {
    const left = run.ids.filter(id => !(id in run.ans)).length;
    if (left && !(await ask(t('stLeft').replace('{n}', left), t('stFinish')))) return;
    const rec = stageRecord(
      run.ids.map(id => ({ q: id, ok: run.ans[id] === 0 })),
      Math.round(spent(run) / 1000)
    );
    run = null;
    store(null);
    clearInterval(clock);
    commit(() => {
      state.tests = [...(state.tests || []), rec.test];
      state.exams = [...(state.exams || []), rec.exam];
      state.qlog = [...(state.qlog || []), ...rec.qlog];
    }, t('stSaved'));
    showResult(rec.test, rec.exam);
  }
  /* the result: right after the test, or later from the list of tests */
  function showResult(test, exam) {
    run = null;
    const full = fullTests().some(x => x.id === test.id),
      cls = p => (p >= GOAL ? 'good' : p >= 70 ? 'mid' : 'low');
    $('#stTitle').textContent = t('stResult');
    $('#stClock').textContent = test.secs ? mmss(test.secs * 1000) : '';
    $('#stBody').innerHTML =
      `<div class="stscore sc-${cls(test.score)}"><b>${test.score}%</b><span>${test.right}/${test.q}</span></div>` +
      `<p class="muted">${esc(t(full ? 'stFullNote' : 'stPartNote'))}</p>` +
      `<div class="stsecs">${exam.topics
        .slice()
        .sort((a, b) => a.i - b.i)
        .map(
          x =>
            `<div class="qzsheet"><b>${esc(TOPICS[x.i].name)}</b><span>${x.right}/${x.total}</span><em class="sc-${cls((100 * x.right) / x.total)}">${Math.round((100 * x.right) / x.total)}%</em></div>`
        )
        .join('')}</div>` +
      exam.misses
        .map(x => qOf(x.qid))
        .filter(Boolean)
        .map(
          q =>
            `<div class="quizmiss"><p><b>${q.id}</b> <span lang="en">${esc(q.q)}</span></p><p class="yes" lang="en">${esc(q.options[0])}</p><p lang="en">${esc(q.why)}</p><small>${esc(t('qzRead').replace('{p}', q.read[0]).replace('{h}', q.read[1]))}</small></div>`
        )
        .join('');
    $('#stPrev').hidden = $('#stFlag').hidden = $('#stFinish').hidden = true;
    $('#stNext').textContent = t('qzCloseBtn');
    stageDialog.open('#stNext');
    $('#stagebg .modal').scrollTop = 0;
  }
  const stageDialog = modal('#stagebg', {
    close: '#stClose',
    /* closing pauses: the clock stops and the test waits in the card */
    onClose: () => {
      clearInterval(clock);
      if (run) store(run);
      run = null;
      renderStage();
    },
  });
  $('#stBody').addEventListener('click', e => {
    if (!run) return;
    const a = e.target.closest('[data-a]'),
      k = e.target.closest('[data-k]');
    if (a) run.ans[run.ids[run.k]] = +a.dataset.a;
    else if (k) run.k = +k.dataset.k;
    else return;
    draw();
    if (a) $(`#stBody [data-a="${a.dataset.a}"]`).focus();
  });
  $('#stPrev').onclick = () => {
    run.k--;
    draw();
  };
  $('#stFlag').onclick = () => {
    const id = run.ids[run.k];
    if (run.flag[id]) delete run.flag[id];
    else run.flag[id] = true;
    draw();
  };
  $('#stNext').onclick = () => {
    if (!run) return stageDialog.close();
    if (run.k + 1 < run.ids.length) {
      run.k++;
      draw();
    } else finish();
  };
  $('#stFinish').onclick = finish;
  $('#stageCard').addEventListener('click', async e => {
    const sc = e.target.closest('[data-sc]'),
      sz = e.target.closest('[data-sz]');
    if (sc) {
      scope = +sc.dataset.sc;
      size = 0;
    } else if (sz) size = +sz.dataset.sz;
    else if (e.target.closest('#stageGo')) return begin();
    else if (e.target.closest('#stageDrop')) {
      if (!(await ask(t('stDropAsk'), t('stDrop')))) return;
      store(null);
    } else return;
    renderStage();
  });
  $('#tsList').addEventListener('click', e => {
    const b = e.target.closest('[data-stage]');
    if (!b) return;
    const x = state.tests.find(y => y.id === b.dataset.stage),
      ex = x && (state.exams || []).find(y => y.examId === x.exam);
    if (ex) showResult(x, ex);
  });
  return { renderStage, openStage, stageBanner };
})();
const { renderStage, openStage, stageBanner } = StageCheckView;
