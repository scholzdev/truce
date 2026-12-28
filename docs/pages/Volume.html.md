# Volume

This class had been written to handle the output of the [NRRDLoader](NRRDLoader.html). It contains a volume of data and information about it. For now it only handles 3 dimensional data.

## Import

Volume is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import { Volume } from 'truce/addons/misc/Volume.js';
```

## Constructor

### new Volume( xLength : number, yLength : number, zLength : number, type : string, arrayBuffer : ArrayBuffer )

Constructs a new volume.

**xLength**

Width of the volume.

**yLength**

Length of the volume.

**zLength**

Depth of the volume.

**type**

The type of data (uint8, uint16, ...).

**arrayBuffer**

The buffer with volume data.

## Properties

### .RASDimensions : Array.<number>

This array holds the dimensions of the volume in the RAS space

### .axisOrder : Array.<string>

The order of the Axis dictated by the NRRD header

### .data : TypedArray

The data of the volume.

### .inverseMatrix : Martrix3

The RAS to IJK matrix.

### .lowerThreshold : number

The voxels with values under this threshold won't appear in the slices. If changed, geometryNeedsUpdate is automatically set to true on all the slices associated to this volume.

### .matrix : Martrix3

The IJK to RAS matrix.

### .offset : Array.<number>

Offset of the volume in the RAS coordinate system

### .segmentation : boolean

Whether to use segmentation mode or not. It can load 16-bits nrrds correctly.

Default is `false`.

### .sliceList : Array.<VolumeSlice>

The list of all the slices associated to this volume

### .spacing : Array.<number>

Spacing to apply to the volume from IJK to RAS coordinate system

### .upperThreshold : number

The voxels with values over this threshold won't appear in the slices. If changed, geometryNeedsUpdate is automatically set to true on all the slices associated to this volume

### .xLength : number

Width of the volume in the IJK coordinate system.

Default is `1`.

### .yLength : number

Height of the volume in the IJK coordinate system.

Default is `1`.

### .zLength : number

Depth of the volume in the IJK coordinate system.

Default is `1`.

## Methods

### .access( i : number, j : number, k : number ) : number

Compute the index in the data array corresponding to the given coordinates in IJK system.

**i**

First coordinate.

**j**

Second coordinate.

**k**

Third coordinate.

**Returns:** The index.

### .computeMinMax() : Array.<number>

Compute the minimum and the maximum of the data in the volume.

**Returns:** The min/max data as `[min,max]`.

### .dispose()

Frees internal resources.

### .extractPerpendicularPlane( axis : 'x' | 'y' | 'z', RASIndex : number ) : Object

Compute the orientation of the slice and returns all the information relative to the geometry such as sliceAccess, the plane matrix (orientation and position in RAS coordinate) and the dimensions of the plane in both coordinate system.

**axis**

The normal axis to the slice.

**RASIndex**

The index of the slice.

**Returns:** An object containing all the useful information on the geometry of the slice.

### .extractSlice( axis : 'x' | 'y' | 'z', index : number ) : VolumeSlice

Returns a slice corresponding to the given axis and index. The coordinate are given in the Right Anterior Superior coordinate format.

**axis**

The normal axis to the slice.

**index**

The index of the slice.

**Returns:** The extracted slice.

### .getData( i : number, j : number, k : number ) : number

Shortcut for data\[access(i,j,k)\].

**i**

First coordinate.

**j**

Second coordinate.

**k**

Third coordinate.

**Returns:** The value in the data array.

### .getLightShadow( light : Light ) : Object

Returns which shadow of the volume belongs to a light.

**light**

The light.

**Returns:** Whether it is the main light, its channel of the occlusion and how much of its shadow is only estimated.

### .hide()

Hides the volume in all scenes of the pass.

### .map( functionToMap : function, context : Object ) : Volume

Apply a function to all the voxels, be careful, the value will be replaced.

**functionToMap**

A function to apply to every voxel, will be called with the following parameters: value of the voxel, index of the voxel, the data (TypedArray).

**context**

You can specify a context in which call the function, default if this Volume.

**Returns:** A reference to this instance.

### .repaintAllSlices() : Volume

Call repaint on all the slices extracted from this volume.

See:

*   [VolumeSlice#repaint](VolumeSlice.html#repaint)

**Returns:** A reference to this volume.

### .reverseAccess( index : number ) : Array.<number>

Retrieve the IJK coordinates of the voxel corresponding of the given index in the data.

**index**

Index of the voxel.

**Returns:** The IJK coordinates as `[x,y,z]`.

### .update( camera : Camera, lights : Array.<Light> )

Updates the bounds and the lights.

**camera**

The camera.

**lights**

The lights of the scene.

### .updateLightPoints( isRendered : boolean )

Updates the points that are rendered into the planes seen from the main light.

**isRendered**

Whether the planes are rendered.

### .updateLightShadow( light : Light, lightShadow : Object )

Updates which shadow of the volume belongs to a light.

**light**

The light.

**lightShadow**

The shadow.

### .updateLights( lights : Array.<Light> )

Selects the lights that are shadowed by the volume. The brightest spot or directional light is shadowed by the whole volume, the next ones by the part of the volume around the slices. Weak lights are not shadowed.

**lights**

The lights of the scene.

### .updateSize( renderTarget : RenderTarget, camera : Camera, resolutionScale : number ) : Vector2

Updates the size of the slices.

**renderTarget**

The render target of the pass.

**camera**

The camera.

**resolutionScale**

The scale of the resolution.

**Returns:** The size of all slices in the atlas.

## Source

[examples/jsm/misc/Volume.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/misc/Volume.js)