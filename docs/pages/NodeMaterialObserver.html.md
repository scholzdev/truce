# NodeMaterialObserver

This class is used by [WebGPURenderer](WebGPURenderer.html) as management component. It's primary purpose is to determine whether render objects require a refresh right before they are going to be rendered or not.

## Constructor

### new NodeMaterialObserver( builder : NodeBuilder )

Constructs a new node material observer.

**builder**

The node builder.

## Properties

### .epoch : number

The epoch of the scene version. It is the render ID until custom code runs in a render call with an object table, see [ObjectTable#epoch](ObjectTable.html#epoch).

Default is `0`.

### .hasAnimation : boolean

Whether the node builder's 3D object is animated or not.

### .hasNode : boolean

Whether the builder's context uses node objects or not.

### .refreshUniforms : Array.<string>

A list of all possible material uniforms

### .renderId : number

Holds the current render ID from the node frame.

Default is `0`.

### .sceneVersion : number

The scene version of the current epoch.

Default is `0`.

### .scenes : WeakMap.<RenderContext, {key: string, version: number, outputTarget: Object}>

The state of the scenes per render context, see [NodeMaterialObserver#updateSceneVersion](NodeMaterialObserver.html#updateSceneVersion).

## Methods

### .containsNode( builder : NodeBuilder ) : boolean

Returns `true` if the node builder's context (e.g. material) uses node properties.

**builder**

The current node builder.

**Returns:** Whether the node builder's context uses node properties or not.

### .createMaterialData( material : Material ) : Object

Creates a material data structure holding the material property values for monitoring. The monitored property names and their values are kept in two parallel arrays so the per-render check can walk them by index.

**material**

The material.

**Returns:** An object for monitoring material properties.

### .equals( renderObject : RenderObject, lightsData : Array.<Object>, epoch : number ) : boolean

Returns `true` if the given render object has not changed its state.

**renderObject**

The render object.

**lightsData**

The lights data of the current material lights.

**epoch**

The current epoch.

**Returns:** Whether the given render object is equal to its cached state or not.

### .equalsMaterialData( material : Material, materialData : Object ) : boolean

Compares the monitored material properties with the current values of the given material and updates the monitored values. Most properties hold primitives or `null` and don't change between renders, so a strict equality check comes first.

**material**

The material.

**materialData**

The monitored material data.

**Returns:** Whether the given material is equal to its monitored data or not.

### .equalsTextureTransform( transformData : Object, texture : Texture ) : boolean

Returns `true` if the uv transformation of the given texture has not changed.

**transformData**

The monitored uv transformation.

**texture**

The texture.

**Returns:** Whether the uv transformation has not changed or not.

### .firstInitialization( renderObject : RenderObject, epoch : number ) : boolean

Returns `true` if the given render object is verified for the first time of this observer.

**renderObject**

The render object.

**epoch**

The current epoch.

**Returns:** Whether the given render object is verified for the first time of this observer.

### .getAttributesData( attributes : Object ) : Object

Returns an attribute data structure holding the attributes versions for monitoring.

**attributes**

The geometry attributes.

**Returns:** An object for monitoring the versions of attributes.

### .getGeometryData( geometry : BufferGeometry ) : Object

Returns a geometry data structure holding the geometry property values for monitoring.

**geometry**

The geometry.

**Returns:** An object for monitoring geometry properties.

### .getLights( lightsNode : LightsNode, epoch : number ) : Array.<Object>

Returns the lights for the given lights node and epoch.

**lightsNode**

The lights node.

**epoch**

The current epoch.

**Returns:** The lights for the given lights node and epoch.

### .getLightsData( materialLights : Array.<Light>, lights : Array.<Object> ) : Array.<Object>

Returns the lights data for the given material lights.

**materialLights**

The material lights.

**lights**

The target array that receives the lights data.

**Returns:** The lights data for the given material lights.

### .getMaterialData( material : Material ) : Object

Returns the material data structure that all objects with the given material share.

**material**

The material.

**Returns:** An object for monitoring material properties.

### .getOutputTarget( renderer : Renderer ) : RenderTarget | CanvasTarget

Returns the current output target of the given renderer. That is the active render target or, if none is set, the output render target or the canvas target.

**renderer**

The renderer.

**Returns:** The output target.

### .getOutputTargetData( outputTarget : RenderTarget | CanvasTarget, renderContext : RenderContext ) : Object

Returns an output target data structure holding the size of the given output target for monitoring. Its version is incremented whenever a size change is observed.

**outputTarget**

The output target.

**renderContext**

The render context.

**Returns:** An object for monitoring the output target size.

### .getPropertyData( value : any ) : any

Returns the monitored copy of a material property value: `null` for unset properties, a texture data structure for textures, a clone for objects like colors or vectors and the value itself otherwise.

**value**

The material property value.

**Returns:** The monitored value.

### .getRenderObjectData( renderObject : RenderObject ) : Object

Returns monitoring data for the given render object.

**renderObject**

The render object.

**Returns:** The monitoring data.

### .getTextureData( texture : Texture ) : Object

Returns a texture data structure holding the texture state for monitoring.

**texture**

The texture.

**Returns:** An object for monitoring the texture.

### .getTexturePropertyData( texture : Texture, version : number ) : Object

Returns a data structure holding the state of a texture assigned to a material property for monitoring.

**texture**

The texture.

**version**

The texture version to record.

**Returns:** An object for monitoring the texture property.

### .getTextureTransformData( texture : Texture ) : Object

Returns a data structure holding the uv transformation of the given texture for monitoring.

**texture**

The texture.

**Returns:** An object for monitoring the uv transformation.

### .hasDisposedAttributes( renderObject : RenderObject, renderObjectData : Object ) : boolean

Returns `true` if a vertex buffer or the index of the given render object has been disposed since the last check.

**renderObject**

The render object.

**renderObjectData**

The cached render object data.

**Returns:** Whether attributes of the render object have been disposed or not.

### .hasDynamicInstancing( object : Object3D ) : boolean

Returns `true` if the given 3D object uses instance buffers with dynamic draw usage. Such buffers must be uploaded once per render so the render object requires a full refresh.

**object**

The 3D object.

**Returns:** Whether the given 3D object uses instance buffers with dynamic draw usage or not.

### .hasUnknownNode( renderObject : RenderObject ) : boolean

Whether the nodes of a render object can have values the observer doesn't know. The nodes of a render object that is shared with the object table were already analyzed.

**renderObject**

The render object.

**Returns:** Whether there can be unknown values or not.

### .isUnchanged( renderObject : RenderObject, renderId : number, epoch : number ) : boolean

Whether nothing changed since the last refresh of a render object that is shared with the object table. This is a short version of [NodeMaterialObserver#needsRefresh](NodeMaterialObserver.html#needsRefresh) that only compares versions. The first render object of a render call always has to take the long way.

**renderObject**

The render object.

**renderId**

The current render ID.

**epoch**

The current epoch.

**Returns:** Whether the render object is unchanged or not.

### .needsRefresh( renderObject : RenderObject, nodeFrame : NodeFrame, epoch : number ) : number

Checks if the given render object requires a refresh.

**renderObject**

The render object.

**nodeFrame**

The current node frame.

**epoch**

The current epoch.

Default is `nodeFrame.renderId`.

**Returns:** The refresh type, see [RenderObjectRefreshType](global.html#RenderObjectRefreshType).

### .needsVelocity( renderer : Renderer ) : boolean

Returns `true` if the current rendering produces motion vectors.

**renderer**

The renderer.

**Returns:** Whether the current rendering produces motion vectors or not.

### .updateGeometryVersion( geometry : BufferGeometry, geometryData : Object, epoch : number )

Increases the version of the geometry data if an attribute, the index or the draw range of the geometry changed. They are checked just once per epoch for all render objects.

**geometry**

The geometry.

**geometryData**

The cached geometry data.

**epoch**

The current epoch.

### .updateMaterialVersion( material : Material, materialData : Object, epoch : number )

Increases the version of the material data if a property of the material changed. The properties are checked just once per epoch for all render objects.

**material**

The material.

**materialData**

The cached material data.

**epoch**

The current epoch.

### .updateSceneVersion( renderObject : RenderObject, epoch : number )

Updates the version for everything the render objects of a render call have in common. It only stays the same if the scene, the lights and the output of a render context did not change.

**renderObject**

One of the render objects.

**epoch**

The current epoch.

## Source

[src/materials/nodes/manager/NodeMaterialObserver.js](https://github.com/scholzdev/truce/blob/main/src/materials/nodes/manager/NodeMaterialObserver.js)