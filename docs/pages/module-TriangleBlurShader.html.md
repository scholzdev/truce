# TriangleBlurShader

## Import

TriangleBlurShader is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { TriangleBlurShader } from 'truce/addons/shaders/TriangleBlurShader.js';
```

## Properties

### .TriangleBlurShader : ShaderMaterial~Shader (inner, constant)

Triangle blur shader based on [glfx.js triangle blur shader](https://github.com/evanw/glfx.js).

A basic blur filter, which convolves the image with a pyramid filter. The pyramid filter is separable and is applied as two perpendicular triangle filters.

## Source

[examples/jsm/shaders/TriangleBlurShader.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/shaders/TriangleBlurShader.js)