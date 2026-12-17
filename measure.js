// measure.js - the measurements the Orify scanner uses, shared with the calibration runner,
// plus the statistics helpers used by calibrate.html. Pure functions, no page needed.
const OM = (function () {
  const KEYS = ['asym', 'tilt', 'open', 'gap', 'jaw', 'midLower', 'icdFace', 'icdNose', 'lipRatio', 'mouthNose', 'tex', 'blotch', 'red'];
  const SEXKEYS = ['midLower', 'icdNose'];
  const DEC = { asym: 4, tilt: 2, open: 3, gap: 3, jaw: 3, midLower: 3, icdFace: 4, icdNose: 3, lipRatio: 3, mouthNose: 3, tex: 2, blotch: 4, red: 2 };

  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  function stdev(a) {
    let s = 0, s2 = 0;
    for (const v of a) { s += v; s2 += v * v; }
    const m = s / a.length;
    return Math.sqrt(Math.max(0, s2 / a.length - m * m));
  }
  function sampleSd(a) {
    if (a.length < 2) return 0;
    const m = mean(a);
    return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1));
  }

  // ---------- geometry ----------
  function geo(face, w, h) {
    const P = i => ({ x: face[i].x * w, y: face[i].y * h });
    const d = (a, b) => { const p = P(a), q = P(b); return Math.hypot(p.x - q.x, p.y - q.y); };
    return { P: P, d: d };
  }
  function levelGeo(face, w, h) {
    let a = face[33], b = face[263];
    if (face.length > 473) { a = face[468]; b = face[473]; }
    const roll = Math.atan2((b.y - a.y) * h, (b.x - a.x) * w);
    const cs = Math.cos(roll), sn = Math.sin(roll);
    const P = i => {
      const x = face[i].x * w, y = face[i].y * h;
      return { x: x * cs + y * sn, y: -x * sn + y * cs };
    };
    const d = (i, j) => { const p = P(i), q = P(j); return Math.hypot(p.x - q.x, p.y - q.y); };
    return { P: P, d: d, rollDeg: roll * 180 / Math.PI };
  }
  function headTurn(face) {
    const nose = face[1].x, left = face[234].x, right = face[454].x;
    const dl = Math.abs(nose - left), dr = Math.abs(right - nose);
    return Math.abs(dl - dr) / (dl + dr);
  }
  function yawZ(lm) {
    const dx = Math.abs(lm[454].x - lm[234].x), dz = lm[454].z - lm[234].z;
    return Math.abs(Math.atan2(dz, dx)) * 180 / Math.PI;
  }
  function rollOf(lm, vw, vh) {
    const a = lm.length > 473 ? lm[468] : lm[33], b = lm.length > 473 ? lm[473] : lm[263];
    return Math.atan2((b.y - a.y) * vh, (b.x - a.x) * vw) * 180 / Math.PI;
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
  // Skin patches are measured on a copy scaled so the face is at most 320 px wide.
  // That makes texture numbers comparable between a 480p webcam and a 12 MP photo.
  function skinMetrics(img, face, mk) {
    mk = mk || (() => document.createElement('canvas'));
    const faceWpx = Math.abs(face[454].x - face[234].x) * img.naturalWidth;
    const scale = Math.min(1, 320 / Math.max(1, faceWpx));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = mk();
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const faceW = faceWpx * scale;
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

  // the 10 shape measurements (no pixels needed)
  function measureGeo(face, img) {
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
    return { asym: asymmetry(face, w, h), tilt: tilt, open: open, gap: gap, jaw: jaw, midLower: midLower,
      icdFace: icdFace, icdNose: icdNose, lipRatio: lipRatio, mouthNose: mouthNose };
  }

  // all 13 metrics, or null when the skin patches cannot be read
  function measure(face, img, mk) {
    const sk = skinMetrics(img, face, mk);
    if (!sk) return null;
    const g = measureGeo(face, img);
    return Object.assign(g, { tex: sk.tex, blotch: sk.blotch, red: sk.red });
  }

  // ---------- statistics ----------
  function median(a) {
    const s = a.slice().sort((p, q) => p - q), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  // drops extreme values (failed detections) with a robust rule, then returns mean and sample sd
  function trimStats(v) {
    let a = v.filter(x => isFinite(x));
    if (a.length >= 8) {
      const med = median(a);
      const mad = median(a.map(x => Math.abs(x - med)));
      if (mad > 0) {
        const keep = a.filter(x => Math.abs(x - med) <= 5 * 1.4826 * mad);
        if (keep.length >= a.length * 0.8) a = keep;
      }
    }
    return { mu: mean(a), sd: sampleSd(a), n: a.length };
  }
  function statsOf(rows) {
    const out = {};
    KEYS.forEach(k => { out[k] = trimStats(rows.map(r => r.m[k])); });
    return out;
  }
  // average of the two sexes: pooled variance = mean within-sex variance + variance of the two means
  function pool(a, b) {
    return {
      mu: (a.mu + b.mu) / 2,
      sd: Math.sqrt((a.sd * a.sd + b.sd * b.sd) / 2 + Math.pow((a.mu - b.mu) / 2, 2)),
      n: a.n + b.n
    };
  }
  function calText(sm, sf, label, nm, nf) {
    const f = (k, v) => +v.toFixed(DEC[k]);
    const one = k => { const p = pool(sm[k], sf[k]); return '{ mu: ' + f(k, p.mu) + ', sd: ' + f(k, p.sd) + ' }'; };
    const two = k => '{ male: { mu: ' + f(k, sm[k].mu) + ', sd: ' + f(k, sm[k].sd) + ' }, female: { mu: ' + f(k, sf[k].mu) + ', sd: ' + f(k, sf[k].sd) + ' } }';
    const lines = KEYS.map(k => '  ' + k + ': ' + (SEXKEYS.indexOf(k) >= 0 ? two(k) : one(k)));
    const nLine = (typeof nm === 'number' && typeof nf === 'number') ? '  n: { male: ' + nm + ', female: ' + nf + ' },\n' : '';
    return '// cal.js - mu = typical value, sd = normal spread. Made by the calibration runner.\nconst CAL = {\n  version: \'' + label + '\',\n' + nLine + lines.join(',\n') + '\n};\n';
  }
  // how much to trust a calibration, from the number of faces of the smaller group
  function reliability(nm, nf) {
    const n = Math.min(nm || 0, nf || 0);
    if (n >= 100) return { level: 'High', text: 'High: 100 or more faces of each sex.' };
    if (n >= 30) return { level: 'Medium', text: 'Medium: 30 to 99 faces of each sex. More faces will make it steadier.' };
    return { level: 'Low', text: 'Low: fewer than 30 faces of one sex. Treat the numbers as rough.' };
  }
  function pearson(x, y) {
    const n = x.length;
    if (n < 3) return NaN;
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      const dx = x[i] - mx, dy = y[i] - my;
      sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
    }
    return sxy / Math.sqrt(sxx * syy);
  }
  // rowsBySex = { male: [{name, m, rating}], female: [...] }; only rows with a rating are used.
  // Values and ratings are standardised within each sex, then pooled, so sex differences do not distort r.
  function validate(rowsBySex) {
    const res = {};
    KEYS.forEach(k => { res[k] = { vx: [], dx: [], ry: [] }; });
    ['male', 'female'].forEach(sx => {
      const rows = (rowsBySex[sx] || []).filter(r => typeof r.rating === 'number' && isFinite(r.rating));
      if (rows.length < 5) return;
      const rm = mean(rows.map(r => r.rating)), rs = sampleSd(rows.map(r => r.rating));
      if (!(rs > 0)) return;
      KEYS.forEach(k => {
        const vals = rows.map(r => r.m[k]);
        const m = mean(vals), s = sampleSd(vals);
        if (!(s > 0)) return;
        rows.forEach((r, i) => {
          const z = (vals[i] - m) / s;
          res[k].vx.push(z);
          res[k].dx.push(Math.abs(z));
          res[k].ry.push((r.rating - rm) / rs);
        });
      });
    });
    return KEYS.map(k => ({
      key: k,
      n: res[k].ry.length,
      rValue: pearson(res[k].vx, res[k].ry),
      rDeviation: pearson(res[k].dx, res[k].ry)
    }));
  }

  return { KEYS: KEYS, SEXKEYS: SEXKEYS, measure: measure, measureGeo: measureGeo, measureSkin: (face, img, mk) => skinMetrics(img, face, mk), reliability: reliability, headTurn: headTurn, yawZ: yawZ, rollOf: rollOf,
    trimStats: trimStats, statsOf: statsOf, pool: pool, calText: calText, pearson: pearson, validate: validate, mean: mean, sampleSd: sampleSd };
})();