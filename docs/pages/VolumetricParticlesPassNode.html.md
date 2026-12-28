*Inheritance: EventDispatcher → Node → PassNode →*

# VolumetricParticlesPassNode

A render pass for all [VolumetricParticles](VolumetricParticles.html) of a scene, like smoke and fire. They are only visible in this pass.

The color is premultiplied, the alpha is how much of the scene is hidden.

The particles are simulated once per frame. They are lit by the lights and the environment of the scene. If the pass has layers, see [PassNode#setLayers](PassNode.html#setLayers), only the particles and the lights on these layers are used. For every volume, the brightest `SpotLight` or `DirectionalLight` is shadowed by the whole volume, the next four lights only by the part of the volume around them. All other lights are not shadowed by the volume.

There is no voxel grid and the particles do not need to be sorted:

1.  Every particle is rendered as a point with 3D noise attached to it. The points are added up in an atlas of slices, which divide the depth range of each volume as seen from the camera.
2.  What is lit is also added up from the point of view of the main light in a few planes that hold the accumulated optical depth. For the other lights, it is accumulated by marching from the slices towards the light. This is the self-shadowing of the volume.
3.  A single quad per volume marches through the slices from front to back, carves the billows out of the smooth density with 3D noise and lights them.

The volumes share the simulation and the render passes of all these steps.

## Code Example

```js
const scenePass = pass( scene, camera );
const smokePass = volumetricParticlesPass( scene, camera );
smokePass.depthNode = scenePass.getTextureNode( 'depth' );
smokePass.setResolutionScale( 0.5 );
renderPipeline.outputNode = scenePass.mul( smokePass.a.oneMinus() ).add( smokePass );
```

## Import

VolumetricParticlesPassNode is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import {  } from 'truce/addons/tsl/display/VolumetricParticlesPassNode.js';
```

## Constructor

### new VolumetricParticlesPassNode( scene : Scene, camera : Camera )

Constructs a new volumetric particles pass node.

**scene**

The scene with the particles.

**camera**

The camera to render the scene with.

## Properties

### .autoUpdate : boolean

Whether the particles are simulated automatically. If set to `false`, [VolumetricParticlesPassNode#simulate](VolumetricParticlesPassNode.html#simulate) must be called.

Default is `true`.

### .depthNode : TextureNode

The depth of the scene that hides the volumes. It must be set before the pass is rendered for the first time.

Default is `null`.

### .isVolumetricParticlesPassNode : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .slices : number

The number of slices every volume is divided into, the resolution along the view direction. It is reduced for volumes in the distance.

Default is `24`.

## Methods

### .compileAsync( renderer : Renderer, options : Renderer~CompileOptions ) : Promise (async)

Precompiles the pass, including the simulation.

**renderer**

The renderer.

**options**

The compile options.

**Overrides:** [PassNode#compileAsync](PassNode.html#compileAsync)

**Returns:** A Promise that resolves when the compile has been finished.

### .dispose()

Frees internal resources. Should be called when the node is no longer in use.

**Overrides:** [PassNode#dispose](PassNode.html#dispose)

### .getTransmittance( position : Node.<vec3> ) : Node.<float>

Returns the amount of light in the range `[0, 1]` that reaches a point through the volumes. It can be used to cast their shadow onto the scene, the light should be the brightest `SpotLight` or `DirectionalLight` of the volumes:

```js
spotLight.colorNode = Fn( () => smokePass.getTransmittance() );
```

**position**

The position in world space. By default, it is the position that is lit.

Default is `null`.

**Returns:** The transmittance.

### .simulate( renderer : Renderer, delta : number )

Simulates all visible particles. This is only required if [VolumetricParticlesPassNode#autoUpdate](VolumetricParticlesPassNode.html#autoUpdate) is `false`, or to develop the particles in several steps before they are seen for the first time.

**renderer**

The renderer.

**delta**

The time step in seconds.

### .updateBefore( frame : NodeFrame )

Renders the volumes once per frame.

**frame**

The current node frame.

**Overrides:** [PassNode#updateBefore](PassNode.html#updateBefore)

## Source

[examples/jsm/tsl/display/VolumetricParticlesPassNode.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/tsl/display/VolumetricParticlesPassNode.js)