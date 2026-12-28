import { DynamicDrawUsage } from '../../constants.js';
import BindingsUse from './BindingsUse.js';
import ChainMap from './ChainMap.js';
import { CAST_SHADOW } from './ObjectTable.js';
import RenderObject from './RenderObject.js';

const _chainKeys = [ null, null, null, null ];
const _overrideChainKeys = [ null, null, null, null, null ];
const _materialKeys = [ null, null, null, null ];

// when to look for geometries that are not used anymore, see `_checkGeometries()`
const NEW_OBJECTS_PER_CHECK = 32;
const RENDER_CALLS_PER_CHECK = 60;

/**
 * Whether objects with the given attribute need their own render objects. An instanced attribute would be read with
 * the row of the object table, and a dynamic one is uploaded whenever an object changes, see `Attributes.update()`.
 *
 * @private
 * @param {BufferAttribute|InterleavedBufferAttribute} attribute - The attribute.
 * @return {boolean} Whether the objects can't share a render object or not.
 */
function isUnshareable( attribute ) {

	const buffer = attribute.isInterleavedBufferAttribute === true ? attribute.data : attribute;

	return buffer.isInstancedBufferAttribute === true || buffer.isInstancedInterleavedBuffer === true || buffer.usage === DynamicDrawUsage;

}

/**
 * Lets the renderer compare the values of a shared render object at its first use in an epoch, also if it was already
 * refreshed in this render call. The refresh itself can lead to a new epoch, for example because of a shadow map.
 *
 * @private
 * @param {RenderObject} renderObject - The render object.
 * @param {number} epoch - The current epoch.
 * @return {RenderObject} The render object.
 */
