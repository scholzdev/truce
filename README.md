# Truce

A fork of [three.js](https://github.com/mrdoob/three.js) in which surfaces do not flicker through each other. Truce is based on the development version after three.js 0.188 (commit [9f75186](https://github.com/mrdoob/three.js/commit/9f7518675)) and is not affiliated with the three.js project.

**Status:** experimental. It has only been tested on one Mac (Apple M2 Pro, Chrome). The API can still change.

## What is different

All of this applies to `WebGPURenderer`, with its WebGPU backend and with its WebGL 2 backend. `WebGLRenderer` works as in three.js.

**Far surfaces do not fight.** The depth buffer is always a reversed 32 bit float buffer. With `near = 0.1` and `far = 1e6`, two surfaces that are 1000 m away need a gap of 1 mm. three.js needs 10 m there. Browsers without `EXT_clip_control` get a logarithmic depth buffer instead.

**Every object needs a layer.** An object that is drawn without a `zLayer` throws an error that names it, before anything is drawn. Surfaces that touch each other get different layers, and the higher one is in front. Children take the layer of their parent.

```js
wall.zLayer = 0;
poster.zLayer = 1; // lies on the wall
```

**Decals are painted, not placed.** The shader of the wall draws the image, so there is no second surface that could fight.

```js
const poster = new THREE.Decal( { map } );
poster.position.set( 0, 1, 0.5 );
poster.scale.set( 2, 1, 0.2 );
wall.add( poster );
```

**A check for tests.** `assertNoFights( scene )` throws and lists every pair of meshes that would still flicker, with the place and a way to fix it.

A poster that lies exactly on a wall, share of wrong pixels:

| | three.js | Truce |
|---|---|---|
| Both without a layer | 31 to 35 % | 48 % |
| Poster with `zLayer = 1` | has no layers | 0.00 to 0.01 % |
| Poster as a `Decal` | has no decals of this kind | 0.00 % (up to 0.64 % at the edge if it ends exactly with the wall) |

`node test/truce/measure.js <folder of an unmodified three.js build>` measures this again.

## Speed

The `speed` branch makes `WebGPURenderer` faster than `WebGLRenderer`. It is **work in progress** with known bugs and is not part of `main` yet. Milliseconds per frame in `render()`, the best of three rounds on an M2 Pro:

| Scene | three.js WebGLRenderer | three.js WebGPURenderer | Truce, WebGPU | Truce, WebGL 2 |
|---|---|---|---|---|
| 10,000 equal, moving | 8.2 | 32.1 | 5.3 | 4.9 |
| 10,000 of 100 shapes and 20 materials, moving | 9.6 | 34.9 | 4.6 | 4.5 |
| 3,000 all different, moving | 5.8 | 12.7 | 3.5 | 8.6 |
| 10,000 mixed, only the camera moves | 10.3 | 19.2 | 4.4 | 4.1 |
| 3,000 equal, moving, with shadows | 4.0 | 15.5 | 2.8 | 2.6 |

This is the time of the main thread, not the frame rate. A scene that is limited by the graphics card does not get faster.

## Use it

The package is called `truce`. Install it from this repository, because `truce` in the npm registry is a different package. Run these commands in the folder of your project:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/scholzdev/truce.git ../truce
git -C ../truce sparse-checkout set build src examples/jsm
npm install truce@file:../truce
```

They load the library and its addons into a folder next to your project. Inside of your project, npm would also install all tools that Truce is developed with. The full repository has almost 1 GB, mostly examples.

```js
import * as THREE from 'truce/webgpu';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';
```

**Convert existing code.** First, change the name in the imports. Search your source files for the regular expression `(['"])three(['"/])` and replace it with `$1truce$2`. Then give every object that is added to a scene a `zLayer`. `test/truce/add-z-layers.mjs` did this for the examples in this repository.

**Libraries that import `three`,** like react-three-fiber, drei or three-mesh-bvh, need the same folder under that name too:

```sh
npm install three@file:../truce
```

Install new libraries afterwards, in a command of their own, because npm can crash if it does both at once. Node, webpack, esbuild and the builds of Vite now load Truce only once. The development server of Vite needs one more setting in `vite.config.js`:

```js
export default {
	optimizeDeps: {
		include: [ 'truce', 'truce/webgpu', 'truce/tsl', 'three', 'three/webgpu', 'three/tsl' ]
	}
};
```

If you use an import map instead of a bundler, let `three` and `truce` point to the same files.

## Known limits

- The protection only works with `WebGPURenderer`. `WebGLRenderer` ignores `zLayer` and decals.
- The raw depth in a shader is 1 at the near plane and 0 at the far plane, or logarithmic. Use `viewDepth()` from `three/tsl`, which always returns metres, and `scenePass.getViewDepthNode()` in post-processing:
  ```js
  const water = viewDepth( viewportDepthTexture() ).sub( viewDepth() ); // metres between the surface and the ground
  ```
- Decals are lost in `toJSON()`.
- WebXR was only tested with a simulated headset.

## License

[MIT](LICENSE), like three.js. Almost all of the code is the work of the [three.js authors](https://github.com/mrdoob/three.js/graphs/contributors). Their [documentation](https://threejs.org/docs/) and [manual](https://threejs.org/manual/) also apply to Truce, except for the differences above.
