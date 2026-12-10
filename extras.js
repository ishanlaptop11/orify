// Loaded after script.js, so these versions replace the older ones.

function proportionScore(face, w, h, gender) {
  const { d } = geo(face, w, h);
  const thirds = d(9, 2) / d(2, 152);
  const eyeW = (d(33, 133) + d(362, 263)) / 2;
  const gap = d(133, 362) / eyeW;
  const idealThirds = gender === 'female' ? 0.97 : 1.0;
  const dev = (Math.abs(thirds - idealThirds) + Math.abs(gap - 1)) / 2;
  return { score: clamp10(10 - dev * 15), raw: 'thirds ' + thirds.toFixed(2) + ', eye gap ' + gap.toFixed(2) };
}

function eyeScore(face, w, h, gender) {
  const { P, d } = geo(face, w, h);
  const tilt = (inner, outer) => {
    const a = P(inner), b = P(outer);
    return Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
  };
  const t = (tilt(133, 33) + tilt(362, 263)) / 2;
  const open = (d(159, 145) / d(33, 133) + d(386, 374) / d(362, 263)) / 2;
  const eyeW = (d(33, 133) + d(362, 263)) / 2;
  const gap = d(133, 362) / eyeW;
  const idealTilt = gender === 'female' ? 6 : 4;
  const idealOpen = gender === 'female' ? 0.36 : 0.32;
  const tiltPen = Math.max(0, Math.abs(t - idealTilt) - 3) * 0.5;
  const openPen = Math.max(0, Math.abs(open - idealOpen) - 0.07) * 12;
  const gapPen = Math.max(0, Math.abs(gap - 1) - 0.12) * 8;
  return {
    score: clamp10(10 - tiltPen - openPen - gapPen),
    raw: 'tilt ' + t.toFixed(1) + '°, openness ' + open.toFixed(2) + ', gap ' + gap.toFixed(2)
  };
}

function featureScore(face, w, h, gender) {
  const { d } = geo(face, w, h);
  const noseW = d(129, 358);
  const noseRatio = noseW / d(133, 362);
  const mouthToNose = d(61, 291) / noseW;
  const lipRatio = d(14, 17) / Math.max(1, d(0, 13));
  const idealNose = gender === 'female' ? 0.95 : 1.05;
  const nosePen = Math.max(0, Math.abs(noseRatio - idealNose) - 0.12) * 8;
  const mouthPen = Math.max(0, Math.abs(mouthToNose - 1.5) - 0.2) * 4;
  const lipPen = Math.max(0, Math.abs(lipRatio - 1.5) - 0.4) * 2;
  return {
    score: clamp10(10 - nosePen - mouthPen - lipPen),
    raw: 'nose/eye gap ' + noseRatio.toFixed(2) + ', mouth/nose ' + mouthToNose.toFixed(2) + ', lip ratio ' + lipRatio.toFixed(2)
  };
}

function thirdsInfo(face, w, h) {
  const { d } = geo(face, w, h);
  const a = d(10, 9), b = d(9, 2), c = d(2, 152);
  const t = a + b + c;
  return [a, b, c].map(v => Math.round(v / t * 100));
}

function faceShape(face, w, h, gender) {
  const { d } = geo(face, w, h);
  const width = d(234, 454);
  const len = d(10, 152) / width;
  const jaw = d(172, 397) / width;
  const fore = d(54, 284) / width;
  let name;
  if (len > 1.5) name = 'Oblong';
  else if (len < 1.3) name = jaw > 0.85 ? 'Square' : 'Round';
  else if (jaw > 0.88) name = 'Square';
  else if (fore > 0.8 && jaw < 0.78) name = 'Heart';
  else if (fore < 0.75 && jaw < 0.78) name = 'Diamond';
  else name = 'Oval';
  const tipsM = {
    Oval: 'Balanced shape. Most cuts suit you, like textured crops and quiffs.',
    Round: 'Add height on top and keep the sides short and tight to lengthen the face.',
    Square: 'A slightly longer, textured top softens a strong jaw.',
    Oblong: 'Avoid too much height on top. A fringe or side volume shortens the look.',
    Heart: 'Medium-length styles with side volume, and a light beard, balance a narrower chin.',
    Diamond: 'A fringe and volume at the forehead help balance wide cheekbones.'
  };
  const tipsF = {
    Oval: 'Balanced shape. Most styles work, from long layers to bobs.',
    Round: 'Long layers and side-swept parts lengthen the face. Avoid chin-length blunt cuts.',
    Square: 'Soft layers and waves around the jaw soften angles.',
    Oblong: 'Fringes and side volume shorten the look. Avoid very long, flat hair.',
    Heart: 'Side-swept bangs and volume at chin level balance a wider forehead.',
    Diamond: 'Bangs and volume at the forehead and chin balance wide cheekbones.'
  };
  return {
    name: name,
    tip: (gender === 'female' ? tipsF : tipsM)[name],
    raw: 'length ' + len.toFixed(2) + ', jaw ' + jaw.toFixed(2) + ', forehead ' + fore.toFixed(2)
  };
}

