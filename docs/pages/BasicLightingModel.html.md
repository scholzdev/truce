*Inheritance: LightingModel →*

# BasicLightingModel

Represents the lighting model for unlit materials. The only light contribution is baked indirect lighting modulated with ambient occlusion and the material's diffuse color. Environment mapping is supported. Used in [MeshBasicNodeMaterial](MeshBasicNodeMaterial.html).

## Constructor

### new BasicLightingModel()

Constructs a new basic lighting model.

## Methods

### .finish( builder : NodeBuilder )

Implements the environment mapping.

**builder**

The current node builder.

**Overrides:** [LightingModel#finish](LightingModel.html#finish)

### .indirect( builder : NodeBuilder )

Implements the baked indirect lighting with its modulation.

**builder**

The current node builder.

**Overrides:** [LightingModel#indirect](LightingModel.html#indirect)

### .isRequired( lightsNode : LightsNode ) : boolean

Lights have no effect on basic materials, so the model is only evaluated for material lightings like environment maps, light maps or AO.

**lightsNode**

The lights node.

**Overrides:** [LightingModel#isRequired](LightingModel.html#isRequired)

**Returns:** Whether the lighting model is required or not.

## Source

[src/nodes/functions/BasicLightingModel.js](https://github.com/scholzdev/truce/blob/main/src/nodes/functions/BasicLightingModel.js)