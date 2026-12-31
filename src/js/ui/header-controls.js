/* ===== module HeaderControls (js/ui/header-controls.js) =====
   public: — */
const HeaderControls = (() => {
  /* header & calendar controls */
  document.querySelectorAll('.flag').forEach(
    b =>
      (b.onclick = () => {
        lang = b.dataset.lang;
        state.lang = lang;
        save(false);
        render();
      })
  );
  /* phones: one flag menu instead of three flags (it presses the same flag buttons, so everything follows) */
  $('#langSel').onchange = e => document.querySelector(`.flag[data-lang="${e.target.value}"]`)?.click();
  $('#prev').onclick = () => {
    shown = new Date(shown.getFullYear(), shown.getMonth() - 1, 1);
    renderCalendar();
  };
  $('#next').onclick = () => {
    shown = new Date(shown.getFullYear(), shown.getMonth() + 1, 1);
    renderCalendar();
  };
  $('#now').onclick = () => {
    shown = new Date();
    renderCalendar();
  };
  $('#examDate').onchange = e => {
    if (!e.target.value) return;
    const v = e.target.value;
    commit(() => {
      state.deadline = v;
    }, t('saved'));
  };
  $('#clearDemo').onclick = async () => {
    if (!(await ask(t('demoConfirm'), t('clear')))) return;
    commit(() => {
      state.events = state.events.filter(e => !e.demo);
      state.plans = (state.plans || []).filter(p => !p.demo);
    }, t('cleared'));
  };

  function download(name, content, type) {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([content], { type }));
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t('exported'));
  }
  $('#backup').onclick = () =>
    download(
      `PPL_backup_${JEPP ? 'Jeppesen_' : ''}${todayISO()}.json`,
      JSON.stringify(state, null, 2),
      'application/json'
    );
  $('#saveHtml').onclick = () => {
    const json = JSON.stringify(state).replace(/</g, '\\u003c');
    const html = TEMPLATE.replace(
      /(<script id="embedded" type="application\/json">)[\s\S]*?(<\/script>)/,
      (m, a, b) => a + json + b
    );
    download(`PPL_Flight_Deck_${JEPP ? 'Jeppesen_' : ''}${todayISO()}.html`, html, 'text/html');
  };
  $('#restore').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const raw = JSON.parse(await f.text());
      if (raw && Array.isArray(raw.statuses) && (raw.track === 'jeppesen') !== JEPP) {
        toast(t('trackOther'));
        return;
      }
      const o = normalize(raw);
      if (!o) throw 0;
      commit(() => {
        state = o;
        lang = o.lang;
      }, t('imported'));
    } catch (err) {
      toast(t('invalid'));
    }
  };

  /* what the study is organised by: Sporty's topics or the sections of the Jeppesen guide */
  $('#trackBar').hidden = BUILD.demo;
  const quizTab = $('.tabs button[data-view="quiz"]');
  if (JEPP) quizTab.hidden = false;
  else quizTab.remove();
  document.body.classList.toggle('jepp', JEPP);
  document.querySelectorAll('#trackBar [data-track]').forEach(b => {
    const on = b.dataset.track === TRACK;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.onclick = () => setTrack(b.dataset.track);
  });

  let rz;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(fitTags);
  });
  let lastDay = todayISO();
  setInterval(() => {
    if (todayISO() !== lastDay) {
      lastDay = todayISO();
      render();
    }
  }, 60000);
  return {};
})();
