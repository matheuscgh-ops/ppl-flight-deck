/* ===== module Track (js/core/track.js) =====
   public: TRACK, JEPP, JEPP_CHAPTERS, JEPP_SECTIONS, JEPP_ORDER, setTrack
   What the study is organised by. Two tracks, each with its own cards, history, plans and statistics:
     sportys    the 28 topics of the Sporty's question bank (the original app)
     jeppesen   the sections of the Jeppesen "FAA Airman Knowledge Private Pilot Test Guide" (10 chapters, 30 sections)
   The track is read once, before everything else, and decides TOPICS (see Config), the storage key and the Gist file, so
   every screen and every formula works on either track, each on its own data only (tests/test_jeppesen.py checks it). Switching
   reloads the page. The app always opens on Jeppesen; Sporty's is one tap away and lasts for that visit.
   The demo has the Sporty's track only.

   SIZES, three different things:
     pages   the section's length in the theory book (Jeppesen Private Pilot textbook, counted from its PDF): what a card
             weighs in the progress bar. `at` is its first page in the PDF, for "read more" references.
     n       how many questions the section has in the test guide, filled in only when it is known (from your photos).
     q       a rough number of questions, from the section's pages in the test guide (about 4 a page), used ONLY inside
             the model, to weigh a section in the plan and the forecast. Never shown as a number of questions. */
