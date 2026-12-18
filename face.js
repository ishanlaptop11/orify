import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// Each piece is created once and shared. A failed load clears the cache so the next try can retry.
let filesetP = null, stillP = null, liveP = null, liveInst = null;

function showBanner(text) {
  if (document.getElementById('faceBanner')) return;
  const b = document.createElement('div');
  b.id = 'faceBanner';
  b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:200;background:#7f1d1d;color:#fff;padding:12px 16px;text-align:center;font-family:system-ui,sans-serif;font-size:0.95rem';
  b.textContent = text + ' ';
  const btn = document.createElement('button');
  btn.textContent = 'Reload';
  btn.style.cssText = 'margin-left:8px;padding:6px 14px;border:0;border-radius:999px;background:#fff;color:#7f1d1d;cursor:pointer';
  btn.onclick = () => location.reload();
  b.appendChild(btn);
  document.body.appendChild(b);
}

function getFileset() {
  if (!filesetP) filesetP = FilesetResolver.forVisionTasks(WASM).catch(e => { filesetP = null; throw e; });
  return filesetP;
}
function getStill() {
  if (!stillP) {
    stillP = getFileset()
      .then(fs => FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: MODEL },
        runningMode: "IMAGE",
        numFaces: 1,
        minFaceDetectionConfidence: 0.3,
        minFacePresenceConfidence: 0.3
      }))
      .catch(e => { stillP = null; throw e; });
  }
  return stillP;
}
function getLive() {
  if (!liveP) {
    liveP = getFileset()
      .then(fs => FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: MODEL },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFacialTransformationMatrixes: true
      }))
      .then(inst => { liveInst = inst; return inst; })
      .catch(e => { liveP = null; throw e; });
  }
  return liveP;
}

// ---------- reliable photo detection ----------
// 1. The photo is drawn onto a canvas first (at most 1600 px wide). Browsers draw photos upright
//    and a huge phone photo can fail to load as a texture, so this avoids both problems.
// 2. Detect on a 960 px copy (then a 480 px copy if nothing is found).
// 3. Crop around the face and detect again for finer landmarks. Repeat once. If the first guess was off,
//    the crop still contains the real face, so the result moves onto it.
const srcSize = s => [s.naturalWidth || s.videoWidth || s.width, s.naturalHeight || s.videoHeight || s.height];

function toCanvas(src, maxSide) {
  const sz = srcSize(src);
  const s = Math.min(1, maxSide / Math.max(sz[0], sz[1]));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sz[0] * s));
  c.height = Math.max(1, Math.round(sz[1] * s));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function cropCanvas(big, x0, y0, cw, ch, maxSide) {
  const s = Math.min(1, maxSide / Math.max(cw, ch));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(cw * s));
  c.height = Math.max(1, Math.round(ch * s));
  c.getContext('2d').drawImage(big, x0, y0, cw, ch, 0, 0, c.width, c.height);
  return c;
}
function bboxOf(f) {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const p of f) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  return { x0: x0, x1: x1, y0: y0, y1: y1 };
}
// grey border around the picture, for photos where the face fills the whole frame
function padCanvas(big, frac) {
  const px = Math.round(big.width * frac), py = Math.round(big.height * frac);
  const c = document.createElement('canvas');
  c.width = big.width + 2 * px;
  c.height = big.height + 2 * py;
  const x = c.getContext('2d');
  x.fillStyle = '#808080';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(big, px, py, big.width, big.height);
  return { canvas: c, px: px, py: py };
}
// a cut-off or damaged photo file leaves the lower part of the picture blank
function bottomBlank(c) {
  try {
    if (c.width < 8 || c.height < 8) return true;
    const d = c.getContext('2d').getImageData(0, c.height - 3, c.width, 2).data;
    let n = 0, tot = 0;
    for (let i = 3; i < d.length; i += 4) { tot++; if (d[i] < 128) n++; }
    return tot > 0 && n / tot > 0.6;
  } catch (e) { return false; }
}
function photoIssue(kind) {
  try { window.dispatchEvent(new CustomEvent('orify-photo-issue', { detail: kind })); } catch (e) {}
}
const DRIFT_KEYS = [1, 10, 33, 61, 133, 152, 234, 263, 291, 362, 454];

