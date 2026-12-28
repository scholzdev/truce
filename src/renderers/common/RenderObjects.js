import ChainMap from './ChainMap.js';
import { CAST_SHADOW } from './ObjectTable.js';
import RenderObject from './RenderObject.js';

const _chainKeys = [ null, null, null, null ];
const _overrideChainKeys = [ null, null, null, null, null ];

const isInstanced = ( buffer ) => buffer.isInstancedBufferAttribute === true || buffer.isInstancedInterleavedBuffer === true;

/**
 * This module manages the render objects of the renderer.
 *
 * @private
 */
class RenderObjects {

	/**
	 * Constructs a new render object management component.
	 *
	 * @param {Renderer} renderer - The renderer.
	 * @param {NodeManager} nodes - Renderer component for managing nodes related logic.
	 * @param {Geometries} geometries - Renderer component for managing geometries.
	 * @param {Pipelines} pipelines - Renderer component for managing pipelines.
	 * @param {Bindings} bindings - Renderer component for managing bindings.
	 * @param {Info} info - Renderer component for managing metrics and monitoring data.
	 */
	constructor( renderer, nodes, geometries, pipelines, bindings, info ) {

		/**
		 * The renderer.
		 *
		 * @type {Renderer}
		 */
		this.renderer = renderer;

		/**
		 * Renderer component for managing nodes related logic.
		 *
		 * @type {NodeManager}
		 */
		this.nodes = nodes;

		/**
		 * Renderer component for managing geometries.
		 *
		 * @type {Geometries}
		 */
		this.geometries = geometries;

		/**
		 * Renderer component for managing pipelines.
		 *
		 * @type {Pipelines}
		 */
		this.pipelines = pipelines;

		/**
		 * Renderer component for managing bindings.
		 *
		 * @type {Bindings}
		 */
		this.bindings = bindings;

		/**
		 * Renderer component for managing metrics and monitoring data.
		 *
		 * @type {Info}
		 */
		this.info = info;

		/**
		 * A dictionary that manages render contexts in chain maps
		 * for each pass ID.
		 *
		 * @private
		 * @type {Object<string,ChainMap>}
		 */
		this._chainMaps = {};

		/**
		 * Stores all render objects created by this component.
		 *
		 * @private
		 * @type {Set<RenderObject>}
		 */
		this._renderObjects = new Set();

	}

	/**
	 * Returns a render object for the given object and state data.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {Material} material - The 3D object's material.
	 * @param {Scene} scene - The scene the 3D object belongs to.
	 * @param {Camera} camera - The camera the 3D object should be rendered with.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @param {ClippingContext} clippingContext - The clipping context.
	 * @param {string} [passId] - An optional ID for identifying the pass.
	 * @param {?number} [kind=null] - The kind of the object if the render object is shared with the object table.
	 * @return {RenderObject} The render object.
	 */
	get( object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind = null ) {

		const chainMap = this.getChainMap( passId );

		const sourceMaterial = this.renderer._currentSourceMaterial;

		// set chain keys

		const chainKeys = sourceMaterial !== null ? _overrideChainKeys : _chainKeys;

		chainKeys[ 0 ] = kind !== null ? object.geometry : object;
		chainKeys[ 1 ] = material;
		chainKeys[ 2 ] = renderContext;
		chainKeys[ 3 ] = lightsNode;

		if ( sourceMaterial !== null ) chainKeys[ 4 ] = sourceMaterial;

		//

		let renderObject = chainMap.get( chainKeys );

		if ( renderObject === undefined ) {

			renderObject = this.createRenderObject( this.nodes, this.geometries, this.renderer, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind );

			chainMap.set( chainKeys, renderObject );

		} else {

			renderObject = this._update( renderObject, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind );

		}

		// reset chain array

		chainKeys[ 0 ] = null;
		chainKeys[ 1 ] = null;
		chainKeys[ 2 ] = null;
		chainKeys[ 3 ] = null;

		if ( sourceMaterial !== null ) chainKeys[ 4 ] = null;

		//

		return renderObject;

	}

	/**
	 * Updates an existing render object before it is used, or replaces it if its shader is outdated.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 * @param {Object3D} object - The 3D object.
	 * @param {Material} material - The 3D object's material.
	 * @param {Scene} scene - The scene the 3D object belongs to.
	 * @param {Camera} camera - The camera the 3D object should be rendered with.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @param {ClippingContext} clippingContext - The clipping context.
	 * @param {string} [passId] - An optional ID for identifying the pass.
	 * @param {?number} [kind=null] - The kind of the object if the render object is shared with the object table.
	 * @return {RenderObject} The render object.
	 */
	_update( renderObject, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind ) {

		const sourceMaterial = this.renderer._currentSourceMaterial;
		const sourceMaterialVersion = sourceMaterial !== null ? sourceMaterial.version : 0;

		let force = false;

		// update references

		renderObject.object = object;
		renderObject.camera = camera;

		// clipping and geometry updates

		renderObject.updateClipping( clippingContext );

		if ( renderObject.needsGeometryUpdate ) {

			renderObject.setGeometry( object.geometry );

			// structural change, force into rebuild

			if ( renderObject.initialGeometryCacheKey !== renderObject.getGeometryCacheKey() ) {

				force = true;

			}

		}

		// check if a new render object (rebuild) is required

		if ( renderObject.version !== material.version || renderObject.sourceMaterialVersion !== sourceMaterialVersion || renderObject.needsUpdate || force ) {

			if ( renderObject.initialCacheKey !== renderObject.getCacheKey() ) {

				renderObject.dispose();

				renderObject = this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind );

			} else {

				renderObject.version = material.version;
				renderObject.sourceMaterialVersion = sourceMaterialVersion;

			}

		}

