*Inheritance: EventDispatcher → Object3D →*

# Decal

An image painted onto the surface of its parent mesh. Since the parent's shader mixes it into the base color before lighting, it can not z-fight with the surface.

A decal is a unit box in the local space of its parent. The image fills the local `xy` plane of the box, `scale.z` defines how deep it projects and only faces whose normal points towards the local `+z` axis of the decal are painted. Later children paint over earlier ones. Can only be used with [WebGPURenderer](WebGPURenderer.html).

To cover a face up to its edge, make the decal slightly larger than the face. Otherwise antialiasing can show the face's own color along the edge.

## Code Example

```js
const poster = new TRUCE.Decal( { map, color: 0xffffff, opacity: 1 } );
poster.position.set( 0, 1, 0.5 );
poster.scale.set( 2, 1, 0.2 );
wall.add( poster );
```

## Constructor

### new Decal( parameters : Object )

Constructs a new decal.

**parameters**

The decal parameters.

**map**

The image of the decal.

Default is `null`.

**color**

The color, multiplied with the map.

Default is `0xffffff`.

**opacity**

The opacity, multiplied with the alpha of the map.

Default is `1`.

## Properties

### .color : Color

The color of the decal, multiplied with the map.

Default is `(1,1,1)`.

### .isDecal : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

### .map : Texture

The image of the decal.

Default is `null`.

### .opacity : number

The opacity of the decal, multiplied with the alpha of the map.

Default is `1`.

## Source

[src/objects/Decal.js](https://github.com/scholzdev/truce/blob/main/src/objects/Decal.js)