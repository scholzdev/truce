# HueSaturationShader

## Import

HueSaturationShader is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { HueSaturationShader } from 'truce/addons/shaders/HueSaturationShader.js';
```

## Properties

### .HueSaturationShader : ShaderMaterial~Shader (inner, constant)

Hue and saturation adjustment, [https://github.com/evanw/glfx.js](https://github.com/evanw/glfx.js).

hue: -1 to 1 (-1 is 180 degrees in the negative direction, 0 is no change, etc. saturation: -1 to 1 (-1 is solid gray, 0 is no change, and 1 is maximum contrast)

## Source

[examples/jsm/shaders/HueSaturationShader.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/shaders/HueSaturationShader.js)