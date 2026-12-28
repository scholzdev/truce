*Inheritance: EventDispatcher → BufferGeometry →*

# WireframeGeometry

Can be used as a helper object to visualize a geometry as a wireframe.

Note: It is not yet possible to serialize/deserialize instances of this class.

## Code Example

```js
const geometry = new TRUCE.SphereGeometry();
const wireframe = new TRUCE.WireframeGeometry( geometry );
const line = new TRUCE.LineSegments( wireframe );
line.material.depthWrite = false;
line.material.opacity = 0.25;
line.material.transparent = true;
scene.add( line );
```

## Constructor

### new WireframeGeometry( geometry : BufferGeometry )

Constructs a new wireframe geometry.

**geometry**

The geometry.

Default is `null`.

## Properties

### .parameters : Object

Holds the constructor parameters that have been used to generate the geometry. Any modification after instantiation does not change the geometry.

## Source

[src/geometries/WireframeGeometry.js](https://github.com/scholzdev/truce/blob/main/src/geometries/WireframeGeometry.js)