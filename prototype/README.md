# Throwaway motion study

Which renderer keeps the illustrated board readable and responsive on a phone? This branch is for human comparison only. Each scene is an independent White view. There is no live match, persistence, camera selector or deployment.

With Node 24, npm and Python 3, run from the repository root on a trusted network.

```sh
cd prototype && npm ci && npm start
```

Open http://localhost:4173/ or use the computer's LAN address on a phone on the same Wi-Fi, port 4173. Only the built files in dist are served. Stop with Ctrl+C. Use the bottom arrows or keyboard arrows to switch engines. Reload with `?variant=A`, `?variant=B` or `?variant=C` to measure initial loading separately.

## Phone pass

1. Start in A. Drag the d4 knight slowly. Check the shadow, release off target to cancel, then land on the ring at f5. Use Play to see the whole jump. Look for the pawn on g6 and watch the old vision close.
2. Select Capture and press Play. Follow the rook from d5 to the pawn on d4. Compare Ambush, where only the knight taking the pawn on d4 is visible. Neither scene should disclose the hidden origin.
3. Play Crossing. Look just above the white pawn. Only c5 through e5 should show the rook. Neither endpoint should appear.
4. Play Reveal or drag the white rook to the black king. Check king capture, then read the far rank. Try Fresh snapshot during playback. The final view should replace everything immediately and stay put. Reset restores the starting view.
5. Toggle Full motion to Reduced motion and repeat. The system preference sets the initial mode. Direct dragging remains available. Mist stops and playback snaps to its result.
6. Repeat in B and C. Report the phone, browser, variant, mistaken pieces or targets, lag or stutter, and whether fog or depth affected readability. Include the numbers below the board after about five seconds and after dragging.

## What is being compared

Effect UI owns the controls and dispatches commands to a single board host. Pointer capture and frame updates stay outside the component model. A switch disposes the previous renderer and starts the selected scene again. The scripted observations contain personal contents and visible fragments only during play. The reveal fixture is postgame. Fresh snapshot simulates replacing the scene with its final observation. This does not validate server filtering or network timing.

All variants use the earlier mobile study's illustrated silhouettes, an 800 × 800 surface, a 1.3 s playback clock and the same scene items. Dragging to a target skips the travel already performed by hand.

- A uses SVG image nodes with Web Animations for opacity and a Canvas mist overlay. It integrates directly with DOM lifecycle management. Scrubbing many nodes costs per-frame attribute work.
- B uses pooled PixiJS sprites and WebGL textures. Manual rendering keeps one clock and avoids a second ticker. It requires async initialization and texture cleanup.
- C uses a fixed orthographic Three.js camera, a solid board, textured planes and upright illustrated cutouts. It adds projection math, GPU ownership and about 11% rank compression. This isolates perspective and lift without changing silhouettes to sculpted models.

## Local observations

One unthrottled headless Chromium 161.0.8219.4 run on Linux ARM64, touch emulation at 390 × 844, software WebGL via SwiftShader. No video recording during these samples. Each variant opened in a new browser context with local file responses. Results are directional and sensitive to scheduling.

| Variant | Initial uncompressed files | Load | Frame interval p95 | Drag |
| --- | ---: | ---: | ---: | ---: |
| A | 602 kB | 18 ms | 17 ms | 47 ms |
| B | 1,174 kB | 62 ms | 33 ms | 76 ms |
| C | 1,144 kB | 39 ms | 50 ms | 88 ms |

Initial bytes include the shared shell and requested chunks. Load measures renderer import through first draw submission after shell startup. Frame interval is the 95th percentile of up to 180 recent animation frame intervals, sampled after Jump. Drag is the last sampled pointer event through draw submission, including event dispatch. Neither timing includes display scanout. A had the smallest payload and smoothest pacing here. Software WebGL disadvantages B and C. Real GPU performance, sustained thermal load, physical touch latency, Safari and Android Chrome remain unmeasured.

Strict TypeScript and bundling run with `npm run check`. Chromium exercised all four scenes, touch cancellation and landing, snapshot interruption, reduced motion and reset in each renderer. Also checked renderer cycling, system reduced motion and layout at 320 × 568 and 430 × 932. No production test suite exists on this branch.
