/* ===== module QuestionsView (js/views/questions.js) — Jeppesen track =====
   public: renderQuestions, openChapter
   The Questions tab: what was answered in the test guide (from the photos) and here, question by question; the ones you get
   wrong with where to read about them; and a practice dialog with our own questions (one per question of the guide).
   Practice answers go to state.qlog one by one, as you give them. A practice of 8 questions or more in a section is also
   logged as a review with the attempt "repeat" (weight 0.3: you have seen these before), so it counts for the streak and
   the volume, while the card keeps the score of your first attempts. Fewer than 8 is not a review (SpacedRepetition). */
const QuestionsView = (() => {
  const BANK = typeof JEPP_QUESTIONS !== 'undefined' ? JEPP_QUESTIONS : [];
  const open = new Set(); /* chapters shown with their sections */
  let first = true;
  const readTxt = b => t('qzRead').replace('{p}', b.read[0]).replace('{h}', b.read[1]);
  const tone = p => (p >= GOAL ? 'good' : p >= 70 ? 'mid' : 'low');

  function renderQuestions() {
    const all = BANK.map(b => ({ ...b, ...questionState(b.id), first: (questionResults(b.id)[0] || {}).ok })),
      done = all.filter(q => q.n),
      miss = all.filter(q => q.st === 'miss'),
      cs = chapterStats(),
      kpi = (v, l) => `<div><b>${v}</b><span>${esc(l)}</span></div>`;
    if (first) cs.forEach(c => c.done && open.add(c.n));
    first = false;
    $('#qzMiss').textContent = tf('qzMissN', miss.length);
    $('#qzMiss').disabled = !miss.length;
    $('#qzAll').disabled = !all.length;
    $('#qzKpis').innerHTML =
      kpi(done.length, t('qzDone')) +
      kpi(done.length ? Math.round((100 * done.filter(q => q.first).length) / done.length) + '%' : '—', t('qzRight')) +
      kpi(miss.length, t('qzOpen')) +
      kpi(all.filter(q => q.st === 'fixed').length, t('qzFixed')) +
      kpi(`${cs.reduce((a, c) => a + c.done, 0)}/${TOPICS.length}`, t('qzCovered'));
    /* wrong last time first, then the ones missed most often */
    const hard = all
      .filter(q => q.wrong)
      .sort((a, b) => (b.st === 'miss') - (a.st === 'miss') || b.wrong - a.wrong || b.wrong / b.n - a.wrong / a.n);
    $('#qzHard').innerHTML = hard.length
      ? hard
          .slice(0, 12)
          .map(
            q =>
              `<button type="button" class="qzrow" data-q="${q.id}"><b class="qzt ${q.st}">${q.id}</b><span class="qzq">${esc(q.q)}<small>${esc(readTxt(q))}</small></span><em>${esc(t('qzWrongN').replace('{w}', q.wrong).replace('{n}', q.n))}</em></button>`
          )
          .join('')
      : `<div class="muted">${esc(t('qzHardNone'))}</div>`;
    $('#qzLegend').innerHTML = ['ok', 'fixed', 'miss', 'new']
      .map(k => `<span><i class="qzt ${k}"></i>${esc(t('qzL_' + k))}</span>`)
      .join('');
    $('#qzChapters').innerHTML = cs.map(c => chapterHTML(c, all)).join('');
    const df = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' });
    $('#qzSheets').innerHTML =
      sheets()
        .map(
          x =>
            `<div class="qzsheet"><span>${esc(df.format(parse(x.date)))}</span><b>${esc(TOPICS[x.i].name)}</b><span>${x.right}/${x.total}</span><em class="sc-${tone((100 * x.right) / x.total)}">${Math.round((100 * x.right) / x.total)}%</em></div>`
        )
        .join('') || '<div class="muted">—</div>';
  }
  function chapterHTML(c, all) {
    const on = open.has(c.n);
    return `<div class="qzchap" id="qzc-${c.n}"><button type="button" class="qzchead" data-ch="${c.n}" aria-expanded="${on}"><b>${c.n} · ${esc(c.name)}</b><span>${c.done}/${c.ids.length}</span>${c.pct == null ? '' : `<em class="sc-${tone(c.pct)}">${c.right}/${c.total} · ${c.pct}%</em>`}<i><u style="width:${(100 * c.read) / c.pages}%"></u></i></button>${on ? c.ids.map(i => sectionHTML(i, all)).join('') : ''}</div>`;
  }
  function sectionHTML(i, all) {
    const x = TOPICS[i],
      qs = all.filter(q => q.section === x.code),
      v = state.scores[i];
    return `<div class="qzsec"><div class="qzshead"><span class="qzsname">${esc(x.name)}</span><span class="muted">${esc(sizeLabel(i))}</span>${v == null ? `<span class="muted">${esc(t('qzNoQ'))}</span>` : `<em class="sc-${tone(v)}">${v}%</em>`}${qs.length ? `<button type="button" class="linkbtn" data-psec="${x.code}">${esc(t('qzPicSec'))}</button>` : ''}</div>${qs.length ? `<div class="qztiles">${qs.map(q => `<button type="button" class="qzt ${q.st}" data-q="${q.id}" title="${esc(q.q)}" aria-label="${esc(`${q.id}: ${t('qzL_' + q.st)}`)}">${q.id.split('-')[1]}</button>`).join('')}</div>` : ''}</div>`;
  }
  function openChapter(n) {
    first = false;
    open.add(n);
    goView('quiz');
    $('#qzc-' + n)?.scrollIntoView({ block: 'start' });
  }

  /* ---------- practice ---------- */
  let run = null; /* { list, k, answered: [{ q, section, ok }], done } */
  const shuffle = a => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  function start(list, keepOrder) {
    if (!list.length) return;
    run = { list: keepOrder ? list : shuffle([...list]), k: 0, answered: [], done: false };
    ask1();
    quizDialog.open('#quizBody button');
  }
  function ask1() {
    const b = run.list[run.k];
    run.picked = false;
    $('#quizTitle').textContent = `${run.k + 1} / ${run.list.length}`;
    $('#quizSub').textContent = `${b.id} · ${TOPICS[sectionIndex(b.section)].name} · ${b.acs}`;
    $('#quizBody').innerHTML = `<p class="quizq" lang="en">${esc(b.q)}</p><div class="quizopts" lang="en">${shuffle(
      b.options.map((o, k) => ({ o, k }))
    )
      .map(x => `<button type="button" data-o="${x.k}">${esc(x.o)}</button>`)
      .join('')}</div><div id="quizWhy" role="status"></div>`;
    $('#quizNext').hidden = true;
    $('#quizNext').textContent = t(run.k + 1 < run.list.length ? 'qzNext' : 'qzFinish');
  }
  function answer(k) {
    if (run.picked) return;
    run.picked = true;
    const b = run.list[run.k],
      ok = k === 0;
    run.answered.push({ q: b.id, section: b.section, ok });
    state.qlog = [...(state.qlog || []), { id: uid(), q: b.id, ok, date: todayISO(), at: Date.now() }];
    save();
    document.querySelectorAll('#quizBody [data-o]').forEach(x => {
      x.disabled = true;
      x.classList.toggle('right', x.dataset.o === '0');
      x.classList.toggle('wrong', !ok && +x.dataset.o === k);
    });
    $('#quizWhy').innerHTML =
      `<p class="${ok ? 'yes' : 'no'}">${esc(ok ? t('qzYes') : t('qzNo').replace('{a}', b.options[0]))}</p><p lang="en">${esc(b.why)}</p><p class="muted">${esc(readTxt(b))}</p>`;
    $('#quizNext').hidden = false;
    $('#quizNext').focus();
  }
  function next() {
    if (run.done) return quizDialog.close();
    if (++run.k < run.list.length) return ask1();
    run.done = true;
    const r = run.answered.filter(x => x.ok).length,
      bad = run.list.filter(b => run.answered.some(x => x.q === b.id && !x.ok));
    $('#quizTitle').textContent = t('qzSum').replace('{r}', r).replace('{n}', run.answered.length);
    $('#quizSub').textContent = '';
    $('#quizBody').innerHTML = bad
      .map(
        b =>
          `<p class="quizmiss"><b>${b.id}</b> <span lang="en">${esc(b.q)}</span><small>${esc(readTxt(b))}</small></p>`
      )
      .join('');
    $('#quizNext').textContent = t('qzCloseBtn');
  }
  /* closing at any point keeps what was answered */
  function finish() {
    const by = {};
    run.answered.forEach(x => (by[x.section] ??= []).push(x));
    const big = Object.entries(by).filter(([, l]) => l.length >= REP_MIN_N);
    run = null;
    if (!big.length) return render();
    commit(() => {
      big.forEach(([code, l]) => {
        const right = l.filter(x => x.ok).length;
        state.events.push({
          id: uid(),
          date: todayISO(),
          topic: sectionIndex(code),
          kind: 'review',
          from: null,
          to: null,
          score: Math.round((100 * right) / l.length),
          partial: false,
          demo: false,
          total: l.length,
          right,
          attempt: 'repeat',
        });
      });
    }, t('qzLogged'));
  }
  const quizDialog = modal('#quizbg', { close: '#quizClose', onClose: finish });
  $('#quizNext').onclick = next;
  $('#quizBody').addEventListener('click', e => {
    const b = e.target.closest('[data-o]');
    if (b && !b.disabled) answer(+b.dataset.o);
  });
  $('#qzAll').onclick = () => start(BANK);
  $('#qzMiss').onclick = () => start(BANK.filter(b => questionState(b.id).st === 'miss'));
  $('#viewQuiz').addEventListener('click', e => {
    const q = e.target.closest('[data-q]'),
      s = e.target.closest('[data-psec]'),
      c = e.target.closest('[data-ch]');
    if (q) start(BANK.filter(b => b.id === q.dataset.q));
    else if (s) start(BANK.filter(b => b.section === s.dataset.psec));
    else if (c) {
      const n = +c.dataset.ch;
      if (!open.delete(n)) open.add(n);
      renderQuestions();
      $(`[data-ch="${n}"]`).focus();
    }
  });
  return { renderQuestions, openChapter };
})();
const { renderQuestions, openChapter } = QuestionsView;
