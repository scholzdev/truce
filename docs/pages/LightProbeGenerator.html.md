# LightProbeGenerator

Utility class for creating instances of [LightProbe](LightProbe.html).

## Import

LightProbeGenerator is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { LightProbeGenerator } from 'truce/addons/lights/LightProbeGenerator.js';
```

**Deprecated:** since r188. Use [LightProbeGrid](LightProbeGrid.html) or [Scene#environment](Scene.html#environment) instead.

## Static Methods

### .fromCubeRenderTarget() : Promise.<LightProbe> (async)

**Deprecated:** since r188. Use [LightProbeGrid](LightProbeGrid.html) or [Scene#environment](Scene.html#environment) instead.

**Returns:** A Promise that resolves with an empty light probe.

### .fromCubeTexture() : LightProbe

**Deprecated:** since r188. Use [LightProbeGrid](LightProbeGrid.html) or [Scene#environment](Scene.html#environment) instead.

**Returns:** An empty light probe.

## Source

[examples/jsm/lights/LightProbeGenerator.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/lights/LightProbeGenerator.js)