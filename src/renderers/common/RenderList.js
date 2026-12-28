import { DoubleSide, LessDepth, LessEqualDepth, NormalBlending } from '../../constants.js';
import ObjectTable from './ObjectTable.js';
import { getPipelineOrder } from './Pipelines.js';

const _emptyArray = /*@__PURE__*/ Object.freeze( [] );

// the distance of a depth step is 41 % larger than the one before
const DEPTH_STEPS_PER_OCTAVE = 2;

const CUBE_FACES = 6;

const _places = /*@__PURE__*/ new Map();

const getObject = ( { object } ) => object;
const isItem = ( item ) => item !== null;

/**
 * Default sorting function for opaque render items. It makes neighbors of the items that the object table can
 * draw with one draw call, a batch. `RenderList._sortBatches()` then sorts the batches.
 *
 * @private
 * @function
 * @param {Object} a - The first render item.
 * @param {Object} b - The second render item.
 * @return {number} A numeric value which defines the sort order.
 */
function batchSortStable( a, b ) {

	if ( a.batch !== b.batch ) {

		if ( a.groupOrder !== b.groupOrder ) {

			return a.groupOrder - b.groupOrder;

		} else if ( a.renderOrder !== b.renderOrder ) {

			return a.renderOrder - b.renderOrder;

		} else if ( a.section !== b.section ) {

			return a.section - b.section;

		} else if ( a.zLayer !== b.zLayer ) {

			return a.zLayer - b.zLayer;

		} else if ( a.materialId !== b.materialId ) {

			return a.materialId - b.materialId;

		} else if ( a.variant !== b.variant ) {

			return a.variant - b.variant;

		}

	}

	return a.z !== b.z ? a.z - b.z : a.id - b.id || a.index - b.index;

}

/**
 * Default sorting function for the batches of opaque render items. The nearest ones come first, so that the
 * GPU can reject the hidden pixels of the others early. Among batches with a similar distance, the ones with the
 * same shader and the same material come one after the other, because it takes time to change them.
 *
 * @private
 * @function
 * @param {Object} a - The first batch.
 * @param {Object} b - The second batch.
 * @return {number} A numeric value which defines the sort order.
 */
function nearestSortStable( { nearest: a, start: startA, step: stepA, pipeline: pipelineA }, { nearest: b, start: startB, step: stepB, pipeline: pipelineB } ) {

	if ( a.groupOrder !== b.groupOrder ) {

		return a.groupOrder - b.groupOrder;

	} else if ( a.renderOrder !== b.renderOrder ) {

		return a.renderOrder - b.renderOrder;

	} else if ( a.section !== b.section ) {

		return a.section - b.section;

	} else if ( a.zLayer !== b.zLayer ) {

		return a.zLayer - b.zLayer;

	} else if ( stepA !== stepB ) {

		return stepA - stepB;

	} else if ( pipelineA !== pipelineB ) {

		return pipelineA - pipelineB;

	} else if ( a.materialId !== b.materialId ) {

		return a.materialId - b.materialId;

	} else if ( a.z !== b.z ) {

		return a.z - b.z;

	} else {

		return startA - startB;

	}

}

/**
 * Default sorting function for opaque render items if the order of all of them is visible, and if there are
 * occlusion queries. Their results depend on the objects in front being drawn first.
 *
 * @private
 * @function
 * @param {Object} a - The first render item.
 * @param {Object} b - The second render item.
 * @return {number} A numeric value which defines the sort order.
 */
function painterSortStable( a, b ) {

	if ( a.groupOrder !== b.groupOrder ) {

		return a.groupOrder - b.groupOrder;

	} else if ( a.renderOrder !== b.renderOrder ) {

		return a.renderOrder - b.renderOrder;

	} else if ( a.z !== b.z ) {

		return a.z - b.z;

	} else {

		return a.object._effectiveZLayer - b.object._effectiveZLayer || a.id - b.id;

	}

}

/**
 * Default sorting function for transparent render items.
 *
 * @private
 * @function
 * @param {Object} a - The first render item.
 * @param {Object} b - The second render item.
 * @return {number} A numeric value which defines the sort order.
 */