const Track = (() => {
  const KEY = 'ppl-flight-deck-track',
    IDS = ['sportys', 'jeppesen'];
  function readTrack() {
    if (BUILD.demo) return 'sportys';
    /* the tab chosen in this visit (it survives a reload); every new visit opens on Jeppesen, the main resource */
    let v = null;
    try {
      v = sessionStorage.getItem(KEY);
    } catch (e) {}
    /* a file made with Save HTML opens on the track it was saved from (Sporty's data has no mark) */
    if (!IDS.includes(v))
      try {
        const o = JSON.parse(document.getElementById('embedded').textContent);
        if (o && Array.isArray(o.statuses)) v = o.track || 'sportys';
      } catch (e) {}
    return IDS.includes(v) ? v : 'jeppesen';
  }
  const TRACK = readTrack(),
    JEPP = TRACK === 'jeppesen';
  function setTrack(id) {
    if (!IDS.includes(id) || id === TRACK || BUILD.demo) return;
    try {
      sessionStorage.setItem(KEY, id);
    } catch (e) {}
    location.reload();
  }
  const JEPP_CHAPTERS = [
    [1, 'Discovering Aviation'],
    [2, 'Airplane Systems'],
    [3, 'Aerodynamic Principles'],
    [4, 'The Flight Environment'],
    [5, 'Communication and Flight Information'],
    [6, 'Meteorology for Pilots'],
    [7, 'Interpreting Weather Data'],
    [8, 'Airplane Performance'],
    [9, 'Navigation'],
    [10, 'Applying Human Factors Principles'],
  ].map(([n, name]) => ({ n, name }));
  /* code, name, first page in the PDF, pages there, pages in the test guide (the last section of a chapter is estimated
     from its theory pages), difficulty (see PlanModel.diffOf), ASA Prepware chapters with the same questions, n */
  const JEPP_SECTIONS = [
    ['1A', 'Pilot Training', 15, 22, 11, 0.8, ['Regulations']],
    ['1B', 'Aviation Opportunities', 37, 22, 2, 0.8, ['Regulations']],
    ['1C', 'Introduction to Human Factors', 59, 23, 11, 0.8, ['Human Factors']],
    ['2A', 'Airplanes', 83, 18, 13, 1, ['Regulations', 'Aircraft Systems']],
    ['2B', 'The Powerplant and Related Systems', 101, 30, 15, 1, ['Aircraft Systems']],
    ['2C', 'Flight Instruments', 131, 35, 17, 1, ['Flight Instruments']],
    ['3A', 'Four Forces of Flight', 167, 19, 5, 1, ['Aerodynamics']],
    ['3B', 'Stability', 186, 21, 6, 1, ['Aerodynamics']],
    ['3C', 'Aerodynamics of Maneuvering Flight', 207, 21, 10, 1, ['Aerodynamics']],
    ['4A', 'Safety of Flight', 229, 11, 20, 1, ['Airspace and Airport Operations', 'Regulations']],
    ['4B', 'Airports', 240, 26, 14, 1.3, ['Airspace and Airport Operations']],
    [
      '4C',
      'Aeronautical Charts',
      266,
      13,
      8,
      1.3,
      ['Enroute Flight and Navigation', 'Airspace and Airport Operations'],
    ],
    ['4D', 'Airspace', 279, 28, 14, 1.3, ['Airspace and Airport Operations', 'Regulations']],
    ['5A', 'ATC Services', 307, 19, 7, 1, ['Airspace and Airport Operations']],
    ['5B', 'Radio Procedures', 326, 18, 10, 1, ['Airspace and Airport Operations']],
    ['5C', 'Sources of Flight Information', 344, 15, 7, 0.8, ['Enroute Flight and Navigation']],
    ['6A', 'Basic Weather Theory', 360, 15, 2, 1, ['Weather'], 4],
    ['6B', 'Weather Patterns', 375, 19, 9, 1, ['Weather'], 33],
    ['6C', 'Weather Hazards', 394, 18, 9, 1, ['Weather'], 32],
    ['7B', 'Aviation Weather Reports and Forecasts', 416, 16, 10, 1.6, ['Weather Service'], 31],
    ['7C', 'Graphic Weather Products', 432, 17, 4, 1.6, ['Weather Service']],
    ['7D', 'Sources of Weather Information', 449, 14, 7, 1, ['Weather Service']],
    ['8A', 'Predicting Performance', 464, 21, 15, 2, ['Aircraft Performance']],
    ['8B', 'Weight and Balance', 485, 19, 9, 2, ['Aircraft Performance']],
    ['8C', 'Flight Computers', 504, 17, 8, 2, ['Enroute Flight and Navigation', 'Aircraft Performance']],
    ['9A', 'Pilotage and Dead Reckoning', 522, 19, 10, 2, ['Enroute Flight and Navigation']],
    ['9B', 'VOR Navigation', 541, 17, 4, 1.6, ['Enroute Flight and Navigation']],
    ['9C', 'Satellite Navigation — GPS', 558, 20, 10, 1.6, ['Enroute Flight and Navigation']],
    ['10A', 'Aviation Physiology', 579, 19, 12, 0.8, ['Human Factors']],
    ['10B', 'Single-Pilot Resource Management', 598, 28, 14, 0.8, ['Human Factors']],
  ].map(([code, title, at, pages, guide, diff, asa, n]) => ({
    code,
    chapter: parseInt(code, 10),
    title,
    name: `${code} · ${title}`,
    at,
    pages,
    /* about 4 questions a page after the summary page (6A and 6B, the sections counted so far, fit it) */
    q: n || Math.max(4, (guide - 1) * 4),
    known: n || null,
    diff,
    asa,
    score: null,
    status: 'Todo',
  }));
  /* the order new sections are suggested in: the one of the study calendar (plano/index.html); what the calendar leaves out is last */
  const JEPP_ORDER =
    '6A 6B 6C 7B 7C 7D 2A 2B 2C 3A 3B 3C 4A 4B 4C 4D 5A 5B 5C 8A 8B 8C 9A 9B 9C 1C 10A 10B 1A 1B'.split(' ');
  return { TRACK, JEPP, JEPP_CHAPTERS, JEPP_SECTIONS, JEPP_ORDER, setTrack };
})();
const { TRACK, JEPP, JEPP_CHAPTERS, JEPP_SECTIONS, JEPP_ORDER, setTrack } = Track;
