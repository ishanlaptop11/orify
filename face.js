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
      .then(fs => FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL }, runningMode: "IMAGE", numFaces: 1 }))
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

window.FACE_TESS = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
window.FACE_OVERRIDE = null;
window.FACE_ERROR = '';

// Start downloading the model in the background (called on the first tap, not on page load).
window.warmFace = function () { getStill().catch(() => {}); };

window.detectFace = async function (img) {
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
  try {
    const result = lm.detect(img);
    return result.faceLandmarks.length ? result.faceLandmarks[0] : null;
  } catch (e) {
    console.error(e);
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