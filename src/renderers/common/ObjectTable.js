import { FloatType, RGBAFormat } from '../../constants.js';
import { Matrix3 } from '../../math/Matrix3.js';
import { OBJECTS_PER_LINE, TEXELS_PER_OBJECT } from '../../nodes/accessors/ObjectTable.js';
import { textureMatrix } from '../../nodes/accessors/TextureNode.js';
import { getZLayerShift } from '../../nodes/accessors/ZLayer.js';
import { NodeUpdateType } from '../../nodes/core/constants.js';
import { Object3D } from '../../core/Object3D.js';
import { nthDecal } from '../../objects/Decal.js';
import { DataTexture } from '../../textures/DataTexture.js';

const FLOATS_PER_OBJECT = TEXELS_PER_OBJECT * 4;

// shortcut: more objects per render than a texture of 2048 lines can hold (the smallest limit of WebGL 2) are drawn
// one by one, split them into several textures if a scene needs more
const MAX_OBJECTS = OBJECTS_PER_LINE * 2048;

// The properties of an object that need a shader, a pipeline or a pass of their own.
const RECEIVE_SHADOW = 1;
const SHIFTED = 2;
const MIRRORED = 4;
export const CAST_SHADOW = 8;
export const PLAIN = 16;

// Every object of a shadow pass gives its values to the material of the pass, see `Renderer.renderObject()`.

const OVERRIDDEN_PROPERTIES = [ 'alphaMap', 'alphaTest', 'displacementMap', 'displacementScale', 'displacementBias' ];

const { onBeforeRender, onAfterRender, onBeforeShadow, onAfterShadow } = Object3D.prototype;

const _normalMatrix = /*@__PURE__*/ new Matrix3();

/**
 * Whether an object can call custom code while the scene is rendered.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @return {boolean} Whether the object has a callback or not.
 */
export function hasCallback( object ) {

	return object.onBeforeRender !== onBeforeRender || object.onAfterRender !== onAfterRender ||
		object.onBeforeShadow !== onBeforeShadow || object.onAfterShadow !== onAfterShadow;

}

/**
 * Whether the object table holds everything in which an object differs from other objects with the same
 * geometry and material.
 *
 * @private
 * @param {Object} renderItem - The render item.
 * @return {boolean} Whether the object can be drawn with the object table or not.
 */
function isPlainMesh( { object, geometry, clippingContext } ) {

	const { morphAttributes } = geometry;

	return object.isMesh === true && object.count === 1 && object.geometry === geometry &&
		object.isSkinnedMesh !== true && object.isInstancedMesh !== true && object.isBatchedMesh !== true &&
		object.static !== true && object.occlusionTest !== true && hasCallback( object ) === false &&
		( object.children.length === 0 || nthDecal( object, 0 ) === null ) &&
		geometry.isInstancedBufferGeometry !== true && geometry.indirect === null &&
		morphAttributes.position === undefined && morphAttributes.normal === undefined && morphAttributes.color === undefined &&
		clippingContext !== null && clippingContext.unionPlanes.length === 0 && clippingContext.intersectionPlanes.length === 0;

}

/**
 * Adds to the state of a node builder that reads the object table how the state depends on the drawn object.
 *
 * @private
 * @param {NodeBuilder} builder - The node builder.
 * @param {NodeBuilderState} state - The state of the node builder.
 * @param {NodeFrame} frame - The node frame of the object the shader was built for.
 */
