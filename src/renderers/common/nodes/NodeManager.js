import DataMap from '../DataMap.js';
import ChainMap from '../ChainMap.js';
import RenderError from '../RenderError.js';
import NodeBuilderState from './NodeBuilderState.js';
import { hasNodeProperty } from '../../../materials/nodes/manager/NodeMaterialObserver.js';
import { cubeMapNode } from '../../../nodes/utils/CubeMapNode.js';
import { backgroundBlur } from '../../../nodes/utils/BackgroundBlurNode.js';
import { NodeFrame, NodeUpdateType } from '../../../nodes/Nodes.js';
import { renderGroup, cubeTexture, texture, textureMatrix, fog, rangeFogFactor, densityFogFactor, reference, pmremTexture, screenUV, uniform, vec3 } from '../../../nodes/TSL.js';
import { builtin } from '../../../nodes/accessors/BuiltinNode.js';
import { getCurrentStack, setCurrentStack } from '../../../nodes/tsl/TSLCore.js';

import { EquirectangularReflectionMapping, EquirectangularRefractionMapping } from '../../../constants.js';
import { hashArray } from '../../../nodes/core/NodeUtils.js';

const _chainKeys = [];
const _cacheKeyValues = [];

// Dedicated uniform for output pass array layer selection
// This is separate from cameraIndex to avoid the sharedUniformGroup complexity
const _outputLayerIndex = /*@__PURE__*/ uniform( 0, 'int' ).setGroup( renderGroup );

// Every object of a shadow pass gives its values to the material of the pass, see `Renderer.renderObject()`.

const OVERRIDDEN_PROPERTIES = [ 'alphaMap', 'alphaTest', 'displacementMap', 'displacementScale', 'displacementBias' ];

// The textures that every device supports in a fragment shader.

const MAX_TEXTURES = 16;

/**
 * Adds to the state of a node builder that reads the object table how the state depends on the drawn object.
 *
 * @private
 * @param {NodeBuilder} builder - The node builder.
 * @param {NodeBuilderState} state - The state of the node builder.
 * @param {NodeFrame} frame - The node frame of the object the shader was built for.
 */
function analyzeObjectAccess( builder, state, frame ) {

	const { material, renderer } = frame;
	const { observer } = state;
	const isObserved = ( property ) => observer.refreshUniforms.includes( property ) && ( material.isShadowPassMaterial !== true || OVERRIDDEN_PROPERTIES.includes( property ) === false );
	const textures = builder.uniforms.fragment.filter( ( { node } ) => node.isTextureNode === true );
	const observedNodes = new Set();
	const textureUniforms = new Set();

	// nodes that are updated per object are only the same for all objects if they read the material or a fixed target

	const readsObject = ( node, updateType ) => {

		const reference = node.updateReference( frame );

		if ( reference === material ) return false;

		if ( updateType !== NodeUpdateType.OBJECT ) return reference !== node && reference.isTexture !== true;

		return node.isUniformGroup !== true && textureUniforms.has( node ) === false && ( node.object === undefined || node.object === null );

	};

	for ( const node of state.updateNodes ) {

		const valueNode = node.node || node;
		const uniforms = [ valueNode ];

		if ( valueNode.isTextureNode === true && readsObject( node, NodeUpdateType.OBJECT ) === false ) {

			uniforms.push( textureMatrix( valueNode ), valueNode._flipYUniform );
			uniforms.forEach( ( uniform ) => textureUniforms.add( uniform ) );

		}

		if ( node.updateReference( frame ) === material && ( node.property === undefined || isObserved( node.property ) ) ) {

			uniforms.forEach( ( uniform ) => observedNodes.add( uniform ) );

		}

	}

	state.readsObject = builder.objectSpecific === true ||
		// the node materials of the shadow passes have no nodes of their own
		( observer.hasNode === true && material.isShadowPassMaterial !== true ) ||
		state.nodeAttributes.some( ( { node } ) => node && node.attribute ) ||
		// the texture units of the fragment stage belong to the material
		builder.uniforms.fragment.some( ( { node } ) => node.isTextureNode === true && node.getBase() === renderer._objectTableNode ) ||
		// only the motion of the objects takes one if it is free
		( textures.length > MAX_TEXTURES && textures.some( ( { node } ) => node.getBase() === renderer._motionTableNode ) ) ||
		state.updateNodes.some( ( node ) => readsObject( node, node.getUpdateType( frame ) ) ) ||
		state.updateBeforeNodes.some( ( node ) => readsObject( node, node.getUpdateBeforeType( frame ) ) ) ||
		state.updateAfterNodes.some( ( node ) => readsObject( node, node.getUpdateAfterType( frame ) ) );

	// the observer sees the changes of the material, but not the changes of other values

	state.isObserved = state.bindings.every( ( { bindings } ) => bindings[ 0 ].groupNode.shared === true || bindings.every( ( binding ) => {

		if ( binding.isNodeUniformsGroup === true ) return binding.uniforms.every( ( { nodeUniform } ) => observedNodes.has( nodeUniform.node ) );

		return binding.textureNode !== undefined && observedNodes.has( binding.textureNode.getBase() );

	} ) );

}

