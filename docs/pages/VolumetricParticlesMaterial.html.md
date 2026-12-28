*Inheritance: EventDispatcher → Material → NodeMaterial →*

# VolumetricParticlesMaterial

The motion and the look of [VolumetricParticles](VolumetricParticles.html).

All nodes that depend on the particles are a `Fn()` whose parameter is an object with the inputs.

`emitNode` and `updateNode` define how the particles are born and how they move.

`positionNode`, `radiusNode`, `densityNode` and `valueNode` define a single particle. They are called with the `position`, `velocity`, `age` (normalized), `life` (in seconds), `data` and `seed` (a constant random value) of the particle.

`colorNode`, `emissiveNode` and `shapeNode` define the volume that is made of all particles. They are called with the `position` in world space, the `density` of the volume and the `value` of the particles there:

A node like `color()` can be used directly if it does not depend on the inputs.

If `lights` is set to `false`, the volume is not lit, casts no shadow and is only visible because of its emission.

All properties can be set in the constructor. If a node changes after the particles were rendered for the first time, `needsUpdate` must be set to `true`.

## Code Example

```js
const material = new VolumetricParticlesMaterial( { density: 2 } );
material.radiusNode = Fn( ( { age } ) => age.mul( 0.5 ).add( 0.1 ) );
material.colorNode = color( 0x8844ff );
material.emissiveNode = Fn( ( { value } ) => mix( color( 0x2200ff ), color( 0xff44aa ), value ) );
```

## Import

