# PuppetMoves

A puppet tool that is easy. Drop a cut-out picture, grab a paw, and it dances to the beat. 1920 × 1080, 24 or 30 fps, transparent.

## Install
Go to **Releases**, download `PuppetMoves_…_x64-setup.exe` and run it. Windows may say "Windows protected your PC" because the app isn't signed: click **More info → Run anyway**.

The illustrated manual is in [docs/PuppetMoves manual.pdf](docs/PuppetMoves%20manual.pdf).

## In four steps
1. **Drop a PNG** with a transparent background. The feet are anchored right away.
2. **Set up**: click **pins** (P) on the paws, drag a **zone** (Z) over the upper body, another one over the head.
3. **Dance**: pose **Stop 1**, press **+ Add stop**, press **Mirror of Stop 1**, then **Space**.
4. **Export** a loop, played as many times as you like.

## Set up
- **Pin**: for tips, like paws, nose and tail. *Reach* is how much of the body follows.
- **Zone** (box) and **Lasso** (drawn): a whole part that moves as one piece. The **blue cross** is the point it turns around. Pins and zones inside a zone ride along with it.
- **Keep feet anchored** puts a *keep still* box on the feet. **Keep still** (S) makes more of them.
- **Move together**: Shift + click two pins, then *Mirror* (up together, open together), *Same* or *Opposite*. Alt + drag moves one without its partner.
- **Cut line** (C): draw it where two parts touch in the photo but should come apart. *In front / Behind* decides who passes in front.
- **Limits** stop everything before it turns to rubber. Switch it off to go crazy.

## Dance: In and stops
In → Stop 1 → In → Stop 2 → In. Every landing is exactly on a beat.
- Switch off **Back to In between stops** for In → Stop 1 → Stop 2 → In.
- Drag the In and Stop flags on the timeline to change when they land (¼ beats, Alt = free).
- 🎲 makes a random pose, **Mirror of…** swaps left and right.
- Every part has its own rhythm: a move every ½, 1, 2 or 4 beats, *Late by* (a little = trailing ears, ½ = off-beat), *Amount*, and *Smooth*, *Snappy* or *Springy*.
- **Whole character** in the list can hop and lean too.

## Music
Drop a song, or only a kick track at the same tempo. The tempo and the first beat are found by themselves. If the beat lines and the wave don't line up, drag the wave. **+½** if it dances between the kicks. Click the small song strip to hear another part.

## By hand
- **Record** (R): grab a part, the loop starts, and your move is recorded until you let go. Do the next part on the next pass. *Smooth* works afterwards.
- **Keyframes**: click on the timeline and drag a part. It becomes a touch-up on top of the dance that fades out one beat before and after; drag or delete the diamonds to change that. **Shift + drag a diamond** squeezes or stretches all diamonds of the selected parts together; the far end stays put.
- Linked pins share one row. The small arrow opens it for single pins.

## Export
Transparent **PNG sequence**, transparent **MOV** (ProRes 4444) or a finished **MP4** on your background, with the song if you want. The last picture leads into the first one, so it loops without a hiccup.

## Keys
Space play · 1 set up, 2 dance · V P Z O S C tools · R record · K keyframe · T tap tempo · ← → next pose, or ¼ beat · Home · F fit · Del delete · Ctrl + Z / Y undo / redo, N / O / S / E

Your work is remembered when you close the app. **Save project** makes a `.puppet` file.

## How it's built
Electron (`src/`). `src/rig.js` bends the picture (a mesh that stays as rigid as possible), `src/motion.js` is the dance and the beat finder, `src/engine.js` runs the bundled ffmpeg. `npm test` checks all three. GitHub Actions tests and builds the installer on every push to `main`. Triangulation by [Delaunator](https://github.com/mapbox/delaunator) (ISC).
