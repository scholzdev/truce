# HalftoneShader

## Import

HalftoneShader is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { HalftoneShader } from 'truce/addons/shaders/HalftoneShader.js';
```

## Properties

### .HalftoneShader : ShaderMaterial~Shader (inner, constant)

RGB Halftone shader.

Used by [HalftonePass](HalftonePass.html).

Shape (1 = Dot, 2 = Ellipse, 3 = Line, 4 = Square, 5 = Diamond) Blending Mode (1 = Linear, 2 = Multiply, 3 = Add, 4 = Lighter, 5 = Darker)

## Source

[examples/jsm/shaders/HalftoneShader.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/shaders/HalftoneShader.js)