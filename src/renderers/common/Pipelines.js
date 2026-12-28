import DataMap from './DataMap.js';
import RenderObjectPipeline from './RenderObjectPipeline.js';
import ComputePipeline from './ComputePipeline.js';
import ProgrammableStage from './ProgrammableStage.js';

const _pipelineOrder = /*@__PURE__*/ new WeakMap();

/**
 * Returns a number that is the same for materials whose objects were drawn with the same pipeline. The render lists
 * use it to change the pipeline less often. A material can have several pipelines, then it is one of them.
 *
 * @private
 * @param {Material} material - The material.
 * @return {number} The number. `0` if the material was not drawn yet.
 */
export function getPipelineOrder( material ) {

	return _pipelineOrder.get( material ) || 0;

}

// The render pipelines that are kept although nobody uses them.

const MAX_UNUSED_PIPELINES = 64;

/**
 * This renderer module manages the pipelines of the renderer.
 *
 * @private
 * @augments DataMap
 */
class Pipelines extends DataMap {

	/**
	 * Constructs a new pipeline management component.
	 *
	 * @param {Backend} backend - The renderer's backend.
	 * @param {NodeManager} nodes - Renderer component for managing nodes related logic.
	 * @param {Info} info - Renderer component for managing metrics and monitoring data.
	 */
	constructor( backend, nodes, info ) {

		super();

		/**
		 * The renderer's backend.
		 *
		 * @type {Backend}
		 */
		this.backend = backend;

		/**
		 * Renderer component for managing nodes related logic.
		 *
		 * @type {NodeManager}
		 */
		this.nodes = nodes;

		/**
		 * Renderer component for managing metrics and monitoring data.
		 *
		 * @type {Info}
		 */
		this.info = info;

		/**
		 * A references to the bindings management component.
		 * This reference will be set inside the `Bindings`
		 * constructor.
		 *
		 * @type {?Bindings}
		 * @default null
		 */
		this.bindings = null;

		/**
		 * Internal cache for maintaining pipelines.
		 * The key of the map is a cache key, the value the pipeline.
		 *
		 * @type {Map<string,Pipeline>}
		 */
		this.caches = new Map();

		/**
		 * This dictionary maintains for each shader stage type (vertex,
		 * fragment and compute) the programmable stage objects which
		 * represent the actual shader code.
		 *
		 * @type {Object<string,Map<string, ProgrammableStage>>}
		 */
		this.programs = {
			vertex: new Map(),
			fragment: new Map(),
			compute: new Map()
		};

		/**
		 * The render pipelines that nobody uses at the moment, the last one at the end. A lamp or an effect that
		 * comes back needs them again, and building them would interrupt the app each time.
		 *
		 * @private
		 * @type {Set<RenderObjectPipeline>}
		 */
		this._unusedPipelines = new Set();

	}

	/**
	 * Returns a compute pipeline for the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 * @param {Array<BindGroup>} bindings - The bindings.
	 * @param {?Array<Promise>} [promises=null] - An array of compilation promises which is only relevant in context of `Renderer.compileComputeAsync()`.
	 * @return {ComputePipeline} The compute pipeline.
	 * @throws {Error} If the pipeline can't be created. The next call tries it again.
	 */
	getForCompute( computeNode, bindings, promises = null ) {

		const { backend } = this;

		const data = this.get( computeNode );

		if ( this._needsComputeUpdate( computeNode ) ) {

			const previousPipeline = data.pipeline;

			// get shader

			const nodeBuilderState = this.nodes.getForCompute( computeNode );

			// programmable stage

			let stageCompute = this.programs.compute.get( nodeBuilderState.computeShader );

			if ( stageCompute === undefined ) {

				stageCompute = new ProgrammableStage( nodeBuilderState.computeShader, 'compute', computeNode.name );
				this.programs.compute.set( nodeBuilderState.computeShader, stageCompute );

				backend.createProgram( stageCompute );
				this.info.createProgram( stageCompute );

			}

			// determine compute pipeline

			const cacheKey = this._getComputeCacheKey( computeNode, stageCompute );

			let pipeline = this.caches.get( cacheKey );

			if ( pipeline === undefined ) {

				pipeline = this._getComputePipeline( computeNode, stageCompute, cacheKey, bindings, promises );

			}

			// keep track of all used times

			pipeline.usedTimes ++;
			stageCompute.usedTimes ++;

			if ( previousPipeline ) this._leave( previousPipeline );

			//

			data.version = computeNode.version;
			data.pipeline = pipeline;

		}

		return data.pipeline;

	}

