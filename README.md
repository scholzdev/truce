# Truce

A fork of [three.js](https://github.com/mrdoob/three.js) in which surfaces do not flicker through each other. Truce is based on the development version after three.js 0.188 (commit [9f75186](https://github.com/mrdoob/three.js/commit/9f7518675)) and is not affiliated with the three.js project.

**Status:** experimental. It has been tested on one Mac (Apple M2 Pro, Chrome), and the newest changes only on Linux without a graphics card. The API can still change.

## What is different

All of this applies to `WebGPURenderer`, with its WebGPU backend and with its WebGL 2 backend. `WebGLRenderer` works as in three.js.

**Far surfaces do not fight.** The depth buffer is always a reversed 32 bit float buffer. With `near = 0.1` and `far = 1e6`, two surfaces that are 1000 m away need a gap of 1 mm. three.js needs 10 m there. Browsers without `EXT_clip_control` get a logarithmic depth buffer instead.

**Every object needs a layer.** An object that is drawn without a `zLayer` throws an error that names it, before anything is drawn. Surfaces that touch each other get different layers, and the higher one is in front. Children take the layer of their parent.

```js
wall.zLayer = 0;
poster.zLayer = 1; // lies on the wall
```

**Surfaces at the same place throw, too.** If two meshes of the same layer are on the same plane, for example the frame of a door on the plane of the wall, they would flicker. The renderer finds them before the first picture, throws an error that names both and the place, and draws nothing until one of them has a higher `zLayer`. If they only get there in the running app, because two crates bump into each other, it writes the error to the console and goes on. A model that flickers with itself only gets a warning, because no layer can fix that. Loaded models often have such parts: `settleFights( model )` gives them different layers in one call. `renderer.checkFights = false` turns the search off, for example in a published game: it takes about 1 ms per frame while there is something new to check.

**Decals are painted, not placed.** The shader of the wall draws the image, so there is no second surface that could fight.

```js
const poster = new TRUCE.Decal( { map } );
poster.position.set( 0, 1, 0.5 );
poster.scale.set( 2, 1, 0.2 );
wall.add( poster );
```

**Moving objects do not lie in their own old shadow.** A shadow map that is not drawn every frame (`shadow.autoUpdate = false`) shows an object where it was. Truce remembers that place and looks the shadow up there, so a boat in the waves keeps its lit side lit until the map is drawn again. This works for meshes, instances, batches and skinned meshes. `node test/truce/shadows.js` measures it.

**Shadows do not lag behind.** The ground cannot know that something above it has moved. So before each frame Truce measures how far the shadow of everything that moved, appeared or vanished is from its place on the screen, and draws the map again only if one could see it. The limit is `shadow.maxLag = 1`, in pixels. `Infinity` freezes the map until `shadow.needsUpdate = true`.

**A check for tests.** `assertNoFights( scene )` looks for the same mistakes without a renderer, and also finds gaps that are only very small. It throws and lists every pair, with the place and a way to fix it.

A poster that lies exactly on a wall, share of wrong pixels:

| | three.js | Truce |
|---|---|---|
| Both in the same layer | 31 to 35 % | throws an error (48 % with `checkFights = false`) |
| Poster with `zLayer = 1` | has no layers | 0.00 to 0.01 % |
| Poster as a `Decal` | has no decals of this kind | 0.00 % (up to 0.64 % at the edge if it ends exactly with the wall) |

`node test/truce/measure.js <folder of an unmodified three.js build>` measures this again.

## Mistakes throw

If something is wrong, `render()` throws an error and draws nothing, instead of drawing something else. Examples are a mistake in TSL, a missing vertex attribute or a texture without an image. Unknown material properties and colors, animation tracks without a target and broken files are errors too, and not only logged.

```
TRUCE.AttributeNode: The shader needs the vertex attribute "uv", but the geometry has no attribute "uv". Add it with geometry.setAttribute().
Object: Mesh "wall" in Scene
Material: MeshStandardMaterial "brick"
```

WebGPU only finds mistakes in WGSL code after the draw call. The next `render()` throws them, until the material is changed or disposed. The renderer still works after an error. A loader gives the error to `onError`, or throws it if there is none.

## Speed

`WebGPURenderer` draws meshes with the same geometry and material together, even if all of them move. An app does not have to be changed for this. Milliseconds per frame in `render()`, one round on an M2 Pro:

| Scene | three.js WebGLRenderer | three.js WebGPURenderer | Truce, WebGPU | Truce, WebGL 2 |
|---|---|---|---|---|
| 10,000 equal, moving | 7.9 | 31.5 | 3.3 | 3.1 |
| 10,000 of 100 shapes and 20 materials, moving | 9.3 | 34.5 | 3.9 | 3.5 |
| 3,000 all different, moving | 5.7 | 11.5 | 3.7 | 8.4 |
| 10,000 mixed, only the camera moves | 9.7 | 17.2 | 3.1 | 3.0 |
| 3,000 equal, moving, with shadows | 4.1 | 14.3 | 2.0 | 1.7 |

This is the time of the main thread, not the frame rate. A scene that is limited by the graphics card does not get faster. Several bugs were fixed after this measurement, and the result has not been measured yet. `node test/truce/speed.js <folder of an unmodified three.js build>` does that.

These meshes are drawn one by one, as in three.js:

- skinned, instanced and batched meshes, and meshes with morph targets, decals or clipping planes
- meshes with a callback like `onBeforeRender`, and meshes whose material has TSL nodes
- meshes whose geometry has an attribute or an index with `DynamicDrawUsage`, so use it only for data that changes often

## Use it

The package is called `truce`. Install it from this repository, because `truce` in the npm registry is a different package. Run these commands in the folder of your project:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/scholzdev/truce.git ../truce
git -C ../truce sparse-checkout set build src examples/jsm
npm install truce@file:../truce
```

They load the library and its addons into a folder next to your project. Inside of your project, npm would also install all tools that Truce is developed with. The full repository has almost 1 GB, mostly examples.

```js
import * as TRUCE from 'truce/webgpu';
import { OrbitControls } from 'truce/addons/controls/OrbitControls.js';
```

**Convert existing code.** [MIGRATION.md](MIGRATION.md) describes every step, with commands and checks. You can also tell a coding agent to read it and to migrate your project. In short: First, change the name in the imports. Search your source files for the regular expression `(['"])three(['"/])` and replace it with `$1truce$2`. Then give every object that is added to a scene a `zLayer`. `test/truce/add-z-layers.mjs` did this for the examples in this repository.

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

**TypeScript** can use the types of three.js. Install them with `npm install --save-dev @types/three`, and tell the compiler where they are, in `tsconfig.json`:

```json
{
	"compilerOptions": {
		"paths": {
			"truce": [ "./node_modules/@types/three/build/three.module.js" ],
			"truce/webgpu": [ "./node_modules/@types/three/build/three.webgpu.js" ],
			"truce/tsl": [ "./node_modules/@types/three/build/three.tsl.js" ],
			"truce/addons/*": [ "./node_modules/@types/three/examples/jsm/*" ]
		}
	}
}
```

What Truce adds goes into a file like `truce.d.ts`:

```ts
import type { Camera, Color, ColorRepresentation, Mesh, Node, Object3D, Texture } from 'three/webgpu';

declare module 'three/src/Three.Core.js' {
	interface Object3D {
		zLayer: number | null;
	}

	class Decal extends Object3D {
		constructor( parameters?: { map?: Texture | null; color?: ColorRepresentation; opacity?: number } );
		readonly isDecal: true;
		map: Texture | null;
		color: Color;
		opacity: number;
	}

	function assertNoFights( scene: Object3D, minGap?: number ): void;
	function settleFights( object: Object3D ): Mesh[];
}

declare module 'three/src/nodes/display/ViewportDepthNode.js' {
	const viewDepth: ( depth?: Node | null, camera?: Camera | null ) => Node<'float'>;
}
```

## Known limits

- The protection only works with `WebGPURenderer`. `WebGLRenderer` ignores `zLayer` and decals.
- The search for surfaces at the same place does not check skinned meshes, sprites, lines and points, surfaces that a shader moves, materials with `polygonOffset` or without `depthTest`, and what nobody can see, like the bottoms of two crates on a floor. In a very large scene, the error can come some seconds after the first picture.
- The raw depth in a shader is 1 at the near plane and 0 at the far plane, or logarithmic. Use `viewDepth()` from `truce/tsl`, which always returns metres, and `scenePass.getViewDepthNode()` in post-processing:
  ```js
  const water = viewDepth( viewportDepthTexture() ).sub( viewDepth() ); // metres between the surface and the ground
  ```
- Decals are lost in `toJSON()`.
- WebXR was only tested with a simulated headset.

## License

[MIT](LICENSE), like three.js. Almost all of the code is the work of the [three.js authors](https://github.com/mrdoob/three.js/graphs/contributors). Their [documentation](https://threejs.org/docs/) and [manual](https://threejs.org/manual/) also apply to Truce, except for the differences above.
