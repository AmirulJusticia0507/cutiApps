# Face liveness: current state and next steps

## Current pipeline

- Detection and alignment run in the browser with `@vladmandic/face-api`.
- Feature extraction produces a 128-value face descriptor.
- Matching is 1:1 against the signed-in employee's encrypted descriptor, using Euclidean distance.
- Active liveness asks for all four head directions and one blink in a randomized order. Challenges expire after 120 seconds and can be consumed once.
- The browser does not upload or store camera frames. The backend stores the encrypted descriptor and attendance location/time.

The challenge sequence and its completion are still reported by browser code. A modified client can fabricate that report, so this is a usability safeguard against casual photo use, not a trustworthy anti-spoof boundary.

## Passive liveness decision

Do not enable a public passive presentation-attack-detection (PAD) model just because it runs in the browser. The reviewed MiniFASNet implementation reports weak measured results on its evaluation set and calls out unresolved mobile-camera validation. That is not enough evidence for an attendance decision. See [its measured findings](https://github.com/doranteseduardo/MiniFASNet) and [licensing notes](https://github.com/doranteseduardo/MiniFASNet/blob/main/docs/LICENSING.md).

MediaPipe Face Landmarker supplies 3D landmarks and expression blendshapes; those outputs can improve pose and blink measurement, but they are not by themselves a passive anti-spoof verdict. See [Google's Face Landmarker documentation](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker).

## Before production-grade attendance

1. Benchmark a PAD model on consented captures from the actual phone/browser fleet, including printed photos and screen replays, varied lighting, and representative employee demographics.
2. Record false-accept and false-reject rates by attack type and capture condition; select thresholds with an explicit operational policy.
3. Confirm commercial-use terms and model-weight provenance. Do not retain test images beyond the evaluation period.
4. Prefer an OS-backed biometric authenticator or supported depth/IR hardware when the deployment needs a stronger trust boundary. Ordinary browser camera APIs cannot attest that their frames came from a physical camera.

Until those steps are complete, treat camera attendance as a convenience feature and retain a supervisor correction path.