export function analyzeObjectAccess( builder, state, frame ) {

	const { material, renderer } = frame;
	const { observer } = state;
	const isObserved = ( property ) => observer.refreshUniforms.includes( property ) && ( material.isShadowPassMaterial !== true || OVERRIDDEN_PROPERTIES.includes( property ) === false );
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
 * Holds the values that differ between the plain meshes of a render call: the world matrix, the normal matrix
 * and the shift of the layer. A draw call only selects its rows, so meshes with the same geometry and
 * material share their bindings, and neighbors in the render list become the instances of one draw call.
 *
 * @private
 */
class ObjectTable {

	/**
	 * Constructs a new object table.
	 *
	 * @param {NodeManager} nodes - Renderer component for managing nodes related logic.
	 */
	constructor( nodes ) {

		/**
		 * Renderer component for managing nodes related logic.
		 *
		 * @type {NodeManager}
		 */
		this.nodes = nodes;

		/**
		 * The texture with the rows.
		 *
		 * @type {?DataTexture}
		 * @default null
		 */
		this.texture = null;

		/**
		 * The world matrices of the rows in the precision of the objects.
		 *
		 * @type {Float64Array}
		 */
		this.matrices = new Float64Array( 0 );

		/**
		 * The kinds of the objects. Only objects of the same kind share a render object.
		 *
		 * @type {Uint8Array}
		 */
		this.kinds = new Uint8Array( 0 );

		/**
		 * The number of used rows.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.count = 0;

		/**
		 * Whether the current render call uses the table or not.
		 *
		 * @type {boolean}
		 * @default false
		 */
		this.enabled = false;

		/**
		 * The version of the rows. Several render calls can use the same rows, so each render object
		 * compares it with the version of its last refresh.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.version = 0;

		/**
		 * The first row that changed with the last write.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.firstChangedRow = 0;

		/**
		 * The last row that changed with the last write.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.lastChangedRow = 0;

		/**
		 * Whether custom code could change the objects after the rows were written or not.
		 *
		 * @type {boolean}
		 * @default false
		 */
		this.stale = false;

		/**
		 * The ID of the part of the render call in which no custom code runs. A callback can change materials,
		 * so they are checked again in each epoch, and draw calls of different epochs can't share changed bindings.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.epoch = 0;

		/**
		 * The render lists of the current render call.
		 *
		 * @type {Array<Array<Object>>}
		 */
		this.lists = [];

		/**
		 * The part of a render list that is drawn next, `null` for objects without the table.
		 *
		 * @type {?{list: Array<Object>, start: number, count: number, row: number, kind: number}}
		 * @default null
		 */
		this.run = null;

	}

	/**
	 * Writes the rows of all objects of a render call.
	 *
	 * @param {RenderList} renderList - The sorted render list.
	 * @param {number} [epoch=0] - The ID of the first epoch.
	 * @return {boolean} Whether the texture has to be uploaded or not.
	 */
	begin( renderList, epoch = 0 ) {

		const lists = this.lists = [ renderList.opaque, renderList.transparentDoublePass, renderList.transparent ];

		this.count = lists[ 0 ].length + lists[ 1 ].length + lists[ 2 ].length;
		this.enabled = this.count > 0 && this.count <= MAX_OBJECTS;
		this.stale = false;
		this.epoch = epoch;
		this.run = null;

		if ( this.enabled === false ) return false;

		this._ensureSize( this.count );

		let row = 0;
		let changed = false;

		for ( const list of lists ) {

			for ( let i = 0, l = list.length; i < l; i ++, row ++ ) {

				if ( this._writeRow( row, list[ i ] ) === true ) {

					if ( changed === false ) this.firstChangedRow = row;
					this.lastChangedRow = row;
					changed = true;

				}

			}

		}

		if ( changed === true ) this.version ++;

		return changed;

	}

	/**
	 * Returns the part of the texture that has to be uploaded after a write: the lines with changed rows,
	 * without the unused texels of a single line.
	 *
	 * @return {{image: Object, width: number, height: number, y: number}} The options for the texture update.
	 */
	getUpdate() {

		const { image } = this.texture;
		const y = Math.floor( this.firstChangedRow / OBJECTS_PER_LINE );
		const width = Math.min( image.width, this.count * TEXELS_PER_OBJECT );
		const height = Math.floor( this.lastChangedRow / OBJECTS_PER_LINE ) - y + 1;

		return { image: { data: image.data.subarray( y * image.width * 4 ), width, height }, width, height, y };

	}

	/**
	 * Returns the row of the first object of a render list.
	 *
	 * @param {Array<Object>} list - One of the lists of the current render call.
	 * @return {number} The row.
	 */
	getFirstRow( list ) {

		const { lists } = this;

		return list === lists[ 0 ] ? 0 : lists[ 0 ].length + ( list === lists[ 1 ] ? 0 : lists[ 1 ].length );

	}

	/**
	 * Returns the number of objects that can be drawn with the given one: its neighbors with the same geometry,
	 * material and kind.
	 *
	 * @param {Array<Object>} list - The render list.
	 * @param {number} start - The index of the first object.
	 * @param {number} row - The row of the first object.
	 * @return {number} The number of objects.
	 */
	getRunLength( list, start, row ) {

		const { geometry, material, group, clippingContext } = list[ start ];
		const { kinds } = this;
		const kind = kinds[ row ];

		let end = start + 1;

		for ( ; end < list.length; end ++ ) {

			const item = list[ end ];

			if ( item.geometry !== geometry || item.material !== material || item.group !== group || item.clippingContext !== clippingContext ||
				kinds[ row + end - start ] !== kind ) break;

		}

		return end - start;

	}

	/**
	 * Writes the rows of the current run again if custom code could change its objects.
	 *
	 * @return {{changed: boolean, valid: boolean}} Whether a row changed, and whether all objects are still of the same kind.
	 */
	updateRun() {

		const { list, start, count, row, kind } = this.run;

		let changed = false;
		let valid = true;

		for ( let i = 0; i < count; i ++ ) {

			if ( this._writeRow( row + i, list[ start + i ] ) === true ) {

				if ( changed === false ) this.firstChangedRow = row + i;
				this.lastChangedRow = row + i;
				changed = true;

			}

			if ( this.kinds[ row + i ] !== kind ) valid = false;

		}

		if ( changed === true ) this.version ++;

		return { changed, valid };

	}

	/**
	 * Frees internal resources.
	 */
	dispose() {

		if ( this.texture !== null ) this.texture.dispose();

	}

	/**
	 * Makes room for the given number of rows.
	 *
	 * @private
	 * @param {number} count - The number of rows.
	 */
	_ensureSize( count ) {

		if ( count <= this.kinds.length ) return;

		let lines = 1;
		while ( lines * OBJECTS_PER_LINE < count ) lines *= 2;

		const rows = lines * OBJECTS_PER_LINE;

		this.dispose();

		this.texture = new DataTexture( new Float32Array( rows * FLOATS_PER_OBJECT ), OBJECTS_PER_LINE * TEXELS_PER_OBJECT, lines, RGBAFormat, FloatType );
		this.texture.name = 'ObjectTable';
		this.texture.needsUpdate = true;

		this.matrices = new Float64Array( rows * 16 );
		this.kinds = new Uint8Array( rows );

	}

	/**
	 * Writes the row of an object.
	 *
	 * @private
	 * @param {number} row - The row.
	 * @param {Object} renderItem - The render item of the object.
	 * @return {boolean} Whether the row changed or not.
	 */
	_writeRow( row, renderItem ) {

		const { matrices, kinds } = this;

		// the shader of a material with nodes can depend on the object
		if ( isPlainMesh( renderItem ) === false || this.nodes.hasNodes( renderItem.material ) === true ) {

			kinds[ row ] &= MIRRORED;

			return false;

		}

		const { object } = renderItem;
		const { data } = this.texture.image;
		const elements = object.matrixWorld.elements;
		const matrixOffset = row * 16;
		const offset = row * FLOATS_PER_OBJECT;

		let kind = PLAIN | ( kinds[ row ] & MIRRORED );
		let changed = false;

		for ( let i = 0; i < 16; i ++ ) {

			if ( matrices[ matrixOffset + i ] !== elements[ i ] ) {

				changed = true;
				break;

			}

		}

		if ( changed === true ) {

			for ( let i = 0; i < 16; i ++ ) matrices[ matrixOffset + i ] = data[ offset + i ] = elements[ i ];

			const normal = _normalMatrix.getNormalMatrix( object.matrixWorld ).elements;

			for ( let i = 0, j = offset + 16; i < 9; i += 3, j += 4 ) {

				data[ j ] = normal[ i ];
				data[ j + 1 ] = normal[ i + 1 ];
				data[ j + 2 ] = normal[ i + 2 ];

			}

			kind = object.matrixWorld.determinantAffine() < 0 ? PLAIN | MIRRORED : PLAIN;

		}

		if ( object.receiveShadow ) kind |= RECEIVE_SHADOW;
		if ( object.castShadow === true ) kind |= CAST_SHADOW;

		if ( object._effectiveZLayer !== 0 && object._effectiveZLayer !== null ) {

			const shift = Math.fround( getZLayerShift( object ) );

			if ( data[ offset + 19 ] !== shift ) {

				data[ offset + 19 ] = shift;
				changed = true;

			}

			kind |= SHIFTED;

		}

		kinds[ row ] = kind;

		return changed;

	}

}

export default ObjectTable;
