*Inheritance: EventDispatcher → Object3D →*

# VolumetricParticles

GPU particles that are rendered as a continuous volume, like smoke and fire.

The object emits the particles, its material defines how they are born, how they move and how they look. They are born in the local space of the object and then move freely in world space, so the object can be transformed at any time and leaves a continuous trail when it moves.

The particles are simulated and rendered by a [VolumetricParticlesPassNode](VolumetricParticlesPassNode.html), they are not visible without it:

```js
const material = new VolumetricParticlesMaterial( { color: 0x888888 } );
material.emitNode = Fn( ( { position, velocity, life, random } ) => {
	position.assign( vec3( random(), 0, random() ) );
	velocity.assign( vec3( 0, 1, 0 ) );
	life.assign( random().add( 2 ) );
} );
material.radiusNode = Fn( ( { age } ) => age.add( 0.2 ) );
material.densityNode = Fn( ( { age } ) => age.oneMinus() );
const smoke = new VolumetricParticles( material );
smoke.maxCount = 1000;
smoke.emitRate = 200;
smoke.bounds.set( new TRUCE.Vector3( 0, 2, 0 ), 3 );
scene.add( smoke );
const smokePass = volumetricParticlesPass( scene, camera );
```

Volumes that overlap should be rendered as one, so they hide each other correctly. This is the case if one of them is a child of the other one:

```js
smoke.add( flames );
```

The parent provides the bounds. Such a volume can have one material that is lit and one that only emits light (`lights` is `false`), the first one of each kind is used.

If `visible` is `false`, the particles are paused.

## Import

VolumetricParticles is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { VolumetricParticles } from 'truce/addons/objects/VolumetricParticles.js';
```

## Constructor

### new VolumetricParticles( material : VolumetricParticlesMaterial )

Constructs new volumetric particles.

**material**

The motion and the look of the particles, which can be shared by several instances.

## Properties

### .bounds : Sphere

The bounds of the volume in the local space of the object. The slices and the shadow planes are distributed inside of it, so it should enclose the particles tightly.

### .count : number

The number of particles that are simulated and rendered, which is limited by `maxCount`. If fewer particles are alive, a lower value saves the costs of the other ones. Unlike `maxCount`, it can be changed at any time. It should not be less than `emitRate` multiplied by the longest life.

Default is `Infinity`.

### .emitRate : number

The number of particles emitted per second.

Default is `100`.

### .geometry : BufferGeometry (readonly)

The geometry with the state of the particles, which is updated on the GPU. Like in a geometry for [Points](Points.html), every particle is a vertex:

*   `position`: The position in world space, `w` is the normalized age. A particle is alive if it is less than `1`.
*   `velocity`: The velocity in world space, `w` is the life in seconds.
*   `data`: The custom state of the material.

### .isVolumetricParticles : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .material : VolumetricParticlesMaterial

The motion and the look of the particles.

### .maxCount : number

The maximum number of particles alive at the same time. It must be set before the particles are used for the first time.

Default is `1000`.

## Methods

### .clone( recursive : boolean ) : VolumetricParticles

Returns new particles of the same kind. They are simulated independently, but share the material of this instance.

**recursive**

Whether the children are cloned as well.

Default is `true`.

**Overrides:** [Object3D#clone](Object3D.html#clone)

**Returns:** The new particles.

### .copy( source : VolumetricParticles, recursive : boolean ) : VolumetricParticles

Copies the transformation, the bounds and the settings of the given instance, but not its material.

**source**

The instance to copy.

**recursive**

Whether the children are cloned as well.

Default is `true`.

**Overrides:** [Object3D#copy](Object3D.html#copy)

**Returns:** A reference to this instance.

### .dispose()

Frees the GPU-related resources allocated by this instance. Call this method whenever this instance is no longer used in your app. The material is not disposed, as it can be shared.

**Overrides:** [Object3D#dispose](Object3D.html#dispose)

##### Fires:

*   [VolumetricParticles#event:dispose](VolumetricParticles.html#event:dispose)

### .emit( count : number )

Emits the given number of particles at once, in addition to [VolumetricParticles#emitRate](VolumetricParticles.html#emitRate). They are born in the next step of the simulation.

**count**

The number of particles.

## Source

[examples/jsm/objects/VolumetricParticles.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/objects/VolumetricParticles.js)