/**
 * Returns a node of the given scene.
 *
 * @private
 * @param {Scene} scene - The scene.
 * @param {string} property - The property of the scene.
 * @return {Node} The node.
 * @throws {Error} If the value is not a node.
 */
function checkNode( scene, property ) {

	const node = scene[ property ];

	if ( node.isNode === true ) return node;

	throw new Error( `THREE.Renderer: scene.${ property } must be a node.` );

}

/**
 * This renderer module manages node-related objects and is the
 * primary interface between the renderer and the node system.
 *
 * @private
 * @augments DataMap
 */
class NodeManager extends DataMap {

	/**
	 * Constructs a new nodes management component.
	 *
	 * @param {Renderer} renderer - The renderer.
	 * @param {Backend} backend - The renderer's backend.
	 */
	constructor( renderer, backend ) {

		super();

		/**
		 * The renderer.
		 *
		 * @type {Renderer}
		 */
		this.renderer = renderer;

		/**
		 * The renderer's backend.
		 *
		 * @type {Backend}
		 */
		this.backend = backend;

		/**
		 * The node frame.
		 *
		 * @type {Renderer}
		 */
		this.nodeFrame = new NodeFrame();

		/**
		 * A cache for managing node builder states.
		 *
		 * @type {Map<number,NodeBuilderState>}
		 */
		this.nodeBuilderCache = new Map();

		/**
		 * A cache for managing data cache key data.
		 *
		 * @type {ChainMap}
		 */
		this.callHashCache = new ChainMap();

		/**
		 * A cache for managing node uniforms group data.
		 *
		 * @type {ChainMap}
		 */
		this.groupsData = new ChainMap();

		/**
		 * A cache for managing node objects of
		 * scene properties like fog or environments.
		 *
		 * @type {Object<string,WeakMap>}
		 */
		this.cacheLib = {};

	}

	/**
	 * Returns `true` if the given node uniforms group must be updated or not.
	 *
	 * @param {NodeUniformsGroup} nodeUniformsGroup - The node uniforms group.
	 * @return {boolean} Whether the node uniforms group requires an update or not.
	 */
	updateGroup( nodeUniformsGroup ) {

		const groupNode = nodeUniformsGroup.groupNode;

		// groups that are updated per object always require an update so no further checks are needed

		if ( groupNode.updateType === NodeUpdateType.OBJECT ) return true;

		// check for update

		_chainKeys[ 0 ] = groupNode;
		_chainKeys[ 1 ] = nodeUniformsGroup;

		let groupData = this.groupsData.get( _chainKeys );
		if ( groupData === undefined ) this.groupsData.set( _chainKeys, groupData = {} );

		_chainKeys[ 0 ] = null;
		_chainKeys[ 1 ] = null;

		if ( groupData.version !== groupNode.version ) {

			groupData.version = groupNode.version;

			return true;

		}

		return false;

	}

