import { hasRenderErrors } from '../core/NodeUtils.js';
import Node from '../core/Node.js';
import NodeMaterial from '../../materials/nodes/NodeMaterial.js';
import ChainMap from '../../renderers/common/ChainMap.js';
import { NodeUpdateType } from '../core/constants.js';
import { property, vec3, vec4 } from '../tsl/TSLBase.js';
import { normalWorld } from '../accessors/Normal.js';
import { positionWorld } from '../accessors/Position.js';
import { isShadowLate } from './ShadowLag.js';
import ShadowMotion, { shadowNormalWorld, shadowPositionOffset } from './ShadowMotion.js';
import { NoBlending, VSMShadowMap } from '../../constants.js';

const _shadowMaterialLib = /*@__PURE__*/ new WeakMap();
const _shadowRenderObjectLibrary = /*@__PURE__*/ new ChainMap();
const _shadowRenderObjectKeys = [];

/**
 * Retrieves or creates a shadow material for the given light source.
 *
 * This function checks if a shadow material already exists for the provided light.
 * If not, it creates a new `NodeMaterial` configured for shadow rendering and stores it
 * in the `shadowMaterialLib` for future use.
 *
 * @private
 * @function
 * @param {Light} light - The light source for which the shadow material is needed.
 *                         If the light is a point light, a depth node is calculated
 *                         using the linear shadow distance.
 * @returns {NodeMaterial} The shadow material associated with the given light.
 */
const _getShadowMaterial = ( light ) => {

	let material = _shadowMaterialLib.get( light );

	if ( material === undefined ) {

		material = new NodeMaterial();
		material.colorNode = vec4( 0, 0, 0, 1 );
		material.isShadowPassMaterial = true; // Use to avoid other overrideMaterial override material.colorNode unintentionally when using material.shadowNode
		material.name = 'ShadowMaterial';
		material.blending = NoBlending;
		material.fog = false;

		_shadowMaterialLib.set( light, material );

	}

	return material;

};

/**
 * Disposes the shadow material for the given light source.
 *
 * @private
 * @param {Light} light - The light source.
 */
const _disposeShadowMaterial = ( light ) => {

	const material = _shadowMaterialLib.get( light );

	if ( material !== undefined ) {

		material.dispose();
		_shadowMaterialLib.delete( light );

	}

};

/**
 * Creates a function to render shadow objects in a scene.
 *
 * @private
 * @function
 * @param {Renderer} renderer - The renderer.
 * @param {LightShadow} shadow - The light shadow object containing shadow properties.
 * @param {number} shadowType - The type of shadow map (e.g., BasicShadowMap).
 * @return {shadowRenderObjectFunction} A function that renders shadow objects.
 */
const _getShadowRenderObjectFunction = ( renderer, shadow, shadowType ) => {

	_shadowRenderObjectKeys[ 0 ] = renderer;
	_shadowRenderObjectKeys[ 1 ] = shadow;

	let renderObjectFunction = _shadowRenderObjectLibrary.get( _shadowRenderObjectKeys );

	if ( renderObjectFunction === undefined || renderObjectFunction.shadowType !== shadowType ) {

		renderObjectFunction = ( object, scene, _camera, geometry, material, group, lightsNode, clippingContext, passId ) => {

			if ( object.castShadow === true || ( object.receiveShadow && shadowType === VSMShadowMap ) ) {

				object.onBeforeShadow( renderer, object, _camera, shadow.camera, geometry, scene.overrideMaterial, group );

				renderer.renderObject( object, scene, _camera, geometry, material, group, lightsNode, clippingContext, passId );

				object.onAfterShadow( renderer, object, _camera, shadow.camera, geometry, scene.overrideMaterial, group );

			}

		};

		renderObjectFunction.shadowType = shadowType;

		_shadowRenderObjectLibrary.set( _shadowRenderObjectKeys, renderObjectFunction );

	}

	_shadowRenderObjectKeys[ 0 ] = null;
	_shadowRenderObjectKeys[ 1 ] = null;

	return renderObjectFunction;

};