VolumetricParticlesMaterial is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { VolumetricParticlesMaterial } from 'truce/addons/materials/VolumetricParticlesMaterial.js';
```

## Constructor

### new VolumetricParticlesMaterial( parameters : Object )

Constructs a new volumetric particles material.

**parameters**

The configuration parameter.

## Properties

### .anisotropy : number

The scattering direction, from backward (`-1`) to forward (`1`).

Default is `0.8`.

### .color : Color

The albedo of the volume.

Default is `(1,1,1)`.

### .colorNode : FunctionNode.<vec3> | Node.<vec3>

Replaces the albedo.

Default is `null`.

**Overrides:** [NodeMaterial#colorNode](NodeMaterial.html#colorNode)

### .density : number

The density of the volume, higher values make it opaque.

Default is `1`.

### .densityNode : FunctionNode.<float> | Node.<float>

The density of a particle per world unit, which is multiplied by `density`.

Default is `null`.

### .detail : number

The amount of detail, from smooth (`0`) to fully detailed (`1`).

Default is `0.75`.

### .detailScale : number

The frequency of the detail. Higher values create smaller features.

Default is `1`.

### .emissiveNode : FunctionNode.<vec3> | Node.<vec3>

The light emitted by the volume.

Default is `null`.

### .emitNode : FunctionNode

Initializes a particle. The function is called with the variables to assign, `position` and `velocity` (both in the local space of the object), `life` in seconds and `data`, a `vec4` for any custom state, as well as `random()`, which returns a new random value in the range `[0, 1)` for every call.

Default is `null`.

### .isVolumetricParticlesMaterial : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .lights : boolean

Whether the volume is lit. If set to `false`, it casts no shadow and is only visible because of its emission.

Default is `true`.

**Overrides:** [NodeMaterial#lights](NodeMaterial.html#lights)

### .positionNode : FunctionNode.<vec3> | Node.<vec3>

The position of a particle in world space. It moves the particle where it is rendered and does not change its motion, by default it is the position of the simulation. The result must be inside of the `bounds` of the particles.

Default is `null`.

**Overrides:** [NodeMaterial#positionNode](NodeMaterial.html#positionNode)

### .radiusNode : FunctionNode.<float> | Node.<float>

The world space radius of a particle.

Default is `null`.

### .shadowIntensity : number

The amount of light absorbed on its way through the volume.

Default is `1`.

### .shapeNode : FunctionNode.<float> | Node.<float>

Shapes the volume, the density is multiplied by the result.

Default is `null`.

### .stretch : number

How much a particle is stretched along its motion, relative to its speed. `needsUpdate` must be set to `true` if it changes from or to `0`.

Default is `0`.

### .updateNode : FunctionNode

Updates a living particle. The function is called with the variables `position` and `velocity` (both in world space) and `data`, as well as the read-only values `age` (normalized), `life`, `delta` (both in seconds) and `origin`, the world position of the object. The velocity is added to the position afterwards.

Default is `null`.

### .valueNode : FunctionNode.<float> | Node.<float>

A value of a particle in the range `[0, 1]` that can be used for the look of the volume, like the heat of a flame. By default, it is the age.

Default is `null`.

## Methods

### .setupColor( inputs : Object ) : Node.<vec3>

Setups the albedo.

**inputs**

The position, density and value of the volume.

**Returns:** The albedo.

### .setupDensity( particle : Object ) : Node.<float>

Setups the density of a particle.

**particle**

The nodes of the particle.

**Returns:** The density.

### .setupDetailPosition( inputs : Object ) : Node.<vec3>

Setups the position where the detail of the volume is sampled, by default the position in world space. It can be overwritten to turn the detail along with the particles.

**inputs**

The position, density and value of the volume.

**Returns:** The position.

### .setupDirectLight( inputs : Object ) : Node.<vec3>

Setups the light of the scene that is scattered towards the camera. It is called for every light.

**inputs**

The inputs.

**position**

The position in world space.

**rayDirection**

The normalized view direction.

**normal**

The normal of the volume in world space.

**density**

The optical depth of the volume around the position.

**ridge**

The difference of optical depth caused by small details.

**lightDepth**

The optical depth of the volume in front of the light, including `shadowIntensity`.

**lightDirection**

The normalized direction towards the light in world space.

**lightColor**

The color of the light that arrives at the position, without the shadow of the volume.

**light**

The light, or `null` if the node represents several lights.

**Returns:** The scattered light.

### .setupEmission( inputs : Object ) : Node.<vec3>

Setups the emitted light.

**inputs**

The position, density and value of the volume.

**Returns:** The emitted light.

### .setupEmit( particle : Object )

Setups the birth of a particle by assigning its variables.

**particle**

The variables of the particle and `random()`.

### .setupParticlePosition( particle : Object ) : Node.<vec3>

Setups the position where a particle is rendered.

**particle**

The nodes of the particle.

**Returns:** The position in world space.

### .setupPoint( inputs : Object ) : Object

Setups the density inside of a particle. It is called in the fragment stage of the points that are added up in the slices.

**inputs**

The inputs.

**corner**

The position inside of the particle, the unit circle is its outline.

**radius**

The radius.

**age**

The normalized age.

**seed**

Random values.

**stretch**

The stretch of the particle.

**Returns:** The density, an optional factor for the value of the particle, as well as the height and the noise that define the depth of the pixel.

### .setupRadius( particle : Object ) : Node.<float>

Setups the radius of a particle.

**particle**

The nodes of the particle.

**Returns:** The radius.

### .setupShape( inputs : Object ) : Object

Setups the shape of the volume that is made of all particles.

**inputs**

The inputs.

**position**

The position in world space.

**density**

The density.

**value**

The value of the particles.

**Returns:** The factor for the density, the value for the color and the emission, the optical depth of small details and a function that returns an offset for the normal.

### .setupUpdate( particle : Object )

Setups the motion of a living particle by assigning its variables.

**particle**

The variables of the particle, the time step and the origin.

### .setupValue( particle : Object ) : Node.<float>

Setups the value of a particle.

**particle**

The nodes of the particle.

**Returns:** The value.

## Source

[examples/jsm/materials/VolumetricParticlesMaterial.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/materials/VolumetricParticlesMaterial.js)