	/**
	 * Returns the cache key for the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @return {number} The cache key.
	 */
	getForRenderCacheKey( renderObject ) {

		return renderObject.initialCacheKey;

	}

	/**
	 * Creates a node builder configured for the given render object.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 * @return {NodeBuilder} The configured node builder.
	 */
	_createNodeBuilder( renderObject ) {

		const { material } = renderObject;

		const nodeBuilder = this.backend.createNodeBuilder( renderObject.object, this.renderer );
		const onNodeBuilderCreated = this.renderer.debug.onNodeBuilderCreated;

		if ( onNodeBuilderCreated !== null ) onNodeBuilderCreated( nodeBuilder, renderObject );

		nodeBuilder.scene = renderObject.scene;
		nodeBuilder.material = material;
		nodeBuilder.camera = renderObject.camera;
		nodeBuilder.context.material = material;
		nodeBuilder.lightsNode = renderObject.lightsNode;
		nodeBuilder.environmentNode = this.getEnvironmentNode( renderObject.scene );
		nodeBuilder.fogNode = this.getFogNode( renderObject.scene );
		nodeBuilder.clippingContext = renderObject.clippingContext;
		nodeBuilder.useObjectTable = renderObject.kind !== null;

		if ( this.renderer.getOutputRenderTarget() ? this.renderer.getOutputRenderTarget().multiview : false ) {

			nodeBuilder.enableMultiview();

		}

		return nodeBuilder;

	}

	/**
	 * Builds the shaders of the given node builder.
	 *
	 * @private
	 * @param {NodeBuilder} nodeBuilder - The node builder.
	 * @throws {Error} If the nodes contain a mistake.
	 */
	_build( nodeBuilder ) {

		const stack = getCurrentStack();

		try {

			nodeBuilder.build();

			this._throwNestedError();

		} finally {

			setCurrentStack( stack ); // an error interrupts the functions that restore it

		}

	}

	/**
	 * Returns a node builder state for the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @return {NodeBuilderState} The node builder state.
	 * @throws {Error} If the material contains a mistake, so there is no shader for it.
	 */
	getForRender( renderObject ) {

		const renderObjectData = this.get( renderObject );

		let nodeBuilderState = renderObjectData.nodeBuilderState;

		if ( nodeBuilderState === undefined ) {

			const { nodeBuilderCache } = this;

			const cacheKey = this.getForRenderCacheKey( renderObject );

			nodeBuilderState = nodeBuilderCache.get( cacheKey );

			if ( nodeBuilderState === undefined ) {

				const nodeBuilder = this._createNodeBuilder( renderObject );

				try {

					this._build( nodeBuilder );

				} catch ( error ) {

					throw RenderError.fromRenderObject( error, renderObject );

				}

				nodeBuilderState = this._createNodeBuilderState( nodeBuilder );

				if ( nodeBuilder.useObjectTable === true ) analyzeObjectAccess( nodeBuilder, nodeBuilderState, this.getNodeFrameForRender( renderObject ) );

				if ( nodeBuilder.objectSpecific === false ) nodeBuilderCache.set( cacheKey, nodeBuilderState );

			}

			nodeBuilderState.usedTimes ++;

			renderObjectData.nodeBuilderState = nodeBuilderState;

		}

		return nodeBuilderState;

	}

	/**
	 * Whether the shader of a render object that is shared with the object table reads values of the drawn object
	 * that are not in the table. It is not built if the shader for a single object already knows it.
	 *
	 * @param {RenderObject} renderObject - The shared render object.
	 * @return {boolean} Whether the shader reads other values of the object or not.
	 */
	readsObject( renderObject ) {

		const nodeBuilderState = this.nodeBuilderCache.get( - this.getForRenderCacheKey( renderObject ) );

		if ( nodeBuilderState !== undefined && nodeBuilderState.readsObject === true ) return true;

		return renderObject.getNodeBuilderState().readsObject;

	}