	/**
	 * Returns a render pipeline for the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @param {?Array<Promise>} [promises=null] - An array of compilation promises which is only relevant in context of `Renderer.compileAsync()`.
	 * @return {RenderObjectPipeline} The render pipeline.
	 * @throws {Error} If the pipeline can't be created. The next call tries it again.
	 */
	getForRender( renderObject, promises = null ) {

		const { backend } = this;

		const data = this.get( renderObject );

		if ( this._needsRenderUpdate( renderObject ) ) {

			const previousPipeline = data.pipeline;

			data.pipeline = undefined; // needs another update if there is an error

			// get shader

			const nodeBuilderState = renderObject.getNodeBuilderState();

			const name = renderObject.material ? renderObject.material.name : '';

			// programmable stages

			let stageVertex = this.programs.vertex.get( nodeBuilderState.vertexShader );

			if ( stageVertex === undefined ) {

				stageVertex = new ProgrammableStage( nodeBuilderState.vertexShader, 'vertex', name );
				this.programs.vertex.set( nodeBuilderState.vertexShader, stageVertex );

				backend.createProgram( stageVertex );
				this.info.createProgram( stageVertex );

			}

			let stageFragment = this.programs.fragment.get( nodeBuilderState.fragmentShader );

			if ( stageFragment === undefined ) {

				stageFragment = new ProgrammableStage( nodeBuilderState.fragmentShader, 'fragment', name );
				this.programs.fragment.set( nodeBuilderState.fragmentShader, stageFragment );

				backend.createProgram( stageFragment );
				this.info.createProgram( stageFragment );

			}

			// determine render pipeline

			const cacheKey = this._getRenderCacheKey( renderObject, stageVertex, stageFragment );

			let pipeline = this.caches.get( cacheKey );

			if ( pipeline === undefined ) {

				try {

					pipeline = this._getRenderPipeline( renderObject, stageVertex, stageFragment, cacheKey, promises );

				} catch ( error ) {

					if ( previousPipeline ) this._leave( previousPipeline );

					throw error;

				}

			} else {

				renderObject.pipeline = pipeline;

			}

			// keep track of all used times

			if ( this._unusedPipelines.delete( pipeline ) === true ) {

				for ( const program of this._getPrograms( pipeline ) ) program.usedTimes --; // counted again below

			}

			pipeline.usedTimes ++;
			stageVertex.usedTimes ++;
			stageFragment.usedTimes ++;

			if ( previousPipeline ) this._leave( previousPipeline );

			//

			data.pipeline = pipeline;

			// the render lists know nothing of the override material of a shadow pass

			if ( renderObject._sourceMaterial === null ) _pipelineOrder.set( renderObject.material, pipeline.id );

		}

		return data.pipeline;

	}

	/**
	 * Checks if the render pipeline for the given render object is ready for drawing.
	 * Returns false if the GPU pipeline is still being compiled asynchronously.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @return {boolean} True if the pipeline is ready for drawing.
	 */
	isReady( renderObject ) {

		const { pipeline } = renderObject;

		if ( pipeline === null ) return false;

		const pipelineData = this.backend.get( pipeline );

		return pipelineData.pipeline !== undefined && pipelineData.pipeline !== null;

	}

	/**
	 * Deletes the pipeline for the given render object.
	 *
	 * @param {RenderObject} object - The render object.
	 * @return {?Object} The deleted dictionary.
	 */
	delete( object ) {

		const pipeline = this.get( object ).pipeline;

		if ( pipeline ) this._leave( pipeline );

		return super.delete( object );

	}

