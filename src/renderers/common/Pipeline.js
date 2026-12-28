let _id = 0;

/**
 * Abstract class for representing pipelines.
 *
 * @private
 * @abstract
 */
class Pipeline {

	/**
	 * Constructs a new pipeline.
	 *
	 * @param {string} cacheKey - The pipeline's cache key.
	 */
	constructor( cacheKey ) {

		this.id = ++ _id;

		/**
		 * The pipeline's cache key.
		 *
		 * @type {string}
		 */
		this.cacheKey = cacheKey;

		/**
		 * How often the pipeline is currently in use.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.usedTimes = 0;

		/**
		 * Whether the graphics card has reported an error for the pipeline. Then it has to be built again for each user,
		 * so that each of them gets the error.
		 *
		 * @type {boolean}
		 * @default false
		 */
		this.hasError = false;

	}

}

export default Pipeline;