	/**
	 * Deletes the given object from the internal data map
	 *
	 * @param {any} object - The object to delete.
	 * @return {?Object} The deleted dictionary.
	 */
	delete( object ) {

		if ( object.isRenderObject ) {

			const nodeBuilderState = this.get( object ).nodeBuilderState;

			if ( nodeBuilderState !== undefined ) {

				nodeBuilderState.usedTimes --;

				if ( nodeBuilderState.usedTimes === 0 ) {

					this.nodeBuilderCache.delete( this.getForRenderCacheKey( object ) );

				}

			}

		}

		return super.delete( object );

	}

	/**
	 * Returns a node builder state for the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 * @return {NodeBuilderState} The node builder state.
	 * @throws {Error} If the compute node contains a mistake, so there is no shader for it.
	 */
	getForCompute( computeNode ) {

		const computeData = this.get( computeNode );

		let nodeBuilderState = computeData.nodeBuilderState;

		if ( nodeBuilderState === undefined || computeData.version !== computeNode.version ) {

			const nodeBuilder = this.backend.createNodeBuilder( null, this.renderer );
			nodeBuilder.compute = computeNode;

			const onNodeBuilderCreated = this.renderer.debug.onNodeBuilderCreated;

			if ( onNodeBuilderCreated !== null ) onNodeBuilderCreated( nodeBuilder, computeNode );

			try {

				this._build( nodeBuilder );

			} catch ( error ) {

				throw RenderError.fromComputeNode( error, computeNode );

			}

			nodeBuilderState = this._createNodeBuilderState( nodeBuilder );

			computeData.nodeBuilderState = nodeBuilderState;
			computeData.version = computeNode.version;

		}

		return nodeBuilderState;

	}

	/**
	 * Creates a node builder state for the given node builder.
	 *
	 * @private
	 * @param {NodeBuilder} nodeBuilder - The node builder.
	 * @return {NodeBuilderState} The node builder state.
	 */
	_createNodeBuilderState( nodeBuilder ) {

		return new NodeBuilderState(
			nodeBuilder.vertexShader,
			nodeBuilder.fragmentShader,
			nodeBuilder.computeShader,
			nodeBuilder.getAttributesArray(),
			nodeBuilder.getBindings(),
			nodeBuilder.updateNodes,
			nodeBuilder.updateBeforeNodes,
			nodeBuilder.updateAfterNodes,
			nodeBuilder.observer,
			nodeBuilder.hardwareClipping,
			nodeBuilder.transforms
		);

	}

	/**
	 * Returns an environment node for the current configured
	 * scene environment.
	 *
	 * @param {Scene} scene - The scene.
	 * @return {Node} A node representing the current scene environment.
	 */
	getEnvironmentNode( scene ) {

		if ( this.renderer.lighting.enabled === false ) return null;

		this.updateEnvironment( scene );

		let environmentNode = null;

		if ( scene.environmentNode ) {

			environmentNode = checkNode( scene, 'environmentNode' );

		} else {

			const sceneData = this.get( scene );

			if ( sceneData.environmentNode ) {

				environmentNode = sceneData.environmentNode;

			}

		}

		return environmentNode;

	}

	/**
	 * Returns a background node for the current configured
	 * scene background.
	 *
	 * @param {Scene} scene - The scene.
	 * @return {Node} A node representing the current scene background.
	 */
	getBackgroundNode( scene ) {

		this.updateBackground( scene );

		let backgroundNode = null;

		if ( scene.backgroundNode ) {

			backgroundNode = checkNode( scene, 'backgroundNode' );

		} else {

			const sceneData = this.get( scene );

			if ( sceneData.backgroundNode ) {

				backgroundNode = sceneData.backgroundNode;

			}

		}

		return backgroundNode;

	}

