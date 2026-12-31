/* ===== module JeppesenData (js/model/jeppesen.js) =====
   public: sectionIndex, applyLog, jeppDefault, questionResults, questionState, chapterStats, sheets, sizeLabel, unitOf, askedOf
   The Jeppesen track's own rules (see core/track.js). Nothing here runs on the Sporty's track, except sizeLabel, unitOf
   and askedOf, which every screen uses to show or add up sizes:
     unitOf(i)     what a card is worth in the progress bar: its questions (Sporty's) or its pages in the theory book
     sizeLabel(i)  "158 q", or "19 pages" on the Jeppesen track
     askedOf(e)    questions answered in a session: the topic's bank (Sporty's), the session's own count (Jeppesen) */
const JeppesenData = (() => {
  /* the transcribed sessions and the questions exist only in the personal app */
  const LOG = typeof JEPP_LOG !== 'undefined' ? JEPP_LOG : [],
    BANK = typeof JEPP_QUESTIONS !== 'undefined' ? JEPP_QUESTIONS : [];
  const sectionIndex = code => JEPP_SECTIONS.findIndex(s => s.code === code);
  const num = id => +id.split('-')[1];
  /* '6-5/6-37' → ['6-5', …, '6-37'] */
  function askedIds(range) {
    const [a, b] = range.split('/'),
      ch = a.split('-')[0];
    return Array.from({ length: num(b) - num(a) + 1 }, (_, k) => `${ch}-${num(a) + k}`);
  }
  /* Adds the transcribed sessions that a copy of the data does not have yet. It is part of normalize(), so it is the same on every
     device and never counts as a change of yours (updatedAt stays): a device that was away cannot win a sync with it.
     A session already there is left alone, whatever you did with the card since; one you deleted stays deleted. */
  function applyLog(s) {
    LOG.forEach(x => {
      const i = sectionIndex(x.section);
      if (i < 0 || s.deleted[x.id] || s.events.some(e => e.id === x.id)) return;
      const total = askedIds(x.asked).length,
        right = total - Object.keys(x.missed).length,
        score = Math.round((100 * right) / total),
        newer = s.events.some(e => e.topic === i && e.date > x.date);
      s.events.push({
        id: x.id,
        date: x.date,
        topic: i,
        kind: s.events.some(e => e.topic === i && e.kind !== 'move' && e.date < x.date) ? 'review' : 'study',
        from: null,
        to: null,
        score,
        partial: false,
        demo: false,
        total,
        right,
        attempt: 'first',
      });
      if (!newer) {
        s.scores[i] = score;
        if (STATUS.includes(x.status)) s.statuses[i] = x.status;
      }
      Object.entries(x.missed).forEach(([q, letter]) => {
        const id = `jn:${x.date}:${q}`,
          b = BANK.find(y => y.id === q);
        if (b && !s.deleted[id] && !s.notes.some(n => n.id === id))
          s.notes.push({
            id,
            topic: i,
            date: x.date,
            text: `${q}${letter === '?' ? '' : ` (marked ${letter})`}: ${b.q} → ${b.options[0]}. ${b.why} (Theory book, PDF p. ${b.read[0]}: ${b.read[1]})`,
          });
      });
    });
    return s;
  }
  /* the first time: an empty board. The two tracks are walled off: no session, score, note, pace or practice test comes from
     the Sporty's track, so no statistic of one can move the other. Only the exam date, the language and the Settings
     (choices, not results) are copied, once; nothing is ever written there. */
  function jeppDefault() {
    let o = {};
    try {
      o = JSON.parse(localStorage.getItem('ppl-flight-deck-v13')) || {};
    } catch (e) {}
    return {
      track: TRACK,
      statuses: TOPICS.map(x => x.status),
      scores: TOPICS.map(() => null),
      events: [],
      tests: [],
      settings: o.settings,
      deadline: o.deadline,
      lang: o.lang,
      updatedAt: 0,
    };
  }
  /* every result of question id, oldest first: { date, ok, src: 'book' | 'app' } */
  function questionResults(id) {
    const out = [];
    LOG.forEach(x => {
      if (state.events.some(e => e.id === x.id) && askedIds(x.asked).includes(id))
        out.push({ date: x.date, ok: !(id in x.missed), src: 'book', at: 0 });
    });
    (state.qlog || []).forEach(r => r.q === id && out.push({ date: r.date, ok: r.ok, src: 'app', at: r.at }));
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  }
  /* new: never answered · miss: the last answer was wrong · fixed: right now, wrong before · ok: never wrong */
  function questionState(id) {
    const r = questionResults(id),
      wrong = r.filter(x => !x.ok).length;
    return {
      n: r.length,
      wrong,
      st: !r.length ? 'new' : !r[r.length - 1].ok ? 'miss' : wrong ? 'fixed' : 'ok',
    };
  }
  /* per chapter: its sections, how many were studied, and right / asked of the first attempts */
  function chapterStats() {
    return JEPP_CHAPTERS.map(c => {
      const ids = JEPP_SECTIONS.map((s, i) => i).filter(i => JEPP_SECTIONS[i].chapter === c.n);
      let right = 0,
        total = 0,
        done = 0,
        pages = 0,
        read = 0;
      ids.forEach(i => {
        const ev = state.events.filter(e => e.topic === i && e.kind !== 'move' && e.score != null);
        pages += JEPP_SECTIONS[i].pages;
        if (ev.length) {
          done++;
          read += JEPP_SECTIONS[i].pages;
        }
        ev.forEach(e => {
          if (e.total > 0 && e.attempt !== 'repeat' && e.attempt !== 'after') {
            right += e.right;
            total += e.total;
          }
        });
      });
      return { ...c, ids, done, pages, read, right, total, pct: total ? Math.round((100 * right) / total) : null };
    });
  }
  /* the sheets already recorded, newest first: { id, date, i, right, total } */
  const sheets = () =>
    LOG.filter(x => state.events.some(e => e.id === x.id))
      .map(x => {
        const total = askedIds(x.asked).length;
        return { ...x, i: sectionIndex(x.section), total, right: total - Object.keys(x.missed).length };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i);
  const unitOf = i => (JEPP ? TOPICS[i].pages : TOPICS[i].q);
  const sizeLabel = i => (JEPP ? tf('pagesN', TOPICS[i].pages) : tf('qn', TOPICS[i].q));
  const askedOf = e => (JEPP ? e.total || TOPICS[e.topic].known || 0 : TOPICS[e.topic].q);
  return {
    sectionIndex,
    applyLog,
    jeppDefault,
    questionResults,
    questionState,
    chapterStats,
    sheets,
    sizeLabel,
    unitOf,
    askedOf,
  };
})();
const {
  sectionIndex,
  applyLog,
  jeppDefault,
  questionResults,
  questionState,
  chapterStats,
  sheets,
  sizeLabel,
  unitOf,
  askedOf,
} = JeppesenData;