function reversePainterSortStable( a, b ) {

	if ( a.groupOrder !== b.groupOrder ) {

		return a.groupOrder - b.groupOrder;

	} else if ( a.renderOrder !== b.renderOrder ) {

		return a.renderOrder - b.renderOrder;

	} else if ( a.z !== b.z ) {

		return b.z - a.z;

	} else {

		return a.object._effectiveZLayer - b.object._effectiveZLayer || a.id - b.id;

	}

}

/**
 * Returns `true` if the given transparent material requires a double pass.
 *
 * @private
 * @function
 * @param {Material} material - The transparent material.
 * @return {boolean} Whether the given material requires a double pass or not.
 */
function needsDoublePass( material ) {

	const hasTransmission = material.transmission > 0 || ( material.transmissionNode && material.transmissionNode.isNode );

	return hasTransmission && material.side === DoubleSide && material.forceSinglePass === false;

}

/**
 * Returns `true` if the picture depends on the order in which objects with the given opaque material and
 * the objects around them are drawn.
 *
 * @private
 * @function
 * @param {Material} material - The opaque material.
 * @return {boolean} Whether the order is visible or not.
 */
function isOrderVisible( material ) {

	return material.depthTest === false || material.depthWrite === false || material.colorWrite === false || material.stencilWrite === true ||
		material.blending > NormalBlending || ( material.depthFunc !== LessEqualDepth && material.depthFunc !== LessDepth );

}

/**
 * Returns a number that differs between items of the same material which need different draw calls.
 *
 * @private
 * @function
 * @param {Object3D} object - The 3D object.
 * @param {BufferGeometry} geometry - The 3D object's geometry.
 * @param {?Object} group - The group of the geometry.
 * @return {number} The variant.
 */
function getVariant( object, geometry, group ) {

	const part = geometry.id * 64 + ( group !== null ? group.materialIndex % 64 : 0 );
	const isMirrored = object.matrixWorld.determinantAffine() < 0;

	return part * 8 + ( object.receiveShadow ? 1 : 0 ) + ( object.castShadow === true ? 2 : 0 ) + ( isMirrored ? 4 : 0 );

}

/**
 * Returns the depth step of a batch. The steps get larger with the distance.
 *
 * @private
 * @function
 * @param {Object} item - The nearest render item of the batch.
 * @param {Camera} camera - The camera.
 * @return {number} The depth step.
 */
function getDepthStep( { z }, { reversedDepth, projectionMatrix: { elements } } ) {

	if ( elements[ 10 ] === 0 ) return 0; // the projected z does not depend on the distance

	const depth = ( elements[ 14 ] - ( reversedDepth === true ? - z : z ) ) / elements[ 10 ];

	return Math.floor( Math.log2( Math.max( depth, 1e-3 ) ) * DEPTH_STEPS_PER_OCTAVE );

}

/**
 * Returns `true` if the given render items only differ in depth.
 *
 * @private
 * @function
 * @param {Object} a - The first render item.
 * @param {Object} b - The second render item.
 * @return {boolean} Whether the items belong to the same batch or not.
 */
function isSameBatch( a, b ) {

	return a.section === b.section && ( a.batch === b.batch || ( a.materialId === b.materialId && a.variant === b.variant && a.zLayer === b.zLayer &&
		a.renderOrder === b.renderOrder && a.groupOrder === b.groupOrder ) );

}

/**
 * When the renderer analyzes the scene at the beginning of a render call,
 * it stores 3D object for further processing in render lists. Depending on the
 * properties of a 3D objects (like their transformation or material state), the
 * objects are maintained in ordered lists for the actual rendering.
 *
 * Render lists are unique per scene and camera combination.
 *
 * @private
 * @augments Pipeline
 */
class RenderList {

