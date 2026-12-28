/**
 * How the bindings of shared render objects are used. WebGPU uploads all values before it draws the first object of a
 * pass. So if custom code changes a value between two draw calls, the second one needs a copy of the bindings.
 *
 * @private
 */
class BindingsUse {

	/**
	 * Constructs a new state.
	 */
	constructor() {

		/**
		 * The render call in which the bindings were used the last time.
		 *
		 * @type {number}
		 * @default -1
		 */
		this.renderId = - 1;

		/**
		 * The epoch in which the current copy is used, see {@link ObjectTable#epoch}.
		 *
		 * @type {number}
		 * @default -1
		 */
		this.epoch = - 1;

		/**
		 * The index of the current copy, `0` for the bindings themselves.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.copy = 0;

		/**
		 * Whether an object was drawn with the current copy in this render call.
		 *
		 * @type {boolean}
		 * @default false
		 */
		this.isDrawn = false;

		/**
		 * Incremented whenever a value of the bindings changes.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.version = 0;

		/**
		 * The bindings for each shader. Geometries with other attributes lead to another shader for the same material.
		 *
		 * @type {WeakMap<NodeBuilderState,Array<BindGroup>>}
		 */
		this.bindings = new WeakMap();

	}

	/**
	 * Selects the copy for a draw call that updates the bindings. It is another one if an object was already drawn with
	 * them in a previous epoch.
	 *
	 * @param {number} renderId - The ID of the render call.
	 * @param {number} epoch - The current epoch.
	 */
	begin( renderId, epoch ) {

		if ( this.renderId !== renderId ) {

			this.renderId = renderId;
			this.copy = 0;
			this.isDrawn = false;

		} else if ( this.epoch !== epoch && this.isDrawn === true ) {

			this.copy ++;
			this.isDrawn = false;

		}

		this.epoch = epoch;

	}

}

export default BindingsUse;
