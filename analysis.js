const clamp10 = v => Math.max(1, Math.min(9.5, v));

function geo(face, w, h) {
  const P = i => ({ x: face[i].x * w, y: face[i].y * h });
  const d = (a, b) => { const p = P(a), q = P(b); return Math.hypot(p.x - q.x, p.y - q.y); };
  return { P, d };
}

function headTurn(face) {
  const nose = face[1].x, left = face[234].x, right = face[454].x;
  const dl = Math.abs(nose - left), dr = Math.abs(right - nose);
  return Math.abs(dl - dr) / (dl + dr);
}

function symmetryScore(face, w, h) {
  const { P, d } = geo(face, w, h);
  const top = P(10), chin = P(152);
  const len = Math.hypot(chin.x - top.x, chin.y - top.y);
  const ux = (chin.x - top.x) / len, uy = (chin.y - top.y) / len;
  const nx = -uy, ny = ux;
  const pairs = [[33,263],[133,362],[61,291],[234,454],[105,334],[205,425],[98,327]];
  const faceWidth = d(234, 454);
  let total = 0;
  for (const [l, r] of pairs) {
    const a = P(l), b = P(r);
    const sideA = Math.abs((a.x - top.x) * nx + (a.y - top.y) * ny);
    const sideB = Math.abs((b.x - top.x) * nx + (b.y - top.y) * ny);
    const alongA = (a.x - top.x) * ux + (a.y - top.y) * uy;
    const alongB = (b.x - top.x) * ux + (b.y - top.y) * uy;
    total += (Math.abs(sideA - sideB) + Math.abs(alongA - alongB)) / faceWidth;
  }
  const asym = total / pairs.length;
  return { score: clamp10(10 - asym * 60), raw: 'asymmetry ' + asym.toFixed(3) };
}

function proportionScore(face, w, h) {
  const { d } = geo(face, w, h);
  const thirds = d(9, 2) / d(2, 152);
  const eyeW = (d(33, 133) + d(362, 263)) / 2;
  const gap = d(133, 362) / eyeW;
  const dev = (Math.abs(thirds - 1) + Math.abs(gap - 1)) / 2;
  return { score: clamp10(10 - dev * 15), raw: 'thirds ' + thirds.toFixed(2) + ', eye gap ' + gap.toFixed(2) };
}

function eyeScore(face, w, h) {
  const { P, d } = geo(face, w, h);
  const tilt = (inner, outer) => {
    const a = P(inner), b = P(outer);
    return Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
  };
  const t = (tilt(133, 33) + tilt(362, 263)) / 2;
  const open = (d(159, 145) / d(33, 133) + d(386, 374) / d(362, 263)) / 2;
  const eyeW = (d(33, 133) + d(362, 263)) / 2;
  const gap = d(133, 362) / eyeW;
  const tiltPen = Math.max(0, Math.abs(t - 5) - 3) * 0.5;
  const openPen = Math.max(0, Math.abs(open - 0.33) - 0.07) * 12;
  const gapPen = Math.max(0, Math.abs(gap - 1) - 0.12) * 8;
  return {
    score: clamp10(10 - tiltPen - openPen - gapPen),
    raw: 'tilt ' + t.toFixed(1) + '°, openness ' + open.toFixed(2) + ', gap ' + gap.toFixed(2)
  };
}

