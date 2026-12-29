---
name: webgl-scene
description: Add or change a three.js / WebGL scene on the site (src/webgl). Use when creating a new scene, putting WebGL on a page, writing TSL shaders, or debugging a scene that does not start.
---

# WebGL scenes

A scene enhances HTML that already works. That HTML is never removed: it shows whenever the scene is off, still loading or failed. Read `src/webgl/types.ts`, `src/webgl/stage.ts` and `src/webgl/scenes/intro-strings/` before writing a new scene.

## Add a scene

1. Create `src/webgl/scenes/<name>/index.ts` exporting `create(stage)`, which returns (or resolves to) a `SceneInstance` with three methods:
   - `resize(width, height)` receives CSS pixels. Re-measure any HTML the scene mirrors here.
   - `frame(delta, elapsed)` advances the scene and draws it with `stage.renderer.render(scene, camera)`. Return `true` only while something moves.
   - `dispose()` releases the geometries, materials, textures and listeners the scene created.

   Put physics or maths in a separate pure module with a `*.test.ts` beside it (see `simulation.ts`).

2. Register the scene in `src/webgl/registry.ts` as a dynamic import.
3. Place `<WebGLScene scene="<name>" targets="…" />` inside the positioned element it enhances.
   - `targets` is a selector for the HTML the scene reads, looked up within that parent.
   - It runs on touch screens too, on the WebGL 2 backend: a finger is a pointer there while it is down (`stage.onPointer`). Look at it in a phone-sized window with touch.
   - Add `when="<selector>"` if the scene has nothing to do on pages where the selector matches nothing: there it does not load. Add `urgentWhen="<selector>"` if the page is waiting for the scene (the `wash` on a page that opens covered): it then starts without waiting for an idle moment.
   - To draw over many elements (like `media-cards` over the home cards), export `surfaces = true` from the scene module. The stage then keeps a canvas over each target (`stage.surfaces`), and nothing over the host. `surface.render(scene, camera)` draws into a target's canvas and shows it; `surface.hide()` gives the element back to the page. Set `data-webgl-active` on the host while any surface shows.
4. Draw only while the scene shows something the HTML can't:
   - Set `stage.host.dataset.webglActive = ''` when it starts. Once at rest, render one empty frame and delete the attribute. Without the attribute the canvas is hidden.
   - If the scene replaces HTML while it is active, hide that HTML only then, in `src/styles/components/webgl.css`. Use `visibility`, so the HTML can still be measured:
     `.parent:has(> .webgl-scene[data-webgl-active]) .thing { visibility: hidden; }`
   - Draw that HTML exactly as the browser does: snap positions with `snapToPixels`, and read colour and opacity from computed styles. The hand-over in either direction must not show.
5. Add tests.
   - E2E, in `tests/e2e/webgl.spec.ts`:
     - call `serveStandInImages(page)` first if the scene draws page images, so the test passes without the real media;
     - the state reaches `running`;
     - at rest, a screenshot equals the `?webgl=off` page byte for byte;
     - `?webgl=off` and a page that holds still (`test.use({ calm: true })`) keep the HTML;
     - no console errors.
   - Unit tests for the pure parts.
6. Run `pnpm build && pnpm check:bundle && pnpm test:e2e`.
7. Look at the result. Take Playwright screenshots at rest and mid-interaction and inspect them.
   - Headless Chromium runs the WebGL 2 backend.
   - Installed Chrome (`channel: 'chrome'`) runs WebGPU on a Mac. Check it there too, and with `?webgl=2`, which forces the WebGL 2 backend with a real GPU.
   - At 2×, use a native scale factor, not emulation (see CLAUDE.md, Verification).

## Rules

- **Imports:** only from `three/webgpu` and `three/tsl` (never `three`), and only inside `src/webgl/scenes/` and `stage.ts`. Eager code must never import three.js, and `pnpm check:bundle` fails if it does.
- **Shaders:** write TSL node materials (`MeshBasicNodeMaterial`, `colorNode`, `opacityNode`, `uniform`, `attribute`, `Fn`). GLSL `ShaderMaterial` does not run on `WebGPURenderer`. Type TSL values with `import type { Node } from 'three/webgpu'`, for example `Node<'vec2'>`.
- **Match the page:** read colours, sizes and positions from the DOM and computed styles, so high-contrast mode and layout changes carry over.
- **Page images:** make textures with `pageImageTexture` (`scenes/page-image.ts`), never `new Texture(img)`. three.js would size the texture by the element's layout width and copy only that corner of the picture.
- **Videos:** use `VideoTexture` with `SRGBColorSpace`, in a material built with a `VideoTexture` as its stand-in. three.js decodes video colours in the shader on WebGL 2 and in the texture on WebGPU, and fixes that when the material is built. A material built with a still picture shows videos washed out on WebGL 2 (see `media-cards/index.ts`).
- **Lettering:** do not rasterise text yourself. The `titles` and `text` scenes show the pattern, and share its parts in `src/webgl/scenes/lettering/`: leave the HTML text in place, read where the page paints each character (`paintedOrigin` and `readPlacements` in `read.ts`), build the boxes (`buildQuads`), and draw the glyphs from the font's MSDF atlas (`loadAtlas`; the atlases are in `src/assets/fonts/msdf/`, baked by `pnpm font:atlas`). Start the letter's outline `paintedGrowth` device pixels outside its own, or the canvas looks lighter than the HTML on Apple systems. While the canvas draws text, withhold the HTML's paint with `-webkit-text-fill-color: transparent`; do not hide it. A scene of flat shapes that smooth their own edges exports `flat = true`, so its canvas has no multisample or depth buffer.
- **Build shaders at start-up:** call `await renderer.compileAsync(scene, camera)` in `create`, with stand-in geometry if the real one comes later. A shader that compiles on the first interaction stalls that frame.
- **Colour with surfaces:** by default the renderer draws into an intermediate buffer per canvas to convert colours afterwards. A scene with many canvases sets `renderer.outputColorSpace = LinearSRGBColorSpace` and ends its `colorNode` with `sRGBTransferOETF` instead.
- **Many draws, one material:** share one material and set its uniforms and textures just before each draw. A material per element compiles the same shader again for each one. Call `renderer.compileAsync` in `create` so the first interaction does not wait for the shader.
- **Input:** use `stage.onPointer`, not your own window listeners. It reports host-relative positions, including while the page scrolls.
- **Rendering:** wake the loop with `stage.wake()` on input. Never run an unconditional animation loop.
- **Budgets:**
  - eager JS ≤ 24 KB gzip per page;
  - the lazy three.js chunk ≤ 240 KB gzip.
- **Debugging:**
  - `?webgl=on` forces scenes on, `?webgl=off` turns them off, `?webgl=2` forces the WebGL 2 backend.
  - The host's `data-webgl-state`, `data-webgl-reason` and `data-webgl-backend` attributes show what happened.
