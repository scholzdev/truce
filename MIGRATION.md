# Migrate a project to Truce

These instructions are written for a coding agent, and for people who like to know what it does. They move a project from three.js, or from an older version of Truce, to the current one.

Tell your agent: *"Read `../truce/MIGRATION.md` completely, then migrate this project step by step."*

**Rules for the agent**

- Read the whole file first. Do the steps in order, and do not go on before the check at the end of a step passes.
- Start with a clean `git status`. Work on a branch of its own (`git switch -c truce-migration`), and commit after each step that passes.
- Change only the project. Never edit `../truce` or `node_modules`. If something in Truce is broken, report it with the full error message.
- Do not hide errors with `try`/`catch`, and do not give every object a layer in one loop (`scene.traverse( ... )`). Both only hide the places that flicker.
- At the end, write the report from the last step.

## 0. Look at the project

Run this in the folder of the project:

```sh
git status --short
grep -n '"three"\|"truce"\|"@types/three"\|"@react-three' package.json
git grep -nE "['\"]three['\"/]" -- ':!package-lock.json' | head -50
git grep -nE "new [A-Za-z.]*(WebGLRenderer|WebGPURenderer)"
```

| What you see | What it means |
|---|---|
| `"three": "^0.1..."` | The project uses three.js. Do all steps. |
| `"three": "file:../truce"` or similar | An older version of Truce, when the package was still called `three`. Do all steps, most objects have a `zLayer` already. |
| `"truce": "file:../truce"` | The project is already converted. Update Truce (step 1), then go to step 4. |
| `WebGPURenderer` | Everything in this file applies. |
| only `WebGLRenderer` | Steps 1 and 2 are enough. It works as in three.js, but **without** the protection against flickering and without the faster drawing. |

**Ask the user before you replace `WebGLRenderer` with `WebGPURenderer`.** That is a migration of its own: `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile` and `EffectComposer` do not work there and have to be written again with TSL. `git grep -nE "ShaderMaterial|onBeforeCompile|EffectComposer"` shows how much that would be. `WebGPURenderer` also runs in browsers without WebGPU, because it falls back to WebGL 2.

