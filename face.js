import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

let landmarker = null;

async function loadModel() {
  const fileset = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
    },
    runningMode: "IMAGE",
    numFaces: 1
  });
}

const ready = loadModel();

window.detectFace = async function (img) {
  try {
    await ready;
    const result = landmarker.detect(img);
    return result.faceLandmarks.length ? result.faceLandmarks[0] : null;
  } catch (e) {
    console.error(e);
    return null;
  }
};