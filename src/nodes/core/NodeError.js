/**
 * Custom error class for node-related errors, including stack trace information.
 */
class NodeError extends Error {

	/**
	 * Constructs a new node error.
	 *
	 * @param {string} message - The message.
	 * @param {?StackTrace} [stackTrace=null] - The stack trace of the code that created the node. Its location is added to the message.
	 */
	constructor( message, stackTrace = null ) {

		super( stackTrace !== null ? `${ message } (${ stackTrace.getLocation() })` : message );

		/**
		 * The name of the error.
		 *
		 * @type {string}
		 */
		this.name = 'NodeError';

		/**
		 * The stack trace associated with the error.
		 *
		 * @type {?StackTrace}
		 */
		this.stackTrace = stackTrace;

	}

}

export default NodeError;
