# NodeError

Custom error class for node-related errors, including stack trace information.

## Constructor

### new NodeError( message : string, stackTrace : StackTrace )

Constructs a new node error.

**message**

The message.

**stackTrace**

The stack trace of the code that created the node. Its location is added to the message, if it is known.

Default is `null`.

## Properties

### .name : string

The name of the error.

### .stackTrace : StackTrace

The stack trace associated with the error.

## Source

[src/nodes/core/NodeError.js](https://github.com/scholzdev/truce/blob/main/src/nodes/core/NodeError.js)