Truce is based on the development version after three.js 0.188. If the project uses an older version, also read the [migration guide of three.js](https://github.com/mrdoob/three.js/wiki/Migration-Guide) from that version on. If you can not open it, say so in the report.

If you can run the app, take screenshots now, because you need them in step 6: every level, with as many effects as possible, and always at the same time and camera position if the app allows it.

## 1. Get Truce

If there is no folder `../truce` yet:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/scholzdev/truce.git ../truce
git -C ../truce sparse-checkout set build src examples/jsm
```

If there is one, update it:

```sh
git -C ../truce pull
```

Then install it, and remove the old package:

```sh
npm uninstall three
npm install truce@file:../truce
```

If a library needs `three`, npm keeps the old version for now. The last command of this step replaces it. Always install Truce from that folder. The package `truce` in the npm registry is something else.

**Libraries that import `three`** (react-three-fiber, drei, three-mesh-bvh, postprocessing and others) need the same folder under that name too. This lists them:

```sh
grep -lE '"three" *:' node_modules/*/package.json node_modules/@*/*/package.json 2>/dev/null
```

If it lists anything except `@types/three`, also run this, and do it after all other packages are installed:

```sh
npm install three@file:../truce
```

**Check:** `npm ls truce three` shows `truce@0.188.0 -> ./../truce`. If `three` is listed, it points to the same folder: `three@npm:truce@0.188.0 -> ./../truce`.

## 2. Change the imports

Run this **once**. If you run it again, it also changes the places that you restored by hand.

```sh
git grep -lE "['\"]three['\"/]" -- '*.js' '*.mjs' '*.cjs' '*.jsx' '*.ts' '*.mts' '*.tsx' '*.vue' '*.svelte' '*.html' | xargs perl -pi -e 's/(["\x27])three(["\x27\/])/$1truce$2/g'
git diff
```

You do not have to change the name `THREE` in `import * as THREE from 'truce/webgpu'`. Only the messages of Truce start with `TRUCE.` now.

Read the diff. Undo it where `'three'` is not the name of the package, for example a list like `[ 'three', 'four' ]`. `three/addons/...` and `three/examples/jsm/...` become `truce/addons/...` and `truce/examples/jsm/...`, both exist. Replace paths to single files by hand: `three/build/three.module.js` is `truce/build/truce.module.js` now, and `three/src/Three.js` is `truce/src/Truce.js`.

- **`import * as THREE from 'truce'` together with `WebGPURenderer`:** import from `truce/webgpu` in the whole project, and node functions from `truce/tsl`.
- **Vite**, only if you installed `three@file:../truce` too: the development server would load Truce twice. Add this to `vite.config.js`, or create the file:
  ```js
  export default {
  	optimizeDeps: {
  		include: [ 'truce', 'truce/webgpu', 'truce/tsl', 'three', 'three/webgpu', 'three/tsl' ]
  	}
  };
  ```
- **Import map** in an HTML file: let `three` and `truce` point to the same files.
- **TypeScript:** keep `@types/three`, and copy the `paths` and the file `truce.d.ts` from the section "Use it" of `../truce/README.md`.

**Check:** the build of the project passes, and so does the type check if there is one. This command only finds what you left on purpose, and `"three": "file:../truce"` in `package.json`:

```sh
git grep -nE "['\"]three['\"/]" -- ':!package-lock.json'
```

When the app runs, the console does not contain `Multiple instances of Truce being imported`. With `WebGPURenderer`, it is normal that nothing is drawn yet and that every frame throws an error about `zLayer`. The next step fixes that.

## 3. Give every object a layer

`WebGPURenderer` draws nothing and throws an error if a visible object has no `zLayer`. The error names the objects:

```
TRUCE.WebGPURenderer: 2 objects have no zLayer, so nothing was drawn: ...
```

Find the places where something is added to a scene:

```sh
git grep -nE "\.(add|attach)\("
```

For each of them:

1. Set `object.zLayer = 0` on the **root** of what is added: the group, the loaded model (`gltf.scene.zLayer = 0`) or the single mesh. Children take the layer of their parent. The scene itself does not pass one on. Lights and cameras need none, and the helpers of Truce (`GridHelper`, `CameraHelper` and so on) already have layer 0.
2. Do the same for everything that is added later: spawned enemies, projectiles, particles, effects, items, debug lines.
3. Is it a surface that **lies on another one**? Then it needs a higher number than that one, also if it is its child: posters, signs, screens, road markings, carpets, puddles, water at a shore, scorch marks, blob shadows, selection rings, door frames and window frames that end on the plane of a wall.
   ```js
   wall.zLayer = 0;
   poster.zLayer = 1;
   ```
4. Can several of them overlap on the same surface, like scorch marks? They have the same layer, so they would flicker with each other. Also set `depthWrite = false` on their transparent material.
5. Lines and points on a surface need a layer that is about 10 higher, because they dip into it if it is tilted.
6. Images on a surface can be a `Decal` instead. The shader of the parent mesh paints it, so there is no second surface: `wall.add( new THREE.Decal( { map } ) )`.

**How far does a layer reach?** Each one counts like a gap of 0.028 % of the distance to the camera: 1 mm at 3.5 m, 3 cm at 100 m, 28 cm at 1 km. So it does not make things visible through walls. But if surfaces have small gaps, number them in the same order: a road that lies 1 cm above the ground, and in front of a mark on the ground, also needs a higher layer than the mark. Use small whole numbers. `zLayer` has nothing to do with `object.layers`, which decides what a camera sees, or with `renderOrder`.

Then look for old workarounds, which are not necessary anymore:

```sh
git grep -nE "polygonOffset|logarithmicDepthBuffer|reversedDepthBuffer"
```

- `logarithmicDepthBuffer` and `reversedDepthBuffer` have no effect in the options of `WebGPURenderer`. Remove them.
- Replace `polygonOffset` with a layer.
- Small gaps like `position.y = 0.01` can stay, if the surface in front also has the higher layer.

**Check:** start the app, and visit every level, menu and effect. There is no error about `zLayer` in the console.

## 4. Find surfaces that still flicker

Two surfaces on the same plane with the same layer would flicker. `WebGPURenderer` finds them on its own, throws an error and draws nothing:

```
TRUCE.WebGPURenderer: 1 pair of meshes flickers, because both are on the same plane and in the same zLayer, so nothing was drawn:
- Mesh "door frame" in Group "house 0" in Scene and Mesh "wall" in ...: gap 0 at point (-1.5, 1.3, 2.5), normal (0, 0, 1)
```

For each pair, give the one that should be visible a higher `zLayer`. If two different meshes really should not be at the same place, that is a mistake in the scene, so remove or move one.

**Loaded models** (glTF, FBX and so on) often consist of many parts that touch each other. For these, one line is enough, after the model got its layer and before it is drawn:

```js
gltf.scene.zLayer = 0;
THREE.settleFights( gltf.scene ); // the smaller part gets in front. returns the parts that got another layer
scene.add( gltf.scene );
```

Do not use it for the whole scene to get rid of the errors. For your own objects, you know better which one belongs in front.

In two cases, the renderer only writes to the console and goes on:

- An error, if objects get there by moving, because a game must not stop when two crates bump into each other. If that can happen often, give one kind of object a higher layer.
- A warning, if a mesh flickers with itself, or two instances of it. Many models from the internet do that, and no layer can fix it. Remove the double surface in the model, or make it a mesh of its own with a higher layer. If you can not change the model, tell the user.

**In a published game, turn the search off.** It takes about 1 ms per frame while there is something new to check, and players can not fix what it finds. With Vite:

```js
renderer.checkFights = import.meta.env.DEV;
```

The renderer does not check skinned meshes, lines, points and sprites, surfaces that a shader moves, and materials with `polygonOffset` or `depthTest = false`. So remove `polygonOffset` first, and look at the others yourself.

`THREE.assertNoFights( scene )` does the same without a renderer, for example in a test with Node. Call it when everything is at its place. It also finds gaps below 1 mm, and boxes with a double sided material that stand on a floor. You can ignore those.

**Check:** visit every level, menu and effect again. The console has no error about surfaces on the same plane, or you know why each one is there.

## 5. Code that behaves differently

Search for these. If nothing is found, there is nothing to do.

```sh
git grep -nE "shadow\.(autoUpdate|needsUpdate)|viewportDepthTexture|getTextureNode\( *'depth'|depthTexture|ToViewZ|viewZTo|cameraNear|cameraFar"
```

**Shadow maps with `shadow.autoUpdate = false`.** In three.js, the map is only drawn when `needsUpdate` is set. Truce also draws it when one could see that a shadow is in the wrong place: if it would be more than `shadow.maxLag` pixels away from it, `1` by default.

- To save time, keep `autoUpdate = false`. You can usually remove the code that sets `needsUpdate` every few frames.
- To freeze the shadows on purpose, set `light.shadow.maxLag = Infinity`.
- Movement in a shader (`positionNode`, morph targets, storage buffers) is not noticed. Set `needsUpdate = true` for that.

**Shaders that read the raw depth.** It is 1 at the near plane and 0 at the far plane, the other way round than in three.js, or logarithmic in some browsers. Do not calculate with it. `viewDepth()` returns metres in every case:

```js
import { viewDepth, viewportDepthTexture } from 'truce/tsl';

const water = viewDepth( viewportDepthTexture() ).sub( viewDepth() ); // metres between the surface and the ground
```

In post-processing, use `scenePass.getViewDepthNode()`. The other depth nodes, like `viewportLinearDepth`, return the same as in three.js.

If the project used `logarithmicDepthBuffer` before, such a shader could have been wrong all the time. Then water or fog can look stronger now, although its formula is the same. Tell the user, and let them decide which look they want.

**Speed** is optional and not a part of the migration. Meshes with the same geometry **and** the same material are drawn together, so an app gets faster if it creates them once and shares them. These are still drawn one by one: skinned meshes, and meshes with `onBeforeRender`, clipping planes, morph targets, decals, TSL nodes in their material, or a geometry with `DynamicDrawUsage`.

**Mistakes throw.** Many things that three.js only writes to the console throw an error in Truce, and nothing is drawn: a missing vertex attribute, a texture without an image, an unknown property of a material, `undefined` as a parameter, an animation track without a target, a mistake in TSL. The message names the object and the material. Fix the cause. These are common in existing code:

- `new MeshStandardMaterial( { map: textures.wall } )` throws if `textures.wall` is `undefined`. Leave the property out, or load the texture first.
- `vertexColors: true` needs an attribute `color` in the geometry.
- An animation clip with tracks for bones that the model does not have throws in `play()`. The message lists the tracks. Remove them from `clip.tracks`.
- A loader without an `onError` function throws if a file is missing. `loadAsync()` rejects, as before.

## 6. Check the result

Do all of this, and do not claim anything that you did not see.

1. The build, the type check and the tests of the project pass.
2. The app runs without errors in the console. Do this twice, because the two backends can behave differently: normally, and with `new WebGPURenderer( { forceWebGL: true } )`. `renderer.backend.isWebGPUBackend` tells you which one is used, and so does `document.querySelector( 'canvas' ).getContext( 'webgpu' ) !== null` in the console.
3. Compare the app with the screenshots from step 0. Nothing is missing, no surface is in front of the wrong one, shadows are where they were.
4. Move the camera slowly, far away from and close to surfaces that lie on each other. Nothing flickers.

If you can not run a browser, say so, and give the user this list.

## 7. Report

Tell the user:

- which version you started from, and the commit of Truce you use now (`git -C ../truce log -1 --format=%h`)
- which objects got a layer other than 0, and why
- which surfaces were on the same plane, and how you fixed it
- everything that looks different from before, and whether that is intended
- what you checked in a browser, on which backend, and what you could not check
- everything that looks like a bug in Truce, with the full error message

## Problems

| Message or symptom | Reason and fix |
|---|---|
| `... objects have no zLayer, so nothing was drawn` | Step 3. The message names the objects, or the root of a group. |
| `... on the same plane and in the same zLayer` | Step 4. Give the one that should be visible a higher layer. |
| `Failed to resolve import "three"` | An import was missed, or a library needs `npm install three@file:../truce`. |
| `Multiple instances of Truce being imported` | Two versions are loaded. Check `npm ls three truce` and the setting for Vite in step 2. |
| The app still behaves like the old version after `git -C ../truce pull` | Restart the development server. Vite keeps a copy of packages in `optimizeDeps`, so start it once with `npx vite --force`. |
| A surface shows through another one | It has a higher layer and lies close behind it, see "How far does a layer reach?" in step 3. Give the one in front the higher layer. |
| Another error that names an object and a material | A mistake that three.js would have ignored, see "Mistakes throw" in step 5. |
| A decal throws an error | The parent has to be a mesh, and its material must not use `fragmentNode`. |
| Water or fog has the wrong strength | It reads the raw depth. See step 5. |

To go back: `git switch` to the old branch and run `npm install`.
