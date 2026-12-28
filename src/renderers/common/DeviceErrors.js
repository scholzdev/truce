import { error } from '../../utils.js';

// one mistake can lead to many errors, and the first ones tell the most

const MAX_MESSAGES = 5;

/**
 * Remembers the errors that the graphics card reports after the call that caused them, so that the next calls
 * can throw them.
 *
 * @private
 */
class DeviceErrors {

	/**
	 * Constructs a new collection of errors.
	 *
	 * @param {Renderer} renderer - The renderer.
	 */
	constructor( renderer ) {

		/**
		 * The renderer.
		 *
		 * @type {Renderer}
		 */
		this.renderer = renderer;

		/**
		 * The pipelines that can't be used. Their errors are thrown again until the material or the compute node
		 * has changed or is disposed.
		 *
		 * @type {Map<Pipeline,{message: string, place: string, sources: Array<Material|ComputeNode>, versions: Array<number>, isDisposed: boolean, onDispose: Function}>}
		 */
		this.pipelines = new Map();

		/**
		 * The messages of the other errors. They are thrown once, because the next call shows whether they still occur.
		 *
		 * @type {Array<string>}
		 */
		this.messages = [];

		/**
		 * Resolves when the messages of all faulty pipelines are complete.
		 *
		 * @type {Promise}
		 */
		this.promise = Promise.resolve();

		/**
		 * How many times the consequences of a pipeline that was faulty until now are still awaited.
		 *
		 * @private
		 * @type {number}
		 * @default 0
		 */
		this._openChecks = 0;

	}

	/**
	 * Whether there is no error at the moment.
	 *
	 * @type {boolean}
	 * @readonly
	 */
	get isEmpty() {

		return this.pipelines.size === 0 && this.messages.length === 0;

	}

	/**
	 * Remembers an error whose cause is unknown.
	 *
	 * @param {string} message - The message.
	 */
	add( message ) {

		// everything that contains a faulty pipeline leads to another error

		if ( this.pipelines.size > 0 || this._openChecks > 0 ) return;

		error( message.replace( /^TRUCE\./, '' ) );

		this.messages.push( message );

	}

	/**
	 * Remembers that a pipeline can't be used.
	 *
	 * @param {Pipeline} pipeline - The pipeline.
	 * @param {{place: string, sources: Array<Material|ComputeNode>, versions: Array<number>}} cause - What the pipeline was created for, see {@link RenderError}.
	 * @param {string} message - The message.
	 * @param {?Promise<string>} [promise=null] - Resolves with a better message.
	 */
	addPipeline( pipeline, { place, sources, versions }, message, promise = null ) {

		// the errors before it can be the reason, for example an invalid layout of the bindings

		message = [ message, ...this.messages.splice( 0 ) ].join( '\n' );

		const entry = { message, place, sources, versions, isDisposed: false, onDispose: () => entry.isDisposed = true };

		pipeline.hasError = true;
		this.renderer._pipelines.releaseUnused( pipeline );

		if ( this.renderer._pipelines.caches.get( pipeline.cacheKey ) === pipeline ) {

			for ( const source of sources ) source.addEventListener( 'dispose', entry.onDispose );

			this.pipelines.set( pipeline, entry );

		} else {

			// it was used, but it does not exist anymore

			this.messages.push( message + place );

		}

		const completed = Promise.resolve( promise ).then( ( betterMessage ) => {

			if ( betterMessage !== null ) entry.message = betterMessage;

			// also for an app that never calls the renderer again

			error( ( entry.message + place ).replace( /^TRUCE\./, '' ) );

		} );

		this.promise = Promise.all( [ this.promise, completed ] );

	}

	/**
	 * Forgets the error of a pipeline.
	 *
	 * @param {Pipeline} pipeline - The pipeline.
	 */
	deletePipeline( pipeline ) {

		const entry = this.pipelines.get( pipeline );

		if ( entry === undefined ) return;

		for ( const source of entry.sources ) source.removeEventListener( 'dispose', entry.onDispose );

		this.pipelines.delete( pipeline );

		// the graphics card can still report errors of calls that used the pipeline

		this._openChecks ++;

		this.renderer.backend.waitForValidation().then( () => this._openChecks -- );

	}

	/**
	 * Throws the errors whose cause still exists.
	 *
	 * @throws {Error} If there are such errors.
	 */
	throw() {

		for ( const [ pipeline, { sources, versions, isDisposed } ] of this.pipelines ) {

			if ( isDisposed === true || sources.some( ( source, i ) => source.version !== versions[ i ] ) ) {

				this.deletePipeline( pipeline );
				this.renderer._pipelines.forget( pipeline, sources );

			}

		}

		let messages = this.messages;

		if ( this.pipelines.size > 0 ) messages = Array.from( this.pipelines.values() ).map( ( { message, place } ) => message + place );

		this.messages = [];

		if ( messages.length === 0 ) return;

		const text = messages.slice( 0, MAX_MESSAGES );

		if ( messages.length > MAX_MESSAGES ) text.push( `And ${ messages.length - MAX_MESSAGES } more errors.` );

		throw new Error( text.join( '\n\n' ) );

	}

}

export default DeviceErrors;