	/**
	 * Forgets a pipeline that can't be used, so everything that needs it asks for a new one.
	 *
	 * @param {Pipeline} pipeline - The pipeline.
	 * @param {Array<Material|ComputeNode>} sources - What the pipeline was created for.
	 */
	forget( pipeline, sources ) {

		const { _renderObjects, _keptObjects } = this.backend.renderer._objects;

		for ( const object of [ ..._renderObjects, ..._keptObjects.values(), ...sources ] ) {

			if ( this.has( object ) === false ) continue;

			const data = this.get( object );

			if ( data.pipeline !== pipeline ) continue;

			data.pipeline = undefined;

			this._leave( pipeline );

			if ( object.bundle ) object.bundle.needsUpdate = true; // the bundle contains the pipeline

		}

	}

	/**
	 * Frees internal resources.
	 */
	dispose() {

		super.dispose();

		this._unusedPipelines.clear();
		this.caches = new Map();
		this.programs = {
			vertex: new Map(),
			fragment: new Map(),
			compute: new Map()
		};

	}

	/**
	 * Updates the pipeline for the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 */
	updateForRender( renderObject ) {

		this.getForRender( renderObject );

	}

	/**
	 * Returns a compute pipeline for the given parameters.
	 *
	 * @private
	 * @param {Node} computeNode - The compute node.
	 * @param {ProgrammableStage} stageCompute - The programmable stage representing the compute shader.
	 * @param {string} cacheKey - The cache key.
	 * @param {Array<BindGroup>} bindings - The bindings.
	 * @param {?Array<Promise>} promises - An array of compilation promises which is only relevant in context of `Renderer.compileComputeAsync()`.
	 * @return {ComputePipeline} The compute pipeline.
	 */
	_getComputePipeline( computeNode, stageCompute, cacheKey, bindings, promises ) {

		// check for existing pipeline

		cacheKey = cacheKey || this._getComputeCacheKey( computeNode, stageCompute );

		let pipeline = this.caches.get( cacheKey );

		if ( pipeline === undefined ) {

			const { transforms, nodeAttributes } = this.nodes.getForCompute( computeNode );

			pipeline = new ComputePipeline( cacheKey, stageCompute, transforms, nodeAttributes );

			this.caches.set( cacheKey, pipeline );

			try {

				this.backend.createComputePipeline( pipeline, bindings, promises, computeNode );

			} catch ( error ) {

				this._releaseUnused( pipeline );

				throw error;

			}

		}

		return pipeline;

	}

	/**
	 * Returns a render pipeline for the given parameters.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 * @param {ProgrammableStage} stageVertex - The programmable stage representing the vertex shader.
	 * @param {ProgrammableStage} stageFragment - The programmable stage representing the fragment shader.
	 * @param {string} cacheKey - The cache key.
	 * @param {?Array<Promise>} promises - An array of compilation promises which is only relevant in context of `Renderer.compileAsync()`.
	 * @return {RenderObjectPipeline} The render pipeline.
	 */
	_getRenderPipeline( renderObject, stageVertex, stageFragment, cacheKey, promises ) {

		// check for existing pipeline

		cacheKey = cacheKey || this._getRenderCacheKey( renderObject, stageVertex, stageFragment );

		let pipeline = this.caches.get( cacheKey );

		if ( pipeline === undefined ) {

			pipeline = new RenderObjectPipeline( cacheKey, stageVertex, stageFragment );

			this.caches.set( cacheKey, pipeline );

			renderObject.pipeline = pipeline;

			// The `promises` array is `null` by default and only set to an empty array when
			// `Renderer.compileAsync()` is used. The next call actually fills the array with
			// pending promises that resolve when the render pipelines are ready for rendering.

			try {

				this.backend.createRenderPipeline( renderObject, promises );

			} catch ( error ) {

				renderObject.pipeline = null;

				this._releaseUnused( pipeline );

				throw error;

			}

		}

		return pipeline;

	}

	/**
	 * Computes a cache key representing a compute pipeline.
	 *
	 * @private
	 * @param {Node} computeNode - The compute node.
	 * @param {ProgrammableStage} stageCompute - The programmable stage representing the compute shader.
	 * @return {string} The cache key.
	 */
	_getComputeCacheKey( computeNode, stageCompute ) {

		return computeNode.id + ',' + stageCompute.id;

	}