/**
 * Base class for all shadow nodes.
 *
 * Shadow nodes encapsulate shadow related logic and are always coupled to lighting nodes.
 * Lighting nodes might share the same shadow node type or use specific ones depending on
 * their requirements.
 *
 * @augments Node
 */
class ShadowBaseNode extends Node {

	static get type() {

		return 'ShadowBaseNode';

	}

	/**
	 * Constructs a new shadow base node.
	 *
	 * @param {Light} light - The shadow casting light.
	 * @param {LightShadow} [shadow=light.shadow] - The light shadow.
	 */
	constructor( light, shadow = light.shadow ) {

		super();

		/**
		 * The shadow casting light.
		 *
		 * @type {Light}
		 */
		this.light = light;

		/**
		 * The light shadow which defines the properties light's
		 * shadow.
		 *
		 * @type {LightShadow}
		 */
		this.shadow = shadow;

		/**
		 * A Weak Map holding the current frame ID per camera. Used
		 * to control the update of shadow maps.
		 *
		 * @type {WeakMap<Camera,number>}
		 * @private
		 */
		this._cameraFrameId = new WeakMap();

		/**
		 * Describes the render call that last updated the shadow map. Used
		 * to share the shadow map with render calls nested in that one.
		 *
		 * @type {{frameId: number, callDepth: number, sceneId: number, layersMask: number}}
		 * @private
		 */
		this._lastUpdate = { frameId: - 1, callDepth: 0, sceneId: - 1, layersMask: 0 };

		/**
		 * Remembers where the objects were when the shadow map was drawn. Only exists if the
		 * shadow map is not drawn every frame, see {@link LightShadow#autoUpdate}.
		 *
		 * @type {?ShadowMotion}
		 * @default null
		 */
		this.motion = null;

		/**
		 * Overwritten since shadows are updated by default per render.
		 *
		 * @type {string}
		 * @default 'render'
		 */
		this.updateBeforeType = NodeUpdateType.RENDER;

		/**
		 * This flag can be used for type testing.
		 *
		 * @type {boolean}
		 * @readonly
		 * @default true
		 */
		this.isShadowBaseNode = true;

	}

	isCacheable( /*builder*/ ) {

		return false;

	}

	/**
	 * Retrieves or creates a shadow material for the shadow casting light source.
	 *
	 * This method checks if a shadow material already exists for the provided light in the internal library.
	 * If not, it creates a new `NodeMaterial` configured for shadow rendering and stores it for future use.
	 *
	 * @return {NodeMaterial} The shadow material associated with the given light.
	 */
	getShadowMaterial() {

		return _getShadowMaterial( this.light );

	}

	/**
	 * Disposes the shadow material for the shadow casting light source.
	 */
	disposeShadowMaterial() {

		_disposeShadowMaterial( this.light );

	}

	/**
	 * Returns a function to render shadow objects in a scene for the given light shadow and renderer.
	 *
	 * @param {Renderer} renderer - The renderer.
	 * @param {LightShadow} [shadow=this.light.shadow] - The light shadow object containing shadow properties.
	 * @return {Function} A function that renders shadow objects.
	 */
	getShadowRenderObjectFunction( renderer, shadow = this.light.shadow ) {

		return _getShadowRenderObjectFunction( renderer, shadow, renderer.shadowMap.type );

	}

	/**
	 * Setups the shadow position node which is by default the predefined TSL node object `shadowPositionWorld`.
	 *
	 * @param {NodeBuilder} object - A configuration object that must at least hold a material reference.
	 */
	setupShadowPosition( builder ) {

		const { context, material } = builder;

		// Use assign inside an Fn()

		let position = material.receivedShadowPositionNode || context.shadowPositionWorld || positionWorld;

		const motion = this.getMotion();

		if ( motion !== null ) {

			let normal = normalWorld;

			// the samples of a volume do not move with an object

			if ( material.receivedShadowPositionNode || ! context.shadowPositionWorld ) {

				const matrix = motion.getMatrixNode( builder ).toVar();
				const offset = motion.getOffsetNode( builder );

				position = matrix.mul( vec4( position, 1 ) ).xyz;
				normal = matrix.mul( vec4( normal, 0 ) ).xyz.normalize();

				if ( offset !== null ) position = position.add( offset );

				if ( builder.renderer.highPrecision ) shadowPositionOffset.assign( offset !== null ? offset : vec3( 0 ) );

			}

			shadowNormalWorld.assign( normal );

		}

		shadowPositionWorld.assign( position );

	}