	/**
	 * Returns a fog node for the current configured scene fog.
	 *
	 * @param {Scene} scene - The scene.
	 * @return {Node} A node representing the current scene fog.
	 */
	getFogNode( scene ) {

		this.updateFog( scene );

		return scene.fogNode ? checkNode( scene, 'fogNode' ) : this.get( scene ).fogNode || null;

	}

	/**
	 * Whether a property of the given material is a node. The result is cached per material version.
	 *
	 * @param {Material} material - The material.
	 * @return {boolean} Whether the material has nodes or not.
	 */
	hasNodes( material ) {

		const materialData = this.get( material );

		if ( materialData.nodesVersion !== material.version ) {

			materialData.nodesVersion = material.version;
			materialData.hasNodes = hasNodeProperty( material );

		}

		return materialData.hasNodes;

	}

	/**
	 * Returns the custom program cache key of the given material. Since
	 * computing the key traverses the material's node graph, the result
	 * is cached per material version if possible.
	 *
	 * @param {Material} material - The material.
	 * @param {Scene} scene - The scene.
	 * @return {string} The custom program cache key.
	 */
	getCustomProgramCacheKey( material, scene ) {

		if ( material === scene.overrideMaterial ) {

			// override materials can't be cached since they dynamically change node properties

			return material.customProgramCacheKey();

		} else {

			const materialData = this.get( material );

			if ( materialData.cacheKeyVersion !== material.version ) {

				materialData.cacheKeyVersion = material.version;
				materialData.cacheKey = material.customProgramCacheKey();

			}

			return materialData.cacheKey;

		}

	}

	/**
	 * Returns a cache key for the given scene and lights node.
	 * This key is used by `RenderObject` as a part of the dynamic
	 * cache key (a key that must be checked every time the render
	 * objects is drawn).
	 *
	 * @param {Scene} scene - The scene.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @return {number} The cache key.
	 */
	getCacheKey( scene, lightsNode ) {

		_chainKeys[ 0 ] = scene;
		_chainKeys[ 1 ] = lightsNode;

		const renderId = this.nodeFrame.renderId;

		const cacheKeyData = this.callHashCache.get( _chainKeys ) || {};

		if ( cacheKeyData.renderId !== renderId ) {

			_cacheKeyValues.push( this.renderer.getOutputRenderTarget() && this.renderer.getOutputRenderTarget().multiview ? 1 : 0 );
			_cacheKeyValues.push( this.renderer.lighting.enabled ? 1 : 0 );

			if ( this.renderer.lighting.enabled ) {

				_cacheKeyValues.push( lightsNode.getCacheKey( true ) );

				_cacheKeyValues.push( this.renderer.shadowMap.enabled ? 1 : 0 );
				_cacheKeyValues.push( this.renderer.shadowMap.type );
				_cacheKeyValues.push( this.renderer.shadowMap.transmitted ? 1 : 0 );

				const environmentNode = this.getEnvironmentNode( scene );
				if ( environmentNode ) _cacheKeyValues.push( environmentNode.getCacheKey() );

			}

			const fogNode = this.getFogNode( scene );
			if ( fogNode ) _cacheKeyValues.push( fogNode.getCacheKey() );

			cacheKeyData.renderId = renderId;
			cacheKeyData.cacheKey = hashArray( _cacheKeyValues );

			this.callHashCache.set( _chainKeys, cacheKeyData );

			_cacheKeyValues.length = 0;

		}

		_chainKeys[ 0 ] = null;
		_chainKeys[ 1 ] = null;

		return cacheKeyData.cacheKey;

	}

	/**
	 * A boolean that indicates whether tone mapping should be enabled
	 * or not.
	 *
	 * @type {boolean}
	 */
	get isToneMappingState() {

		return this.renderer.getRenderTarget() ? false : true;

	}

