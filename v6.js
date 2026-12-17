// v6.js - a compare tool that checks every photo properly, fixes the leftover mesh on a new photo,
// and flags unstable face detection.
// Load LAST (after v5.js).
(function () {
  if (window.__ORIFY_V6) { console.warn('v6.js was loaded twice. Ignoring the second copy.'); return; }
  window.__ORIFY_V6 = true;
  const $ = id => document.getElementById(id);
  const TIE = 0.5;
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const st = document.createElement('style');
  st.textContent = `
    .slot { background: #0f0f16; border: 1px solid #26262f; border-radius: 14px; padding: 12px; margin-top: 12px; text-align: center; }
    .slot button { padding: 8px 16px; font-size: 0.9rem; margin: 4px 4px 0; }
    .slot .sx.active { background: #8b5cf6 !important; }
    .slot label { display: block; color: #9ca3af; font-size: 0.85rem; margin-top: 8px; cursor: pointer; }
    .slot .thumb { width: 110px; height: 110px; border-radius: 50%; border: 2px solid #8b5cf6; object-fit: cover; margin-top: 8px; }
    .slot .info { color: #9ca3af; font-size: 0.85rem; margin-top: 6px; }
    .slot .bad { color: #fbbf24; font-size: 0.85rem; margin-top: 6px; text-align: left; }
    .cmpnote { color: #9ca3af; font-size: 0.85rem; margin-top: 10px; }
  `;
  document.head.appendChild(st);

  // ---------- leftover mesh: a new photo must not keep the old mesh on top ----------
  $('picker').addEventListener('change', () => { const cv = $('meshCv'); if (cv) cv.remove(); });

  // ---------- unstable detection counts as a photo problem ----------
  const basePQ = window.photoQuality;
  window.photoQuality = function (img, face) {
    const q = basePQ(img, face);
    if (window.FACE_DRIFT != null && window.FACE_DRIFT > 0.08) {
      q.notes.push('The face detection was unstable on this photo. Retake in better light, facing the camera.');
      window.LAST_NOTES = q.notes.slice();
    }
    return q;
  };

  // ---------- compare ----------
  const slots = { A: null, B: null };
  let forced = false;
  const newSlot = () => ({ sex: null, glasses: false, img: null, url: '', face: null, result: null, issues: [], src: '', n: 1, drift: null, thumb: '', msg: '' });
  const turned = face => OM.headTurn(face) > 0.12 || OM.yawZ(face) > 10;

  // a face-centred picture with the mesh on it, so you can see what was scanned
  function thumbFor(s) {
    const W = s.img.naturalWidth, H = s.img.naturalHeight;
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    s.face.forEach(p => { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; });
    const side = 1.4 * Math.max((x1 - x0) * W, (y1 - y0) * H);
    const sx = (x0 + x1) / 2 * W - side / 2, sy = (y0 + y1) / 2 * H - side / 2;
    const S = 160, k = S / side;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const x = c.getContext('2d');
    x.drawImage(s.img, sx, sy, side, side, 0, 0, S, S);
    if (window.FACE_TESS && window.FACE_TESS.length) {
      x.strokeStyle = 'rgba(34,211,238,0.6)';
      x.lineWidth = 0.6;
      x.beginPath();
      window.FACE_TESS.forEach(t => {
        const a = s.face[t.start], b = s.face[t.end];
        x.moveTo((a.x * W - sx) * k, (a.y * H - sy) * k);
        x.lineTo((b.x * W - sx) * k, (b.y * H - sy) * k);
      });
      x.stroke();
    }
    return c.toDataURL('image/jpeg', 0.8);
  }

  function infoHTML(k) {
    const s = slots[k];
    let h = '';
    if (s.thumb) h += '<img class="thumb" src="' + s.thumb + '" alt="Person ' + k + '">';
    if (s.msg) h += '<div class="info">' + s.msg + '</div>';
    else if (s.result) h += '<div class="info">' + (s.src === 'camera' ? 'Live camera, median of ' + s.n + ' frames' : 'Photo, one frame') + '</div>';
    if (s.result && s.issues.length) h += '<div class="bad">Retake needed:<br>' + s.issues.join('<br>') + '</div>';
    return h;
  }

  function outHTML() {
    const a = slots.A, b = slots.B;
    if (!a.result || !b.result) return '';
    if ((a.issues.length || b.issues.length) && !forced) {
      return '<p class="cmpnote">Scores are shown only when both scans are good. Retake the person marked above, or ' +
        '<button id="cmpForce" class="ghost">Compare anyway</button></p>';
    }
    const win = (x, y) => (Math.abs(x - y) < TIE ? '' : x > y ? 'A' : 'B');
    const cell = (v, w, me, skip) => '<td class="' + (w === me ? 'win' : '') + '">' + (skip ? 'n/a' : v.toFixed(1)) + '</td>';
    const row = (name, x, y, skipA, skipB) => {
      const w = (skipA || skipB) ? '' : win(x, y);
      return '<tr><td>' + name + '</td>' + cell(x, w, 'A', skipA) + cell(y, w, 'B', skipB) + '</tr>';
    };
    const psl = r => clampN(4 + r.z, 0, 8);
    let h = '<table class="cmp"><tr><th></th><th>A (' + a.sex + ')</th><th>B (' + b.sex + ')</th></tr>';
    h += row('Overall', a.result.overall, b.result.overall);
    h += row('PSL', psl(a.result), psl(b.result));
    a.result.cats.forEach((c, i) => {
      h += row(c.name, c.score, b.result.cats[i].score, c.name === 'Eyes' && a.glasses, c.name === 'Eyes' && b.glasses);
    });
    h += '</table>';
    const gap = a.result.overall - b.result.overall;
    h += '<p class="cmpnote"><b>' + (Math.abs(gap) < TIE
      ? 'Too close to call.'
      : (gap > 0 ? 'A' : 'B') + ' scores higher overall by ' + Math.abs(gap).toFixed(1) + '.') + '</b> Gaps under ' + TIE + ' are within normal scan variation.</p>';
    if (a.sex !== b.sex) h += '<p class="cmpnote">A and B are scored against different ranges (male and female), so the overall scores are not directly comparable.</p>';
    if (!CAL.n) h += '<p class="cmpnote">Scoring is not calibrated on real faces yet, so treat this as a rough comparison.</p>';
    return h;
  }

  function draw() {
    if (!$('cmpOverlay')) return;
    ['A', 'B'].forEach(k => { const el = $('info' + k); if (el) el.innerHTML = infoHTML(k); });
    const o = $('cmpOut');
    if (o) o.innerHTML = outHTML();
  }

  function analyzeSlot(k) {
    const s = slots[k];
    const keepG = window.GLASSES, keepD = window.FACE_DRIFT;
    window.GLASSES = !!s.glasses;
    window.FACE_DRIFT = s.drift;
    try {
      s.result = window.analyze(s.face, s.img, s.sex);
      const issues = [];
      if (turned(s.face)) issues.push('Head is turned. Look straight at the camera.');
      window.photoQuality(s.img, s.face).notes.forEach(n => issues.push(n));
      s.issues = issues;
    } catch (e) {
      console.error(e);
      s.result = null;
      s.msg = 'Something went wrong scanning this photo.';
    } finally {
      window.GLASSES = keepG;
      window.FACE_DRIFT = keepD;
    }
    try { s.thumb = thumbFor(s); } catch (e) { s.thumb = ''; }
  }

  async function loadSlot(k, file, med, n) {
    const s = slots[k];
    if (!s) return;
    s.msg = 'Scanning...'; s.result = null; s.thumb = '';
    draw();
    if (s.url) URL.revokeObjectURL(s.url);
    s.url = URL.createObjectURL(file);
    const img = new Image();
    img.src = s.url;
    try { await img.decode(); } catch (e) { s.msg = 'That photo could not be read.'; draw(); return; }
    let face = med;
    window.FACE_DRIFT = null;
    if (!face) face = window.detectFace ? await window.detectFace(img) : null;
    if (!face) {
      s.face = null;
      s.msg = window.FACE_ERROR ? 'The face scanner could not load. Check your connection.' : 'No face found. Try a clear, front-facing photo.';
      draw();
      return;
    }
    s.img = img; s.face = face;
    s.src = med ? 'camera' : 'photo';
    s.n = med ? (n || 1) : 1;
    s.drift = med ? null : window.FACE_DRIFT;
    analyzeSlot(k);
    if (s.result) s.msg = '';
    draw();
  }

  function need(k) {
    if (slots[k].sex) return true;
    slots[k].msg = 'Choose Male or Female first.';
    draw();
    return false;
  }

  function wire(k) {
    ['male', 'female'].forEach(sx => {
      $('sx' + k + '_' + sx).onclick = () => {
        slots[k].sex = sx;
        slots[k].msg = '';
        ['male', 'female'].forEach(o => { $('sx' + k + '_' + o).classList.remove('active'); });
        $('sx' + k + '_' + sx).classList.add('active');
        if (slots[k].face) analyzeSlot(k);
        draw();
      };
    });
    $('gl' + k).onchange = e => {
      slots[k].glasses = !!e.target.checked;
      if (slots[k].face) analyzeSlot(k);
      draw();
    };
    $('cam' + k).onclick = () => {
      if (!need(k)) return;
      window.LIVE_CB = (file, med, n) => loadSlot(k, file, med, n);
      if (window.warmFace) window.warmFace();
      window.openLive();
    };
    $('pic' + k).onclick = () => { if (need(k)) $('file' + k).click(); };
    $('file' + k).onchange = e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) loadSlot(k, f, null, 1);
    };
  }

  const slotHTML = k =>
    '<div class="slot"><b>Person ' + k + '</b><br>' +
    '<button class="ghost sx" id="sx' + k + '_male">Male</button><button class="ghost sx" id="sx' + k + '_female">Female</button>' +
    '<label><input type="checkbox" id="gl' + k + '"> wearing glasses (eyes not counted)</label>' +
    '<button class="ghost" id="cam' + k + '">Use camera</button><button class="ghost" id="pic' + k + '">Choose photo</button>' +
    '<input type="file" id="file' + k + '" accept="image/*" hidden>' +
    '<div id="info' + k + '"></div></div>';

  function openCompare() {
    if ($('cmpOverlay')) return;
    slots.A = newSlot(); slots.B = newSlot(); forced = false;
    const o = document.createElement('div');
    o.className = 'overlay';
    o.id = 'cmpOverlay';
    o.innerHTML = '<div class="card3 wide"><h2>Compare two faces</h2>' +
      '<p style="color:#9ca3af;font-size:0.9rem">Adults only, and only people who agreed. Photos are scanned on this phone and never uploaded. ' +
      'For each person choose Male or Female, then use the camera (best) or a photo. Scores are compared only when both scans are good.</p>' +
      slotHTML('A') + slotHTML('B') + '<div id="cmpOut"></div><button id="cmpClose">Close</button></div>';
    document.body.appendChild(o);
    ['A', 'B'].forEach(wire);
    $('cmpOut').addEventListener('click', e => {
      if (e.target && e.target.id === 'cmpForce') { forced = true; draw(); }
    });
    $('cmpClose').onclick = () => {
      window.LIVE_CB = null;
      ['A', 'B'].forEach(k => { if (slots[k] && slots[k].url) URL.revokeObjectURL(slots[k].url); });
      o.remove();
    };
  }

  const cb = $('cmpBtn');
  if (cb) { cb.onclick = openCompare; cb.disabled = false; }
})();