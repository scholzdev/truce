# Working notes

State on 28 December 2026. Steps 1 to 6 are done and everything is in `main`. `speed` is the same as `main`. This branch only holds check tools, results and reports.

## Goal

`WebGPURenderer` has to be faster than the old `WebGLRenderer` in every scene, with both backends and with the same picture, and it is meant for games. Every step is one commit, and only stays if it is measurably faster and draws the same.

## Where it stands

Measured on an M2 Pro before the last bug fixes, share of the time of the old renderer in `render()`, one round (`results/speed-merged.txt`): all scenes win on WebGPU. On WebGL 2 only "3,000 all different" loses, with 1.47. **Nothing after that has been measured on a graphics card.** That is the first thing to do: `node test/truce/speed.js <folder of an unmodified three.js build>`.

Checked on Linux without a graphics card: all unit tests except 6 that fail in software graphics (textureBarrier, sinc twice, orthonormalBasis twice, mod), all 220 examples with screenshots on WebGPU, a part of them on WebGL 2.

## Decisions of the owner

- The package, the code and the files are called Truce. `test/truce/rename.mjs` does that again after a merge from three.js. The copyright of the three.js authors has to stay.
- A mistake throws an error with its cause and the object, and nothing is drawn. Only hints like deprecated names are warnings.
- Two meshes of the same layer on the same plane are such a mistake (`renderer.checkFights`). Exceptions: meshes that moved there are only written to the console, because a game must not stop when two crates touch. A model that flickers with itself is a warning, because no layer can fix it. `settleFights( model )` gives the parts of a loaded model different layers.
- A shadow map with `autoUpdate = false` is drawn again before one can see that it is late (`shadow.maxLag`, pull request 2).

## Counted, not measured

- Level with 798 meshes (`dungeon_warkarma.glb`), WebGL 2 calls per frame: 2,741 instead of 6,722, the old renderer needs 2,948.
- 10,000 meshes with 100 shapes, 20 materials and a shadow: 801 draw calls instead of 1,401, 25 uniform buffers instead of 1,405.
- 2,000 moving meshes with a shadow map that is not drawn every frame: 2 draw calls.
- 2,002 meshes with a sun, a spot light and a point light, the camera moves: 10 render passes instead of 16. With 40 more lamps in a hall: 22 instead of 56.
- A lamp that is switched on and off: 0 new shaders from the second time on.

## Next steps

1. Measure on the Mac, see above. Add scenes to `test/truce/speed.html` that hide less: a textured level, a circling camera, sun + spot + point light, 100 characters, ambient occlusion with TRAA.
2. The fast path for modern looks: node materials, contexts of ambient occlusion and shadows, velocity, clipping, two eyes. The rule in `analyzeObjectAccess()` that every node material reads the object is too strict.
3. No stutter: `compileAsync()` with the shadow passes and the output pass, and a method that prepares everything a frame needs.
4. Animated characters in a bone table, so that equal ones are drawn together.
5. Shader work that one can not see, passes that move data nobody reads, shared buffers for small geometries on WebGL 2.

The numbers and designs behind this list are in `reports/next-level.json`. It names files of prototypes that are not in this branch.

## Tools

- `test/truce/speed.js`, `measure.js` and `shadows.js` in the repository: speed, wrong pixels and held shadow maps. Times are only meaningful on a real graphics card and a quiet machine.
- `sweep.sh`, `sweepgl.sh`, `compare.py`: screenshot tests on WebGPU and WebGL 2, and the comparison of two runs. Do not run several at once on a small machine: the software graphics lose the device then, and the pictures are black.
- `mock/`: draws scenes with a fake graphics card in Node and compares every draw with an older version. `run3.sh` is the start. The paths expect worktrees in `/tmp/truce`. `hook.mjs` has to map the package name `truce` to `src/Truce.WebGPU.js`.
- `glbench/`: what each way of giving a draw its material costs in raw WebGL 2.

## Rules

- Commits carry the anonymous GitHub address `12501776+scholzdev@users.noreply.github.com`. No real names, mail addresses or local paths in public files.
- No timing claims from a machine without a graphics card.
- The old `WebGLRenderer` stays as it is.
