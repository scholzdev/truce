# Working notes

State on 28 December 2026. `main` holds the tested layers, decals and depth buffer. `speed` holds everything of `main` plus the fast path. This branch only holds check tools, results and reports.

## Goal

`WebGPURenderer` has to be faster than the old `WebGLRenderer` in every scene, with both backends and with the same picture. Every step is one commit, and only stays if it is measurably faster and draws the same.

## Where `speed` stands

Measured on an M2 Pro, share of the time of the old renderer in `render()`, one round of the merged branch (`results/speed-merged.txt`): see the table there. All scenes win on WebGPU. On WebGL 2 only "3,000 all different" loses, with 1.47.

Unit tests: 2,258 pass, 3 fail, all "Switching environments reuses the existing shaders" in `EnvironmentNode`. They passed before the fast path. Suspects: `NodeManager.js` (cache key, `hasNodes`), "Renderer: Give each render call an ID that is unique for all renderers", shared lookup textures.

## Next steps, in this order

1. Fix the 3 failing unit tests.
2. Run the screenshot tests of all examples in `names-webgpu.txt` on `speed`, on both backends, and compare with `results/b-gpu.clean` and `results/b-gl.clean` (made on a Mac with Chrome 159, before the layers). In another environment run commit 446432ea8 (the last one before "Object3D: Add zLayer") first, because the reference depends on the machine. Look first at lines_fat_raycasting, gaussian_splat, sculpt, particles_volumetric and postprocessing_afterimage, because the draw order changed. `main` plus the first version of the fast path had 0 worse examples of 220.
3. Open findings of the two reviews (`reports/review-core.json`, `reports/review-use.json`). All high and medium ones have a commit on `speed`. Still open: materials that the shader analysis rejects keep a second render object (low), attributes with `DynamicDrawUsage` but without `needsUpdate` (low, can be accepted), moving `analyzeObjectAccess()` (code quality).
4. Review the commits after "RenderList: Sort opaque objects by layer, material and geometry" once more. Nobody but their author has read them, except for the sort (random test in `sort/fuzz.mjs`, 20,000 frames without a fault).
5. Merge `speed` into `main`, run `npm run build` and commit `build/`, because people install the repository directly. Update the table in the README.
6. Depth in metres: the TSL node `depth` still returns the old direction. Give people one node that returns the distance in metres.
7. Optional and large: material values in a table (a float texture costs nothing extra per draw, a uniform buffer per draw costs 0.7 microseconds), and geometries in shared buffers (saves 1.1 microseconds per draw on WebGL 2, and allows `WEBGL_multi_draw`). Only the shared buffers can win the last scene on WebGL 2. Numbers: `results/glbench-2.txt`, rows b, c and f are not valid there. Animated figures (skinning) still take the slow path.

## Tools

- `test/truce/speed.js` and `test/truce/measure.js` in the repository: speed and wrong pixels. Times are only meaningful on a real graphics card and a quiet machine.
- `sweep.sh`, `sweepgl.sh`, `compare.py`: screenshot tests on WebGPU and WebGL 2, and the comparison of two runs.
- `mock/`: draws scenes with a fake graphics card in Node and compares every draw with an older version. `run3.sh` is the start. The paths expect worktrees in `/tmp/truce` (`wt-zlayer` = `main`, `wt-peak` = `speed`).
- `glbench/`: what each way of giving a draw its material costs in raw WebGL 2.

## Rules

- Commits carry the anonymous GitHub address `12501776+scholzdev@users.noreply.github.com`. No real names, mail addresses or local paths in public files.
- No timing claims from a machine without a graphics card.
- The old `WebGLRenderer` stays as it is.
