/* ===== module Policy (js/model/policy.js) =====
   public: ENERGY, energyOf, doneOn, topicCands, testCand, selectCands, orderCands, hardnessOf, minChunk, NEW_LEFT, COVER_DAYS
   The ONE place that decides what is worth studying. The daily suggestion (buildPlan), the plan with times (packDay),
   the weekly plan (suggestDays) and Refresh plan all take their candidates and values from here; only how the chosen
   work is laid out differs (one list vs time blocks).

   ================= WHAT A TOPIC IS WORTH TODAY =================
     risk_i  = 60 × share_i × (1 − p_exam_i)
               questions of the FAA test LIKELY MISSED from topic i if you do not study it again: share_i = its official
               share of the test (Config.examShare), p_exam_i = chance of a right answer on exam day (mastery × recall,
               recall still falling until then). It is NOT an expected score gain: the app does not model how much a
               session teaches — only where misses are likely. Mastery already carries every low score and recent miss,
               so nothing else adds a "weak" or "difficult" penalty on top.
     value of a chunk of n questions = risk_i × min(1, n / n_ref) × timing
       n_ref = the session the topic needs now (a review sample sized by mastery, a 10-question diagnostic, or one
       40-question session): doing it addresses the topic's risk for now; a smaller chunk counts in proportion
       timing (each from a different fact, never the same evidence twice):
         × 1.2   review due by spaced repetition (or misses imported in an "errors only" test)
         × 1.25  left undone in a plan during the last 7 days (or moved by Refresh plan)
         × 2.5   Jeppesen track: a new section of a chapter already started (finish the chapter before the next one)
         × 0.8   new material in the final stretch (8–21 days); none at all in the last week
     coverage: each day the 2 topics untouched longest (14 days or more, or never; the highest risk first among
       equals) are raised to at least the day's median value per minute, so small, rarely tested or hard topics keep
       coming back instead of waiting forever — 2 a day, so they rotate in without crowding out the reviews due.
     area floor (a week): fair share of area a = its official share × (1 − its average p); an area whose minutes so far
       are under half its fair share of the week's minutes gets its best topic raised to the median value per minute;
       the two areas furthest below their share have that topic placed first that day.
     The choice is by value per minute (a fractional knapsack: values are linear in n, so taking the densest first and
     cutting the last one to fit is the best use of the time), never past the time you gave.

   ================= ENERGY (same rules in the daily list and the calendar) =================
     low     no practice test (unless one is overdue by 2+ days or you added it); chunks of at most 20 questions;
             easiest first; hard topics stay in, as guided examples or a concept review instead of a timed set
     medium  chunks of at most 40 questions (one question-bank session); most valuable first
     high    chunks of at most 40 questions; hardest first, while you are fresh
     Energy never changes the time you gave, the minutes per question or the value of a topic.

   ================= ACTIVITY (how to study the chunk) =================
     newQ        new questions                     new material, or practice with enough evidence
     concept     review the concept, then new q    mastery under 60% or a miss while recall was high (understanding)
     guided      guided examples                   the same as concept, on low energy
     retrieval   recall without notes              a review due, or a miss after a long gap (forgetting)
     fluency     fluency drill (timed)             mastery at or above your goal, but slower than your usual pace
     diagnostic  a short diagnostic (10 q)         a score with no sample (or under 10 questions) behind it      */