function startEpoch( renderObject, epoch ) {

	if ( renderObject.epoch !== epoch ) {

		renderObject.epoch = epoch;
		renderObject.renderId = - 1;

	}

	return renderObject;

}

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

		/**
		 * The render objects that were disposed, or whose geometry was disposed, during a render call. A draw call of an
		 * unfinished pass can still use their bindings.
		 *
		 * @private
		 * @type {Set<RenderObject>}
		 */
		this._unfinishedObjects = new Set();

		/**
		 * The render objects without a geometry that only keep a shader and a pipeline for the next geometry with
		 * their material, see `_free()`.
		 *
		 * @private
		 * @type {Map<string,RenderObject>}
		 */
		this._keptObjects = new Map();

		/**
		 * The number of shared render objects that were created since the last check of the geometries.
		 *
		 * @private
		 * @type {number}
		 * @default 0
		 */
		this._newObjects = 0;

		/**
		 * The number of render calls since the last check of the geometries.
		 *
		 * @private
		 * @type {number}
		 * @default 0
		 */
		this._renderCalls = 0;

		/**
		 * Whether there were new shared render objects before the last check of the geometries.
		 *
		 * @private
		 * @type {boolean}
		 * @default false
		 */
		this._needsAnotherCheck = false;

		/**
		 * Frees the shared render objects that are not used at the moment when the browser has collected their geometry.
		 *
		 * @private
		 * @type {FinalizationRegistry}
		 */
		this._registry = new FinalizationRegistry( ( renderObject ) => renderObject.onGeometryDispose() );

		/**
		 * The materials whose objects are drawn one by one, because their shader reads more of an object than the object
		 * table holds. There is a chain map for each kind of objects. Its keys (the render context, the lights node, the
		 * material of the pass and the one of the object) and its values (the state of the lights, the environment, the
		 * fog and the material) are everything this depends on. Only a custom node could make it depend on the geometry.
		 *
		 * @private
		 * @type {Array<ChainMap>}
		 */
		this._rejectedMaterials = [];

		/**
		 * How the bindings of the materials are used, by the pass ID of the shared render objects.
		 *
		 * @private
		 * @type {Object<string,ChainMap>}
		 */
		this._materialUses = {};

	}

	/**
	 * Must be called when the outermost render call is finished. Frees the render objects that were disposed in
	 * the meantime.
	 */
	finishRender() {

		if ( this._unfinishedObjects.size > 0 ) {

			for ( const renderObject of this._unfinishedObjects ) this._free( renderObject );

			this._unfinishedObjects.clear();

		}

		this._renderCalls ++;

		if ( this._newObjects >= NEW_OBJECTS_PER_CHECK || ( this._renderCalls >= RENDER_CALLS_PER_CHECK && ( this._newObjects > 0 || this._needsAnotherCheck === true ) ) ) {

			this._checkGeometries();

		}

	}

	/**
	 * A shared render object belongs to a geometry, so an object that gets one new geometry after the other leaves many of
	 * them behind. If the app forgets the geometries without a `dispose()`, they must not stay in memory. That's why the
	 * render objects that were not used since the last check let go of their geometry. If it is used again, only a few
	 * references have to be restored.
	 *
	 * Without new render objects, there is nothing that could pile up, so there are no checks either.
	 *
	 * @private
	 */
	_checkGeometries() {

		this._needsAnotherCheck = this._newObjects > 0;
		this._newObjects = 0;
		this._renderCalls = 0;

		for ( const renderObject of this._renderObjects ) {

			const { kind, geometry, renderId } = renderObject;

			if ( kind === null || geometry === null ) continue;

			if ( renderObject.checkedRenderId === renderId ) {

				this.geometries.deleteVertexState( renderObject );
				renderObject.forgetGeometry();
				this._registry.register( geometry, renderObject, renderObject );

			}

			renderObject.checkedRenderId = renderId;

		}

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
		renderObject.scene = scene;
		renderObject.camera = camera;

		// clipping and geometry updates

		renderObject.updateClipping( clippingContext );

		if ( renderObject.needsGeometryUpdate ) {

			if ( renderObject.geometry === null ) this._registry.unregister( renderObject );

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

			const use = objectTable.bindingsUse = renderObject.getUse();

			// nothing can change until the next epoch
			if ( renderObject.epoch === epoch && use.copy === 0 ) return renderObject.isShareable === true ? renderObject : null;

			renderObject.object = object;
			renderObject.camera = camera;

			// it can be drawn without an update, even if another epoch already uses its bindings

			if ( ( ( epoch === renderId && renderObject.tableVersion === objectTable.version ) || renderObject.getNodeBuilderState().isObserved === true ) &&
				renderObject.bindingsVersion === use.version && renderObject.getMonitor().isUnchanged( renderObject, renderId, epoch ) === true && renderObject.isShareable === true ) {

				if ( use.renderId !== renderId || use.isDrawn === false ) use.begin( renderId, epoch );

				renderObject.renderId = renderId;
				renderObject.epoch = epoch;

				return renderObject;

			}

			renderObject = this._update( renderObject, object, material, scene, camera, lightsNode, renderContext, clippingContext, passId + kind, kind );

		} else if ( this._isRejected( material, scene, lightsNode, renderContext, kind ) === true ) {

			renderObject = null;

		} else {

			renderObject = this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, passId + kind, kind );

		}

		// the shader of a new render object can read more of the object than the table holds

		if ( renderObject !== null && renderObject.epoch === - 1 && this.nodes.readsObject( renderObject ) === true ) {

			// remember it for the other geometries with this material

			const objectMaterial = this.renderer._currentSourceMaterial || material;
			const chainMap = this._rejectedMaterials[ kind ] || ( this._rejectedMaterials[ kind ] = new ChainMap() );

			chainMap.set( [ renderContext, lightsNode, material, objectMaterial ], this.nodes.getCacheKey( scene, lightsNode ) + objectMaterial.version );

			// and for the other materials with this shader

			this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, passId ).getNodeBuilderState().readsObject = true;

			renderObject.dispose();
			renderObject = null;

		}

		renderItem.renderObject = renderObject;

		if ( renderObject === null ) return null;

		renderObject.passId = passId;

		// `getVertexBuffers()` still has the old buffers after an attribute was replaced

		const index = renderObject.getIndex();

		renderObject.isShareable = renderObject.getAttributes().some( isUnshareable ) === false && ( index === null || isUnshareable( index ) === false );

		if ( renderObject.isShareable === false ) {

			renderObject.renderId = renderId;
			renderObject.epoch = epoch;

			return null;

		}

		const use = objectTable.bindingsUse = renderObject.getUse();

		use.begin( renderId, epoch );

		if ( use.copy === 0 ) return startEpoch( renderObject, epoch );

		renderObject.epoch = epoch;

		// a draw call already uses the bindings with other values, so they can't be updated anymore. a callback can change
		// the side without a new version of the material, but the shader depends on it

		const copy = this.get( object, material, scene, camera, lightsNode, renderContext, clippingContext, `${ passId + kind }-${ use.copy }-${ material.side }`, kind );

		return startEpoch( copy, epoch );

	}

	/**
	 * Whether the objects with the given material have to be drawn one by one, see `_rejectedMaterials`.
	 *
	 * @private
	 * @param {Material} material - The material.
	 * @param {Scene} scene - The scene.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @param {number} kind - The kind of the objects.
	 * @return {boolean} Whether the material was rejected or not.
	 */
	_isRejected( material, scene, lightsNode, renderContext, kind ) {

		const chainMap = this._rejectedMaterials[ kind ];

		if ( chainMap === undefined ) return false;

		const objectMaterial = this.renderer._currentSourceMaterial || material;

		_materialKeys[ 0 ] = renderContext;
		_materialKeys[ 1 ] = lightsNode;
		_materialKeys[ 2 ] = material;
		_materialKeys[ 3 ] = objectMaterial;

		const rejectedState = chainMap.get( _materialKeys );

		_materialKeys.fill( null );

		return rejectedState !== undefined && rejectedState === this.nodes.getCacheKey( scene, lightsNode ) + objectMaterial.version;

	}

	/**
	 * Returns how the bindings of a material are used in a pass.
	 *
	 * @private
	 * @param {string} passId - The ID of the pass, with the kind of the objects and the copy.
	 * @param {Material} material - The material.
	 * @param {LightsNode} lightsNode - The lights node.
	 * @param {RenderContext} renderContext - The render context.
	 * @return {BindingsUse} The state.
	 */
	_getMaterialUse( passId, material, lightsNode, renderContext ) {

		const chainMap = this._materialUses[ passId ] || ( this._materialUses[ passId ] = new ChainMap() );

		_materialKeys[ 0 ] = renderContext;
		_materialKeys[ 1 ] = lightsNode;
		_materialKeys[ 2 ] = material;
		_materialKeys[ 3 ] = this.renderer._currentSourceMaterial || material; // a shadow pass takes some values from it

		let use = chainMap.get( _materialKeys );

		if ( use === undefined ) chainMap.set( _materialKeys, use = new BindingsUse() );

		_materialKeys.fill( null );

		return use;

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

		this.finishRender();

		this._renderObjects.clear();

		this._chainMaps = {};
		this._rejectedMaterials = [];
		this._materialUses = {};

	}

	/**
	 * Frees the resources of a disposed render object. If only the geometry was disposed, it keeps the shader and the
	 * pipeline until the material is disposed, because the next geometry with the material needs them again. The next
	 * one that is kept for the same purpose replaces it. They would pile up otherwise, because each new light leads to
	 * another shader, which also keeps the light and its scene in memory.
	 *
	 * @private
	 * @param {RenderObject} renderObject - The render object.
	 */
	_free( renderObject ) {

		this.geometries.deleteVertexState( renderObject );
		this.bindings.deleteForRender( renderObject );

		if ( this._renderObjects.has( renderObject ) === true ) {

			renderObject.release();

			const { slot } = renderObject;
			const keptObject = this._keptObjects.get( slot );

			this._keptObjects.set( slot, renderObject );

			if ( keptObject !== undefined ) keptObject.dispose();

			return;

		}

		if ( this._keptObjects.get( renderObject.slot ) === renderObject ) this._keptObjects.delete( renderObject.slot );


		this.pipelines.delete( renderObject );
		this.nodes.delete( renderObject );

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

		renderObject.onRelease = () => {

			chainMap.delete( renderObject.getChainArray() );

			this._registry.unregister( renderObject );

			if ( this.renderer._openRenderCalls > 0 ) this._unfinishedObjects.add( renderObject );
			else this._free( renderObject );

		};

		renderObject.onDispose = () => {

			this._renderObjects.delete( renderObject );

			renderObject.onRelease();

		};

		this._renderObjects.add( renderObject );

		if ( kind !== null ) {

			const { _sourceMaterial, initialGeometryCacheKey } = renderObject;

			renderObject.slot = `${ passId }-${ material.id }-${ _sourceMaterial !== null ? _sourceMaterial.id : '' }-${ renderContext.id }-${ initialGeometryCacheKey }`;

			renderObject.materialUse = this._getMaterialUse( passId, material, lightsNode, renderContext );

			this._newObjects ++;

		}

		return renderObject;

	}


}

export default RenderObjects;