	/**
	 * Constructs a render list.
	 *
	 * @param {Lighting} lighting - The lighting management component.
	 * @param {Scene} scene - The scene.
	 * @param {Camera} camera - The camera the scene is rendered with.
	 */
	constructor( lighting, scene, camera ) {

		/**
		 * 3D objects are transformed into render items and stored in this array.
		 *
		 * @type {Array<Object>}
		 */
		this.renderItems = [];

		/**
		 * The current render items index.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.renderItemsIndex = 0;

		/**
		 * A list with opaque render items.
		 *
		 * @type {Array<Object>}
		 */
		this.opaque = [];

		/**
		 * A list with transparent render items which require
		 * double pass rendering (e.g. transmissive objects).
		 *
		 * @type {Array<Object>}
		 */
		this.transparentDoublePass = [];

		/**
		 * A list with transparent render items.
		 *
		 * @type {Array<Object>}
		 */
		this.transparent = [];

		/**
		 * A list with transparent render bundle data.
		 *
		 * @type {Array<Object>}
		 */
		this.bundles = [];

		/**
		 * The lighting management component.
		 *
		 * @type {Lighting}
		 */
		this.lighting = lighting;

		/**
		 * The render list's lights node. This node is later
		 * relevant for the actual analytical light nodes which
		 * compute the scene's lighting in the shader.
		 *
		 * @type {LightsNode}
		 */
		this.lightsNode = lighting.getNode( scene );

		/**
		 * The scene's lights stored in an array. This array
		 * is used to setup the lights node.
		 *
		 * @type {Array<Light>}
		 */
		this.lightsArray = [];

		/**
		 * The scene.
		 *
		 * @type {Scene}
		 */
		this.scene = scene;

		/**
		 * The camera the scene is rendered with.
		 *
		 * @type {Camera}
		 */
		this.camera = camera;

		/**
		 * How many objects perform occlusion query tests.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.occlusionQueryCount = 0;

		/**
		 * The ID of the frame the render list was last used in.
		 *
		 * @type {number}
		 * @default -1
		 */
		this.frameId = - 1;

		/**
		 * The last object that was counted for occlusion query testing. Used to
		 * avoid counting an object more than once when it produces multiple render
		 * items (e.g. a mesh with multiple material groups), since such an object
		 * is covered by a single occlusion query.
		 *
		 * @private
		 * @type {?Object3D}
		 * @default null
		 */
		this._lastOcclusionObject = null;

		/**
		 * The opaque items of the last frame in the order in which they were pushed.
		 *
		 * @private
		 * @type {Array<Object>}
		 */
		this._pushedItems = [];

		/**
		 * The opaque items of the last frame, sorted into batches.
		 *
		 * @private
		 * @type {Array<Object>}
		 */
		this._sortedItems = [];

		/**
		 * The objects of the sorted opaque items of the last frame, `null` as long as the same objects are pushed again.
		 *
		 * @private
		 * @type {?Array<Object3D>}
		 * @default null
		 */
		this._sortedObjects = null;

		/**
		 * The parts of the sorted opaque items that can be drawn with one draw call. They are reused.
		 *
		 * @private
		 * @type {Array<{nearest: Object, start: number, end: number}>}
		 */
		this._batches = [];

		/**
		 * The batches of the last frame, sorted front to back.
		 *
		 * @private
		 * @type {Array<{nearest: Object, start: number, end: number}>}
		 */
		this._sortedBatches = [];

		/**
		 * The opaque items with a visible order. The array is reused.
		 *
		 * @private
		 * @type {Array<Object>}
		 */
		this._orderedItems = [];

		/**
		 * The object tables, see {@link RenderList#getObjectTable}.
		 *
		 * @private
		 * @type {Map<number, ObjectTable>}
		 */
		this._objectTables = new Map();

	}

	/**
	 * This method is called right at the beginning of a render call
	 * before the scene is analyzed. It prepares the internal data
	 * structures for the upcoming render lists generation.
	 *
	 * @return {RenderList} A reference to this render list.
	 */
	begin() {

		this.renderItemsIndex = 0;

		this.opaque.length = 0;
		this.transparentDoublePass.length = 0;
		this.transparent.length = 0;
		this.bundles.length = 0;

		this.lightsArray.length = 0;

		this.occlusionQueryCount = 0;

		this._sortedObjects = null; // a list that is sorted in another way does not use it

		return this;

	}

