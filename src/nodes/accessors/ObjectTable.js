import TextureNode from './TextureNode.js';
import { objectIndex } from '../core/IndexNode.js';
import { renderGroup } from '../core/UniformGroupNode.js';
import { Fn, ivec2, mat3, mat4 } from '../tsl/TSLBase.js';

/**
 * The texels of an object: the columns of its world matrix and of its normal matrix. The free component
 * of the first normal column holds the shift of its layer.
 *
 * @private
 * @type {number}
 */
export const TEXELS_PER_OBJECT = 7;

/**
 * The objects in one line of the texture.
 *
 * @private
 * @type {number}
 */
export const OBJECTS_PER_LINE = 128;

/**
 * The texture with the rows of the object table, see {@link ObjectTable}. The renderer replaces its value
 * before every render call.
 *
 * @private
 * @augments TextureNode
 */
export class ObjectTableNode extends TextureNode {

	static get type() {

		return 'ObjectTableNode';

	}

	/**
	 * Constructs a new object table node.
	 */
	constructor() {

		super( undefined, ivec2( 0 ) );

		this.name = 'objectTable';
		this.sampler = false;
		this.groupNode = renderGroup;

	}

	/**
	 * Overwritten because the rows are never flipped.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @param {Node<ivec2>} uvNode - The uv node to setup.
	 * @return {Node<ivec2>} The unchanged uv node.
	 */
	setupUV( builder, uvNode ) {

		return uvNode;

	}

}

const objectTexel = ( i ) => ( Fn( ( { renderer } ) => {

	const x = objectIndex.mod( OBJECTS_PER_LINE ).mul( TEXELS_PER_OBJECT ).add( i );
	const y = objectIndex.div( OBJECTS_PER_LINE );

	return renderer._objectTableNode.load( ivec2( x, y ) );

} ).once() )();

/**
 * The world matrix of an object that is drawn with the object table, see {@link ObjectTable}.
 *
 * @private
 * @type {Node<mat4>}
 */
export const objectTableWorldMatrix = /*@__PURE__*/ mat4( objectTexel( 0 ), objectTexel( 1 ), objectTexel( 2 ), objectTexel( 3 ) ).toVar( 'objectTableWorldMatrix' );

const normalColumn = /*@__PURE__*/ objectTexel( 4 );

/**
 * The normal matrix of an object that is drawn with the object table.
 *
 * @private
 * @type {Node<mat3>}
 */
export const objectTableNormalMatrix = /*@__PURE__*/ mat3( normalColumn.xyz, objectTexel( 5 ).xyz, objectTexel( 6 ).xyz ).toVar( 'objectTableNormalMatrix' );

/**
 * The depth shift of the layer of an object that is drawn with the object table.
 *
 * @private
 * @type {Node<float>}
 */
export const objectTableShift = /*@__PURE__*/ ( Fn( () => normalColumn.w ).once() )();