function tipFor(key, score, gender) {
  const good = score >= 8;
  const f = gender === 'female';
  const tips = {
    sym: good
      ? 'Very balanced. Keep photos straight-on and evenly lit.'
      : 'Mostly genetic and affected by head angle, so retake straight-on with a neutral face. A fitting haircut and tidy brows help balance the look.',
    prop: good
      ? 'Well-balanced proportions.'
      : (f ? 'Proportions are mostly fixed. Fringes, face-framing layers, and brow shaping change how balanced your face looks.'
           : 'Proportions are mostly fixed. Your haircut (fringe, volume, sides) and beard shape change how balanced your face looks.'),
    eye: good
      ? 'Strong, well-set eyes.'
      : (f ? 'Brow shaping, light eye makeup if you like it, and enough sleep make eyes look more open and bright.'
           : 'Tidy brows, enough sleep, and hydration make eyes look brighter and more open.'),
    jaw: good
      ? 'Well-defined jawline. Keep posture and grooming consistent.'
      : (f ? 'Jaw definition improves with lower body fat and good posture. A hairstyle can also frame the jaw.'
           : 'Jaw definition improves with lower body fat, good posture, and a clean, even beard line.'),
    feat: good
      ? 'Nose and lips are well balanced with the rest of your face.'
      : 'Nose and lip proportions are mostly fixed. Lip care and a good haircut or beard shape change how balanced they look.',
    skin: good
      ? 'Smooth, even skin in this photo. Keep using sunscreen daily.'
      : 'Gentle cleanser, oil-free moisturizer, and daily SPF 30+. Lighting affects this score a lot. See a dermatologist for acne or other skin concerns.'
  };
  return tips[key];
}

function analyze(face, img, gender) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const defs = [
    { key: 'sym',  name: 'Symmetry',    weight: 0.22, r: symmetryScore(face, w, h) },
    { key: 'prop', name: 'Proportions', weight: 0.18, r: proportionScore(face, w, h, gender) },
    { key: 'eye',  name: 'Eyes',        weight: 0.15, r: eyeScore(face, w, h, gender) },
    { key: 'jaw',  name: 'Jaw',         weight: 0.17, r: jawScore(face, w, h, gender) },
    { key: 'feat', name: 'Nose & lips', weight: 0.10, r: featureScore(face, w, h, gender) },
    { key: 'skin', name: 'Skin',        weight: 0.18, r: skinScore(img, face) }
  ];
  const cats = defs.map(c => ({
    name: c.name,
    score: c.r.score,
    raw: c.r.raw,
    weight: c.weight,
    tip: tipFor(c.key, c.r.score, gender)
  }));
  const overall = cats.reduce((s, c) => s + c.score * c.weight, 0);
  return { cats: cats, overall: overall, shape: faceShape(face, w, h, gender) };
}

function photoQuality(img, face) {
  const scale = Math.min(1, 500 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const xs = face.map(p => p.x * w), ys = face.map(p => p.y * h);
  const x0 = Math.max(1, Math.floor(Math.min(...xs)));
  const x1 = Math.min(w - 2, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(1, Math.floor(Math.min(...ys)));
  const y1 = Math.min(h - 2, Math.ceil(Math.max(...ys)));
  const fw = x1 - x0, fh = y1 - y0;
  if (fw < 30 || fh < 30) return { notes: ['Face is too small in the photo. Move closer.'], raw: 'face box too small' };
  const data = ctx.getImageData(x0, y0, fw, fh).data;
  const gray = new Float32Array(fw * fh);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    sum += gray[i];
  }
  const mean = sum / gray.length;
  const half = Math.floor(fw / 2);
  let lsum = 0, rsum = 0;
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      if (x < half) lsum += gray[y * fw + x]; else rsum += gray[y * fw + x];
    }
  }
  const side = Math.abs(lsum / (half * fh) - rsum / ((fw - half) * fh)) / mean;
  let s1 = 0, s2 = 0, n = 0;
  for (let y = 1; y < fh - 1; y++) {
    for (let x = 1; x < fw - 1; x++) {
      const i = y * fw + x;
      const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - fw] - gray[i + fw];
      s1 += lap; s2 += lap * lap; n++;
    }
  }
  const sharp = s2 / n - (s1 / n) * (s1 / n);
  const notes = [];
  if (mean < 70) notes.push('Photo is dark. Face a window.');
  if (mean > 200) notes.push('Photo is overexposed. Move away from direct light.');
  if (side > 0.25) notes.push('Light is uneven across your face. Face the light source.');
  if (sharp < 10) notes.push('Photo may be blurry. Hold the phone steady.');
  return {
    notes: notes,
    raw: 'brightness ' + mean.toFixed(0) + ', side diff ' + side.toFixed(2) + ', sharpness ' + sharp.toFixed(0)
  };
}