	/**
	 * If a scene background is configured, this method makes sure to
	 * represent the background with a corresponding node-based implementation.
	 *
	 * @param {Scene} scene - The scene.
	 */
	updateBackground( scene ) {

		const sceneData = this.get( scene );
		const background = scene.background;

		if ( background ) {

			const forceUpdate = ( scene.backgroundBlurriness > 0 ) !== ( sceneData.backgroundBlurriness > 0 );

			if ( sceneData.background !== background || forceUpdate ) {

				const isEnvironmentMap = background.isCubeTexture === true || background.mapping === EquirectangularReflectionMapping || background.mapping === EquirectangularRefractionMapping;
				let backgroundNode;

				if ( isEnvironmentMap && scene.backgroundBlurriness > 0 && background.isPMREMTexture === false ) {

					backgroundNode = this.getCacheNode( 'backgroundBlur', scene, () => backgroundBlur() );

				} else {

					backgroundNode = this.getCacheNode( 'background', background, () => {

						if ( isEnvironmentMap ) {

							if ( background.isPMREMTexture === true ) {

								return pmremTexture( background );

							} else if ( background.isCubeTexture === true ) {

								return cubeMapNode( cubeTexture( background ) );

							} else {

								return cubeMapNode( texture( background ) );

							}

						} else if ( background.isTexture === true ) {

							const backgroundUV = textureMatrix( background ).mul( vec3( screenUV.flipY(), 1 ) ).xy;

							return texture( background, backgroundUV );

						} else if ( background.isColor !== true ) {

							throw new Error( 'THREE.Renderer: Unsupported scene.background. It must be a Color, a Texture or a CubeTexture. A node belongs to scene.backgroundNode.' );

						}

					} );

				}

				sceneData.backgroundNode = backgroundNode;
				sceneData.background = background;
				sceneData.backgroundBlurriness = scene.backgroundBlurriness;

			}

		} else if ( sceneData.backgroundNode ) {

			delete sceneData.backgroundNode;
			delete sceneData.background;

		}

	}

	/**
	 * This method is part of the caching of nodes which are used to represents the
	 * scene's background, fog or environment.
	 *
	 * @param {string} type - The type of object to cache.
	 * @param {Object} object - The object.
	 * @param {Function} callback - A callback that produces a node representation for the given object.
	 * @return {Node} The node representation.
	 */
	getCacheNode( type, object, callback ) {

		const nodeCache = this.cacheLib[ type ] || ( this.cacheLib[ type ] = new WeakMap() );

		let node = nodeCache.get( object );

		if ( node === undefined ) {

			if ( object.isTexture === true ) {

				const onTextureDispose = () => {

					object.removeEventListener( 'dispose', onTextureDispose );

					const node = nodeCache.get( object );

					if ( node !== undefined ) {

						nodeCache.delete( object );
						node.dispose();

					}

				};

				object.addEventListener( 'dispose', onTextureDispose );

			}

			node = callback();
			nodeCache.set( object, node );

		}

		return node;

	}

	/**
	 * If a scene fog is configured, this method makes sure to
	 * represent the fog with a corresponding node-based implementation.
	 *
	 * @param {Scene} scene - The scene.
	 */
	updateFog( scene ) {

		const sceneData = this.get( scene );
		const sceneFog = scene.fog;

		if ( sceneFog ) {

			if ( sceneData.fog !== sceneFog ) {

				const fogNode = this.getCacheNode( 'fog', sceneFog, () => {

					if ( sceneFog.isFogExp2 ) {

						const color = reference( 'color', 'color', sceneFog ).setGroup( renderGroup );
						const density = reference( 'density', 'float', sceneFog ).setGroup( renderGroup );

						return fog( color, densityFogFactor( density ) );

					} else if ( sceneFog.isFog ) {

						const color = reference( 'color', 'color', sceneFog ).setGroup( renderGroup );
						const near = reference( 'near', 'float', sceneFog ).setGroup( renderGroup );
						const far = reference( 'far', 'float', sceneFog ).setGroup( renderGroup );

						return fog( color, rangeFogFactor( near, far ) );

					} else {

						throw new Error( 'THREE.Renderer: Unsupported scene.fog. It must be a Fog or a FogExp2. A node belongs to scene.fogNode.' );

					}

				} );

				sceneData.fogNode = fogNode;
				sceneData.fog = sceneFog;

			}

		} else {

			delete sceneData.fogNode;
			delete sceneData.fog;

		}

	}

