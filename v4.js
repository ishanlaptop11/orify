// v4.js - percentile (z-score) scoring with PSL, aligned face mesh, live camera with pose check
// and burst median capture, calibration collector.
// Load LAST (after v3.js and cal.js).
(function () {
  const $ = id => document.getElementById(id);

  const st = document.createElement('style');
  st.textContent = `
    #wrap { width: 260px !important; height: 340px !important; }
    #meshCv { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
    .camwrap video { opacity: 0; position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
    #liveCv { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
    .camwrap.ok { outline: 3px solid #22c55e; }
    .camwrap.bad { outline: 3px solid #f87171; }
    #camShot.go { background: #22c55e; }
    .psl { color: #9ca3af; font-size: 0.95rem; margin-top: 4px; }
    #calBox { margin-top: 12px; font-size: 0.85rem; color: #9ca3af; }
    #calBox button { padding: 8px 14px; font-size: 0.85rem; margin: 6px 6px 0 0; }
  `;
  document.head.appendChild(st);

  // ---------- math helpers ----------
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function cdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function median(a) {
    const s = a.slice().sort((p, q) => p - q), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  function medianFace(samples) {
    const n = samples[0].length, out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = {
        x: median(samples.map(s => s[i].x)),
        y: median(samples.map(s => s[i].y)),
        z: median(samples.map(s => s[i].z))
      };
    }
    return out;
  }
  // CAL entries are {mu, sd} or {male:{mu,sd}, female:{mu,sd}}
  const sg = (e, g) => (e.mu === undefined ? e[g] : e);
  const zf = (v, c) => (v - c.mu) / c.sd;
  // closer to typical is better (average of a normal curve scores 0)
  const typ = (v, c) => clampN((0.8 - Math.abs(zf(v, c))) / 0.6, -3, 1.33);
  // higher is better, rewarded up to cap standard deviations
  const up = (v, c, cap) => clampN(zf(v, c), -3, cap);
  // lower is better, rewarded up to cap standard deviations
  const down = (v, c, cap) => clampN(-zf(v, c), -3, cap);
  const toScore = z => clampN(5 + 1.15 * z, 1, 9.5);
  const rng = (e, dec, g) => {
    const c = sg(e, g);
    return (c.mu - c.sd).toFixed(dec) + ' to ' + (c.mu + c.sd).toFixed(dec);
  };

  // ---------- measurements ----------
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
      return { mean: meanL, tex: stdev(hp), blotch: stdev(lp) / (meanL || 1), red: stdev(rd) };
    }
    const cheeks = [patch(50), patch(280)];
    const cm = (cheeks[0].mean + cheeks[1].mean) / 2;
    const fore = patch(151);
    const ps = cheeks.slice();
    if (Math.abs(fore.mean - cm) / (cm || 1) < 0.35) ps.push(fore);
    const mm = k => ps.reduce((s, p) => s + p[k], 0) / ps.length;
    return { tex: mm('tex'), blotch: mm('blotch'), red: mm('red') };
  }

  // ---------- scoring ----------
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
    const metrics = { asym: asym, tilt: tilt, open: open, gap: gap, jaw: jaw, midLower: midLower, icdFace: icdFace,
      icdNose: icdNose, lipRatio: lipRatio, mouthNose: mouthNose, tex: sk.tex, blotch: sk.blotch, red: sk.red };

    const cat = arr => arr.reduce((s, v) => s + v, 0) / Math.sqrt(arr.length);
    const female = gender === 'female';
    const zSym = clampN(-zf(asym, CAL.asym), -3, 2);
    const zProp = cat([typ(midLower, sg(CAL.midLower, gender)), typ(icdFace, CAL.icdFace)]);
    const zEye = cat([up(tilt, CAL.tilt, 1.2), up(open, CAL.open, 1.0), typ(gap, CAL.gap)]);
    const zJaw = female ? down(jaw, CAL.jaw, 1.0) : up(jaw, CAL.jaw, 1.0);
    const zFeat = cat([typ(icdNose, sg(CAL.icdNose, gender)), typ(lipRatio, CAL.lipRatio), typ(mouthNose, CAL.mouthNose)]);
    const zSkin = cat([down(sk.tex, CAL.tex, 1.5), down(sk.blotch, CAL.blotch, 1.5), down(sk.red, CAL.red, 1.5)]);

    const defs = [
      { key: 'sym', name: 'Symmetry', weight: 0.22, z: zSym,
        raw: 'asymmetry ' + asym.toFixed(4),
        range: 'Typical asymmetry: ' + rng(CAL.asym, 3) + '. Lower is better, and head angle changes it.' },
      { key: 'prop', name: 'Proportions', weight: 0.15, z: zProp,
        raw: 'mid/lower ' + midLower.toFixed(3) + ', eye spacing/face width ' + icdFace.toFixed(3),
        range: 'Typical middle/lower third: ' + rng(CAL.midLower, 2, gender) + '. Eye spacing: ' + rng(CAL.icdFace, 3) + ' of face width. Closer to typical scores higher.' },
      { key: 'eye', name: 'Eyes', weight: 0.17, z: zEye,
        raw: 'tilt ' + tilt.toFixed(2) + '°, openness ' + open.toFixed(3) + ', gap ' + gap.toFixed(3),
        range: 'Typical tilt: ' + rng(CAL.tilt, 1) + '° and openness ' + rng(CAL.open, 2) + '. A higher tilt and rounder eyes score higher up to the top of that range. Eye gap closer to ' + rng(CAL.gap, 2) + ' is better.' },
      { key: 'jaw', name: 'Jaw', weight: 0.14, z: zJaw,
        raw: 'jaw/face width ' + jaw.toFixed(3),
        range: 'Typical jaw width: ' + rng(CAL.jaw, 2) + ' of face width. ' +
          (female ? 'A narrower jaw scores higher for women.' : 'A wider jaw scores higher for men.') +
          ' The real jaw angle needs a side photo.' },
      { key: 'feat', name: 'Nose & lips', weight: 0.14, z: zFeat,
        raw: 'eye gap/nose ' + icdNose.toFixed(3) + ', lips ' + lipRatio.toFixed(3) + ', mouth/nose ' + mouthNose.toFixed(3),
        range: 'Typical eye gap/nose width: ' + rng(CAL.icdNose, 2, gender) + '. Upper/lower lip: ' + rng(CAL.lipRatio, 2) + '. Mouth/nose: ' + rng(CAL.mouthNose, 2) + '. Closer to typical scores higher.' },
      { key: 'skin', name: 'Skin', weight: 0.18, z: zSkin,
        raw: 'texture ' + sk.tex.toFixed(2) + ', blotchiness ' + sk.blotch.toFixed(3) + ', redness ' + sk.red.toFixed(2),
        range: 'Smoother, more even skin scores higher. Skin tone is never scored. Shine, shadows and filters change this result.' }
    ];
    const norm = Math.sqrt(defs.reduce((s, d) => s + d.weight * d.weight, 0));
    const zAll = clampN(defs.reduce((s, d) => s + d.weight * d.z, 0) / norm, -3.5, 3.5);
    window.LAST_Z = zAll;
    const cats = defs.map(d => ({
      name: d.name, score: toScore(d.z), raw: d.raw, range: d.range, weight: d.weight,
      tip: tipFor(d.key, toScore(d.z), gender)
    }));
    return { cats: cats, overall: toScore(zAll), z: zAll, shape: faceShape(face, w, h, gender), metrics: metrics };
  };

  // tips use "good" for 6.5 and above on the new scale
  const baseTip = window.tipFor;
  window.tipFor = function (key, score, gender) {
    return baseTip(key, score >= 6.5 ? 9 : 5, gender);
  };

  window.tierFor = function (v) {
    const z = (v - 5) / 1.15;
    if (z >= 2.2) return 'Model tier';
    if (z >= 1.6) return 'Chad';
    if (z >= 0.9) return 'Chadlite';
    if (z >= 0.35) return 'High-tier normie';
    if (z >= -0.4) return 'Mid with potential';
    if (z >= -1.1) return 'Low-tier, glow-up ready';
    return 'Chopped (for now)';
  };

  window.showScore = function (value) {
    const box = $('score');
    const start = performance.now();
    const z = window.LAST_Z || 0;
    const psl = clampN(4 + z, 0, 8);
    const pct = cdf(z) * 100;
    const pctText = pct > 99 ? 'over 99%' : pct < 1 ? 'under 1%' : 'about ' + Math.round(pct) + '%';
    function tick(now) {
      const t = Math.min((now - start) / 1500, 1);
      const e = 1 - Math.pow(1 - t, 3);
      box.innerHTML =
        '<span class="num">' + (value * e).toFixed(1) + '</span>' +
        '<span class="max">/10</span>' +
        '<div class="tier">' + tierFor(value) + '</div>' +
        (t >= 1 ? '<div class="psl">PSL ' + psl.toFixed(1) + ' · scores higher than ' + pctText + ' of faces (estimate)</div>' : '');
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  };

  const baseCard = window.makeCard;
  window.makeCard = function (score, tier) {
    const c = baseCard(score, tier);
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.fillStyle = '#9ca3af';
    x.font = '38px system-ui, sans-serif';
    x.fillText('PSL ' + clampN(4 + (window.LAST_Z || 0), 0, 8).toFixed(1), 540, 672);
    return c;
  };

  // ---------- mesh on the result photo (same cover mapping as the photo) ----------
  function drawResultMesh() {
    if (!last || !last.face || !window.FACE_TESS) return;
    const wrap = $('wrap'), img = $('frame');
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (!nw || !nh) return;
    let cv = $('meshCv');
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'meshCv'; wrap.appendChild(cv); }
    const sc = Math.min(1, 900 / Math.max(nw, nh));
    cv.width = Math.round(nw * sc);
    cv.height = Math.round(nh * sc);
    const x = cv.getContext('2d');
    x.clearRect(0, 0, cv.width, cv.height);
    x.strokeStyle = 'rgba(34,211,238,0.45)';
    x.lineWidth = Math.max(0.6, cv.width / 900);
    x.beginPath();
    window.FACE_TESS.forEach(c => {
      const a = last.face[c.start], b = last.face[c.end];
      x.moveTo(a.x * cv.width, a.y * cv.height);
      x.lineTo(b.x * cv.width, b.y * cv.height);
    });
    x.stroke();
  }
  const baseRender = window.render;
  window.render = function () {
    baseRender();
    try { drawResultMesh(); } catch (e) { console.error(e); }
  };

  $('picker').addEventListener('change', () => {
    window.CUR_SRC = window.NEXT_SRC || 'upload';
    window.NEXT_SRC = null;
    if (window.CUR_SRC !== 'camera') window.BURST_N = 1;
  });

  // ---------- head pose ----------
  function poseFromMatrix(m) {
    if (!m || m.length < 16) return null;
    const n0 = Math.hypot(m[0], m[1], m[2]) || 1;
    const n1 = Math.hypot(m[4], m[5], m[6]) || 1;
    const n2 = Math.hypot(m[8], m[9], m[10]) || 1;
    const r00 = m[0] / n0, r10 = m[1] / n0;
    const r11 = m[5] / n1;
    const r02 = m[8] / n2, r12 = m[9] / n2, r22 = m[10] / n2;
    const d = x => x * 180 / Math.PI;
    const cl = x => Math.max(-1, Math.min(1, x));
    return {
      yaw: Math.abs(d(Math.asin(cl(r02)))),
      pitch: Math.abs(d(Math.asin(cl(r12)))),
      roll: Math.abs(d(Math.atan2(r10, r00))),
      total: d(Math.acos(cl((r00 + r11 + r22 - 1) / 2)))
    };
  }
  function yawZ(lm) {
    const dx = Math.abs(lm[454].x - lm[234].x), dz = lm[454].z - lm[234].z;
    return Math.abs(Math.atan2(dz, dx)) * 180 / Math.PI;
  }
  function rollOf(lm, vw, vh) {
    const a = lm.length > 473 ? lm[468] : lm[33], b = lm.length > 473 ? lm[473] : lm[263];
    return Math.atan2((b.y - a.y) * vh, (b.x - a.x) * vw) * 180 / Math.PI;
  }

  const sm = document.createElement('canvas');
  sm.width = 32; sm.height = 32;
  const smx = sm.getContext('2d', { willReadFrequently: true });
  function lightCheck(vid, lm, vw, vh) {
    try {
      const x0 = clampN(Math.min(lm[234].x, lm[454].x) * vw, 0, vw - 8);
      const y0 = clampN(Math.min(lm[10].y, lm[152].y) * vh, 0, vh - 8);
      const sw = clampN(Math.abs(lm[454].x - lm[234].x) * vw, 8, vw - x0);
      const sh = clampN(Math.abs(lm[152].y - lm[10].y) * vh, 8, vh - y0);
      smx.drawImage(vid, x0, y0, sw, sh, 0, 0, 32, 32);
      const d = smx.getImageData(0, 0, 32, 32).data;
      let all = 0, left = 0, right = 0;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const i = (y * 32 + x) * 4;
          const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          all += l;
          if (x < 16) left += l; else right += l;
        }
      }
      const mean = all / 1024;
      const side = Math.abs(left - right) / 512 / (mean || 1);
      if (mean < 70) return 'Too dark. Face a window or turn on a light.';
      if (mean > 205) return 'Too bright. Move away from direct light.';
      if (side > 0.25) return 'Light is uneven. Face the light so both sides match.';
    } catch (e) {}
    return '';
  }

  function alignCheck(res, vw, vh, lightNote) {
    const lm = res.lm;
    const faceW = Math.abs(lm[454].x - lm[234].x);
    const cx = (lm[454].x + lm[234].x) / 2;
    const cy = (lm[10].y + lm[152].y) / 2;
    const yaw = yawZ(lm), turn = headTurn(lm), roll = Math.abs(rollOf(lm, vw, vh));
    const P = poseFromMatrix(res.mat);
    const pitch = P ? P.pitch : 0;
    let text = 'Perfect. Hold still.', ok = false;
    if (faceW < 0.25) text = 'Move closer.';
    else if (faceW > 0.65) text = 'Move back a little.';
    else if (Math.abs(cx - 0.5) > 0.12 || Math.abs(cy - 0.5) > 0.15) text = 'Center your face in the frame.';
    else if (yaw > 7 || turn > 0.09) text = 'Look straight at the camera. Do not turn your head.';
    else if (pitch > 9) text = 'Keep your chin level. Do not tilt up or down.';
    else if (roll > 5) text = 'Keep your head upright, not tilted.';
    else if (lightNote) text = lightNote;
    else ok = true;
    if (DEV) {
      text += ' [yaw ' + yaw.toFixed(1) + ', turn ' + turn.toFixed(3) + ', pitch ' + pitch.toFixed(1) +
        ', roll ' + roll.toFixed(1) + (P ? ', total ' + P.total.toFixed(1) : '') + ']';
    }
    return { ok: ok, text: text };
  }

  function drawMesh(x, lm, vw, vh, ok) {
    if (window.FACE_TESS) {
      x.strokeStyle = ok ? 'rgba(34,197,94,0.65)' : 'rgba(34,211,238,0.45)';
      x.lineWidth = Math.max(0.8, vw / 800);
      x.beginPath();
      window.FACE_TESS.forEach(c => {
        const a = lm[c.start], b = lm[c.end];
        x.moveTo(a.x * vw, a.y * vh);
        x.lineTo(b.x * vw, b.y * vh);
      });
      x.stroke();
    }
    x.strokeStyle = 'rgba(250,204,21,0.9)';
    x.lineWidth = Math.max(1, vw / 500);
    x.beginPath();
    x.moveTo(lm[10].x * vw, lm[10].y * vh); x.lineTo(lm[152].x * vw, lm[152].y * vh);
    x.moveTo(lm[33].x * vw, lm[33].y * vh); x.lineTo(lm[263].x * vw, lm[263].y * vh);
    x.stroke();
  }

  // ---------- live camera ----------
  const HOLD_MS = 1500;
  async function openLive() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = '<div class="card3 wide"><div class="camwrap bad" id="camBox"><video id="camVid" autoplay playsinline muted></video><canvas id="liveCv"></canvas></div>' +
      '<p id="camMsg" style="color:#9ca3af">Starting camera...</p>' +
      '<button id="camShot">Capture now</button><button id="camClose" class="ghost">Cancel</button></div>';
    document.body.appendChild(o);
    let stream = null, alive = true, raf = 0, done = false;
    const stop = () => {
      alive = false;
      cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach(t => t.stop());
      o.remove();
    };
    $('camClose').onclick = stop;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
    } catch (e) {
      const m = $('camMsg');
      if (m) m.textContent = 'Camera is blocked or not available. Allow camera access, or use Start Scan to pick a photo.';
      return;
    }
    if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
    const vid = $('camVid'), cv = $('liveCv'), box = $('camBox'), msg = $('camMsg'), shot = $('camShot');
    vid.srcObject = stream;
    msg.textContent = 'Loading face scanner...';
    try { await window.startLive(); } catch (e) {
      if (alive) msg.textContent = 'Face scanner failed to load. Check your internet and try again.';
      return;
    }
    if (!alive) return;

    const samples = [];
    let okFrames = 0, holdStart = 0, lastTs = 0, n = 0, lightNote = '';
    const setState = (ok, text) => {
      box.className = 'camwrap ' + (ok ? 'ok' : 'bad');
      msg.textContent = text;
      shot.className = ok ? 'go' : '';
    };

    function capture() {
      if (done) return;
      done = true;
      const vw = vid.videoWidth, vh = vid.videoHeight;
      if (!vw || !vh) { done = false; return; }
      const c = document.createElement('canvas');
      c.width = vw; c.height = vh;
      c.getContext('2d').drawImage(vid, 0, 0, vw, vh);
      const med = samples.length >= 5 ? medianFace(samples) : null;
      const used = samples.length;
      c.toBlob(blob => {
        if (!blob) { done = false; return; }
        const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const pk = $('picker');
        pk.files = dt.files;
        window.FACE_OVERRIDE = med;
        window.BURST_N = med ? used : 1;
        window.NEXT_SRC = 'camera';
        stop();
        pk.dispatchEvent(new Event('change'));
      }, 'image/jpeg', 0.92);
    }
    shot.onclick = capture;

    function loop() {
      if (!alive) return;
      const vw = vid.videoWidth, vh = vid.videoHeight;
      if (vw && vh && !done) {
        if (cv.width !== vw || cv.height !== vh) { cv.width = vw; cv.height = vh; }
        const x = cv.getContext('2d');
        const ts = performance.now();
        const res = ts > lastTs ? window.detectLive(vid, ts) : null;
        lastTs = ts;
        x.drawImage(vid, 0, 0, vw, vh);
        n++;
        if (!res) {
          okFrames = 0; holdStart = 0; samples.length = 0;
          setState(false, 'No face found. Face the camera in good light.');
        } else {
          const lm = res.lm;
          if (n % 6 === 0) lightNote = lightCheck(vid, lm, vw, vh);
          const chk = alignCheck(res, vw, vh, lightNote);
          drawMesh(x, lm, vw, vh, chk.ok);
          if (chk.ok) {
            okFrames++;
            samples.push(lm.map(p => ({ x: p.x, y: p.y, z: p.z })));
            if (samples.length > 24) samples.shift();
            if (okFrames >= 6) {
              if (!holdStart) holdStart = ts;
              const left = HOLD_MS - (ts - holdStart);
              if (left <= 0 && samples.length >= 8) { capture(); return; }
              setState(true, 'Hold still... ' + Math.max(1, Math.ceil(left / 500)));
            } else {
              setState(true, 'Good. Hold still...');
            }
          } else {
            okFrames = 0; holdStart = 0; samples.length = 0;
            setState(false, chk.text);
          }
        }
      }
      raf = requestAnimationFrame(loop);
    }
    loop();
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
        const rec = { g: gender, src: window.CUR_SRC || 'upload', m: {} };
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
    let html = prevReport(r, q, notes);
    html = html.replace(
      'Most facial ratios are similar in men and women, so the male/female choice only changes the nose and middle/lower-third ranges.',
      'Scores are percentile-style: 5 is an average face and 8 or more is rare. The male/female choice changes the ranges for the nose, the thirds and the jaw. Where research is mixed (for example jaw width and eye shape), scoring follows common looksmaxing ideals, which are cultural preferences, not facts. Hair, expression and bone detail cannot be measured from one photo.'
    );
    const src = window.CUR_SRC === 'camera'
      ? 'Live camera, median of ' + (window.BURST_N || 1) + ' frames.'
      : 'Uploaded photo, one frame. The live camera gives more consistent scores.';
    const head = '<div class="cat"><div class="top"><span>Scan source</span></div><div class="tip">' + src +
      (DEV ? ' Calibration: ' + CAL.version + '.' : '') + '</div></div>';
    return head + html + (CALMODE ? calHTML(r, notes) : '');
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