*Inheritance: EventDispatcher → Node → LightingNode →*

# EnvironmentNode

Represents a physical model for Image-based lighting (IBL). The environment is defined by an equirectangular or cube texture. `EnvironmentNode` is intended for PBR materials like [MeshStandardNodeMaterial](MeshStandardNodeMaterial.html).

## Constructor

### new EnvironmentNode( envNode : Node )

Constructs a new environment node.

**envNode**

A node representing the environment.

Default is `null`.

## Properties

### .envNode : Node

A node representing the environment.

Default is `null`.

## Methods

### .updateReference( frame : NodeFrame ) : Material | EnvironmentNode

The PMREM only depends on the material if the environment does.

**frame**

The current node frame.

**Overrides:** [LightingNode#updateReference](LightingNode.html#updateReference)

**Returns:** The object the update belongs to.

## Source

[src/nodes/lighting/EnvironmentNode.js](https://github.com/scholzdev/truce/blob/main/src/nodes/lighting/EnvironmentNode.js)