// v2.js - research-based scoring. Must load AFTER extras.js.

function bandScore(v, lo, hi) {
  const mid = (lo + hi) / 2, half = (hi - lo) / 2;
  const dist = Math.abs(v - mid);
  if (dist <= half) return 9 - 2 * (dist / half);
  return 7 - 3 * ((dist - half) / half);
}

function lowerBetter(v, good, bad) {
  const t = Math.min(1, Math.max(0, (v - good) / (bad - good)));
  return 9 - 7 * t;
}

function stdev(a) {
  let s = 0, s2 = 0;
  for (const v of a) { s += v; s2 += v * v; }
  const m = s / a.length;
  return Math.sqrt(Math.max(0, s2 / a.length - m * m));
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

function eyeScore(face, w, h) {
  const { P, d, rollDeg } = levelGeo(face, w, h);
  const tilt = (inner, outer) => {
    const a = P(inner), b = P(outer);
    return Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
  };
  const t = (tilt(133, 33) + tilt(362, 263)) / 2;
  const open = (d(159, 145) / d(33, 133) + d(386, 374) / d(362, 263)) / 2;
  const eyeW = (d(33, 133) + d(362, 263)) / 2;
  const gap = d(133, 362) / eyeW;
  const score = 0.4 * bandScore(t, 2, 13) + 0.3 * bandScore(open, 0.2, 0.45) + 0.3 * bandScore(gap, 0.95, 1.5);
  return {
    score: clamp10(score),
    raw: 'tilt ' + t.toFixed(1) + '°, openness ' + open.toFixed(2) + ', gap ' + gap.toFixed(2) + ', roll ' + rollDeg.toFixed(1) + '°',
    range: 'Typical: tilt about 2 to 13° (studies average near 8°), eye gap 0.95 to 1.5 eye-widths. Same range for men and women.'
  };
}

function jawScore(face, w, h) {
  const { P, d } = geo(face, w, h);
  const ratio = d(172, 397) / d(234, 454);
  const ang = (c, a, b) => {
    const v1 = { x: P(a).x - P(c).x, y: P(a).y - P(c).y };
    const v2 = { x: P(b).x - P(c).x, y: P(b).y - P(c).y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
    return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
  };
  const contour = (ang(58, 132, 172) + ang(288, 361, 397)) / 2;
  return {
    score: clamp10(bandScore(ratio, 0.7, 0.92)),
    raw: 'jaw/face width ' + ratio.toFixed(2) + ', contour angle ' + contour.toFixed(0) + '° (not the clinical gonial angle)',
    range: 'Typical: jaw width about 70 to 92% of face width. The real jaw angle needs a side photo, which we will add later.'
  };
}

function proportionScore(face, w, h, gender) {
  const { d } = geo(face, w, h);
  const midLower = d(9, 2) / d(2, 152);
  const band = gender === 'female' ? [0.86, 1.2] : [0.78, 1.12];
  const icdFace = d(133, 362) / d(234, 454);
  const score = 0.6 * bandScore(midLower, band[0], band[1]) + 0.4 * bandScore(icdFace, 0.2, 0.3);
  return {
    score: clamp10(score),
    raw: 'mid/lower third ' + midLower.toFixed(2) + ', eye spacing/face width ' + icdFace.toFixed(2),
    range: 'Typical middle/lower third: ' + band[0] + ' to ' + band[1] + ' (men tend to have a larger lower third). Eye spacing: 0.20 to 0.30 of face width.'
  };
}

function featureScore(face, w, h, gender) {
  const { d } = geo(face, w, h);
  const nose = d(129, 358);
  const icdNose = d(133, 362) / nose;
  const nb = gender === 'female' ? [0.87, 1.15] : [0.72, 1.06];
  const noseS = bandScore(icdNose, nb[0], nb[1]);
  const lipRatio = d(0, 13) / Math.max(1, d(14, 17));
  const mouthNose = d(61, 291) / nose;
  const lipS = 0.5 * bandScore(lipRatio, 0.45, 0.85) + 0.5 * bandScore(mouthNose, 1.3, 1.9);
  return {
    score: clamp10(0.5 * noseS + 0.5 * lipS),
    raw: 'eye gap/nose width ' + icdNose.toFixed(2) + ', upper/lower lip ' + lipRatio.toFixed(2) + ', mouth/nose ' + mouthNose.toFixed(2),
    range: 'Typical eye gap / nose width: ' + nb[0] + ' to ' + nb[1] + '. Upper/lower lip: 0.45 to 0.85 (about 0.63 is the classic 1:1.6). Mouth/nose width: 1.3 to 1.9.'
  };
}

function skinScore(img, face) {
  const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const faceW = Math.abs(face[454].x - face[234].x) * w;
  const half = Math.max(10, Math.round(faceW * 0.06));
  const size = half * 2;

  function patch(idx) {
    if (w < size || h < size) return null;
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
        for (let yy = -2; yy <= 2; yy++) {
          for (let xx = -2; xx <= 2; xx++) s += L[(y + yy) * size + (x + xx)];
        }
        const m = s / 25;
        hp.push(L[y * size + x] - m);
        lp.push(m);
        rd.push(R[y * size + x]);
      }
    }
    return { mean: meanL, tex: stdev(hp), blotch: stdev(lp) / meanL, red: stdev(rd) };
  }

  const cheeks = [patch(50), patch(280)].filter(Boolean);
  if (!cheeks.length) return { score: 5, raw: 'no skin patch', range: '' };
  const cheekMean = cheeks.reduce((s, p) => s + p.mean, 0) / cheeks.length;
  const fore = patch(151);
  const patches = cheeks.slice();
  if (fore && Math.abs(fore.mean - cheekMean) / cheekMean < 0.35) patches.push(fore);
  const m = key => patches.reduce((s, p) => s + p[key], 0) / patches.length;
  const tex = m('tex'), blotch = m('blotch'), red = m('red');
  const score = 0.4 * lowerBetter(tex, 1.8, 8) + 0.3 * lowerBetter(blotch, 0.025, 0.15) + 0.3 * lowerBetter(red, 0.7, 3.5);
  return {
    score: clamp10(score),
    raw: 'texture ' + tex.toFixed(1) + ', blotchiness ' + blotch.toFixed(3) + ', redness ' + red.toFixed(2) + ', patches ' + patches.length,
    range: 'Smoother, more even skin scores higher. Light or dark skin tone is never scored. Shine, shadows, and filters change this result.'
  };
}