	/**
	 * Returns a render item for the giving render item state. The state is defined
	 * by a series of object-related parameters.
	 *
	 * The method avoids object creation by holding render items and reusing them in
	 * subsequent render calls (just with different property values).
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {BufferGeometry} geometry - The 3D object's geometry.
	 * @param {Material} material - The 3D object's material.
	 * @param {number} groupOrder - The current group order.
	 * @param {number} z - Th 3D object's depth value (z value in clip space).
	 * @param {?number} group - {?Object} group - Only relevant for objects using multiple materials. This represents a group entry from the respective `BufferGeometry`.
	 * @param {ClippingContext} clippingContext - The current clipping context.
	 * @return {Object} The render item.
	 */
	getNextRenderItem( object, geometry, material, groupOrder, z, group, clippingContext ) {

		const zLayer = object._effectiveZLayer || 0; // the meshes of a drawing pipeline can have none

		// items with a visible order are sorted by depth only, and no batch crosses them, see `_setSections()`

		const hasVisibleOrder = isOrderVisible( material );
		const materialId = hasVisibleOrder ? Infinity : material.id;
		const variant = hasVisibleOrder ? 0 : getVariant( object, geometry, group );

		let renderItem = this.renderItems[ this.renderItemsIndex ];

		if ( renderItem === undefined ) {

			renderItem = {
				index: this.renderItemsIndex,
				id: object.id,
				object: object,
				geometry: geometry,
				material: material,
				groupOrder: groupOrder,
				renderOrder: object.renderOrder,
				z: z,
				zLayer: zLayer,
				materialId: materialId,
				variant: variant,
				section: 0,
				batch: this.renderItemsIndex,
				group: group,
				clippingContext: clippingContext,
				renderObject: null // the shared render object of the last draw call, see `RenderObjects.getShared()`
			};

			this.renderItems[ this.renderItemsIndex ] = renderItem;

		} else {

			// the items get other objects from here on, so this is the last chance to remember the order

			if ( renderItem.object !== object && this._sortedObjects === null ) this._sortedObjects = this._sortedItems.map( getObject );

			// a render object of another geometry or material can't be used again, it would only keep removed objects in memory

			if ( renderItem.geometry !== geometry || renderItem.material !== material ) renderItem.renderObject = null;

			renderItem.id = object.id;
			renderItem.object = object;
			renderItem.geometry = geometry;
			renderItem.material = material;
			renderItem.groupOrder = groupOrder;
			renderItem.renderOrder = object.renderOrder;
			renderItem.z = z;
			renderItem.zLayer = zLayer;
			renderItem.materialId = materialId;
			renderItem.variant = variant;
			renderItem.section = 0;
			renderItem.batch = this.renderItemsIndex;
			renderItem.group = group;
			renderItem.clippingContext = clippingContext;

		}

		// neighbors that only differ in depth share a number, which makes sorting them cheap

		if ( this.renderItemsIndex > 0 ) {

			const previous = this.renderItems[ this.renderItemsIndex - 1 ];

			if ( isSameBatch( previous, renderItem ) ) renderItem.batch = previous.batch;

		}

		this.renderItemsIndex ++;

		return renderItem;

	}

	/**
	 * Pushes the given object as a render item to the internal render lists.
	 * The selected lists depend on the object properties.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {BufferGeometry} geometry - The 3D object's geometry.
	 * @param {Material} material - The 3D object's material.
	 * @param {number} groupOrder - The current group order.
	 * @param {number} z - Th 3D object's depth value (z value in clip space).
	 * @param {?number} group - {?Object} group - Only relevant for objects using multiple materials. This represents a group entry from the respective `BufferGeometry`.
	 * @param {ClippingContext} clippingContext - The current clipping context.
	 */
	push( object, geometry, material, groupOrder, z, group, clippingContext ) {

		// with a reversed depth buffer the projected z is inverted

		if ( this.camera.reversedDepth === true ) z = - z;

		const renderItem = this.getNextRenderItem( object, geometry, material, groupOrder, z, group, clippingContext );

		if ( object.occlusionTest === true && this._lastOcclusionObject !== object ) {

			this.occlusionQueryCount ++;
			this._lastOcclusionObject = object;

		}

		if ( material.transparent === true || material.transmission > 0 ||
			( material.transmissionNode && material.transmissionNode.isNode ) ||
			( material.backdropNode && material.backdropNode.isNode ) ) {

			if ( needsDoublePass( material ) ) this.transparentDoublePass.push( renderItem );

			this.transparent.push( renderItem );

		} else {

			this.opaque.push( renderItem );

		}

	}

