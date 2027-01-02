/* ===== module StageCheckModel (js/model/stage-check.js) — Jeppesen track =====
   public: stagePool, stageChapters, stageNeed, stagePick, stageMix, stageRecord, fullTests, testSize, STAGE_SIZES, CHAPTER_Q, stagePending,
           stagePerQ, stageFit
   A practice test made here, with the questions of the sections already studied. It grows with the question bank.

   WHICH QUESTIONS (need × size, balanced)
     need of a question = miss × time × section
       miss     3 wrong the last time · 1.8 wrong before, right now · 1 never wrong
       time     1 + days since the last answer ÷ 14 (at most 3) · 0.4 when it was answered today
       section  (1.5 − chance of a right answer today) × 1.2 when its review is due
     places per section: half by its size, half by the sum of its questions' need, at least 1 each when there is room, never more
     than it has. Inside a section the questions are drawn at random without replacement, each in proportion to its need
     (Efraimidis–Spirakis: the largest random^(1/need)). Then everything is shuffled: sections and answer options.
     So what you miss, what is due and what you have not seen for long comes more, and nothing covered is left out.

   WHAT THE SCORE DOES
     every stage check   is a practice test in your list, trend and calendar; each answer goes to its question; each section gets
                         right/total as evidence with the weight of a repeat (0.3: you have seen these questions)
     a complete one      60 questions covering at least 80% of the guide: also counts in the blended forecast, its error, the
                         calibration and the readiness check, like any practice test (and then its section results are
                         left out of the model part, so it never counts twice)
   WHEN ONE IS PENDING
     a chapter with all its sections studied, until a stage check has asked something from each of them. It opens the next study
     session (Schedule.packDay, buildPlan), as long as you want it that day: low energy leaves it out, and so does "Not today";
     it stays pending and comes back in the next session.
     time     one question = (60 ÷ questions per hour) × the mean difficulty of the sections × your pace, never over the exam's 2 min
     size     30 questions for a chapter, 60 for a general one, or the most (45, 30, 20, 10) that fit in the block

     a partial one never enters those: 20 questions about two sections say nothing about the rest of the exam. */
