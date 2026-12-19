# Medicsys Pharmacy — 15-Second Cinematic Launch Video

An Apple-inspired, minimalist 15-second launch commercial built with **Remotion + React**, showcasing **Medicsys Pharmacy** (`https://medicsyspharmacy.in`), its real live storefront interface, and the opening of its physical pharmacy and clinic in **Satanpur, Samastipur, Bihar** on **21 December 2026**.

## Specifications

| Property | Value |
|---|---|
| Composition ID | `MediSysLaunchFilm` |
| Duration | `15.0 seconds` (`450` frames, strictly capped at `<= 15s`) |
| Resolution | `1920 × 1080` (`16:9`) |
| Frame Rate | `30 FPS` |
| Video Codec | `H.264` (`yuv420p`, `CRF 16`) |
| Audio | `48 kHz` Stereo AAC (`launch_score.wav` master) |
| Primary Output | `video/out/Medisys_Pharmacy_Launch_2026.mp4` |

## Directory Layout

- `src/theme/videoTheme.js` — Centralized 60/30/10 palette (synced with `../src/theme/theme.js`), typography scale, spring configs, Apple bezier curves, and scene frame timings.
- `src/assets/brandAssets.js` — References shared brand assets from `../public/images/` without duplication, alongside captured storefront screens and generated audio.
- `src/components/` — Reusable Apple-style typography primitives (`TypingText.jsx`, `AnimatedText.jsx`), vector brand mark (`LogoReveal.jsx`), hardware frames (`DeviceMockup.jsx`), real UI scroller (`WebsiteShowcase.jsx`), optical cross-transitions (`SmoothTransition.jsx`), and minimalist architectural store visualization (`ClinicConcept.jsx`).
- `src/scenes/` — Modular 5-scene storyboard:
  1. `OpeningScene.jsx` (`0.0s – 2.0s`)
  2. `DigitalProductReveal.jsx` (`2.0s – 5.5s`)
  3. `PhysicalStoreReveal.jsx` (`5.5s – 8.5s`)
  4. `LaunchDateReveal.jsx` (`8.5s – 12.5s`)
  5. `FinalBrandScene.jsx` (`12.5s – 15.0s`)
- `src/compositions/MediSysLaunchFilm.jsx` — Master 450-frame sequence + audio track.
- `scripts/generate_audio.py` — Synthesizes the synchronized 15.000s ambient/electronic score, transition whooshes, riser, bass impact, and final brand chime.

## Commands

Run all commands inside `video/`:

```bash
# Install dependencies
npm install

# Re-generate synchronized 15s cinematic audio track (requires numpy & scipy)
npm run audio

# Open interactive Remotion Studio preview
npm run studio

# Render final 1920x1080 30fps H.264 MP4
npm run render
```
