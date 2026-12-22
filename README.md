# Crow Vanish

**Hold up a ninja hand sign on a video call. Your eyes glow red, the sky turns crimson, and you scatter into a flock of crows. Hold it up again and the crows fly back and rebuild you.**

![Six moments of the effect: glowing eyes, the body fraying under a red sky, crows bursting out, the flock flying off, feathers falling in an empty room, and the crows rebuilding the person](docs/effect.jpg)

*Drawn on a test figure. On your camera, it's you.*

Crow Vanish is a Chrome extension for Google Meet, Microsoft Teams and Zoom. People on the call see the effect live. Everything runs on your own computer, and your video is never uploaded.

- [Quick start](#quick-start)
- [How to use it](#how-to-use-it)
- [How it works](#how-it-works)
- [The technologies](#the-technologies)
- [File structure](#file-structure)
- [For developers](#for-developers)
- [Limits](#limits)
- [Privacy](#privacy)
- [Credits](#credits)

## Quick start

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Click the Crow Vanish icon, then **Open the studio**. This lets you try it without a meeting.
4. Allow the camera, press `R`, and step out of view for 5 seconds so it can photograph your empty room.
5. Come back and hold up the hand sign.

If you also use Snap Vanish, turn it off first. Both want the same camera.

## How to use it

**The hand sign:** index and middle fingers straight up and touching, ring finger and pinky folded. Hold it for half a second. Relax your hand, then make it again to come back.

| To do this | Use |
|---|---|
| Vanish or come back | The hand sign, the button in the popup, or `Alt+Shift+C` (`V` also works in the studio) |
| Photograph your empty room | **Take photo** in the popup, or `R` in the studio |
| Change settings | The popup: hold time, flock size, volume, red sky and flicker, mic muting |

**In a meeting**

- Use the browser version. On Zoom, choose **Join from your browser**.
- If the meeting tab was already open when you installed this, refresh it.
- Take the room photo before you join. The countdown appears on your video, so others would see it.

> **Flashing light:** the red sky flickers twice before it takes over. If you or anyone on the call is sensitive to flashing, turn off **Red sky and flicker** in the popup.

## How it works

You never really turn invisible. The extension has a picture of your empty room, and it swaps you for that picture while the crows distract everyone.

```mermaid
flowchart TD
    cam[Your webcam] --> hook[page-hook.js<br>catches the camera before the meeting gets it]
    hook --> act[vanishing-act.js<br>runs the show, frame by frame]
    act --> hands[Find your hand]
    act --> cut[Cut you out of the room]
    act --> face[Find your eyes]
    hands --> sign{Hand sign<br>held?}
    sign -->|yes| flock[flock.js<br>plans every crow]
    room[Photo of your empty room] --> stage
    cut --> stage[stage.js<br>draws the picture]
    face --> stage
    flock --> stage
    stage --> call[The meeting sees this]
```

**1. It steps in front of your camera.** A meeting site asks Chrome for your camera. The extension answers instead and hands over a canvas, which is a picture it can draw on. The meeting treats that canvas as your webcam.

**2. It looks at each frame.** Small computer vision models work out which pixels are you, where your fingers are, and where your eyes are.

**3. It waits for the sign.** One model puts 21 dots on your hand. Simple geometry checks them: are two fingertips up and close together, and are the other two fingers folded? A peace sign fails because the fingers are apart.

**4. You vanish.** This takes about 5 seconds:

| Time | What happens |
|---|---|
| 0.0 s | Your eyes light up and the room dims |
| 0.6 s | Two quick glimpses of the red sky |
| 1.2 s | The red pours out from behind your head |
| 1.7 s | You fray into black feathers, from the edges in and the top of your head down |
| 2.4 s | One huge crow sweeps past the camera and hides the last of you |
| 3.1 s | The red burns away, leaving falling feathers and an empty room |

Every crow starts at a real spot on your body and takes off as that spot disappears, so it looks like you're turning into them.

**5. You come back.** This isn't the first animation in reverse. The crows fly in on new paths and rebuild you from the bottom up in about 4 seconds.

While you're gone, your mic is muted (you can turn that off). The crow sounds play only on your computer, so the call sees the crows but doesn't hear them.

## The technologies

| Technology | In simple terms | What it does here |
|---|---|---|
| **Chrome extension (Manifest V3)** | A small program that adds features to web pages | Puts the effect inside Meet, Teams and Zoom |
| **MediaPipe** | Google's free computer vision toolkit | Runs the three models that find you, your hand and your eyes |
| **WebAssembly** | A way to run fast, compiled code in a browser | Runs the models on your computer instead of a server |
| **WebGL 2 and GLSL** | The browser's way to use your graphics chip, and the language for programming it | Draws the 3D crows, the feathers, the sky and your fraying body |
| **Canvas 2D** | A simpler browser drawing tool | Paints the eye glow and the room picture |
| **Web Audio** | The browser's sound system | Plays the soundtrack in time with the animation |
| **ONNX Runtime and MI-GAN** | A program that runs AI models, and a model that fills in missing parts of photos | Guesses what's behind you if you skip the room photo |
| **esbuild** | A tool that bundles many code files into one | Turns `src/` into the files Chrome loads |
| **Python, NumPy, SciPy, ffmpeg** | Tools for maths and audio | Mix the soundtrack. Only needed if you want to change it |

### The computer vision models

| Model | What it gives back |
|---|---|
| Selfie Segmenter | How likely each pixel is to be a person |
| Hand Landmarker | 21 points on each hand |
| Face Landmarker | 478 points on your face, including your irises and eyelids |

These models only find things. Everything you see is drawn by regular code.

### The crow

There's no model file to download. `crow-model.js` builds the crow from about 1,000 triangles, with each feather as its own piece. The wings bend along a curve as they flap, and flat, hard-edged shading makes it look like anime.

### The sound

The caws are real field recordings of carrion crows. The wingbeats, whooshes and the deep "poof" are generated by `make-sounds.py`.

## File structure

Edit the code in `src/`. Chrome loads the finished `extension/` folder.

```text
crow-vanish/
├── extension/               the folder you load into Chrome
│   ├── manifest.json        name, permissions, shortcut and supported sites
│   ├── scripts/
│   │   ├── page-hook.js     swaps your camera for the canvas (edit this one here)
│   │   ├── content.js       built from src/content
│   │   └── background.js    built from src/background
│   ├── popup/               the menu behind the extension icon
│   ├── studio/              full-window version, no meeting needed
│   ├── inpainter/           hidden page that guesses the room if there's no photo
│   ├── models/              the vision models and MI-GAN
│   ├── wasm/, vendor/       the engines that run the models
│   ├── sounds/              leave.mp3 and return.mp3
│   └── icons/
│
├── src/                     the source code
│   ├── content/
│   │   ├── main.js          starts everything when a meeting opens your camera
│   │   ├── vanishing-act.js the conductor: handles each frame from start to finish
│   │   ├── vision-models.js loads the MediaPipe models
│   │   ├── hand-sign.js     decides whether your fingers form the sign
│   │   ├── red-eyes.js      tracks your eyes and makes them glow
│   │   ├── flock.js         timing and flight paths
│   │   ├── crow-model.js    the 3D crow and the loose feathers
│   │   ├── stage.js         draws the sky, you, the crows and the feathers
│   │   ├── crow-sound.js    plays the soundtrack
│   │   ├── mic-switch.js    mutes and unmutes your mic
│   │   ├── room-photo.js    saves your empty room photo
│   │   └── empty-room.js    learns and fills in the room if there's no photo
│   ├── background/          handles the shortcut and wakes the inpainter
│   ├── popup/, studio/      code for those two pages
│   └── shared/              settings and status messages
│
├── test/                    automated tests, plus a camera-free test page in harness/
├── tools/                   makes the sounds, icons and zip file
└── build.mjs                turns src/ into extension/
```

**Where to change things**

| To change | Edit |
|---|---|
| Timing, flight paths, flicker | `src/content/flock.js` |
| Sky, colors, how you fray | `src/content/stage.js` |
| The crow's shape | `src/content/crow-model.js` |
| The hand sign | `src/content/hand-sign.js` |
| The eyes | `src/content/red-eyes.js` |
| The sound | `tools/make-sounds.py` (its times need to match `flock.js`) |

## For developers

You need [Node.js](https://nodejs.org). After a build, click the reload arrow on Crow Vanish in `chrome://extensions` and refresh the tab.

```bash
npm install
npm run build
```

| Command | What it does |
|---|---|
| `npm run build` | Rebuilds `extension/` from `src/` |
| `npm run watch` | Rebuilds whenever you save |
| `npm test` | Checks the hand sign, timing, flight paths and crow model |
| `npm run harness` | Also builds the test page, which shows the effect with no camera |
| `npm run sounds` | Remixes the soundtrack |
| `npm run icons` | Redraws the icons |
| `npm run package` | Zips the extension for sharing |

To open the test page, run `npm run harness`, start a local web server in this folder, visit `/test/harness/index.html`, and type `show('leave', [0.5, 2, 3])` in the browser console.

## Limits

- It works in Chrome, not in the Meet, Teams or Zoom desktop apps.
- The camera swap has been checked on Google Meet. Teams and Zoom use the same method but haven't been tested yet.
- The room photo is a still. If you move the camera or the light changes, take it again.
- Without a room photo, the guessed background can look smudged.
- The vision models do most of the work, so slower computers may drop some frames. Turning off the meeting's own background effects helps.

## Privacy

- Your video, photos and sound stay on your computer.
- There are no accounts, tracking or analytics.
- Your room photo is saved in Chrome on this computer, and you can remove it from the popup.
- Your settings are saved in Chrome, which may sync them to your other devices.
- It runs only on Meet, Teams and Zoom pages, plus its own studio.

## Credits

- **Crow recordings:** Marie-Lan Taÿ Pamart, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The two soundtracks are shared under the same license.
- **Inspiration:** the Itachi mode in [VanishCam](https://github.com/Nicovic17/vanish_webcam) by Nicola Auriemma. The code, crow, effects and sound here were made separately.
- **Foundation:** the camera swap and room handling come from Snap Vanish, an earlier project.
- **Models and libraries:** Google MediaPipe, Microsoft ONNX Runtime and Picsart MI-GAN. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The code is under the [MIT license](LICENSE).

This is a fan project. It isn't connected to Naruto, its creators, Google, Microsoft or Zoom.
