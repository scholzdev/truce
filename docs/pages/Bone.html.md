*Inheritance: EventDispatcher → Object3D →*

# Bone

A bone which is part of a [Skeleton](Skeleton.html). The skeleton in turn is used by the [SkinnedMesh](SkinnedMesh.html).

## Code Example

```js
const root = new TRUCE.Bone();
const child = new TRUCE.Bone();
root.add( child );
child.position.y = 5;
```

## Constructor

### new Bone()

Constructs a new bone.

## Properties

### .isBone : boolean (readonly)

This flag can be used for type testing.

Default is `true`.

## Source

[src/objects/Bone.js](https://github.com/scholzdev/truce/blob/main/src/objects/Bone.js)