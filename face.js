import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
let fileset = null, still = null, live = null;

async function init() {
  fileset = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
  still = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL },
    runningMode: "IMAGE",
    numFaces: 1
  });
}
const ready = init();

window.FACE_TESS = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
window.FACE_OVERRIDE = null;

window.detectFace = async function (img) {
  if (window.FACE_OVERRIDE) {
    const f = window.FACE_OVERRIDE;
    window.FACE_OVERRIDE = null;
    return f;
  }
  try {
    await ready;
    const result = still.detect(img);
    return result.faceLandmarks.length ? result.faceLandmarks[0] : null;
  } catch (e) {
    console.error(e);
    return null;
  }
};

window.startLive = async function () {
  await ready;
  if (!live) {
    live = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFacialTransformationMatrixes: true
    });
  }
};

window.detectLive = function (el, ts) {
  try {
    if (!live) return null;
    const r = live.detectForVideo(el, ts);
    if (!r.faceLandmarks || !r.faceLandmarks.length) return null;
    const m = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
    return { lm: r.faceLandmarks[0], mat: m && m.data ? Array.from(m.data) : null };
  } catch (e) {
    return null;
  }
};