	/**
	 * Returns the object that remembers where the objects were when the shadow map was drawn.
	 *
	 * @return {?ShadowMotion} The shadow motion, `null` if the shadow map has always been drawn every frame.
	 */
	getMotion() {

		if ( this.motion === null && this.shadow.autoUpdate === false ) this.motion = new ShadowMotion();

		return this.motion;

	}

	/**
	 * Returns the normal for {@link LightShadow#normalBias}, turned the way the object was when the shadow map was drawn.
	 *
	 * @return {Node<vec3>} The normal in world space.
	 */
	getShadowNormal() {

		return this.getMotion() !== null ? shadowNormalWorld : normalWorld;

	}

	/**
	 * Updates the shadow. Must be implemented by subclasses.
	 *
	 * @abstract
	 * @param {NodeFrame} frame - A reference to the current node frame.
	 */
	updateShadow( /*frame*/ ) {}

	/**
	 * Returns `true` if the shadow map must be rendered for the given frame. The shadow
	 * map is rendered once per camera and frame. Renders nested in the one that has
	 * updated the shadow map in the current frame share it.
	 *
	 * @param {NodeFrame} frame - A reference to the current node frame.
	 * @return {boolean} Whether the shadow map must be rendered.
	 */
	needsRefresh( frame ) {

		const { frameId, camera, scene } = frame;

		if ( this._cameraFrameId.get( camera ) === frameId ) return false;

		const lastUpdate = this._lastUpdate;

		const hasMatchingShadows =
			lastUpdate.frameId === frameId &&
			lastUpdate.sceneId === scene.id &&
			lastUpdate.layersMask === camera.layers.mask;

		const isNestedRender = frame.renderer._callDepth > lastUpdate.callDepth;

		return ( hasMatchingShadows && isNestedRender ) === false;

	}

	/**
	 * The implementation performs the update of the shadow map if necessary.
	 *
	 * @param {NodeFrame} frame - A reference to the current node frame.
	 */
	updateBefore( frame ) {

		// do not render shadow maps during precompilation

		if ( frame.renderer._precompilationState !== null ) return false;

		const { shadow, motion } = this;

		// the materials were built for a shadow map that is drawn every frame

		if ( shadow.autoUpdate === false && motion === null ) this.needsUpdate = true;

		let needsUpdate = shadow.needsUpdate || shadow.autoUpdate || ( motion !== null && isShadowLate( motion, shadow, this.light, frame ) );

		if ( needsUpdate ) {

			needsUpdate = this.needsRefresh( frame );

			this._cameraFrameId.set( frame.camera, frame.frameId );

		}

		if ( needsUpdate ) {

			const lastUpdate = this._lastUpdate;

			lastUpdate.frameId = frame.frameId;
			lastUpdate.callDepth = frame.renderer._callDepth;
			lastUpdate.sceneId = frame.scene.id;
			lastUpdate.layersMask = frame.camera.layers.mask;

			// first, since drawing the shadow map changes the scene and camera of the frame

			if ( motion !== null ) {

				if ( shadow.autoUpdate === true ) motion.invalidate();
				else motion.capture( frame, shadow, this.light );

			}

			this.updateShadow( frame );

			if ( hasRenderErrors( frame.renderer ) === false ) shadow.needsUpdate = false;

		}

	}

	/**
	 * Frees the internal resources of this shadow node.
	 */
	dispose() {

		if ( this.motion !== null ) {

			this.motion.dispose();
			this.motion = null;

		}

		super.dispose();

	}

}

/**
 * TSL object that represents the world space position used to look up the shadow map when receiving
 * shadows. Defaults to `positionWorld`. It is replaced by `material.receivedShadowPositionNode`
 * if set, or by the ray sample position when rendering volumetric lighting.
 *
 * @tsl
 * @type {Node<vec3>}
 */
export const shadowPositionWorld = /*@__PURE__*/ property( 'vec3', 'shadowPositionWorld' );

export default ShadowBaseNode;
