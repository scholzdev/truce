import TextureNode from './TextureNode.js';
import { objectIndex } from '../core/IndexNode.js';
import { FloatType, RGBAFormat } from '../../constants.js';
import { DataTexture } from '../../textures/DataTexture.js';
import { renderGroup } from '../core/UniformGroupNode.js';
import { Fn, If, ivec2, mat3, mat4, vec4 } from '../tsl/TSLBase.js';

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
 * The matrices in one line of the texture with the motion of the objects.
 *
 * @private
 * @type {number}
 */
export const MATRICES_PER_LINE = 256;

let _emptyTexture = null;

/**
 * A texture with values of the objects of a render call, see {@link ObjectTable} and {@link ShadowMotionTable}.
 * The renderer replaces its value before every render call.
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

		super( ObjectTableNode.getEmptyTexture(), ivec2( 0 ) );

		this.name = 'objectTable';
		this.sampler = false;
		this.groupNode = renderGroup;

	}

	/**
	 * Returns the texture for render calls without values. It has the format of the others.
	 *
	 * @return {DataTexture} The texture.
	 */
	static getEmptyTexture() {

		if ( _emptyTexture === null ) {

			_emptyTexture = new DataTexture( new Float32Array( 4 ), 1, 1, RGBAFormat, FloatType );
			_emptyTexture.needsUpdate = true;

		}

		return _emptyTexture;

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

/**
 * The texture with the motion of the objects, see {@link ShadowMotionTable}.
 *
 * @private
 * @augments ObjectTableNode
 */
export class MotionTableNode extends ObjectTableNode {

	static get type() {

		return 'MotionTableNode';

	}

	/**
	 * Constructs a new motion table node.
	 */
	constructor() {

		super();

		this.name = 'motionTable';

	}

}

/**
 * Creates the node that moves a point in world space from where the object is to where it was when a shadow map
 * was drawn, see {@link ShadowMotionTable}.
 *
 * @private
 * @param {Node<int>} firstMatrix - The index of the matrix of the first object, negative if no object has moved.
 * @return {Node<mat4>} The matrix.
 */
export const objectTableMotionMatrix = ( firstMatrix ) => Fn( ( { renderer } ) => {

	const matrix = mat4( vec4( 1, 0, 0, 0 ), vec4( 0, 1, 0, 0 ), vec4( 0, 0, 1, 0 ), vec4( 0, 0, 0, 1 ) ).toVar();

	If( firstMatrix.greaterThanEqual( 0 ), () => {

		const index = firstMatrix.add( objectIndex ).toConst();
		const x = index.mod( MATRICES_PER_LINE ).mul( 4 ).toConst();
		const y = index.div( MATRICES_PER_LINE ).toConst();
		const texel = ( i ) => renderer._motionTableNode.load( ivec2( x.add( i ), y ) );

		matrix.assign( mat4( texel( 0 ), texel( 1 ), texel( 2 ), texel( 3 ) ) );

	} );

	return matrix;

} )();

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
