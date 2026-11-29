# ink-art

Scriptable graphite-pencil comics in TypeScript. See README.md for the SDK.

## Keep it fast

Do your best to keep the render pipeline fast. Work back from the least work a step could
possibly do, and choose code shape (and toolchain) from that; do not build benchmarking or
tuning harnesses.

- The 3D stage (`src/scene/`) outputs vectors, so its cost scales with G-buffer samples, never
  with print DPI. Keep the G-buffer cell as coarse as the lines allow (default 1/8 mm).
- Shapes are compiled to straight-line code (JS on the CPU, GLSL in the preview) with per-part
  bounding-sphere culling. Do not add per-sample tree walks; `evalSdf` is for one-off queries.
  Each part compiles to its own small JS function: V8 will not optimize one giant body, and that
  alone cost 5x once the face was modelled.
- Small detail gets samples only where it is: `resolveTo(cm, subtree)` marches a finer G-buffer
  over that subtree's screen box (the face), never a finer cell for the whole panel.
- G-buffers are cached by a hash of the resolved scene data (`out/cache`), so re-inking never
  re-marches rays. Keep scene nodes plain data so the hash and worker hand-off stay cheap.
- Parallelise by bands of rows across cores (`gbuffer-node.ts`); keep workers allocation-free.

## Conventions

- Scene units are cm, y up; page units are mm, y down. Detail rule and line rules are in
  `src/scene/scene.ts` and `src/scene/lines.ts`.
- Shading is rare and deliberate: tone only through named `accent` nodes, counted against the
  panel's `accentBudget`. `SolidInk.fill` is for spot blacks the design calls dark (pupils, lash
  wings, brows, a mouth), not for light and shadow.
- Targets: latest Chrome desktop and Chrome iOS. No CI; check with `npx tsc` and a render.