const StageCheckModel = (() => {
  const STAGE_SIZES = [10, 20, 30, 45, 60],
    FULL_Q = 60,
    /* the check of one finished chapter is a light sample: it finds the gaps, the general ones measure if you are ready */
    CHAPTER_Q = 30,
    FULL_COVER = 0.8;
  const BANK = typeof JEPP_QUESTIONS !== 'undefined' ? JEPP_QUESTIONS : [];
  const studied = code => {
    const i = sectionIndex(code);
    return state.events.some(e => e.topic === i && e.kind !== 'move' && !e.partial);
  };
  /* the questions of the sections already studied; chapter: only that one */
  function stagePool(chapter) {
    const ok = {};
    return BANK.filter(
      q =>
        (ok[q.section] ??= studied(q.section)) &&
        (!chapter || JEPP_SECTIONS[sectionIndex(q.section)].chapter === chapter)
    );
  }
  const stageChapters = () => [...new Set(stagePool().map(q => JEPP_SECTIONS[sectionIndex(q.section)].chapter))];
  function stageNeed(q, today = todayISO()) {
    const s = questionState(q.id),
      last = questionResults(q.id).at(-1),
      days = last ? Math.max(0, diffDays(last.date, today)) : 28,
      m = srModel(sectionIndex(q.section)),
      miss = s.st === 'miss' ? 3 : s.st === 'fixed' ? 1.8 : 1,
      time = days ? Math.min(3, 1 + days / 14) : 0.4,
      due = m.over != null && m.over >= 0;
    return miss * time * (1.5 - chanceAt(m, today)) * (due ? 1.2 : 1);
  }
  const shuffle = (a, rnd) => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  function stagePick(n, chapter, rnd = Math.random) {
    const by = new Map();
    stagePool(chapter).forEach(q => {
      if (!by.has(q.section)) by.set(q.section, []);
      by.get(q.section).push({ q, w: stageNeed(q) });
    });
    const secs = [...by.values()].map(list => ({ list, need: list.reduce((a, x) => a + x.w, 0), k: 0 })),
      size = secs.reduce((a, s) => a + s.list.length, 0),
      need = secs.reduce((a, s) => a + s.need, 0);
    n = Math.min(n, size);
    secs.forEach(s => (s.want = n * (0.5 * (s.list.length / size) + 0.5 * (s.need / need))));
    if (n >= secs.length) secs.forEach(s => (s.k = 1));
    /* one place at a time to the section furthest below what it should have */
    for (let left = n - secs.reduce((a, s) => a + s.k, 0); left > 0; left--)
      secs.filter(s => s.k < s.list.length).reduce((a, s) => (s.want - s.k > a.want - a.k ? s : a)).k++;
    return shuffle(
      secs.flatMap(s =>
        s.list
          .map(x => ({ q: x.q, r: Math.pow(rnd(), 1 / x.w) }))
          .sort((a, b) => b.r - a.r)
          .slice(0, s.k)
          .map(x => x.q)
      ),
      rnd
    );
  }
  /* what a scope holds: { total, miss, old (7+ days without seeing it), ok } */
  function stageMix(list) {
    const out = { total: list.length, miss: 0, old: 0, ok: 0 };
    list.forEach(q => {
      const last = questionResults(q.id).at(-1);
      out[questionState(q.id).st === 'miss' ? 'miss' : last && diffDays(last.date, todayISO()) >= 7 ? 'old' : 'ok']++;
    });
    return out;
  }
  /* the practice test and the result by section of a finished stage check.
     answers: [{ q: id, ok }] · secs: time spent · returns { test, exam, qlog } ready to be added to the data */
  function stageRecord(answers, secs, date = todayISO()) {
    const id = 'stage-' + uid(),
      total = answers.length,
      right = answers.filter(a => a.ok).length,
      secOf = a => sectionIndex(BANK.find(q => q.id === a.q).section),
      by = {};
    answers.forEach(a => {
      const r = (by[secOf(a)] ??= { i: secOf(a), total: 0, right: 0, wrong: 0, seconds: null });
      r.total++;
      r[a.ok ? 'right' : 'wrong']++;
    });
    const topics = Object.values(by),
      cover = topics.reduce((a, x) => a + examShare(x.i).share, 0);
    return {
      test: {
        id: uid(),
        date,
        q: total,
        score: Math.round((100 * right) / total),
        right,
        exam: id,
        stage: true,
        cover,
        secs,
      },
      exam: {
        id: uid(),
        examId: id,
        date,
        platform: 'Stage check',
        mode: 'full',
        coverage: 'complete',
        stage: true,
        total,
        right,
        wrong: total - right,
        topics,
        misses: answers.filter(a => !a.ok).map(a => ({ i: secOf(a), qid: a.q, tags: [] })),
        importedAt: Date.now(),
      },
      qlog: answers.map(a => ({ id: uid(), q: a.q, ok: a.ok, date, at: Date.now() })),
    };
  }
  /* the tests that say something about the whole exam (all of them on the Sporty's track) */
  const fullTests = upTo => scoredTests(upTo).filter(x => !x.stage || (x.q >= FULL_Q && x.cover >= FULL_COVER));
  /* questions of a practice test in a plan: 60, or the ones available on the Jeppesen track */
  const testSize = () => (JEPP ? Math.min(FULL_Q, stagePool().length) : FULL_Q);
  /* chapters finished and not tested since, the longest waiting first: [{ ch, n, since }]. sim (planning a week): { seen: questions of
     each section placed on earlier days, done: chapters tested on them }. Repeating a section later does not ask for another one. */
  function stagePending(sim) {
    if (!JEPP) return [];
    const inBank = new Set(BANK.map(q => q.section)),
      firstDay = i => {
        const ds = state.events
          .filter(
            e =>
              e.topic === i &&
              e.kind !== 'move' &&
              !e.partial &&
              (!e.proj || (sim && (sim.seen[i] || 0) > TOPICS[i].q - NEW_LEFT))
          )
          .map(e => e.date)
          .sort();
        return ds[0] || null;
      };
    return JEPP_CHAPTERS.flatMap(c => {
      if (sim && sim.done.has(c.n)) return [];
      const ids = JEPP_SECTIONS.map((_, i) => i).filter(i => JEPP_SECTIONS[i].chapter === c.n),
        days = ids.map(firstDay);
      if (days.includes(null)) return [];
      const since = days.sort().at(-1);
      if ((state.exams || []).some(x => x.stage && x.date >= since && ids.every(i => x.topics.some(y => y.i === i))))
        return [];
      /* a chapter finished later in the week being planned has no questions here yet: its estimated size */
      const real = ids.every(i => inBank.has(JEPP_SECTIONS[i].code)) || !sim,
        n = Math.min(CHAPTER_Q, real ? stagePool(c.n).length : ids.reduce((a, i) => a + TOPICS[i].q, 0));
      return n >= STAGE_SIZES[0] ? [{ ch: c.n, n, since }] : [];
    }).sort((a, b) => a.since.localeCompare(b.since) || a.ch - b.ch);
  }
  /* minutes per question of a stage check about a chapter (0 = everything covered) */
  function stagePerQ(ch, st = settings()) {
    const pool = ch ? [] : stagePool(),
      ids = ch
        ? JEPP_SECTIONS.map((_, i) => i).filter(i => JEPP_SECTIONS[i].chapter === ch)
        : pool.map(q => sectionIndex(q.section)),
      w = ids.map(i => (ch ? TOPICS[i].q : 1)),
      W = w.reduce((a, x) => a + x, 0);
    const diff = W ? ids.reduce((a, i, k) => a + w[k] * TOPICS[i].diff * paceFactor(i), 0) / W : 1;
    return Math.min(2, (60 / st.qph) * diff);
  }
  /* how many of its n questions fit in cap minutes, at per minutes each: all of them or a round number; 0 = not even 10 */
  const stageFit = (n, per, cap) =>
    [n, ...STAGE_SIZES.filter(x => x < n).reverse()].find(x => Math.ceil(x * per - 1e-9) <= cap) || 0;
  return {
    stagePending,
    stagePerQ,
    stageFit,
    STAGE_SIZES,
    CHAPTER_Q,
    stagePool,
    stageChapters,
    stageNeed,
    stagePick,
    stageMix,
    stageRecord,
    fullTests,
    testSize,
  };
})();
const {
  stagePending,
  stagePerQ,
  stageFit,
  STAGE_SIZES,
  CHAPTER_Q,
  stagePool,
  stageChapters,
  stageNeed,
  stagePick,
  stageMix,
  stageRecord,
  fullTests,
  testSize,
} = StageCheckModel;
