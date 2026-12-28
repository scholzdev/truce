*Inheritance: EventDispatcher → Object3D → Mesh →*

# LightProbeHelper

This helper no longer renders anything.

## Import

LightProbeHelper is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { LightProbeHelper } from 'truce/addons/helpers/LightProbeHelper.js';
```

## Constructor

### new LightProbeHelper( lightProbe : LightProbe, size : number )

Constructs a new light probe helper.

**lightProbe**

The light probe.

**size**

The size of the helper.

Default is `1`.

**Deprecated:** since r188. Use [LightProbeGridHelperWebGL](LightProbeGridHelperWebGL.html) instead.

## Properties

### .lightProbe : LightProbe

The light probe.

### .size : number

The size of the helper.

Default is `1`.

## Methods

### .dispose()

Frees the GPU-related resources allocated by this instance. Call this method whenever this instance is no longer used in your app.

**Overrides:** [Mesh#dispose](Mesh.html#dispose)

## Source

[examples/jsm/helpers/LightProbeHelper.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/helpers/LightProbeHelper.js)