		return renderObject;

	}

	/**
	 * Returns the render object that draws the current run of the object table. It is shared by all objects
	 * of the same kind with the same geometry and material.
	 *
	 * @param {ObjectTable} objectTable - The object table.
	 * @param {number} renderId - The ID of the render call.
	 * @param {Object3D} object - The first 3D object of the run.
	 * @param {Material} material - The 3D object's material.
	 * @param {Scene} scene - The scene the 3D object belongs to.
	 * @param {Camera} camera - The camera the 3D object should be rendered with.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @param {ClippingContext} clippingContext - The clipping context.
	 * @param {string} [passId='default'] - An optional ID for identifying the pass.
	 * @return {?RenderObject} The render object. `null` if the objects have to be drawn one by one.
	 */
	getShared( objectTable, renderId, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId = 'default' ) {

		const { run, epoch } = objectTable;
		const kind = run.kind & ~ CAST_SHADOW;
		const renderItem = run.list[ run.start ];

		let renderObject = renderItem.renderObject;

		if ( renderObject !== null && renderObject.geometry === object.geometry && renderObject.material === material && renderObject.kind === kind &&
			renderObject.context === renderContext && renderObject.lightsNode === lightsNode && renderObject.passId === passId &&
			renderObject._sourceMaterial === this.renderer._currentSourceMaterial ) {

			// nothing can change until the next epoch
			if ( renderObject.epoch === epoch && renderObject.copy === 0 ) return renderObject.isShareable === true ? renderObject : null;

			renderObject.object = object;
			renderObject.camera = camera;

			// it can be drawn without an update, even if another epoch already uses its bindings

			if ( ( ( epoch === renderId && renderObject.tableVersion === objectTable.version ) || renderObject.getNodeBuilderState().isObserved === true ) &&
				renderObject.getMonitor().isUnchanged( renderObject, renderId, epoch ) === true && renderObject.isShareable === true ) {

				// the number of copies this render call already uses must not get lost
				if ( renderObject.renderId !== renderId ) renderObject.copy = 0;

				renderObject.renderId = renderId;
				renderObject.epoch = epoch;

				return renderObject;

			}

			renderObject = this._update( renderObject, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId + kind, kind );

		} else {

			renderObject = this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, passId + kind, kind );

		}

		renderObject.passId = passId;
		renderItem.renderObject = renderObject;

		renderObject.isShareable = renderObject.getNodeBuilderState().readsObject === false && renderObject.getVertexBuffers().some( isInstanced ) === false;

		if ( renderObject.isShareable === false ) {

			renderObject.renderId = renderId;
			renderObject.epoch = epoch;

			return null;

		}

		if ( renderObject.renderId !== renderId ) {

			renderObject.epoch = epoch;
			renderObject.copy = 0;

		} else if ( renderObject.epoch !== epoch ) {

			renderObject.epoch = epoch;
			renderObject.copy ++;

		}

		if ( renderObject.copy === 0 ) return renderObject;

		// the bindings of the first render object are already used by a draw call, so they can't be updated anymore.
		// a callback can change the side without a new version of the material, but the shader depends on it

		return this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, `${ passId + kind }-${ renderObject.copy }-${ material.side }`, kind );

	}

	/**
	 * Returns a chain map for the given pass ID.
	 *
	 * @param {string} [passId='default'] - The pass ID.
	 * @return {ChainMap} The chain map.
	 */
	getChainMap( passId = 'default' ) {

		return this._chainMaps[ passId ] || ( this._chainMaps[ passId ] = new ChainMap() );

	}

	/**
	 * Frees internal resources.
	 */
	dispose() {

		for ( const renderObject of this._renderObjects ) {

			renderObject.dispose();

		}

		this._renderObjects.clear();

		this._chainMaps = {};

	}

	/**
	 * Factory method for creating render objects with the given list of parameters.
	 *
	 * @param {NodeManager} nodes - Renderer component for managing nodes related logic.
	 * @param {Geometries} geometries - Renderer component for managing geometries.
	 * @param {Renderer} renderer - The renderer.
	 * @param {Object3D} object - The 3D object.
	 * @param {Material} material - The object's material.
	 * @param {Scene} scene - The scene the 3D object belongs to.
	 * @param {Camera} camera - The camera the object should be rendered with.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @param {ClippingContext} clippingContext - The clipping context.
	 * @param {string} [passId] - An optional ID for identifying the pass.
	 * @param {?number} [kind=null] - The kind of the object if the render object is shared with the object table.
	 * @return {RenderObject} The render object.
	 */
	createRenderObject( nodes, geometries, renderer, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId, kind = null ) {

		const chainMap = this.getChainMap( passId );

		const renderObject = new RenderObject( nodes, geometries, renderer, object, material, scene, camera, lightsNode, renderContext, clippingContext, kind );

		renderObject.onDispose = () => {

			this.geometries.deleteVertexState( renderObject );
			this.pipelines.delete( renderObject );
			this.bindings.deleteForRender( renderObject );
			this.nodes.delete( renderObject );

			chainMap.delete( renderObject.getChainArray() );

			this._renderObjects.delete( renderObject );

		};

		this._renderObjects.add( renderObject );

		return renderObject;

	}


}

export default RenderObjects;