function jawScore(face, w, h, gender) {
  const { P, d } = geo(face, w, h);
  const ang = (c, a, b) => {
    const v1 = { x: P(a).x - P(c).x, y: P(a).y - P(c).y };
    const v2 = { x: P(b).x - P(c).x, y: P(b).y - P(c).y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
    return Math.acos(cos) * 180 / Math.PI;
  };
  const ratio = d(172, 397) / d(234, 454);
  const angle = (ang(172, 93, 152) + ang(397, 323, 152)) / 2;
  const ideal = gender === 'female' ? { angle: 145, ratio: 0.77 } : { angle: 140, ratio: 0.82 };
  const angPen = Math.max(0, Math.abs(angle - ideal.angle) - 12) * 0.12;
  const ratPen = Math.max(0, Math.abs(ratio - ideal.ratio) - 0.06) * 10;
  return {
    score: clamp10(10 - angPen - ratPen),
    raw: 'angle ' + angle.toFixed(0) + '°, width ' + ratio.toFixed(2)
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
  const half = Math.max(3, Math.round(faceW * 0.04));
  const patch = idx => {
    const cx = Math.round(face[idx].x * w), cy = Math.round(face[idx].y * h);
    const x0 = Math.max(0, cx - half), y0 = Math.max(0, cy - half);
    const sw = Math.max(1, Math.min(w - x0, half * 2)), sh = Math.max(1, Math.min(h - y0, half * 2));
    const data = ctx.getImageData(x0, y0, sw, sh).data;
    let sum = 0, sum2 = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const L = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += L; sum2 += L * L; n++;
    }
    const mean = sum / n;
    return { mean: mean, sd: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
  };
  const a = patch(50), b = patch(280);
  const sd = (a.sd + b.sd) / 2;
  const diff = Math.abs(a.mean - b.mean) / ((a.mean + b.mean) / 2);
  const score = clamp10(10 - Math.max(0, sd - 6) * 0.35 - Math.max(0, diff - 0.08) * 15);
  return { score: score, raw: 'texture ' + sd.toFixed(1) + ', tone diff ' + diff.toFixed(2) };
}

function faceShape(face, w, h) {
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
  const tips = {
    Oval: 'Balanced shape. Most hairstyles suit you, so go with what you like.',
    Round: 'Add height on top and keep the sides slimmer to make the face look longer.',
    Square: 'Softer, textured styles balance a strong jaw.',
    Oblong: 'Fringes and side volume shorten the look. Avoid too much height on top.',
    Heart: 'A side-swept fringe and some volume near the chin balance a wider forehead.',
    Diamond: 'Fringes and volume at the forehead and jaw balance wide cheekbones.'
  };
  return {
    name: name,
    tip: tips[name],
    raw: 'length ' + len.toFixed(2) + ', jaw ' + jaw.toFixed(2) + ', forehead ' + fore.toFixed(2)
  };
}

function tipFor(key, score, gender) {
  const good = score >= 8;
  const tips = {
    sym: good
      ? 'Very balanced. Keep photos straight-on and evenly lit.'
      : 'Mostly genetic and affected by head angle, so retake straight-on with a neutral face. A fitting haircut and tidy brows help balance the look.',
    prop: good
      ? 'Well-balanced proportions.'
      : 'Proportions are mostly fixed. Hairstyle (fringe, volume) and grooming change how balanced your face looks.',
    eye: good
      ? 'Strong, well-set eyes.'
      : 'Brow grooming, enough sleep, and hydration make eyes look brighter and more open.',
    jaw: good
      ? 'Well-defined jawline. Keep posture and grooming consistent.'
      : (gender === 'female'
        ? 'Jaw definition improves with lower body fat and good posture. A hairstyle can also frame the jaw.'
        : 'Jaw definition improves with lower body fat, good posture, and a clean, even beard line.'),
    skin: good
      ? 'Smooth, even skin in this photo. Keep using sunscreen daily.'
      : 'Gentle cleanser, oil-free moisturizer, and daily SPF 30+. Lighting affects this score a lot. See a dermatologist for acne or other skin concerns.'
  };
  return tips[key];
}

function analyze(face, img, gender) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const defs = [
    { key: 'sym',  name: 'Symmetry',    weight: 0.25, r: symmetryScore(face, w, h) },
    { key: 'prop', name: 'Proportions', weight: 0.20, r: proportionScore(face, w, h) },
    { key: 'eye',  name: 'Eyes',        weight: 0.15, r: eyeScore(face, w, h) },
    { key: 'jaw',  name: 'Jaw',         weight: 0.20, r: jawScore(face, w, h, gender) },
    { key: 'skin', name: 'Skin',        weight: 0.20, r: skinScore(img, face) }
  ];
  const cats = defs.map(c => ({
    name: c.name,
    score: c.r.score,
    raw: c.r.raw,
    weight: c.weight,
    tip: tipFor(c.key, c.r.score, gender)
  }));
  const overall = cats.reduce((s, c) => s + c.score * c.weight, 0);
  return { cats: cats, overall: overall, shape: faceShape(face, w, h) };
}