function detectRobust(lm, src) {
  const big = toCanvas(src, 1600);
  const W = big.width, H = big.height;
  window.FACE_DIAG = { blank: bottomBlank(big) };
  let first = null;
  for (const side of [960, 480]) {
    const r = lm.detect(toCanvas(big, side));
    if (r.faceLandmarks.length) { first = r.faceLandmarks[0]; break; }
  }
  if (!first) {
    // tight crops (face fills the frame) often fail, so try again with a border around the picture
    const pad = padCanvas(big, 0.3);
    const Wp = pad.canvas.width, Hp = pad.canvas.height;
    const r = lm.detect(toCanvas(pad.canvas, 960));
    if (r.faceLandmarks.length) {
      first = r.faceLandmarks[0].map(p => ({ x: (p.x * Wp - pad.px) / W, y: (p.y * Hp - pad.py) / H, z: p.z * (Wp / W) }));
    }
  }
  if (!first) return null;
  let f = first;
  for (let it = 0; it < 2; it++) {
    const b = bboxOf(f);
    const cx = (b.x0 + b.x1) / 2 * W, cy = (b.y0 + b.y1) / 2 * H;
    const half = 0.75 * Math.max((b.x1 - b.x0) * W, (b.y1 - b.y0) * H);
    const x0 = Math.max(0, cx - half), y0 = Math.max(0, cy - half);
    const x1 = Math.min(W, cx + half), y1 = Math.min(H, cy + half);
    const cw = x1 - x0, ch = y1 - y0;
    if (cw < 32 || ch < 32) break;
    let r = null;
    try { r = lm.detect(cropCanvas(big, x0, y0, cw, ch, 640)); } catch (e) { r = null; }
    if (!r || !r.faceLandmarks.length) break;
    const g = r.faceLandmarks[0].map(p => ({ x: (x0 + p.x * cw) / W, y: (y0 + p.y * ch) / H, z: p.z * (cw / W) }));
    const fw = Math.max(1, Math.abs(f[454].x - f[234].x) * W);
    let d = 0;
    DRIFT_KEYS.forEach(i => { d += Math.hypot((f[i].x - g[i].x) * W, (f[i].y - g[i].y) * H); });
    window.FACE_DRIFT = d / DRIFT_KEYS.length / fw;   // how far the last refinement moved the face
    f = g;
    if (window.FACE_DRIFT < 0.03) break;
  }
  return f;
}

window.FACE_TESS = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
window.FACE_OVERRIDE = null;
window.FACE_ERROR = '';
window.FACE_DRIFT = null;
window.FACE_DIAG = null;

// Start downloading the model in the background (called on the first tap, not on page load).
window.warmFace = function () { getStill().catch(() => {}); };

window.detectFace = async function (img) {
  window.FACE_DRIFT = null;
  if (window.FACE_OVERRIDE) {
    const f = window.FACE_OVERRIDE;
    window.FACE_OVERRIDE = null;
    return f;
  }
  let lm;
  try {
    lm = await getStill();
    window.FACE_ERROR = '';
  } catch (e) {
    console.error(e);
    window.FACE_ERROR = 'model';
    showBanner('The face scanner could not load. Check your internet connection.');
    return null;
  }
  const sz = srcSize(img);
  if (!sz[0] || !sz[1]) { photoIssue('broken'); return null; }
  try {
    const f = detectRobust(lm, img);
    if (!f && window.FACE_DIAG && window.FACE_DIAG.blank) photoIssue('broken');
    return f;
  } catch (e) {
    console.error(e);
    photoIssue('broken');
    return null;
  }
};

window.startLive = function () {
  return getLive().then(() => undefined);
};

window.detectLive = function (el, ts) {
  try {
    if (!liveInst) return null;
    const r = liveInst.detectForVideo(el, ts);
    if (!r.faceLandmarks || !r.faceLandmarks.length) return null;
    const m = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
    return { lm: r.faceLandmarks[0], mat: m && m.data ? Array.from(m.data) : null };
  } catch (e) {
    return null;
  }
};