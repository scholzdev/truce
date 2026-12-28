import { WebGLCoordinateSystem } from '../../constants.js';
import { getZLayer } from '../../core/Object3D.js';
import { uniform } from '../core/UniformNode.js';
import { Fn, vec4 } from '../tsl/TSLBase.js';
import { cameraProjectionMatrix } from './Camera.js';
import { objectTableShift } from './ObjectTable.js';

// The part of the distance between two layers. Half of it is the smallest value without a wrong pixel
// at 512 pixels, a field of view of 50 degrees and up to 85 degrees off the normal, see test/truce/measure.js.
// GPUs snap vertices to a grid of 1/256 pixel, so it depends on the resolution but not on the distance.
const STEP = 0.00028;

// The smallest depth between two layers of an orthographic camera, 8 steps of a 32 bit float next to 1.
const MIN_ORTHOGRAPHIC_STEP = 2 ** - 21;

/**
 * Returns the part of its distance by which an object is moved towards the camera. It walks to the
 * ancestors, because the objects of a recorded render bundle are not projected again.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @return {number} The shift.
 */
export const getZLayerShift = ( object ) => getZLayer( object ) * STEP;

const uniformShift = /*@__PURE__*/ uniform( 0 ).onObjectUpdate( ( { object } ) => getZLayerShift( object ) );

/**
 * The shift of the rendered object.
 *
 * @private
 * @type {Node<float>}
 */
const zLayerShift = /*@__PURE__*/ ( Fn( ( builder ) => {

	return builder.useObjectTable === true ? objectTableShift : uniformShift;

} ).once() )();

/**
 * Whether the shader of an object has to shift the depth. `WebGLRenderer` ignores layers.
 *
 * @private
 * @param {NodeBuilder|RenderObject} context - Has the 3D object, the material and the renderer.
 * @return {boolean} Whether the depth has to be shifted or not.
 */
export function hasZLayerShift( { object, material, renderer } ) {

	const zLayer = object._effectiveZLayer;

	return zLayer !== null && zLayer !== 0 && material.isShadowPassMaterial !== true && renderer.isWebGLRenderer !== true;

}

/**
 * Shifts the depth of a clip space position by the layer of the rendered object. The place on the
 * screen does not change.
 *
 * @private
 * @param {Node<vec4>} position - The position in clip space.
 * @param {Renderer} renderer - The renderer.
 * @return {Node<vec4>} The shifted position.
 */
export function shiftClipSpace( position, renderer ) {

	const column = ( i ) => cameraProjectionMatrix.element( i );
	const clip = position.toVar();

	// a point that moves towards a perspective camera changes only the constant part of its clip z, relative to w

	const perDistance = column( 3 ).element( 2 );
	const perspectiveZ = clip.z.add( perDistance.mul( zLayerShift ) );

	// an orthographic camera has no distance, so the height of the view is used instead. a layer can be smaller than
	// the precision of the depth then, if the camera sees far

	const slope = column( 2 ).element( 2 );
	const viewHeight = column( 1 ).element( 1 ).abs().reciprocal().mul( 2 );
	const perViewHeight = slope.abs().mul( viewHeight ).max( MIN_ORTHOGRAPHIC_STEP / STEP ).mul( slope.sign() );

	// its w is always 1, so the shift must not move a visible point out of the depth range, where the GPU clips it.
	// it gets smaller towards the end of the range, which keeps the order of the depths, and min() removes the rounding
	// error there. a point outside of the range keeps the whole shift, otherwise the visible part of its triangle loses it

	const minDepth = renderer.coordinateSystem === WebGLCoordinateSystem && renderer.reversedDepthBuffer !== true ? - 1 : 0;
	const shift = perViewHeight.mul( zLayerShift ).toVar();
	const size = shift.abs().toVar();
	const room = shift.greaterThan( 0 ).select( clip.z.oneMinus(), clip.z.sub( minDepth ) ).toVar();
	const limited = room.mul( size ).div( room.add( size ).max( 1e-20 ) ).min( room ).mul( shift.sign() );
	const orthographicZ = clip.z.add( room.greaterThanEqual( 0 ).select( limited, shift ) );

	const isOrthographic = column( 3 ).element( 3 ).equal( 1 );

	return vec4( clip.xy, isOrthographic.select( orthographicZ, perspectiveZ ), clip.w );

}

/**
 * Shifts a view z value like {@link shiftClipSpace}, for perspective cameras.
 *
 * @private
 * @param {Node<float>} viewZ - The view z value.
 * @return {Node<float>} The shifted value.
 */
export function shiftViewZ( viewZ ) {

	return viewZ.div( zLayerShift.add( 1 ) );

}
