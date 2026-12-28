# UVsDebug

## Import

UVsDebug is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { UVsDebug } from 'truce/addons/utils/UVsDebug.js';
```

## Methods

### .UVsDebug( geometry : BufferGeometry, size : number ) : HTMLCanvasElement (inner)

Function for "unwrapping" and debugging Truce geometries UV mapping.

```js
document.body.appendChild( UVsDebug( new TRUCE.SphereGeometry() ) );
```

**geometry**

The geometry whose uv coordinates should be inspected.

**size**

The size of the debug canvas.

Default is `1024`.

**Returns:** A canvas element with visualized uv coordinates.

## Source

[examples/jsm/utils/UVsDebug.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/utils/UVsDebug.js)