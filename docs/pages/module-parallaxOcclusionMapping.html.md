# parallaxOcclusionMapping

## Import

parallaxOcclusionMapping is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { parallaxOcclusionMapping } from 'truce/addons/tsl/utils/parallaxOcclusionMapping.js';
```

## Static Methods

### .parallaxOcclusionMapping( heightMap : TextureNode, uv : Node.<vec2>, scale : Node.<float> | Node.<vec2>, options : Object ) : Node.<vec3>

Marches the view ray through a height map in tangent space. White is at the mesh surface and black is recessed by the full scale. The result contains the displaced UV in xy and the normalized recess depth in z. The mesh silhouette and fragment depth are unchanged unless the caller provides additional geometry or a depth node.

**heightMap**

Height texture, sampled in the red channel.

**uv**

Surface texture coordinates.

**scale**

Maximum recess in UV units.

**options**

The options.

**layers**

Maximum number of layers at grazing angles.

Default is `int(32)`.

**binaryRefine**

Whether to refine the hit with a binary search. Interpolating instead saves five samples but is less smooth on steep slopes.

Default is `true`.

**Returns:** Displaced UV and normalized depth.

## Source

[examples/jsm/tsl/utils/parallaxOcclusionMapping.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/tsl/utils/parallaxOcclusionMapping.js)