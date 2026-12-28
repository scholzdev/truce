*Inheritance: EventDispatcher → Material → NodeMaterial → VolumetricParticlesMaterial →*

# VolumetricFireMaterial

Fire, which emits the light of a black body and is not lit. The `value` of the particles is their heat in the range `[0, 1]`.

## Import

VolumetricFireMaterial is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { VolumetricFireMaterial } from 'truce/addons/materials/VolumetricFireMaterial.js';
```

## Constructor

### new VolumetricFireMaterial( parameters : Object )

Constructs a new volumetric fire material.

**parameters**

The configuration parameter.

## Properties

### .intensity : number

The radiance of the fire.

Default is `24`.

### .isVolumetricFireMaterial : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .lights : boolean

Set to `false` because fire is only visible because of its emission.

Default is `false`.

**Overrides:** [VolumetricParticlesMaterial#lights](VolumetricParticlesMaterial.html#lights)

### .stretch : number

How much a flame is stretched along its motion, relative to its speed.

Default is `0.3`.

**Overrides:** [VolumetricParticlesMaterial#stretch](VolumetricParticlesMaterial.html#stretch)

### .temperatureMax : number

The temperature of the hottest part in kelvin.

Default is `1880`.

### .temperatureMin : number

The temperature of the coldest part in kelvin.

Default is `1000`.

## Source

[examples/jsm/materials/VolumetricFireMaterial.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/materials/VolumetricFireMaterial.js)