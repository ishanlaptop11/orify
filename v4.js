// v4.js - percentile scoring, mesh overlay, live camera with alignment, calibration collector.
// Load LAST (after v3.js), with cal.js loaded before it.
(function () {
  const $ = id => document.getElementById(id);

  const st = document.createElement('style');
  st.textContent = `
    #wrap { width: 260px !important; height: 340px !important; }
    #meshCv { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
    #liveCv { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transform: scaleX(-1); }
    .camwrap.ok { outline: 3px solid #22c55e; }
    .camwrap.bad { outline: 3px solid #f87171; }
    #camShot.go { background: #22c55e; }
    #calBox { margin-top: 12px; font-size: 0.85rem; color: #9ca3af; }
    #calBox button { padding: 8px 14px; font-size: 0.85rem; margin: 6px 6px 0 0; }
  `;
  document.head.appendChild(st);

  // ---------- percentile scoring ----------
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function cdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  function pick(e, g) { return e.mu === undefined ? e[g] : e; }
  function two(v, e, g) {
    const c = pick(e, g);
    return Math.min(9.6, 1 + 18 * (1 - cdf(Math.abs((v - c.mu) / c.sd))));
  }
  function low(v, e) {
    return Math.min(9.6, 1 + 9 * (1 - cdf((v - e.mu) / e.sd)));
  }
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  function rng(e, dec, g) {
    const c = pick(e, g);
    return (c.mu - c.sd).toFixed(dec) + ' to ' + (c.mu + c.sd).toFixed(dec);
  }

  function asymmetry(face, w, h) {
    const G = geo(face, w, h);
    const top = G.P(10), chin = G.P(152);
    const len = Math.hypot(chin.x - top.x, chin.y - top.y);
    const ux = (chin.x - top.x) / len, uy = (chin.y - top.y) / len;
    const nx = -uy, ny = ux;
    const pairs = [[33,263],[133,362],[61,291],[234,454],[105,334],[205,425],[98,327]];
    const fw = G.d(234, 454);
    let total = 0;
    pairs.forEach(pr => {
      const a = G.P(pr[0]), b = G.P(pr[1]);
      const sa = Math.abs((a.x - top.x) * nx + (a.y - top.y) * ny);
      const sb = Math.abs((b.x - top.x) * nx + (b.y - top.y) * ny);
      const la = (a.x - top.x) * ux + (a.y - top.y) * uy;
      const lb = (b.x - top.x) * ux + (b.y - top.y) * uy;
      total += (Math.abs(sa - sb) + Math.abs(la - lb)) / fw;
    });
    return total / pairs.length;
  }

  function skinMetrics(img, face) {
    const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const faceW = Math.abs(face[454].x - face[234].x) * w;
    const half = Math.max(10, Math.round(faceW * 0.06)), size = half * 2;
    if (w < size || h < size) return null;
    function patch(idx) {
      const cx = Math.round(face[idx].x * w), cy = Math.round(face[idx].y * h);
      const x0 = Math.max(0, Math.min(w - size, cx - half));
      const y0 = Math.max(0, Math.min(h - size, cy - half));
      const data = ctx.getImageData(x0, y0, size, size).data;
      const L = new Float32Array(size * size), R = new Float32Array(size * size);
      let sumL = 0;
      for (let i = 0; i < size * size; i++) {
        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
        R[i] = r / (r + g + b + 1) * 100;
        sumL += L[i];
      }
      const meanL = sumL / L.length;
      const hp = [], lp = [], rd = [];
      for (let y = 2; y < size - 2; y++) {
        for (let x = 2; x < size - 2; x++) {
          let s = 0;
          for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) s += L[(y + yy) * size + (x + xx)];
          const m = s / 25;
          hp.push(L[y * size + x] - m);
          lp.push(m);
          rd.push(R[y * size + x]);
        }
      }
      return { mean: meanL, tex: stdev(hp), blotch: stdev(lp) / meanL, red: stdev(rd) };
    }
    const cheeks = [patch(50), patch(280)];
    const cm = (cheeks[0].mean + cheeks[1].mean) / 2;
    const fore = patch(151);
    const ps = cheeks.slice();
    if (Math.abs(fore.mean - cm) / cm < 0.35) ps.push(fore);
    const mm = k => ps.reduce((s, p) => s + p[k], 0) / ps.length;
    return { tex: mm('tex'), blotch: mm('blotch'), red: mm('red') };
  }

  window.analyze = function (face, img, gender) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const L = levelGeo(face, w, h), G = geo(face, w, h);
    const tiltOf = (inner, outer) => {
      const a = L.P(inner), b = L.P(outer);
      return Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
    };
    const tilt = (tiltOf(133, 33) + tiltOf(362, 263)) / 2;
    const eyeW = (L.d(33, 133) + L.d(362, 263)) / 2;
    const open = (L.d(159, 145) / L.d(33, 133) + L.d(386, 374) / L.d(362, 263)) / 2;
    const gap = L.d(133, 362) / eyeW;
    const jaw = G.d(172, 397) / G.d(234, 454);
    const midLower = G.d(9, 2) / G.d(2, 152);
    const icdFace = G.d(133, 362) / G.d(234, 454);
    const nose = G.d(129, 358);
    const icdNose = G.d(133, 362) / nose;
    const lipRatio = G.d(0, 13) / Math.max(1, G.d(14, 17));
    const mouthNose = G.d(61, 291) / nose;
    const asym = asymmetry(face, w, h);
    const sk = skinMetrics(img, face) || { tex: CAL.tex.mu, blotch: CAL.blotch.mu, red: CAL.red.mu };
    const m = { asym: asym, tilt: tilt, open: open, gap: gap, jaw: jaw, midLower: midLower, icdFace: icdFace,
                icdNose: icdNose, lipRatio: lipRatio, mouthNose: mouthNose, tex: sk.tex, blotch: sk.blotch, red: sk.red };

    const defs = [
      { key: 'sym', name: 'Symmetry', weight: 0.22,
        score: low(asym, CAL.asym),
        raw: 'asymmetry ' + asym.toFixed(4),
        range: 'Typical asymmetry: ' + rng(CAL.asym, 3, gender) + '. Lower is more even, and head angle changes it.' },
      { key: 'prop', name: 'Proportions', weight: 0.15,
        score: avg([two(midLower, CAL.midLower, gender), two(icdFace, CAL.icdFace, gender)]),
        raw: 'mid/lower ' + midLower.toFixed(3) + ', eye spacing/face width ' + icdFace.toFixed(3),
        range: 'Typical middle/lower third: ' + rng(CAL.midLower, 2, gender) + '. Eye spacing: ' + rng(CAL.icdFace, 3, gender) + ' of face width.' },
      { key: 'eye', name: 'Eyes', weight: 0.17,
        score: avg([two(tilt, CAL.tilt, gender), two(open, CAL.open, gender), two(gap, CAL.gap, gender)]),
        raw: 'tilt ' + tilt.toFixed(2) + '°, openness ' + open.toFixed(3) + ', gap ' + gap.toFixed(3),
        range: 'Typical tilt: ' + rng(CAL.tilt, 1, gender) + '°, openness ' + rng(CAL.open, 2, gender) + ', eye gap ' + rng(CAL.gap, 2, gender) + '.' },
      { key: 'jaw', name: 'Jaw', weight: 0.14,
        score: two(jaw, CAL.jaw, gender),
        raw: 'jaw/face width ' + jaw.toFixed(3),
        range: 'Typical jaw width: ' + rng(CAL.jaw, 2, gender) + ' of face width. The real jaw angle needs a side photo.' },
      { key: 'feat', name: 'Nose & lips', weight: 0.14,
        score: avg([two(icdNose, CAL.icdNose, gender), two(lipRatio, CAL.lipRatio, gender), two(mouthNose, CAL.mouthNose, gender)]),
        raw: 'eye gap/nose ' + icdNose.toFixed(3) + ', lips ' + lipRatio.toFixed(3) + ', mouth/nose ' + mouthNose.toFixed(3),
        range: 'Typical eye gap/nose width: ' + rng(CAL.icdNose, 2, gender) + '. Upper/lower lip: ' + rng(CAL.lipRatio, 2, gender) + '. Mouth/nose: ' + rng(CAL.mouthNose, 2, gender) + '.' },
      { key: 'skin', name: 'Skin', weight: 0.18,
        score: avg([low(sk.tex, CAL.tex), low(sk.blotch, CAL.blotch), low(sk.red, CAL.red)]),
        raw: 'texture ' + sk.tex.toFixed(2) + ', blotchiness ' + sk.blotch.toFixed(3) + ', redness ' + sk.red.toFixed(2),
        range: 'Smoother, more even skin scores higher. Skin tone is never scored. Shine, shadows and filters change this result.' }
    ];
    const cats = defs.map(c => ({
      name: c.name, score: c.score, raw: c.raw, range: c.range, weight: c.weight,
      tip: tipFor(c.key, c.score, gender)
    }));
    const overall = cats.reduce((s, c) => s + c.score * c.weight, 0);
    return { cats: cats, overall: overall, shape: faceShape(face, w, h, gender), metrics: m };
  };

  window.tierFor = function (v) {
    if (v >= 8) return 'Chad / Model tier';
    if (v >= 7) return 'Chadlite';
    if (v >= 6) return 'High-tier normie';
    if (v >= 5) return 'Mid with potential';
    if (v >= 4) return 'Low-tier, glow-up ready';
    return 'Chopped (for now)';
  };

  // ---------- mesh on the result photo ----------
  function drawResultMesh() {
    if (!last || !last.face || !window.FACE_TESS) return;
    const wrap = $('wrap'), img = $('frame');
    let cv = $('meshCv');
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'meshCv'; wrap.appendChild(cv); }
    const W = wrap.clientWidth, H = wrap.clientHeight, dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    const nw = img.naturalWidth, nh = img.naturalHeight;
    const s = Math.max(W / nw, H / nh);
    const ox = (nw * s - W) / 2, oy = (nh * s - H) / 2;
    const P = i => ({ x: last.face[i].x * nw * s - ox, y: last.face[i].y * nh * s - oy });
    x.strokeStyle = 'rgba(34,211,238,0.4)';
    x.lineWidth = 0.6;
    x.beginPath();
    window.FACE_TESS.forEach(c => { const a = P(c.start), b = P(c.end); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); });
    x.stroke();
  }
  const baseRender = window.render;
  window.render = function () {
    baseRender();
    try { drawResultMesh(); } catch (e) { console.error(e); }
  };

  // ---------- live camera with alignment ----------
  function fold(a) { return Math.abs(a) > 90 ? a - Math.sign(a) * 180 : a; }
  function poseFrom(mat) {
    if (!mat || mat.length < 16) return null;
    const c0 = Math.hypot(mat[0], mat[1], mat[2]) || 1;
    const c1 = Math.hypot(mat[4], mat[5], mat[6]) || 1;
    const c2 = Math.hypot(mat[8], mat[9], mat[10]) || 1;
    const R10 = mat[1] / c0, R11 = mat[5] / c1, R12 = mat[9] / c2, R02 = mat[8] / c2, R22 = mat[10] / c2;
    const deg = r => r * 180 / Math.PI;
    return {
      pitch: fold(deg(Math.asin(Math.max(-1, Math.min(1, -R12))))),
      yaw: fold(deg(Math.atan2(R02, R22))),
      roll: fold(deg(Math.atan2(R10, R11)))
    };
  }
  function rollOf(lm) {
    const a = lm.length > 473 ? lm[468] : lm[33], b = lm.length > 473 ? lm[473] : lm[263];
    return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  }
  function alignCheck(res) {
    const lm = res.lm;
    const faceW = Math.abs(lm[454].x - lm[234].x);
    const cx = (lm[454].x + lm[234].x) / 2;
    const pose = poseFrom(res.mat);
    let yawBad, pitchBad = false, rollBad;
    if (pose) {
      yawBad = Math.abs(pose.yaw) > 8; pitchBad = Math.abs(pose.pitch) > 9; rollBad = Math.abs(pose.roll) > 6;
    } else {
      yawBad = headTurn(lm) > 0.08; rollBad = Math.abs(rollOf(lm)) > 6;
    }
    let text = 'Perfect. Hold still and tap Capture.', ok = false;
    if (faceW < 0.25) text = 'Move closer.';
    else if (faceW > 0.65) text = 'Move back a little.';
    else if (Math.abs(cx - 0.5) > 0.15) text = 'Center your face.';
    else if (yawBad) text = 'Turn your face to look straight at the camera.';
    else if (pitchBad) text = 'Keep your chin level. Do not tilt up or down.';
    else if (rollBad) text = 'Keep your head upright, not tilted.';
    else ok = true;
    if (DEV && pose) text += ' (yaw ' + pose.yaw.toFixed(0) + ', pitch ' + pose.pitch.toFixed(0) + ', roll ' + pose.roll.toFixed(0) + ')';
    return { ok: ok, text: text };
  }

  async function openLive() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = '<div class="card3 wide"><div class="camwrap bad" id="camBox"><video id="camVid" autoplay playsinline muted></video><canvas id="liveCv"></canvas></div>' +
      '<p id="camMsg" style="color:#9ca3af">Loading face scanner...</p>' +
      '<button id="camShot">Capture</button><button id="camClose" class="ghost">Cancel</button></div>';
    document.body.appendChild(o);
    let stream = null, alive = true, raf = 0;
    const stop = () => { alive = false; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); o.remove(); };
    $('camClose').onclick = stop;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    } catch (e) {
      $('camMsg').textContent = 'Camera is blocked or not available. Allow camera access, or use Start Scan to pick a photo.';
      return;
    }
    const vid = $('camVid'), cv = $('liveCv'), box = $('camBox'), msg = $('camMsg'), shot = $('camShot');
    vid.srcObject = stream;
    try { await window.startLive(); } catch (e) {
      msg.textContent = 'Face scanner failed to load. Check your internet and try again.';
      return;
    }
    const setState = (ok, text) => { box.className = 'camwrap ' + (ok ? 'ok' : 'bad'); msg.textContent = text; shot.className = ok ? 'go' : ''; };
    shot.onclick = () => {
      if (!vid.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = vid.videoWidth; c.height = vid.videoHeight;
      c.getContext('2d').drawImage(vid, 0, 0);
      c.toBlob(blob => {
        const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const pk = $('picker');
        pk.files = dt.files;
        stop();
        pk.dispatchEvent(new Event('change'));
      }, 'image/jpeg', 0.92);
    };
    let lastTs = 0;
    function frame() {
      if (!alive) return;
      const vw = vid.videoWidth, vh = vid.videoHeight;
      if (vw && vh) {
        const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
        if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
        const x = cv.getContext('2d');
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.clearRect(0, 0, W, H);
        const ts = performance.now();
        const res = ts > lastTs ? window.detectLive(vid, ts) : null;
        lastTs = ts;
        if (!res) {
          setState(false, 'No face found. Face the camera in good light.');
        } else {
          const s = Math.max(W / vw, H / vh), ox = (vw * s - W) / 2, oy = (vh * s - H) / 2;
          const P = i => ({ x: res.lm[i].x * vw * s - ox, y: res.lm[i].y * vh * s - oy });
          const chk = alignCheck(res);
          if (window.FACE_TESS) {
            x.strokeStyle = chk.ok ? 'rgba(34,197,94,0.6)' : 'rgba(34,211,238,0.4)';
            x.lineWidth = 0.7;
            x.beginPath();
            window.FACE_TESS.forEach(c => { const a = P(c.start), b = P(c.end); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); });
            x.stroke();
          }
          x.strokeStyle = 'rgba(250,204,21,0.85)';
          x.lineWidth = 1.2;
          x.beginPath();
          const t = P(10), ch = P(152), e1 = P(33), e2 = P(263);
          x.moveTo(t.x, t.y); x.lineTo(ch.x, ch.y);
          x.moveTo(e1.x, e1.y); x.lineTo(e2.x, e2.y);
          x.stroke();
          setState(chk.ok, chk.text);
        }
      }
      raf = requestAnimationFrame(frame);
    }
    frame();
  }
  const oldCam = $('camBtn');
  if (oldCam) {
    const nb = oldCam.cloneNode(true);
    oldCam.replaceWith(nb);
    nb.addEventListener('click', openLive);
  }

  // ---------- calibration collector (?dev&cal) ----------
  const CALMODE = /[?&]dev/.test(location.search) && /[?&]cal/.test(location.search);
  function calList() {
    try { return JSON.parse(localStorage.getItem('orify_cal')) || []; } catch (e) { return []; }
  }
  function calHTML(r, notes) {
    const list = calList();
    if (!last.calSaved) {
      last.calSaved = true;
      if (!notes.length) {
        const rec = { g: gender, m: {} };
        Object.keys(r.metrics).forEach(k => { rec.m[k] = Math.round(r.metrics[k] * 10000) / 10000; });
        list.push(rec);
        try { localStorage.setItem('orify_cal', JSON.stringify(list)); } catch (e) {}
        last.calNote = 'saved';
      } else {
        last.calNote = 'not saved, fix the photo issues first';
      }
    }
    return '<div id="calBox">Calibration scans saved: <b>' + list.length + '</b> (' + last.calNote + ')<br>' +
      '<button id="calCopy">Copy data</button><button id="calClear">Clear</button></div>';
  }
  const prevReport = window.reportHTML;
  window.reportHTML = function (r, q, notes) {
    return prevReport(r, q, notes) + (CALMODE ? calHTML(r, notes) : '');
  };
  $('details').addEventListener('click', e => {
    if (e.target.id === 'calCopy') {
      navigator.clipboard.writeText(JSON.stringify(calList())).then(() => { e.target.textContent = 'Copied'; });
    }
    if (e.target.id === 'calClear') {
      try { localStorage.removeItem('orify_cal'); } catch (er) {}
      e.target.textContent = 'Cleared';
    }
  });
})();