const Policy = (() => {
  const SESSION = 40,
    COVER_DAYS = 14,
    COVER_PER_DAY = 2,
    T_DUE = 1.2,
    T_PENDING = 1.25,
    T_NEW_STRETCH = 0.8,
    T_CHAPTER = 2.5,
    /* Jeppesen: fewer questions than this left of a new section do not make a block of their own */
    NEW_LEFT = 5,
    TEST_VALUE = 60;
  const ENERGY = {
    low: { test: false, chunk: 20, order: 'easy' },
    medium: { test: true, chunk: 40, order: 'value' },
    high: { test: true, chunk: 40, order: 'hard' },
  };
  const energyOf = mode => ENERGY[mode] || ENERGY.medium;
  /* topics already done on a date: a session logged that day, or a topic block of a plan ticked that day */
  function doneOn(date) {
    const s = new Set(
      state.events
        .filter(e => e.date === date && (e.kind === 'study' || e.kind === 'review') && !e.proj)
        .map(e => e.topic)
    );
    (state.plans || []).forEach(p =>
      (p.items || []).forEach(it => {
        if (it.date === date && it.kind === 'topic' && it.check) s.add(it.i);
      })
    );
    return s;
  }
  /* the last day you touched a topic: a review, a scored result, a ticked plan block or the Kanban "done today" */
  function lastTouch(i, date, m) {
    let d = m.last || (m.obs && m.obs.date) || '';
    (state.plans || []).forEach(p =>
      (p.items || []).forEach(it => {
        if (it.kind === 'topic' && it.i === i && it.check && it.date < date && it.date > d) d = it.date;
      })
    );
    const ck = (state.cardChecks || {})[i];
    if (ck && ck < date && ck > d) d = ck;
    return d || null;
  }
  /* the most frequent tags of the misses imported in the last 30 days (e.g. "TAF"), at most 2 */
  function missTags(i, date) {
    const from = addDays(date, -30),
      c = {};
    (state.exams || []).forEach(x => {
      if (x.date < from || x.date > date) return;
      (x.misses || []).forEach(q => {
        if (q.i === i) (q.tags || []).forEach(tg => (c[tg] = (c[tg] || 0) + 1));
      });
    });
    return Object.entries(c)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(x => x[0]);
  }
  const hardnessOf = c => (c.kind === 'test' ? 99 : (1 - (c.p ?? 0.5)) * (c.diff || 1));
  /* the smallest chunk worth doing: minQ questions or 10 minutes (the whole topic when it is smaller); a practice test
     is done whole — only one you added yourself may be cut to what fits (never under 5 questions) */
  const minChunk = (c, minQ) =>
    c.kind === 'test'
      ? c.manual
        ? Math.min(c.n, 5)
        : c.n
      : /* a new Jeppesen section may be split, so the next one never jumps ahead of it; a review is never
           refused for being as short as it was planned */
        Math.min(
          c.full,
          Math.max(JEPP ? (c.reason === 'new' ? 0 : Math.min(minQ, c.nRef)) : minQ, Math.ceil(10 / c.per))
        );
  function activityOf(m, reason, E, i, status) {
    const mast = m.mastery;
    if (reason === 'new' && !m.obs && !m.reps.length) return E.order === 'easy' ? 'concept' : 'newQ';
    if (m.confLevel === 'low' && (m.obs || m.p != null) && reason !== 'new') return 'diagnostic';
    if ((!m.prior && mast < 0.6) || m.diag === 'understanding') return E.order === 'easy' ? 'guided' : 'concept';
    if (reason === 'due' || m.diag === 'forgetting') return 'retrieval';
    if (!m.prior && mast * 100 >= GOAL && paceFactor(i) > 1.2) return 'fluency';
    return 'newQ';
  }
  /* every topic worth a place on date, with its chunk size, minutes and value.
     opts: mode (energy), carry (topics moved by Refresh), done (topics already done that day), minutesFor (i, m, p) →
     { answer, review } minutes per question, withReview (minutes per question include the review of misses) */
  function topicCands(date, opts) {
    const E = energyOf(opts.mode),
      phase = examPhase(date),
      final = ['week', 'lastday'].includes(phase),
      lastDay = phase === 'lastday',
      weakBelow = phase === 'normal' || phase === 'after' ? 70 : GOAL,
      xDay = state.deadline > date ? state.deadline : date,
      missed = typeof missedTopics === 'function' ? missedTopics(date) : new Set(),
      carry = opts.carry || new Set(),
      out = [];
    /* chapters of the book with at least one section studied by then */
    const started = new Set(
      JEPP ? state.events.filter(e => e.kind !== 'move' && e.date <= date).map(e => TOPICS[e.topic].chapter) : []
    );
    TOPICS.forEach((x, i) => {
      const m = srModel(i, date, true),
        status = state.statuses[i],
        isNew = ['Todo', 'Doing'].includes(status),
        /* a section still being read for the first time goes on as new, it is not a review */
        reading = JEPP && isNew && opts.seen && opts.seen[i] && opts.seen[i] <= x.q - NEW_LEFT,
        due = !reading && m.reps.length && m.over != null && m.over >= 0,
        weak = !m.prior && !isNew && m.mastery * 100 < weakBelow,
        seenNew = (opts.seen && opts.seen[i]) || 0,
        last = lastTouch(i, date, m),
        /* studied today counts as touched today */
        idle = opts.done && opts.done.has(i) ? 0 : last ? diffDays(last, date) : Infinity;
      let reason = carry.has(i)
        ? 'carried'
        : due
          ? 'due'
          : weak
            ? 'weak'
            : m.tracked && !m.reps.length && !m.obs
              ? 'nodata'
              : isNew &&
                  (JEPP ? seenNew <= x.q - NEW_LEFT || !seenNew : seenNew < x.q) &&
                  ((JEPP && seenNew) || !(m.last && diffDays(m.last, date) < 2))
                ? 'new'
                : idle >= COVER_DAYS
                  ? 'coverage'
                  : /* an area of the test left behind this week brings back its topics not studied in the last 2 days */
                    opts.areaShort && opts.areaShort.includes(examShare(i).area) && idle >= 2
                    ? 'coverage'
                    : null;
      if (!reason) return;
      /* the stage check of the day already asks about this chapter; the reviews of every other one stay */
      if (opts.skipChapter && x.chapter === opts.skipChapter && reason !== 'new') return;
      if (final && reason === 'new' && !m.obs && !m.reps.length) return;
      if (lastDay && reason === 'nodata') return;
      const pNow = chanceAt(m, date),
        pExam = chanceAt(m, xDay),
        sh = examShare(i),
        risk = 60 * sh.share * (1 - pExam),
        activity = activityOf(m, reason, E, i, status);
      /* nRef = the session this topic needs (a review sample, a diagnostic, or one 40-question session); energy and the
         last day may make the chunk smaller */
      const nRef = Math.max(
          1,
          Math.min(
            x.q,
            reason === 'due' || reason === 'carried'
              ? reviewSize(i, m)
              : activity === 'diagnostic'
                ? 10
                : reason === 'new'
                  ? Math.min(SESSION, x.q - seenNew)
                  : SESSION
          )
        ),
        n = Math.max(1, Math.min(nRef, E.chunk, lastDay ? 20 : SESSION));
      const timing =
        (due || m.examMisses ? T_DUE : 1) *
        (missed.has(i) || reason === 'carried' ? T_PENDING : 1) *
        (reason === 'new' && started.has(x.chapter) ? T_CHAPTER : 1) *
        (reason === 'new' && phase === 'stretch' ? T_NEW_STRETCH : 1);
      const t = opts.minutesFor(i, m, pNow),
        per = opts.withReview ? t.answer + t.review : t.answer;
      /* why: the main reasons, each backed by data that exists */
      const why = [];
      if (m.obs)
        why.push(
          m.obs.total > 0
            ? { k: 'last', right: m.obs.right, total: m.obs.total, src: m.obs.src }
            : { k: 'lastPct', p: m.obs.p, src: m.obs.src }
        );
      else if (m.p != null) why.push({ k: 'sportys', p: m.p });
      if (m.examMisses) why.push({ k: 'examMisses', n: m.examMisses.n, tags: missTags(i, date) });
      else {
        const tg = missTags(i, date);
        if (tg.length) why.push({ k: 'missTags', tags: tg });
      }
      if (due && !m.examMisses) why.push({ k: 'due', d: m.over });
      if (!m.prior && (weak || m.mastery < 0.6)) why.push({ k: 'mastery', p: Math.round(m.mastery * 100) });
      if (m.diag) why.push({ k: m.diag });
      if (missed.has(i) || reason === 'carried') why.push({ k: 'pending' });
      if (reason === 'coverage' || (idle >= COVER_DAYS && idle !== Infinity)) why.push({ k: 'idle', d: idle });
      if (reason === 'new' && !m.obs) why.push({ k: 'newMat' });
      why.push({ k: 'share', s: sh.share, est: sh.estimated, area: sh.area });
      out.push({
        kind: 'topic',
        i,
        n,
        full: JEPP && reason === 'new' ? x.q - seenNew : x.q,
        reason,
        /* left undone on an earlier day and moved by Refresh plan: placed before anything else */
        forced: reason === 'carried',
        activity,
        done: !!(opts.done && opts.done.has(i)),
        per,
        review: t.review,
        answer: t.answer,
        diff: diffOf(i),
        p: pNow,
        pExam,
        risk,
        timing,
        idle,
        nRef,
        value: risk * Math.min(1, n / nRef) * timing,
        why,
        conf: m.confLevel,
        unknownN: m.unknownN,
        date,
      });
    });
    /* Jeppesen: new sections come in the order of the study calendar, a chapter already started before the others. Only the next
       three are candidates, each worth a little less per minute than the one before it, so the order always holds. */
    if (JEPP) {
      const rank = c => (started.has(TOPICS[c.i].chapter) ? 0 : 100) + JEPP_ORDER.indexOf(JEPP_SECTIONS[c.i].code),
        fresh = out.filter(c => c.reason === 'new').sort((a, b) => rank(a) - rank(b)),
        next = fresh.slice(0, 3),
        per = c => c.n * c.per,
        top = Math.max(0, ...next.map(c => c.value / per(c)));
      /* dens = that worth per minute, kept when a chunk is trimmed: the last section gives way first, never the next one */
      next.forEach((c, k) => {
        c.dens = top * Math.pow(0.97, k);
        c.value = per(c) * c.dens;
      });
      /* rotation: the two most valuable reviews due are placed before any new material, so a long section never pushes them out */
      if (top)
        out
          .filter(c => c.reason === 'due' && !c.done)
          .sort((a, b) => b.value / per(b) - a.value / per(a))
          .slice(0, COVER_PER_DAY)
          .forEach((c, k) => {
            c.dens = Math.max(c.value / per(c), top * (1.1 - k * 0.02));
            c.value = per(c) * c.dens;
          });
      fresh.slice(3).forEach(c => out.splice(out.indexOf(c), 1));
    }
    /* coverage: the 2 topics idle longest (14+ days, or never studied — the highest risk first) are worth at least
       the median value per minute of the day; 2 a day, so they rotate in without crowding out the reviews due.
       (measured on the full minutes, answering + review, so the daily list and the calendar lift the same topics) */
    const full = c => c.n * (c.answer + c.review),
      dens = out.map(c => c.value / full(c)).sort((a, b) => a - b),
      med = dens.length ? dens[Math.floor(dens.length / 2)] : 0;
    out
      .filter(c => c.idle >= COVER_DAYS && c.value / full(c) < med && !(JEPP && c.reason === 'new'))
      .sort((a, b) => b.idle - a.idle || b.risk - a.risk || a.i - b.i)
      .slice(0, COVER_PER_DAY)
      .forEach(c => {
        c.value = med * full(c);
        c.covered = true;
      });
    /* area floor (weekly plans): an ACS area that got less than half its fair share of the week's time so far has its
       most valuable topic lifted to the median too, so no area of the test is left out for a whole week */
    let forcedAreas = 0;
    (opts.areaShort || []).forEach(a => {
      const c = out
        .filter(x => examShare(x.i).area === a && !x.done && !(JEPP && x.reason === 'new'))
        .sort((x, y) => y.value / full(y) - x.value / full(x))[0];
      if (!c) return;
      if (c.value / full(c) < med) c.value = med * full(c);
      c.floor = true;
      /* the two areas furthest below their share (that have a topic to study) are placed first that day */
      if (forcedAreas < 2) {
        c.forced = true;
        forcedAreas++;
      }
    });
    return out;
  }
  /* the practice test of the day, when one is due (or added by hand), as a candidate; null otherwise */
  /* Jeppesen: a stage check. One pending for a finished chapter comes first; otherwise the periodic one. Medium and high energy
     include it, low does not, and opts.on (true / false) is your own choice for that day. It is sized to opts.cap minutes. */
  function stageCand(date, mode, st, withReview, opts) {
    const man = date === todayISO() && typeof manualTest === 'function' && manualTest(date),
      pend = stagePending(opts.sim)[0],
      testsToday = (state.tests || []).some(x => x.date === date),
      tw = testWhy(date, st),
      want = man || (opts.on ?? energyOf(mode).test);
    if (examPhase(date) === 'lastday' && !man) return null;
    const ask = pend || tw.due || man;
    if (!testsToday && !(ask && want)) return null;
    const live = pend && want,
      done = testsToday && !live,
      ch = live ? pend.ch : 0,
      size = live ? pend.n : testSize();
    if (size < 10) return null;
    const ids = TOPICS.map((_, i) => i).filter(i =>
        ch ? TOPICS[i].chapter === ch : state.events.some(e => e.topic === i)
      ),
      p = ids.length
        ? ids.reduce((a, i) => a + chanceAt(srModel(i, date, true), date), 0) / ids.length
        : blended(date).mu,
      answer = stagePerQ(ch, st),
      review = (1 - p) * st.reviewMin,
      per = withReview ? answer + review : answer,
      n = done || !opts.cap ? size : stageFit(size, per, opts.cap);
    if (!n) return null;
    return {
      kind: 'test',
      ch,
      forced: true,
      manual: !!man,
      n,
      full: size,
      reason: ch ? 'stage' : tw.due ? tw.reason : man ? 'testManual' : 'test',
      activity: 'test',
      done,
      per,
      review,
      answer,
      diff: 1,
      p,
      value: TEST_VALUE,
      why: [],
      date,
    };
  }
  function testCand(date, mode, st, withReview, opts = {}) {
    if (JEPP) return stageCand(date, mode, st, withReview, opts);
    const E = energyOf(mode),
      lastDay = examPhase(date) === 'lastday',
      testsToday = (state.tests || []).filter(x => x.date === date).length,
      tw = testWhy(date, st),
      man = date === todayISO() && typeof manualTest === 'function' && manualTest(date);
    if (testSize() < 10) return null;
    if (!(testsToday || (tw.due && !lastDay) || man)) return null;
    if (!(E.test || testsToday || tw.overdue >= 2 || man)) return null;
    const mu = blended(date).mu,
      answer = (60 / st.qph) * 1.1,
      review = (1 - mu) * st.reviewMin;
    return {
      kind: 'test',
      forced: man || (!E.test && tw.overdue >= 2),
      manual: !!man,
      n: testSize(),
      full: testSize(),
      reason: tw.due ? tw.reason : man ? 'testManual' : 'test',
      activity: 'test',
      done: !!testsToday,
      per: withReview ? answer + review : answer,
      review,
      answer,
      diff: 1.1,
      p: mu,
      value: TEST_VALUE,
      why: [],
      date,
    };
  }
  /* choose within cap minutes: densest value per minute first, each chunk cut to what still fits (never under its
     smallest chunk); minQ = smallest chunk in questions. Returns copies with n set. */
  function selectCands(cands, cap, minQ) {
    const pick = [];
    let left = cap;
    cands
      .slice()
      .sort((a, b) => (b.forced ? 1 : 0) - (a.forced ? 1 : 0) || b.value / (b.n * b.per) - a.value / (a.n * a.per))
      .forEach(c => {
        const fit = Math.floor((left + 1e-9) / c.per),
          n = Math.min(c.n, fit);
        if (!n || n < minChunk(c, minQ)) return;
        const used = Math.ceil(n * c.per - 1e-9);
        if (used > left) return;
        pick.push({ ...c, n, value: (c.value * n) / c.n });
        left -= used;
      });
    return pick;
  }
  /* the order inside a day or a block, by energy: low → easiest first (a warm-up), medium → most valuable per minute
     first, high → hardest first; a practice test always opens the session (it is the most tiring) */
  function orderCands(list, mode) {
    const o = energyOf(mode).order,
      key = c =>
        o === 'easy'
          ? -hardnessOf(c)
          : o === 'hard'
            ? hardnessOf(c)
            : c.value / Math.max(0.1, (c.n || 1) * (c.per || 1));
    /* Jeppesen: reviews due before new material, and new sections in the order they were given (the study calendar) */
    const late = c => (JEPP && c.reason === 'new' ? 1 : 0);
    return list
      .slice()
      .sort(
        (a, b) =>
          (b.kind === 'test') - (a.kind === 'test') ||
          late(a) - late(b) ||
          (late(a) ? b.dens - a.dens : key(b) - key(a))
      );
  }
  return {
    ENERGY,
    energyOf,
    doneOn,
    topicCands,
    testCand,
    selectCands,
    orderCands,
    hardnessOf,
    minChunk,
    NEW_LEFT,
    COVER_DAYS,
  };
})();
const {
  ENERGY,
  energyOf,
  doneOn,
  topicCands,
  testCand,
  selectCands,
  orderCands,
  hardnessOf,
  minChunk,
  NEW_LEFT,
  COVER_DAYS,
} = Policy;
