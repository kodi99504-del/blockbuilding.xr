# BlockBloom Mixed Reality

BlockBloom is a small, controller-free block-building prototype for Meta Quest 3 and Quest 3S. It uses Three.js, JavaScript, WebXR hand tracking, and an alpha WebGL canvas so the Quest Browser camera passthrough remains visible during an `immersive-ar` session.

## Local setup

Requirements are Node.js 18+ and npm.

```bash
npm install
npm run dev
```

Open the printed URL for the desktop preview. The desktop preview places a table automatically and supports mouse drag-and-drop, stacking, and the Delete key. It is intended to validate the grid and placement rules without a headset.

## Build

```bash
npm run build
```

The production output is `dist/`.

## GitHub Pages deployment

1. Push this repository to GitHub.
2. In **Settings → Pages**, choose **GitHub Actions** as the source.
3. The included `.github/workflows/deploy.yml` runs `npm ci`, builds `dist/`, and publishes it with the official Pages actions.
4. Open the resulting `https://<account>.github.io/<repository>/` URL in Quest Browser. WebXR requires HTTPS. GitHub Pages supplies that certificate.

`vite.config.js` uses a relative asset base, so the same build works at a project-site path and at the domain root.

## Quest test checklist

- [ ] Open the HTTPS Pages URL in Meta Quest Browser on Quest 3 or Quest 3S.
- [ ] Confirm the browser grants camera passthrough and hand tracking.
- [ ] Tap **Enter Mixed Reality** and verify the page stays transparent with the real room visible.
- [ ] Hold the index fingertip just above the real table center and pinch once. Confirm the translucent grid follows that position.
- [ ] Pinch-drag the tabletop to refine its position and height. Confirm **CONFIRM** hides the grid and fixes the table.
- [ ] Confirm the tabletop starts roughly 80 cm in front of the headset, then use pinch-drag for precise placement.
- [ ] Reload the page to deliberately start a new tabletop setup. The confirmed XR tabletop has no in-world unlock control.
- [ ] Pinch and hold a tray block, move it over the grid, and release. Confirm the ghost snaps to a cell.
- [ ] Rest your right wrist, aim at one cell, and curl each finger. The beam should start in the thumb–index gap and the dot should stay on that cell through a pinch and release. Then move your whole hand and check that the dot follows.
- [ ] Stack a second block on top of an existing block. Confirm blocks never overlap.
- [ ] Pick up a placed block again and release it in another cell. Test the red REMOVE zone.
- [ ] Test the unsupported-browser message by opening the page in a browser without immersive AR.

## Scope and current limitations

The first version deliberately uses a manually placed tabletop. It does not use room scans, automatic plane detection, physical hit testing, controllers, a physics engine, downloaded models, or a backend. Hand-joint availability, pinch thresholds, and visual comfort should still be tuned on physical Quest hardware.
