*Inheritance: EventDispatcher → Node → LightingNode → AnalyticLightNode →*

# SunLightNode

Module for representing sun lights as nodes. Register it with [SunLight](SunLight.html) to use the light with `WebGPURenderer`:

## Code Example

```js
SunLight.registerNode( SunLightNode );
```

## Import

SunLightNode is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { SunLightNode } from 'truce/addons/lights/SunLightNode.js';
```

## Constructor

### new SunLightNode( light : SunLight )

Constructs a new sun light node.

**light**

The sun light source.

Default is `null`.

## Methods

### .setupShadowNode() : SunShadowNode

Overwritten to setup the cascaded shadows of sun lights.

**Overrides:** [AnalyticLightNode#setupShadowNode](AnalyticLightNode.html#setupShadowNode)

**Returns:** The created shadow node.

## Source

[examples/jsm/lights/SunLightNode.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/lights/SunLightNode.js)