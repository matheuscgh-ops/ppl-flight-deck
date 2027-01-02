/* ===== module JeppesenLog (js/data/jeppesen-log.js) — personal app only =====
   public: JEPP_LOG
   Study sessions with the book, transcribed from photos of the answer sheet (one entry per section and day). The app adds
   each one once to the Jeppesen track (see JeppesenData.applyLog): a scored session, a note per miss, the card's list.
     id       'jp:<study day>:<section>' — never reuse or change it (a session you delete in the app stays deleted)
     date     the study day (it ends at 6:00, so a session at 00:20 belongs to the day before)
     asked    the questions answered, 'first-last' (the book's own numbers)
     missed   { question: letter marked }; '?' when the sheet does not say
     status   the Kanban list the card goes to
   A new section: add its questions to jeppesen-questions.js and its real count (n) to JEPP_SECTIONS in core/track.js. */
const JEPP_LOG = [
  {
    id: 'jp:2026-12-30:6A',
    date: '2026-12-30',
    section: '6A',
    asked: '6-1/6-4',
    missed: {},
    status: 'Very Comfortable',
  },
  {
    id: 'jp:2026-12-30:6B',
    date: '2026-12-30',
    section: '6B',
    asked: '6-5/6-37',
    /* 6-13 is crossed on the sheet although the letter written (A) is the right one: kept as a miss */
    missed: { '6-6': 'B', '6-13': '?', '6-15': 'A', '6-25': 'A' },
    status: 'Very Comfortable',
  },
  {
    id: 'jp:2027-01-01:6C',
    date: '2027-01-01',
    section: '6C',
    asked: '6-38/6-69',
    missed: { '6-58': 'B', '6-68': 'B' },
    status: 'Very Comfortable',
  },
  {
    id: 'jp:2027-01-01:7B',
    date: '2027-01-01',
    section: '7B',
    asked: '7-1/7-31',
    /* 7-26 is ticked on the sheet, but the letter written is C and the printed key says B: a miss */
    missed: { '7-12': 'A', '7-18': 'C', '7-26': 'C', '7-28': 'A' },
    status: 'Very Comfortable',
  },
];