	/**
	 * If a scene environment is configured, this method makes sure to
	 * represent the environment with a corresponding node-based implementation.
	 *
	 * @param {Scene} scene - The scene.
	 */
	updateEnvironment( scene ) {

		const sceneData = this.get( scene );
		const environment = scene.environment;

		if ( environment ) {

			if ( sceneData.environment !== environment ) {

				const environmentNode = this.getCacheNode( 'environment', environment, () => {

					if ( environment.isCubeTexture === true ) {

						return cubeTexture( environment );

					} else if ( environment.isTexture === true ) {

						return texture( environment );

					} else {

						throw new Error( 'THREE.Renderer: Unsupported scene.environment. It must be a Texture or a CubeTexture. A node belongs to scene.environmentNode.' );

					}

				} );

				sceneData.environmentNode = environmentNode;
				sceneData.environment = environment;

			}

		} else if ( sceneData.environmentNode ) {

			delete sceneData.environmentNode;
			delete sceneData.environment;

		}

	}

	/**
	 * Returns a node frame configured with the given parameters.
	 *
	 * @param {Renderer} [renderer=this.renderer] - The renderer.
	 * @param {?Scene} [scene=null] - The scene.
	 * @param {?Object3D} [object=null] - The object.
	 * @param {?Camera} [camera=null] - The camera.
	 * @param {?Material} [material=null] - The material.
	 * @param {?Node} [compute=null] - The compute node.
	 * @return {NodeFrame} The node frame.
	 */
	getNodeFrame( renderer = this.renderer, scene = null, object = null, camera = null, material = null, compute = null ) {

		const nodeFrame = this.nodeFrame;
		nodeFrame.renderer = renderer;
		nodeFrame.scene = scene;
		nodeFrame.object = object;
		nodeFrame.camera = camera;
		nodeFrame.material = material;
		nodeFrame.compute = compute;

		return nodeFrame;

	}

	/**
	 * Returns a node frame configured for the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @return {NodeFrame} The node frame.
	 */
	getNodeFrameForRender( renderObject ) {

		return this.getNodeFrame( renderObject.renderer, renderObject.scene, renderObject.object, renderObject.camera, renderObject.material );

	}

	/**
	 * Returns a node frame configured for the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 * @return {NodeFrame} The node frame.
	 */
	getNodeFrameForCompute( computeNode ) {

		return this.getNodeFrame( this.renderer, null, null, null, null, computeNode );

	}

	/**
	 * Returns the current output cache key.
	 *
	 * @return {string} The output cache key.
	 */
	getOutputCacheKey() {

		const renderer = this.renderer;

		return renderer.toneMapping + ',' + renderer.currentColorSpace + ',' + renderer.dithering + ',' + renderer.xr.isPresenting;

	}

	/**
	 * Returns a node that represents the output configuration (tone mapping and
	 * color space) for the current target.
	 *
	 * @param {Texture} outputTarget - The output target.
	 * @return {Node} The output node.
	 */
	getOutputNode( outputTarget ) {

		const renderer = this.renderer;

		let output;

		if ( outputTarget.isArrayTexture ) {

			if ( this.backend.isWebGLBackend ) {

				output = texture( outputTarget, screenUV ).depth( builtin( 'gl_ViewID_OVR' ) ).renderOutput( renderer.toneMapping, renderer.currentColorSpace, renderer.dithering );

			} else {

				output = texture( outputTarget, screenUV ).depth( _outputLayerIndex ).renderOutput( renderer.toneMapping, renderer.currentColorSpace, renderer.dithering );

			}

		} else {

			output = texture( outputTarget, screenUV ).renderOutput( renderer.toneMapping, renderer.currentColorSpace, renderer.dithering );

		}

		return output;

	}

