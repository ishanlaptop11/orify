// v5.js - sex must be chosen, glasses option, quality gate (no score for bad photos),
// honest labels until calibrated, fresh start for a different person.
// Load LAST (after v4.js).
(function () {
  if (window.__ORIFY_V5) { console.warn('v5.js was loaded twice. Ignoring the second copy.'); return; }
  window.__ORIFY_V5 = true;
  const $ = id => document.getElementById(id);
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  const cdf = z => 0.5 * (1 + erf(z / Math.SQRT2));
  const toScore = z => clampN(5 + 1.15 * z, 1, 9.5);

  const st = document.createElement('style');
  st.textContent = `
    button:disabled { opacity: 0.4; cursor: not-allowed; }
    #genderHint { margin-top: 8px; color: #fbbf24; font-size: 0.9rem; }
    #glassRow { display: block; margin-top: 10px; color: #9ca3af; font-size: 0.9rem; cursor: pointer; }
    #glassRow input { margin-right: 6px; }
    .issues { text-align: left; color: #d1d5db; max-width: 320px; margin: 8px auto; line-height: 1.5; }
    #scoreAnyway { background: transparent; border: 2px solid #6b7280; color: #d1d5db; margin-top: 8px; padding: 10px 20px; font-size: 0.9rem; }
    .lowconf { color: #fbbf24; font-size: 0.9rem; margin-top: 6px; }
  `;
  document.head.appendChild(st);

  // ---------- 1. sex must be chosen before any scan ----------
  const gbtns = Array.from(document.querySelectorAll('.gbtn'));
  gender = null;
  gbtns.forEach(b => b.classList.remove('active'));
  const hint = document.createElement('div');
  hint.id = 'genderHint';
  hint.textContent = 'Choose Male or Female to start. The scoring ranges are different for each.';
  $('genderRow').insertAdjacentElement('afterend', hint);
  const glass = document.createElement('label');
  glass.id = 'glassRow';
  glass.innerHTML = '<input type="checkbox" id="glassChk"> I am wearing glasses (the eye score will not be counted)';
  hint.insertAdjacentElement('afterend', glass);
  function lock() {
    const ok = !!gender;
    hint.hidden = ok;
    ['scanBtn', 'camBtn', 'cmpBtn', 'retakeBtn'].forEach(id => { const b = $(id); if (b) b.disabled = !ok; });
  }
  gbtns.forEach(b => b.addEventListener('click', lock));
  lock();

  // adults only reminder in the photo guide
  const guideList = document.querySelector('#guide ul');
  if (guideList) guideList.insertAdjacentHTML('beforeend', '<li>Only scan yourself or an adult who agreed. Orify is for adults only.</li>');

  // ---------- 2. glasses: leave the eye score out of the total ----------
  const baseAnalyze = window.analyze;
  window.analyze = function (face, img, g) {
    const r = baseAnalyze(face, img, g);
    if (!window.GLASSES) return r;
    let num = 0, den = 0;
    r.cats.forEach(c => { if (c.name !== 'Eyes') { num += c.weight * ((c.score - 5) / 1.15); den += c.weight * c.weight; } });
    const z = clampN(num / Math.sqrt(den), -3.5, 3.5);
    r.cats = r.cats.map(c => c.name !== 'Eyes' ? c : Object.assign({}, c, {
      tip: 'Not counted in your score because you are wearing glasses. Take them off for an eye score.',
      range: 'Glasses change the eye measurements.'
    }));
    r.z = z; r.overall = toScore(z);
    window.LAST_Z = z;
    return r;
  };
  $('glassChk').addEventListener('change', e => {
    window.GLASSES = !!e.target.checked;
    if (last && last.face) render();
  });

  // ---------- 3. quality gate: no number for a photo that cannot be scored fairly ----------
  const basePQ = window.photoQuality;
  window.photoQuality = function (img, face) {
    const q = basePQ(img, face);
    window.LAST_NOTES = q.notes.slice();
    return q;
  };
  function turned(face) { return OM.headTurn(face) > 0.12 || OM.yawZ(face) > 10; }

  function showGate(issues) {
    $('status').textContent = 'Retake needed';
    $('score').innerHTML = '<div class="tier">Score not shown</div><div class="psl">This photo cannot be scored fairly:</div>' +
      '<ul class="issues">' + issues.map(i => '<li>' + i + '</li>').join('') + '</ul>' +
      '<button id="scoreAnyway">Show score anyway</button>';
    const cmp = $('compare'); if (cmp) cmp.textContent = '';
    $('reportBtn').hidden = true;
    if ($('shareBtn')) $('shareBtn').hidden = true;
    const rb = $('retakeBtn'); if (rb) rb.hidden = false;
  }

  const baseRender = window.render;
  window.render = function () {
    if (last && last.face && !window.SHOW_ANYWAY) {
      const issues = [];
      try {
        window.analyze(last.face, frame, gender);          // refreshes the outlier check for this photo
        if (turned(last.face)) issues.push('Head is turned. Look straight at the camera.');
        window.photoQuality(frame, last.face).notes.forEach(n => issues.push(n));
      } catch (e) { console.error(e); }
      if (issues.length) { showGate(issues); return; }
    }
    baseRender();
  };

  $('score').addEventListener('click', e => {
    if (e.target && e.target.id === 'scoreAnyway') {
      window.SHOW_ANYWAY = true;
      if (last && last.face) render();
    }
  });
  $('picker').addEventListener('change', () => { window.SHOW_ANYWAY = false; window.LAST_NOTES = []; });

  // ---------- 4. score text: honest until the scoring has been calibrated ----------
  window.showScore = function (value) {
    const box = $('score');
    const start = performance.now();
    const z = window.LAST_Z || 0;
    const psl = clampN(4 + z, 0, 8);
    const pct = cdf(z) * 100;
    const pctText = pct > 99 ? 'over 99%' : pct < 1 ? 'under 1%' : 'about ' + Math.round(pct) + '%';
    const calibrated = !!CAL.n;
    const low = window.SHOW_ANYWAY ? ((turned(last.face) ? ['Head is turned.'] : []).concat(window.LAST_NOTES || [])) : [];
    function tick(now) {
      const t = Math.min((now - start) / 1500, 1);
      const e = 1 - Math.pow(1 - t, 3);
      box.innerHTML =
        '<span class="num">' + (value * e).toFixed(1) + '</span>' +
        '<span class="max">/10</span>' +
        '<div class="tier">' + tierFor(value) + '</div>' +
        (t >= 1
          ? '<div class="psl">PSL ' + psl.toFixed(1) + (calibrated
              ? ' · scores higher than ' + pctText + ' of faces (estimate)'
              : ' · early estimate, scoring is not calibrated on real faces yet') + '</div>' +
            (low.length ? '<div class="lowconf">Low confidence: ' + low[0] + '</div>' : '')
          : '');
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  };

  // ---------- 5. progress compare only makes sense for the same person ----------
  window.showCompare = function (overall) {
    const el = $('compare');
    if (!el) return;
    if (last.prev && typeof last.prev.overall === 'number') {
      const dd = overall - last.prev.overall;
      el.innerHTML = 'vs the last scan on this phone: ' + (dd >= 0 ? '+' : '') + dd.toFixed(1) +
        '<br><a href="#" id="newPerson" style="color:#8b5cf6">Scanning a different person? Start fresh</a>';
    } else {
      el.textContent = 'First scan saved. Scan again later to track progress.';
    }
  };
  $('compare').addEventListener('click', e => {
    if (e.target && e.target.id === 'newPerson') {
      e.preventDefault();
      try { localStorage.removeItem('orify_last'); localStorage.removeItem('orify_hist'); } catch (er) {}
      last.prev = null;
      $('compare').textContent = 'Progress cleared. Your next scan starts fresh.';
    }
  });
})();