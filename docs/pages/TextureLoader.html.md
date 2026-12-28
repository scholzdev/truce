*Inheritance: Loader →*

# TextureLoader

Class for loading textures. Images are internally loaded via [ImageLoader](ImageLoader.html).

The loaded texture keeps the default [Texture#colorSpace](Texture.html#colorSpace) `NoColorSpace`. For color textures like `map` or `emissiveMap`, set it to `SRGBColorSpace`.

Please note that `TextureLoader` has dropped support for progress events in `r84`. For a `TextureLoader` that supports progress events, see upstream #10439.

## Code Example

```js
const loader = new TRUCE.TextureLoader();
const texture = await loader.loadAsync( 'textures/land_ocean_ice_cloud_2048.jpg' );
texture.colorSpace = TRUCE.SRGBColorSpace;
const material = new TRUCE.MeshBasicMaterial( { map:texture } );
```

## Constructor

### new TextureLoader( manager : LoadingManager )

Constructs a new texture loader.

**manager**

The loading manager.

## Methods

### .load( url : string, onLoad : function, onProgress : onProgressCallback, onError : function ) : Texture

Starts loading from the given URL and pass the fully loaded texture to the `onLoad()` callback. The method also returns a new texture object which can directly be used for material creation. If you do it this way, the texture may pop up in your scene once the respective loading process is finished.

**url**

The path/URL of the file to be loaded. This can also be a data URI.

**onLoad**

Executed when the loading process has been finished.

**onProgress**

Unsupported in this loader.

**onError**

Executed when errors occur. Receives the image's `error` event, not an `Error` instance.

**Overrides:** [Loader#load](Loader.html#load)

**Returns:** The texture.

## Source

[src/loaders/TextureLoader.js](https://github.com/scholzdev/truce/blob/main/src/loaders/TextureLoader.js)