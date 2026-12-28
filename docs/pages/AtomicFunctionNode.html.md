*Inheritance: EventDispatcher → Node →*

# AtomicFunctionNode

`AtomicFunctionNode` represents any function that can operate on atomic variable types within a shader. In an atomic function, any modification to an atomic variable will occur as an indivisible step with a defined order relative to other modifications. Accordingly, even if multiple atomic functions are modifying an atomic variable at once atomic operations will not interfere with each other.

This node can only be used with a WebGPU backend.

## Constructor

### new AtomicFunctionNode( method : string, pointerNode : Node, valueNode : Node.<(uint|int)>, compareNode : Node.<(uint|int)> )

Constructs a new atomic function node.

**method**

The signature of the atomic function to construct.

**pointerNode**

An atomic variable or element of an atomic buffer.

**valueNode**

The value that mutates the atomic variable.

**compareNode**

The value the atomic variable is compared with.

Default is `null`.

## Properties

### .compareNode : Node

The value the atomic variable is compared with.

Default is `null`.

### .method : string

The signature of the atomic function to construct.

### .parents : boolean

Creates a list of the parents for this node for detecting if the node needs to return a value.

Default is `true`.

**Overrides:** [Node#parents](Node.html#parents)

### .pointerNode : Node

An atomic variable or element of an atomic buffer.

### .valueNode : Node

A value that modifies the atomic variable.

## Methods

### .generateNodeType( builder : NodeBuilder ) : string

Overwritten since the node type is inferred from the input type.

**builder**

The current node builder.

**Overrides:** [Node#generateNodeType](Node.html#generateNodeType)

**Returns:** The node type.

### .get( name : string ) : MemberNode

Overwritten since WGSL names the `oldValue` member of a compare-exchange `old_value`.

**name**

The name of the member.

**Returns:** The member node.

### .getInputType( builder : NodeBuilder ) : string

Overwrites the default implementation to return the type of the pointer node.

**builder**

The current node builder.

**Returns:** The input type.

### .getMemberType( builder : NodeBuilder, name : string ) : string

Overwritten since a compare-exchange returns a struct.

**builder**

The current node builder.

**name**

The name of the member.

**Overrides:** [Node#getMemberType](Node.html#getMemberType)

**Returns:** The type of the member.

## Source

[src/nodes/gpgpu/AtomicFunctionNode.js](https://github.com/scholzdev/truce/blob/main/src/nodes/gpgpu/AtomicFunctionNode.js)