	/**
	 * Inserts the given object as a render item at the start of the internal render lists.
	 * The selected lists depend on the object properties.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {BufferGeometry} geometry - The 3D object's geometry.
	 * @param {Material} material - The 3D object's material.
	 * @param {number} groupOrder - The current group order.
	 * @param {number} z - Th 3D object's depth value (z value in clip space).
	 * @param {?number} group - {?Object} group - Only relevant for objects using multiple materials. This represents a group entry from the respective `BufferGeometry`.
	 * @param {ClippingContext} clippingContext - The current clipping context.
	 */
	unshift( object, geometry, material, groupOrder, z, group, clippingContext ) {

		const renderItem = this.getNextRenderItem( object, geometry, material, groupOrder, z, group, clippingContext );

		if ( material.transparent === true || material.transmission > 0 ||
			( material.transmissionNode && material.transmissionNode.isNode ) ||
			( material.backdropNode && material.backdropNode.isNode ) ) {

			if ( needsDoublePass( material ) ) this.transparentDoublePass.unshift( renderItem );

			this.transparent.unshift( renderItem );

		} else {

			this.opaque.unshift( renderItem );

		}

	}

	/**
	 * Pushes render bundle group data into the render list.
	 *
	 * @param {Object} group - Bundle group data.
	 */
	pushBundle( group ) {

		this.bundles.push( group );

	}

	/**
	 * Pushes a light into the render list.
	 *
	 * @param {Light} light - The light.
	 */
	pushLight( light ) {

		this.lightsArray.push( light );

	}

	/**
	 * Sorts the internal render lists.
	 *
	 * @param {?function(any, any): number} customOpaqueSort - A custom sort function for opaque objects.
	 * @param {?function(any, any): number} customTransparentSort -  A custom sort function for transparent objects.
	 * @param {boolean} [hasDepthBuffer=true] - Whether the objects are drawn with a depth buffer or not. Without one, the order of all opaque objects is visible.
	 */
	sort( customOpaqueSort, customTransparentSort, hasDepthBuffer = true ) {

		if ( this.opaque.length > 1 ) {

			const { overrideMaterial } = this.scene;
			const isOrdered = this.occlusionQueryCount > 0 || hasDepthBuffer === false || ( overrideMaterial && isOrderVisible( overrideMaterial ) );

			if ( customOpaqueSort || isOrdered ) this.opaque.sort( customOpaqueSort || painterSortStable );
			else this._sortBatches();

		}

		if ( this.transparentDoublePass.length > 1 ) this.transparentDoublePass.sort( customTransparentSort || reversePainterSortStable );
		if ( this.transparent.length > 1 ) this.transparent.sort( customTransparentSort || reversePainterSortStable );

	}

	/**
	 * Items with a visible order divide the list by depth. They are drawn after the items in front of them and
	 * before the ones behind them, so a batch only joins the items of one section.
	 *
	 * @private
	 */
	_setSections() {

		const { opaque, _orderedItems: ordered } = this;

		ordered.length = 0;

		for ( let i = 0, l = opaque.length; i < l; i ++ ) if ( opaque[ i ].materialId === Infinity ) ordered.push( opaque[ i ] );

		if ( ordered.length === 0 ) return;

		ordered.sort( painterSortStable );

		for ( let i = 0, l = ordered.length; i < l; i ++ ) ordered[ i ].section = i + 0.5;

		for ( let i = 0, l = opaque.length; i < l; i ++ ) {

			const item = opaque[ i ];

			if ( item.materialId === Infinity ) continue;

			let start = 0;
			let end = ordered.length;

			while ( start < end ) {

				const middle = ( start + end ) >> 1;

				if ( ( painterSortStable( ordered[ middle ], item ) || ordered[ middle ].index - item.index ) < 0 ) start = middle + 1;
				else end = middle;

			}

			item.section = start;

		}

		ordered.length = 0;

	}

	/**
	 * Sorts the opaque render items into batches and the batches front to back. Both sorts start with the order
	 * of the last frame, because an almost sorted array sorts in linear time.
	 *
	 * @private
	 */
	_sortBatches() {

		const { opaque, _pushedItems: pushed, _batches: batches } = this;

		this._setSections();

		if ( this._sortedObjects !== null || opaque.length !== pushed.length || opaque.some( ( item, i ) => item !== pushed[ i ] ) ) {

			this._pushedItems = opaque.slice();
			this._sortedItems = this._getLastOrder();

		}

		const items = this._sortedItems.sort( batchSortStable );

		let batch = null;
		let count = 0;

		for ( let i = 0, l = items.length; i < l; i ++ ) {

			const item = items[ i ];

			if ( batch === null || item.materialId === Infinity || isSameBatch( batch.nearest, item ) === false ) {

				if ( count === batches.length ) batches.push( { nearest: null, start: 0, end: 0, step: 0, pipeline: 0 } );

				batch = batches[ count ++ ];
				batch.nearest = item;
				batch.start = i;
				batch.step = getDepthStep( item, this.camera );
				batch.pipeline = getPipelineOrder( item.material );

			}

			batch.end = i + 1;

		}

		if ( this._sortedBatches.length !== count ) this._sortedBatches = batches.slice( 0, count );

		let index = 0;

		for ( const { start, end } of this._sortedBatches.sort( nearestSortStable ) ) {

			for ( let i = start; i < end; i ++ ) opaque[ index ++ ] = items[ i ];

		}

	}

