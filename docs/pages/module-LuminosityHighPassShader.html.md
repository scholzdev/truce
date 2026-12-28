# LuminosityHighPassShader

## Import

LuminosityHighPassShader is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { LuminosityHighPassShader } from 'truce/addons/shaders/LuminosityHighPassShader.js';
```

## Properties

### .LuminosityHighPassShader : ShaderMaterial~Shader (inner, constant)

Luminosity high pass shader. The output is clamped to the half float range, so the shader is supposed to render into a half float render target.

## Source

[examples/jsm/shaders/LuminosityHighPassShader.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/shaders/LuminosityHighPassShader.js)