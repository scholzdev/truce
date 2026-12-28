*Inheritance: EventDispatcher → Material → NodeMaterial → VolumetricParticlesMaterial →*

# VolumetricSmokeMaterial

Smoke, whose billows are carved out of the smooth volume of the particles. The `value` of the particles softens it, by default this is their age.

## Import

VolumetricSmokeMaterial is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { VolumetricSmokeMaterial } from 'truce/addons/materials/VolumetricSmokeMaterial.js';
```

## Constructor

### new VolumetricSmokeMaterial( parameters : Object )

Constructs a new volumetric smoke material.

**parameters**

The configuration parameter.

## Properties

### .color : Color

The albedo of the smoke.

Default is `0x99938c`.

**Overrides:** [VolumetricParticlesMaterial#color](VolumetricParticlesMaterial.html#color)

### .contrast : number

The contrast between the dense and the hollow parts.

Default is `1`.

### .detailSpeed : number

The speed at which the detail rises.

Default is `1`.

### .erosion : number

How much the detail eats the border.

Default is `1`.

### .folds : number

The density of the folded sheets.

Default is `1`.

### .isVolumetricSmokeMaterial : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .relief : number

How dark the hollow parts are.

Default is `1`.

### .roughness : number

The weight of the finest detail relative to the larger features.

Default is `1`.

### .softness : number

The softness of the border.

Default is `1`.

## Source

[examples/jsm/materials/VolumetricSmokeMaterial.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/materials/VolumetricSmokeMaterial.js)