	/**
	 * Returns the opaque render items in the order in which their objects were drawn in the last frame, followed by
	 * the ones that were not in view.
	 *
	 * @private
	 * @return {Array<Object>} The render items.
	 */
	_getLastOrder() {

		const { opaque } = this;
		const objects = this._sortedObjects || this._sortedItems.map( getObject );

		for ( let i = 0, l = objects.length; i < l; i ++ ) _places.set( objects[ i ], i );

		const known = new Array( objects.length ).fill( null );
		const others = [];

		for ( let i = 0, l = opaque.length; i < l; i ++ ) {

			const item = opaque[ i ];
			const place = _places.get( item.object );

			// an object with several materials has several items

			if ( place !== undefined && known[ place ] === null ) known[ place ] = item;
			else others.push( item );

		}

		_places.clear();
		this._sortedObjects = null;

		return known.filter( isItem ).concat( others );

	}

	/**
	 * Returns the object table for the current view. Each view has its own one, so that the rows of objects that stand
	 * still are only uploaded once. The faces of a cube see different objects with the same camera, and a nested render
	 * call must not overwrite the rows of the outer one.
	 *
	 * @param {NodeManager} nodes - Renderer component for managing nodes related logic.
	 * @param {number} callDepth - The call depth of the renderer.
	 * @param {number} activeCubeFace - The active cube face, or the layer of another render target.
	 * @return {ObjectTable} The object table.
	 */
	getObjectTable( nodes, callDepth, activeCubeFace ) {

		// a target can have hundreds of layers, so they share a few tables

		const key = callDepth * CUBE_FACES + activeCubeFace % CUBE_FACES;

		let objectTable = this._objectTables.get( key );

		if ( objectTable === undefined ) {

			objectTable = new ObjectTable( nodes );
			this._objectTables.set( key, objectTable );

		}

		return objectTable;

	}

	/**
	 * This method performs finalizing tasks right after the render lists
	 * have been generated.
	 */
	finish() {

		// update lights

		this.lightsNode.setLights( this.lighting.enabled ? this.lightsArray : _emptyArray );

		// Clear references from inactive renderItems in the list

		for ( let i = this.renderItemsIndex, il = this.renderItems.length; i < il; i ++ ) {

			const renderItem = this.renderItems[ i ];

			if ( renderItem.id === null ) break;

			resetRenderItem( renderItem );

		}

		this._lastOcclusionObject = null;

	}

	/**
	 * This method is called when the render list has become inactive.
	 */
	clear() {

		// Clear all references from the render items so scene objects
		// are not retained when the render list is not used anymore.

		for ( let i = 0, il = this.renderItems.length; i < il; i ++ ) {

			const renderItem = this.renderItems[ i ];

			if ( renderItem.id === null ) break;

			resetRenderItem( renderItem );

		}

		this.opaque.length = 0;
		this.transparentDoublePass.length = 0;
		this.transparent.length = 0;
		this.bundles.length = 0;

		this._sortedObjects = null;

		for ( const objectTable of this._objectTables.values() ) objectTable.dispose();

		this._objectTables.clear();

	}

}

function resetRenderItem( renderItem ) {

	renderItem.id = null;
	renderItem.object = null;
	renderItem.geometry = null;
	renderItem.material = null;
	renderItem.groupOrder = null;
	renderItem.renderOrder = null;
	renderItem.z = null;
	renderItem.zLayer = null;
	renderItem.materialId = null;
	renderItem.variant = null;
	renderItem.section = null;
	renderItem.batch = null;
	renderItem.group = null;
	renderItem.clippingContext = null;
	renderItem.renderObject = null;

}

export default RenderList;