	/**
	 * Computes a cache key representing a render pipeline.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 * @param {ProgrammableStage} stageVertex - The programmable stage representing the vertex shader.
	 * @param {ProgrammableStage} stageFragment - The programmable stage representing the fragment shader.
	 * @return {string} The cache key.
	 */
	_getRenderCacheKey( renderObject, stageVertex, stageFragment ) {

		return stageVertex.id + ',' + stageFragment.id + ',' + this.backend.getRenderCacheKey( renderObject );

	}

	/**
	 * Releases the given pipeline if it is only kept, see `_unusedPipelines`.
	 *
	 * @param {Pipeline} pipeline - The pipeline.
	 */
	releaseUnused( pipeline ) {

		if ( this._unusedPipelines.delete( pipeline ) === false ) return;

		for ( const program of this._getPrograms( pipeline ) ) program.usedTimes --;

		this._releaseUnused( pipeline );

	}

	/**
	 * Must be called when a render object or a compute node does not use its pipeline anymore. The last unused render
	 * pipelines are kept with their programs.
	 *
	 * @private
	 * @param {Pipeline} pipeline - The pipeline.
	 */
	_leave( pipeline ) {

		pipeline.usedTimes --;

		if ( pipeline.usedTimes === 0 && pipeline.isComputePipeline !== true && pipeline.hasError === false ) {

			this._unusedPipelines.add( pipeline );

			if ( this._unusedPipelines.size <= MAX_UNUSED_PIPELINES ) return;

			this.releaseUnused( this._unusedPipelines.values().next().value );

			return;

		}

		for ( const program of this._getPrograms( pipeline ) ) program.usedTimes --;

		this._releaseUnused( pipeline );

	}

	/**
	 * Releases the given pipeline and its programs if they are not used anymore.
	 *
	 * @private
	 * @param {Pipeline} pipeline - The pipeline.
	 */
	_releaseUnused( pipeline ) {

		if ( pipeline.usedTimes === 0 ) this._releasePipeline( pipeline );

		for ( const program of this._getPrograms( pipeline ) ) {

			if ( program.usedTimes === 0 ) this._releaseProgram( program );

		}

	}

	/**
	 * Returns the programs of the given pipeline.
	 *
	 * @private
	 * @param {Pipeline} pipeline - The pipeline.
	 * @return {Array<ProgrammableStage>} The programs.
	 */
	_getPrograms( pipeline ) {

		return pipeline.isComputePipeline ? [ pipeline.computeProgram ] : [ pipeline.vertexProgram, pipeline.fragmentProgram ];

	}

	/**
	 * Releases the given pipeline.
	 *
	 * @private
	 * @param {Pipeline} pipeline - The pipeline to release.
	 */
	_releasePipeline( pipeline ) {

		this.backend.renderer._deviceErrors.deletePipeline( pipeline );

		this.backend.destroyPipeline( pipeline );

		this.caches.delete( pipeline.cacheKey );

	}

	/**
	 * Releases the shader program.
	 *
	 * @private
	 * @param {Object} program - The shader program to release.
	 */
	_releaseProgram( program ) {

		const code = program.code;
		const stage = program.stage;

		this.programs[ stage ].delete( code );

		this.backend.destroyProgram( program );
		this.info.destroyProgram( program );

	}

	/**
	 * Returns `true` if the compute pipeline for the given compute node requires an update.
	 *
	 * @private
	 * @param {Node} computeNode - The compute node.
	 * @return {boolean} Whether the compute pipeline for the given compute node requires an update or not.
	 */
	_needsComputeUpdate( computeNode ) {

		const data = this.get( computeNode );

		return data.pipeline === undefined || data.version !== computeNode.version;

	}

	/**
	 * Returns `true` if the render pipeline for the given render object requires an update.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 * @return {boolean} Whether the render object for the given render object requires an update or not.
	 */
	_needsRenderUpdate( renderObject ) {

		const data = this.get( renderObject );

		return this.backend.needsRenderUpdate( renderObject ) || data.pipeline === undefined;

	}

}

export default Pipelines;
