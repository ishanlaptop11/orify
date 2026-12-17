// v4.js - percentile (z-score) scoring with PSL, aligned face mesh, live camera with pose check,
// burst median capture, retake, downloadable report, calibration collector.
// Load LAST (after v3.js, cal.js and measure.js).
(function () {
  if (window.__ORIFY_V4) { console.warn('v4.js was loaded twice. Ignoring the second copy.'); return; }
  window.__ORIFY_V4 = true;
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
    .hold { height: 6px; background: #26262f; border-radius: 3px; margin-top: 10px; overflow: hidden; }
    #holdBar { height: 100%; width: 0; background: #22c55e; }
    .tips { font-size: 0.8rem; color: #6b7280; margin: 6px 0 0; }
    .psl { color: #9ca3af; font-size: 0.95rem; margin-top: 4px; }
    #dlBtn, #retakeBtn { background: transparent; border: 2px solid #8b5cf6; }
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
  // a frame's landmarks packed into one array (x, y, z for each point)
  function snap(lm) {
    const a = new Float32Array(lm.length * 3);
    for (let i = 0; i < lm.length; i++) { a[i * 3] = lm[i].x; a[i * 3 + 1] = lm[i].y; a[i * 3 + 2] = lm[i].z; }
    return a;
  }
  function medianFace(samples) {
    const n = samples[0].length / 3, out = new Array(n), buf = new Array(samples.length);
    for (let i = 0; i < n; i++) {
      const o = {};
      ['x', 'y', 'z'].forEach((k, j) => {
        for (let s = 0; s < samples.length; s++) buf[s] = samples[s][i * 3 + j];
        o[k] = median(buf);
      });
      out[i] = o;
    }
    return out;
  }
  // drops frames that moved or blinked: keep frames whose key points stay close to the typical frame
  const KEYPTS = [1, 10, 33, 61, 152, 263, 291];
  function trimSamples(samples) {
    if (samples.length < 10) return samples;
    const meds = KEYPTS.map(i => [median(samples.map(s => s[i * 3])), median(samples.map(s => s[i * 3 + 1]))]);
    const dev = samples.map(s => KEYPTS.reduce((t, i, k) => t + Math.hypot(s[i * 3] - meds[k][0], s[i * 3 + 1] - meds[k][1]), 0));
    const limit = median(dev) * 2.5 + 1e-4;
    const kept = samples.filter((s, i) => dev[i] <= limit);
    return kept.length >= 8 ? kept : samples;
  }

  // CAL entries are {mu, sd} or {male:{mu,sd}, female:{mu,sd}}
  const sg = (e, g) => (e.mu === undefined ? e[g] : e);
  const zf = (v, c) => (v - c.mu) / c.sd;
  const typ = (v, c) => clampN((0.8 - Math.abs(zf(v, c))) / 0.6, -3, 1.33);
  const up = (v, c, cap) => clampN(zf(v, c), -3, cap);
  const down = (v, c, cap) => clampN(-zf(v, c), -3, cap);
  const toScore = z => clampN(5 + 1.15 * z, 1, 9.5);
  const rng = (e, dec, g) => {
    const c = sg(e, g);
    return (c.mu - c.sd).toFixed(dec) + ' to ' + (c.mu + c.sd).toFixed(dec);
  };

  function calStatus() {
    if (!CAL.n) return { level: 'Estimated', text: 'Scoring calibration: estimated, not yet calibrated on real faces.' };
    const r = OM.reliability(CAL.n.male, CAL.n.female);
    return { level: r.level, text: 'Scoring calibration: ' + CAL.n.male + ' male and ' + CAL.n.female + ' female faces. Reliability: ' + r.level + '.' };
  }

  // ---------- scoring (measurements come from measure.js, shared with the calibration runner) ----------
  window.analyze = function (face, img, gender) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const g = OM.measureGeo(face, img);
    const sk = OM.measureSkin(face, img) || { tex: CAL.tex.mu, blotch: CAL.blotch.mu, red: CAL.red.mu };
    const m = Object.assign({}, g, { tex: sk.tex, blotch: sk.blotch, red: sk.red });

    // outlier check: a value this far from typical is more likely a detection error than a real face
    window.LAST_OUTLIERS = OM.KEYS.filter(k => Math.abs(zf(m[k], sg(CAL[k], gender))) > 5);

    const cat = arr => arr.reduce((s, v) => s + v, 0) / Math.sqrt(arr.length);
    const female = gender === 'female';
    const zSym = clampN(-zf(m.asym, CAL.asym), -3, 2);
    const zProp = cat([typ(m.midLower, sg(CAL.midLower, gender)), typ(m.icdFace, CAL.icdFace)]);
    const zEye = cat([up(m.tilt, CAL.tilt, 1.2), up(m.open, CAL.open, 1.0), typ(m.gap, CAL.gap)]);
    const zJaw = female ? down(m.jaw, CAL.jaw, 1.0) : up(m.jaw, CAL.jaw, 1.0);
    const zFeat = cat([typ(m.icdNose, sg(CAL.icdNose, gender)), typ(m.lipRatio, CAL.lipRatio), typ(m.mouthNose, CAL.mouthNose)]);
    const zSkin = cat([down(m.tex, CAL.tex, 1.5), down(m.blotch, CAL.blotch, 1.5), down(m.red, CAL.red, 1.5)]);

    const defs = [
      { key: 'sym', name: 'Symmetry', weight: 0.22, z: zSym,
        raw: 'asymmetry ' + m.asym.toFixed(4),
        range: 'Typical asymmetry: ' + rng(CAL.asym, 3) + '. Lower is better, and head angle changes it.' },
      { key: 'prop', name: 'Proportions', weight: 0.15, z: zProp,
        raw: 'mid/lower ' + m.midLower.toFixed(3) + ', eye spacing/face width ' + m.icdFace.toFixed(3),
        range: 'Typical middle/lower third: ' + rng(CAL.midLower, 2, gender) + '. Eye spacing: ' + rng(CAL.icdFace, 3) + ' of face width. Closer to typical scores higher.' },
      { key: 'eye', name: 'Eyes', weight: 0.17, z: zEye,
        raw: 'tilt ' + m.tilt.toFixed(2) + '°, openness ' + m.open.toFixed(3) + ', gap ' + m.gap.toFixed(3),
        range: 'Typical tilt: ' + rng(CAL.tilt, 1) + '° and openness ' + rng(CAL.open, 2) + '. A higher tilt and rounder eyes score higher up to the top of that range. Eye gap closer to ' + rng(CAL.gap, 2) + ' is better.' },
      { key: 'jaw', name: 'Jaw', weight: 0.14, z: zJaw,
        raw: 'jaw/face width ' + m.jaw.toFixed(3),
        range: 'Typical jaw width: ' + rng(CAL.jaw, 2) + ' of face width. ' +
          (female ? 'A narrower jaw scores higher for women.' : 'A wider jaw scores higher for men.') +
          ' The real jaw angle needs a side photo.' },
      { key: 'feat', name: 'Nose & lips', weight: 0.14, z: zFeat,
        raw: 'eye gap/nose ' + m.icdNose.toFixed(3) + ', lips ' + m.lipRatio.toFixed(3) + ', mouth/nose ' + m.mouthNose.toFixed(3),
        range: 'Typical eye gap/nose width: ' + rng(CAL.icdNose, 2, gender) + '. Upper/lower lip: ' + rng(CAL.lipRatio, 2) + '. Mouth/nose: ' + rng(CAL.mouthNose, 2) + '. Closer to typical scores higher.' },
      { key: 'skin', name: 'Skin', weight: 0.18, z: zSkin,
        raw: 'texture ' + m.tex.toFixed(2) + ', blotchiness ' + m.blotch.toFixed(3) + ', redness ' + m.red.toFixed(2),
        range: 'Smoother, more even skin scores higher. Skin tone is never scored. Shine, shadows and filters change this result.' }
    ];
    const norm = Math.sqrt(defs.reduce((s, d) => s + d.weight * d.weight, 0));
    const zAll = clampN(defs.reduce((s, d) => s + d.weight * d.z, 0) / norm, -3.5, 3.5);
    window.LAST_Z = zAll;
    const cats = defs.map(d => ({
      name: d.name, score: toScore(d.z), raw: d.raw, range: d.range, weight: d.weight,
      tip: tipFor(d.key, toScore(d.z), gender)
    }));
    return { cats: cats, overall: toScore(zAll), z: zAll, shape: faceShape(face, w, h, gender), metrics: m };
  };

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

  // extra photo-quality notes: low resolution and unusual measurements
  const basePQ = window.photoQuality;
  window.photoQuality = function (img, face) {
    const q = basePQ(img, face);
    const fw = Math.abs(face[454].x - face[234].x) * img.naturalWidth;
    if (fw < 180) q.notes.push('Low resolution (the face is only ' + Math.round(fw) + ' px wide). Move closer or use a sharper photo.');
    if (window.LAST_OUTLIERS && window.LAST_OUTLIERS.length) {
      q.notes.push('Some measurements look unusual (' + window.LAST_OUTLIERS.join(', ') + '). Retake straight-on in good light.');
    }
    return q;
  };

  // ---------- mesh on the result photo ----------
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

  // ---------- retake + download buttons ----------
  const dlBtn = document.createElement('button');
  dlBtn.id = 'dlBtn'; dlBtn.hidden = true; dlBtn.textContent = 'Download report';
  const retakeBtn = document.createElement('button');
  retakeBtn.id = 'retakeBtn'; retakeBtn.hidden = true; retakeBtn.textContent = 'Retake scan';
  (($('shareBtn') || $('reportBtn'))).insertAdjacentElement('afterend', dlBtn);
  dlBtn.insertAdjacentElement('afterend', retakeBtn);

  const baseRender = window.render;
  window.render = function () {
    baseRender();
    try { drawResultMesh(); } catch (e) { console.error(e); }
    dlBtn.hidden = false;
    retakeBtn.hidden = false;
  };

  $('picker').addEventListener('change', () => {
    window.CUR_SRC = window.NEXT_SRC || 'upload';
    window.NEXT_SRC = null;
    if (window.CUR_SRC !== 'camera') window.BURST_N = 1;
    dlBtn.hidden = true;
    retakeBtn.hidden = true;
  });

  function sourceText() {
    return window.CUR_SRC === 'camera'
      ? 'Live camera, median of ' + (window.BURST_N || 1) + ' frames.'
      : 'Uploaded photo, one frame. The live camera gives more consistent scores.';
  }
  function reportFileHTML(r) {
    const z = r.z, psl = clampN(4 + z, 0, 8), pct = cdf(z) * 100;
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const rows = r.cats.map(c => '<tr><td>' + esc(c.name) + '</td><td><b>' + c.score.toFixed(1) + '</b>/10</td><td>' +
      esc(c.tip) + '<br><small>' + esc(c.range) + '</small></td></tr>').join('');
    return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>Orify scan report</title><style>body{font-family:system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#111;line-height:1.5}' +
      'table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}small{color:#555}.big{font-size:3rem;font-weight:700}</style></head><body>' +
      '<h1>Orify scan report</h1><p>' + esc(new Date().toLocaleDateString()) + ' · ' + esc(gender) + ' · ' + esc(sourceText()) + '</p>' +
      '<div class="big">' + r.overall.toFixed(1) + '<small>/10</small></div>' +
      '<p><b>' + esc(tierFor(r.overall)) + '</b> · PSL ' + psl.toFixed(1) + ' · scores higher than about ' + Math.round(pct) + '% of faces (estimate)</p>' +
      '<p>Face shape: ' + esc(r.shape.name) + '. ' + esc(r.shape.tip) + '</p>' +
      '<table><tr><th>Measure</th><th>Score</th><th>What it means</th></tr>' + rows + '</table>' +
      '<p><small>' + esc(calStatus().text) + '</small></p>' +
      '<p><small>Estimates from one photo. Scores change with angle, light and expression, and they say nothing about your worth. Your photo was not uploaded or stored.</small></p></body></html>';
  }
  dlBtn.onclick = () => {
    if (!last || !last.result) return;
    const blob = new Blob([reportFileHTML(last.result)], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'orify-report.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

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
    const yaw = OM.yawZ(lm), turn = OM.headTurn(lm), roll = Math.abs(OM.rollOf(lm, vw, vh));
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
  function camError(e) {
    const n = e && e.name;
    if (window.isSecureContext === false) return 'The camera only works on a secure (https) page.';
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera permission was denied. Allow camera access in your browser settings, then try again.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found on this device. Use Start Scan to pick a photo instead.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'The camera is being used by another app. Close it and try again.';
    return 'The camera could not start. Use Start Scan to pick a photo instead.';
  }
  async function getStream() {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
    } catch (e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      throw e;
    }
  }

  async function openLive() {
    if ($('liveOverlay')) return;
    const o = document.createElement('div');
    o.className = 'overlay';
    o.id = 'liveOverlay';
    o.innerHTML = '<div class="card3 wide"><div class="camwrap bad" id="camBox"><video id="camVid" autoplay playsinline muted></video><canvas id="liveCv"></canvas></div>' +
      '<div class="hold"><div id="holdBar"></div></div>' +
      '<p id="camMsg" style="color:#9ca3af">Starting camera...</p>' +
      '<p class="tips">Phone at eye level, arm\'s length. Face a window. Neutral face, hair off your forehead, no glasses.</p>' +
      '<button id="camShot">Capture now</button><button id="camClose" class="ghost">Cancel</button></div>';
    document.body.appendChild(o);
    let stream = null, alive = true, raf = 0, done = false;
    const onHide = () => { if (document.hidden) stop(); };
    const stop = () => {
      alive = false;
      cancelAnimationFrame(raf);
           document.removeEventListener('visibilitychange', onHide);
      window.LIVE_CB = null;
      if (stream) stream.getTracks().forEach(t => t.stop());
      o.remove();
    };
    document.addEventListener('visibilitychange', onHide);
    $('camClose').onclick = stop;
    try {
      stream = await getStream();
    } catch (e) {
      const m = $('camMsg');
      if (m) m.textContent = camError(e);
      return;
    }
    if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
    const vid = $('camVid'), cv = $('liveCv'), box = $('camBox'), msg = $('camMsg'), shot = $('camShot'), bar = $('holdBar');
    vid.srcObject = stream;
    msg.textContent = 'Loading face scanner...';
    try { await window.startLive(); } catch (e) {
      console.error(e);
      if (alive) msg.textContent = 'The face scanner could not load. Check your internet connection and try again.';
      return;
    }
    if (!alive) return;

    const samples = [];
    let okFrames = 0, holdStart = 0, lastTs = 0, lastDet = 0, avgMs = 20, n = 0, detN = 0, lightNote = '', lastRes = null, lastChk = null;
    const gapMs = () => (avgMs > 45 ? 70 : avgMs > 28 ? 35 : 0);
    const setState = (ok, text) => {
      box.className = 'camwrap ' + (ok ? 'ok' : 'bad');
      msg.textContent = text;
      shot.className = ok ? 'go' : '';
    };
    const setBar = p => { bar.style.width = clampN(p, 0, 100) + '%'; };

    function capture() {
      if (done) return;
      done = true;
      const vw = vid.videoWidth, vh = vid.videoHeight;
      if (!vw || !vh) { done = false; return; }
      const c = document.createElement('canvas');
      c.width = vw; c.height = vh;
      c.getContext('2d').drawImage(vid, 0, 0, vw, vh);
      const kept = trimSamples(samples);
      const med = kept.length >= 5 ? medianFace(kept) : null;
      c.toBlob(blob => {
        if (!blob) { done = false; return; }
        const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
        if (window.LIVE_CB) {
          const cb = window.LIVE_CB;
          window.LIVE_CB = null;
          stop();
          cb(file, med, kept.length);
          return;
        }
        const dt = new DataTransfer();
        dt.items.add(file);
        const pk = $('picker');
        pk.files = dt.files;
        window.FACE_OVERRIDE = med;
        window.BURST_N = med ? kept.length : 1;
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
        let fresh = false, res = lastRes;
        // slow phones: detect less often and reuse the last result in between
        if (ts > lastTs && ts - lastDet >= gapMs()) {
          const t0 = performance.now();
          res = window.detectLive(vid, ts);
          avgMs = avgMs * 0.9 + (performance.now() - t0) * 0.1;
          lastDet = ts; lastRes = res; fresh = true;
        }
        lastTs = ts;
        x.drawImage(vid, 0, 0, vw, vh);
        n++;
        if (!res) {
          if (fresh) {
            okFrames = 0; holdStart = 0; samples.length = 0; lastChk = null; setBar(0);
            setState(false, 'No face found. Face the camera in good light.');
          }
        } else {
          const lm = res.lm;
          if (fresh) {
            detN++;
            if (detN % 6 === 0) lightNote = lightCheck(vid, lm, vw, vh);
            lastChk = alignCheck(res, vw, vh, lightNote);
          }
          const chk = lastChk;
          if (chk) drawMesh(x, lm, vw, vh, chk.ok);
          if (fresh && chk) {
            if (chk.ok) {
              okFrames++;
              samples.push(snap(lm));
              if (samples.length > 24) samples.shift();
              if (okFrames >= 6) {
                if (!holdStart) holdStart = ts;
                const left = HOLD_MS - (ts - holdStart);
                setBar((HOLD_MS - left) / HOLD_MS * 100);
                if (left <= 0 && samples.length >= 8) { capture(); return; }
                setState(true, 'Hold still... ' + Math.max(1, Math.ceil(left / 500)));
              } else {
                setBar(0);
                setState(true, 'Good. Hold still...');
              }
            } else {
              okFrames = 0; holdStart = 0; samples.length = 0; setBar(0);
              setState(false, chk.text);
            }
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
    nb.addEventListener('click', () => { if (window.warmFace) window.warmFace(); openLive(); });
  }
  retakeBtn.onclick = () => { if (window.warmFace) window.warmFace(); openLive(); };
  // start loading the face model on the first tap, not when the page opens
  $('scanBtn').addEventListener('click', () => { if (window.warmFace) window.warmFace(); }, { once: true });

  // ---------- report extras ----------
  const GLOSSARY = '<div class="cat"><div class="top"><span>What the numbers mean</span></div><div class="tip">' +
    '<b>Symmetry</b>: how evenly the left and right sides of the face match. Head angle changes it. ' +
    '<b>Proportions</b>: the balance of the middle and lower face, and the spacing of the eyes. ' +
    '<b>Eyes</b>: canthal tilt (how far the outer corner sits above the inner corner), how open the eyes are, and the gap between them. ' +
    '<b>Jaw</b>: jaw width compared with face width. ' +
    '<b>Nose &amp; lips</b>: nose width against eye gap, the upper/lower lip ratio, and mouth width against nose width. ' +
    '<b>Skin</b>: texture, blotchiness and redness of cheek and forehead patches. Skin tone is never scored. ' +
    '<b>PSL</b>: a looksmaxing-community scale where about 4 is average.</div></div>';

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
    html = html.indexOf('<div class="cat sources">') >= 0
      ? html.replace('<div class="cat sources">', GLOSSARY + '<div class="cat sources">')
      : html + GLOSSARY;
    const cs = calStatus();
    const head = '<div class="cat"><div class="top"><span>Scan source</span></div><div class="tip">' + sourceText() + '</div></div>' +
      '<div class="cat"><div class="top"><span>Score calibration</span><b>' + cs.level + '</b></div><div class="tip">' + cs.text +
      (DEV && CAL.version ? ' Version: ' + CAL.version + '.' : '') + '</div></div>';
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
  window.openLive = openLive;
  window.__t = window.__TEST__ ? { poseFromMatrix, medianFace, trimSamples, snap, median, cdf, typ, up, down, toScore, alignCheck, lightCheck, openLive, camError, reportFileHTML, calStatus } : undefined;
})();