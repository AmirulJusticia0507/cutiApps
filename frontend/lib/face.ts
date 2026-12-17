'use client';

type FaceApi = typeof import('@vladmandic/face-api');

let faceApiPromise: Promise<FaceApi> | null = null;

export async function loadFaceApi() {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api').then(async (faceapi) => {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
        faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
      ]);
      return faceapi;
    });
  }
  return faceApiPromise;
}

export type HeadPose = { eyeDistance: number; noseX: number; noseY: number; faceHeight: number; eyeAspectRatio: number };

export async function getHeadPose(video: HTMLVideoElement): Promise<HeadPose | null> {
  const faceapi = await loadFaceApi();
  const detections = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 }))
    .withFaceLandmarks(true);
  if (detections.length !== 1) return null;

  const points = detections[0].landmarks.positions;
  const mean = (from: number, to: number) => {
    const subset = points.slice(from, to + 1);
    return {
      x: subset.reduce((sum, p) => sum + p.x, 0) / subset.length,
      y: subset.reduce((sum, p) => sum + p.y, 0) / subset.length,
    };
  };
  const leftEye = mean(36, 41);
  const rightEye = mean(42, 47);
  const eyesCenter = { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 };
  const eyeDistance = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  const jaw = points.slice(0, 17);
  const faceHeight = Math.max(...jaw.map((p) => p.y)) - Math.min(...points.slice(17, 27).map((p) => p.y));
  const ratio = (eye: typeof points) => {
    const d = (a: number, b: number) => Math.hypot(eye[a].x - eye[b].x, eye[a].y - eye[b].y);
    return (d(1, 5) + d(2, 4)) / (2 * Math.max(1, d(0, 3)));
  };
  const leftEyePoints = points.slice(36, 42);
  const rightEyePoints = points.slice(42, 48);
  const eyeAspectRatio = (ratio(leftEyePoints) + ratio(rightEyePoints)) / 2;

  return {
    eyeDistance,
    noseX: (points[30].x - eyesCenter.x) / Math.max(1, eyeDistance),
    noseY: (points[30].y - eyesCenter.y) / Math.max(1, faceHeight),
    faceHeight,
    eyeAspectRatio,
  };
}

export async function getFaceDescriptor(video: HTMLVideoElement): Promise<number[]> {
  const faceapi = await loadFaceApi();
  const detections = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();
  if (detections.length !== 1) throw new Error('Pastikan hanya satu wajah terlihat di kamera.');
  return Array.from(detections[0].descriptor);
}

export function startFrontCamera(video: HTMLVideoElement) {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
  }).then(async (stream) => {
    video.srcObject = stream;
    await video.play();
    return stream;
  });
}

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}