function loadPrev() {
  try { return JSON.parse(localStorage.getItem('orify_last')); } catch (e) { return null; }
}

function savePrev(r) {
  try {
    const cats = {};
    r.cats.forEach(c => { cats[c.name] = c.score; });
    localStorage.setItem('orify_last', JSON.stringify({ overall: r.overall, cats: cats }));
  } catch (e) {}
}

function showCompare(overall) {
  const el = document.getElementById('compare');
  if (last.prev && typeof last.prev.overall === 'number') {
    const dd = overall - last.prev.overall;
    el.textContent = 'vs last scan: ' + (dd >= 0 ? '+' : '') + dd.toFixed(1);
  } else {
    el.textContent = 'First scan saved. Scan again later to track progress.';
  }
}

function reportHTML(r, q, notes) {
  let html = '';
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
      (DEV ? '<small>' + c.raw + '</small>' : '') + '</div>';
  });
  html += '<div class="cat"><div class="top"><span>Face shape</span><b>' + r.shape.name + '</b></div>' +
    '<div class="tip">' + r.shape.tip + '</div>' +
    (DEV ? '<small>' + r.shape.raw + '</small>' : '') + '</div>';
  const t = thirdsInfo(last.face, frame.naturalWidth, frame.naturalHeight);
  html += '<div class="cat"><div class="top"><span>Face thirds</span><b>' + t.join('% / ') + '%</b></div>' +
    '<div class="tip">Upper / middle / lower. Balanced is about 33% each. The upper third is measured to the top of the face outline, so treat it as approximate.</div></div>';
  html += '<div class="cat"><div class="top"><span>Photo quality</span><b>' + (notes.length ? 'Check' : 'Good') + '</b></div>' +
    '<div class="tip">' + (notes.length ? notes.join(' ') : 'Lighting and sharpness look fine.') + '</div>' +
    (DEV ? '<small>' + q.raw + '</small>' : '') + '</div>';
  html += '<div class="cat"><div class="tip">Estimates from one photo. Scores can change by about 0.5 with angle and light, and they say nothing about your worth.</div></div>';
  return html;
}

function render() {
  const r = analyze(last.face, frame, gender);
  const q = photoQuality(frame, last.face);
  const notes = q.notes.slice();
  if (headTurn(last.face) > 0.12) notes.unshift('Head is turned. Retake straight-on for a fair score.');
  status.textContent = notes.length ? notes[0] : 'Scan complete';
  last.overall = r.overall;
  if (!last.loaded) { last.prev = loadPrev(); last.loaded = true; }
  showScore(r.overall);
  showCompare(r.overall);
  document.getElementById('details').innerHTML = reportHTML(r, q, notes);
  document.getElementById('reportBtn').hidden = false;
  document.getElementById('shareBtn').hidden = false;
  savePrev(r);
}

function makeCard(score, tier) {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1350;
  const x = c.getContext('2d');
  x.fillStyle = '#0a0a0f';
  x.fillRect(0, 0, 1080, 1350);
  const g = x.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, 'rgba(139,92,246,0.35)');
  g.addColorStop(1, 'rgba(34,211,238,0.15)');
  x.fillStyle = g;
  x.fillRect(0, 0, 1080, 1350);
  x.textAlign = 'center';
  x.fillStyle = '#ffffff';
  x.font = 'bold 72px system-ui, sans-serif';
  x.fillText('Orify', 540, 200);
  x.font = 'bold 340px system-ui, sans-serif';
  x.fillText(score.toFixed(1), 540, 720);
  x.fillStyle = '#9ca3af';
  x.font = '60px system-ui, sans-serif';
  x.fillText('out of 10', 540, 810);
  x.fillStyle = '#facc15';
  x.font = 'bold 52px system-ui, sans-serif';
  x.fillText(tier, 540, 960);
  x.fillStyle = '#9ca3af';
  x.font = '38px system-ui, sans-serif';
  x.fillText('Free. No signup. Photo never leaves your device.', 540, 1200);
  return c;
}

function shareCard() {
  const c = makeCard(last.overall, tierFor(last.overall));
  c.toBlob(async blob => {
    const file = new File([blob], 'orify-score.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Orify score' }); } catch (e) {}
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'orify-score.png';
    a.click();
  });
}

(function () {
  const cmp = document.createElement('div');
  cmp.id = 'compare';
  document.getElementById('score').insertAdjacentElement('afterend', cmp);
  const sb = document.createElement('button');
  sb.id = 'shareBtn';
  sb.hidden = true;
  sb.textContent = 'Share my score';
  document.getElementById('reportBtn').insertAdjacentElement('afterend', sb);
  sb.addEventListener('click', shareCard);
  picker.addEventListener('change', () => {
    sb.hidden = true;
    cmp.textContent = '';
  });
})();