function analyze(face, img, gender) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const sym = symmetryScore(face, w, h);
  sym.range = 'Every face is a little asymmetric. Small differences are normal, and head angle changes this score.';
  const defs = [
    { key: 'sym',  name: 'Symmetry',    weight: 0.22, r: sym },
    { key: 'prop', name: 'Proportions', weight: 0.15, r: proportionScore(face, w, h, gender) },
    { key: 'eye',  name: 'Eyes',        weight: 0.17, r: eyeScore(face, w, h) },
    { key: 'jaw',  name: 'Jaw',         weight: 0.14, r: jawScore(face, w, h) },
    { key: 'feat', name: 'Nose & lips', weight: 0.14, r: featureScore(face, w, h, gender) },
    { key: 'skin', name: 'Skin',        weight: 0.18, r: skinScore(img, face) }
  ];
  const cats = defs.map(c => ({
    name: c.name,
    score: c.r.score,
    raw: c.r.raw,
    range: c.r.range || '',
    weight: c.weight,
    tip: tipFor(c.key, c.r.score, gender)
  }));
  const overall = cats.reduce((s, c) => s + c.score * c.weight, 0);
  return { cats: cats, overall: overall, shape: faceShape(face, w, h, gender) };
}

const SOURCES = [
  ['Canthal tilt measurements', 'https://synapse.koreamed.org/articles/1145916'],
  ['Facial canons tested in 1,050 adults', 'https://pubmed.ncbi.nlm.nih.gov/10096619/'],
  ['3D face study with sex differences', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104'],
  ['Face shape, sex and ageing', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7224454'],
  ['Gonial angle norms', 'https://pmc.ncbi.nlm.nih.gov/articles/6981352'],
  ['Skin colour evenness and attractiveness', 'https://pubmed.ncbi.nlm.nih.gov/22044626/'],
  ['Lip proportions and attractiveness', 'https://pubmed.ncbi.nlm.nih.gov/25921652/']
];

function reportHTML(r, q, notes) {
  const conf = notes.length === 0 ? 'High' : notes.length === 1 ? 'Medium' : 'Low';
  let html = '<div class="cat"><div class="top"><span>Scan confidence</span><b>' + conf + '</b></div>' +
    '<div class="tip">' + (conf === 'High'
      ? 'Angle, light, and sharpness look fine.'
      : 'Retake with the photo fixes below for a more reliable score.') + '</div></div>';
  r.cats.forEach(c => {
    let delta = '';
    const pv = last.prev && last.prev.cats ? last.prev.cats[c.name] : undefined;
    if (typeof pv === 'number') {
      const dd = c.score - pv;
      delta = ' <small>(' + (dd >= 0 ? '+' : '') + dd.toFixed(1) + ')</small>';
    }
    html += '<div class="cat"><div class="top"><span>' + c.name + '</span><b>' + c.score.toFixed(1) + '/10' + delta + '</b></div>' +
      '<div class="bar"><div class="fill" style="width:' + (c.score * 10) + '%"></div></div>' +
      '<div class="tip">' + c.tip + '</div>' +
      '<div class="range">' + c.range + '</div>' +
      (DEV ? '<small>' + c.raw + '</small>' : '') + '</div>';
  });
  html += '<div class="cat"><div class="top"><span>Face shape</span><b>' + r.shape.name + '</b></div>' +
    '<div class="tip">' + r.shape.tip + '</div>' +
    (DEV ? '<small>' + r.shape.raw + '</small>' : '') + '</div>';
  const t = thirdsInfo(last.face, frame.naturalWidth, frame.naturalHeight);
  html += '<div class="cat"><div class="top"><span>Face thirds</span><b>' + t.join('% / ') + '%</b></div>' +
    '<div class="tip">Upper / middle / lower. Studies show most people do not have equal thirds, so this is just for information. The upper third is measured to the top of the face outline, so treat it as approximate.</div></div>';
  html += '<div class="cat"><div class="top"><span>Photo quality</span><b>' + (notes.length ? 'Check' : 'Good') + '</b></div>' +
    '<div class="tip">' + (notes.length ? notes.join(' ') : 'Lighting and sharpness look fine.') + '</div>' +
    (DEV ? '<small>' + q.raw + '</small>' : '') + '</div>';
  html += '<div class="cat"><div class="tip">How we score: each measurement is compared with typical ranges from published studies. Most facial ratios are similar in men and women, so the male/female choice only changes the nose and middle/lower-third ranges. Estimates from one photo can change by about 0.5 with angle and light, and they say nothing about your worth.</div></div>';
  html += '<div class="cat sources">Sources: ' +
    SOURCES.map(s => '<a href="' + s[1] + '" target="_blank" rel="noopener">' + s[0] + '</a>').join(' · ') + '</div>';
  if (DEV) {
    last.devText = ['gender: ' + gender]
      .concat(r.cats.map(c => c.name + ': ' + c.score.toFixed(1) + ' | ' + c.raw))
      .concat(['shape: ' + r.shape.raw, 'quality: ' + q.raw, 'overall: ' + r.overall.toFixed(2)])
      .join('\n');
    html += '<button id="copyDev">Copy numbers</button>';
  }
  return html;
}

document.getElementById('details').addEventListener('click', e => {
  if (e.target.id === 'copyDev' && last && last.devText) {
    navigator.clipboard.writeText(last.devText).then(() => { e.target.textContent = 'Copied'; });
  }
});