# MirrorShader

## Import

MirrorShader is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { MirrorShader } from 'truce/addons/shaders/MirrorShader.js';
```

## Properties

### .MirrorShader : ShaderMaterial~Shader (inner, constant)

Copies half the input to the other half.

side: side of input to mirror (0 = left, 1 = right, 2 = top, 3 = bottom).

## Source

[examples/jsm/shaders/MirrorShader.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/shaders/MirrorShader.js)