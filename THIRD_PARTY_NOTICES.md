# Third-party components

| Component | Files | Licence | Source |
|---|---|---|---|
| Carrion crow recordings XC484366 and XC482407 by **Marie-Lan Taÿ Pamart** | `tools/crow-recordings/`, and mixed (cut, filtered, pitch-shifted, layered) into `extension/sounds/leave.mp3` and `return.mp3` | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | [XC484366](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC484366.mp3) · [XC482407](https://commons.wikimedia.org/wiki/File:Corvus_corone_-_Carrion_Crow_XC482407.mp3) |
| MediaPipe Tasks Vision 1.2.3 | bundled in `scripts/content.js` and `studio/studio.js`, `wasm/vision_wasm_internal.wasm` | Apache-2.0 | https://github.com/google-ai-edge/mediapipe |
| MediaPipe Hand Landmarker model | `models/hand_landmarker.task` | Apache-2.0 | https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker |
| MediaPipe Face Landmarker model | `models/face_landmarker.task` | Apache-2.0 | https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker |
| MediaPipe Selfie Segmenter model | `models/selfie_segmenter.tflite` | Apache-2.0 | https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter |
| ONNX Runtime Web 1.18.0 | `vendor/ort.wasm.min.js`, `wasm/ort-wasm-simd.wasm` | MIT | https://github.com/microsoft/onnxruntime |
| MI-GAN (pipeline v2 ONNX export) | `models/migan.onnx` | MIT | https://github.com/Picsart-AI-Research/MI-GAN |

The two soundtracks are adaptations of the crow recordings, so `leave.mp3` and
`return.mp3` are themselves shared under CC BY-SA 4.0. Everything else written
for this project is MIT (see LICENSE).

The Itachi picture in `docs/banner.png` is fan art with a "Barion" watermark. It
isn't covered by the MIT license.