	/**
	 * Sets the output layer index for array texture output pass.
	 * This should be called before each layer render during the output pass.
	 *
	 * @param {number} index - The layer index.
	 */
	setOutputLayerIndex( index ) {

		_outputLayerIndex.value = index;

	}

	/**
	 * Throws if a node has started a render or compute call that was interrupted by an error, because its result is missing.
	 *
	 * @private
	 * @throws {Error} The error of the nested call.
	 */
	_throwNestedError() {

		const [ error ] = this.renderer._errors;

		if ( error !== undefined ) throw error;

	}

	/**
	 * Triggers the call of `updateBefore()` methods
	 * for all nodes of the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 */
	updateBefore( renderObject ) {

		const nodeBuilder = renderObject.getNodeBuilderState();

		for ( const node of nodeBuilder.updateBeforeNodes ) {

			// update frame state for each node

			this.getNodeFrameForRender( renderObject ).updateBeforeNode( node );

			this._throwNestedError();

		}

	}

	/**
	 * Triggers the call of `updateAfter()` methods
	 * for all nodes of the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 */
	updateAfter( renderObject ) {

		const nodeBuilder = renderObject.getNodeBuilderState();

		for ( const node of nodeBuilder.updateAfterNodes ) {

			// update frame state for each node

			this.getNodeFrameForRender( renderObject ).updateAfterNode( node );

		}

	}

	/**
	 * Triggers the call of `updateBefore()` methods
	 * for all nodes of the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 */
	updateBeforeForCompute( computeNode ) {

		const nodeBuilder = this.getForCompute( computeNode );

		for ( const node of nodeBuilder.updateBeforeNodes ) {

			// update frame state for each node

			this.getNodeFrameForCompute( computeNode ).updateBeforeNode( node );

			this._throwNestedError();

		}

	}

	/**
	 * Triggers the call of `updateAfter()` methods
	 * for all nodes of the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 */
	updateAfterForCompute( computeNode ) {

		const nodeBuilder = this.getForCompute( computeNode );

		for ( const node of nodeBuilder.updateAfterNodes ) {

			// update frame state for each node

			this.getNodeFrameForCompute( computeNode ).updateAfterNode( node );

		}

	}

	/**
	 * Triggers the call of `update()` methods
	 * for all nodes of the given compute node.
	 *
	 * @param {Node} computeNode - The compute node.
	 */
	updateForCompute( computeNode ) {

		const nodeFrame = this.getNodeFrame();
		const nodeBuilder = this.getForCompute( computeNode );

		for ( const node of nodeBuilder.updateNodes ) {

			nodeFrame.updateNode( node );

		}

	}

	/**
	 * Triggers the call of `update()` methods
	 * for all nodes of the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 */
	updateForRender( renderObject ) {

		const nodeFrame = this.getNodeFrameForRender( renderObject );
		const nodeBuilder = renderObject.getNodeBuilderState();

		for ( const node of nodeBuilder.updateNodes ) {

			nodeFrame.updateNode( node );

		}

	}

	/**
	 * Returns the refresh type of the given render object.
	 *
	 * @param {RenderObject} renderObject - The render object.
	 * @param {number} [epoch] - The epoch of the object table if the render object is shared.
	 * @return {number} The refresh type, see `RenderObjectRefreshType`.
	 */
	needsRefresh( renderObject, epoch ) {

		const nodeFrame = this.getNodeFrameForRender( renderObject );
		const monitor = renderObject.getMonitor();

		return monitor.needsRefresh( renderObject, nodeFrame, epoch );

	}

	/**
	 * Frees the internal resources.
	 */
	dispose() {

		super.dispose();

		this.nodeFrame = new NodeFrame();
		this.nodeBuilderCache = new Map();
		this.cacheLib = {};

	}

}

export default NodeManager;
