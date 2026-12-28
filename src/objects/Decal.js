import { Object3D } from '../core/Object3D.js';
import { Color } from '../math/Color.js';

/**
 * An image painted onto the surface of its parent mesh. Since the parent's shader
 * mixes it into the base color before lighting, it can not z-fight with the surface.
 *
 * A decal is a unit box in the local space of its parent. The image fills the local
 * `xy` plane of the box, `scale.z` defines how deep it projects and only faces whose
 * normal points towards the local `+z` axis of the decal are painted. Later children
 * paint over earlier ones. Can only be used with {@link WebGPURenderer}.
 *
 * To cover a face up to its edge, make the decal slightly larger than the face.
 * Otherwise antialiasing can show the face's own color along the edge.
 *
 * ```js
 * const poster = new TRUCE.Decal( { map, color: 0xffffff, opacity: 1 } );
 * poster.position.set( 0, 1, 0.5 );
 * poster.scale.set( 2, 1, 0.2 );
 * wall.add( poster );
 * ```
 *
 * @augments Object3D
 */
class Decal extends Object3D {

	/**
	 * Constructs a new decal.
	 *
	 * @param {Object} [parameters] - The decal parameters.
	 * @param {?Texture} [parameters.map=null] - The image of the decal.
	 * @param {number|Color|string} [parameters.color=0xffffff] - The color, multiplied with the map.
	 * @param {number} [parameters.opacity=1] - The opacity, multiplied with the alpha of the map.
	 */
	constructor( { map = null, color = 0xffffff, opacity = 1 } = {} ) {

		super();

		/**
		 * This flag can be used for type testing.
		 *
		 * @type {boolean}
		 * @readonly
		 * @default true
		 */
		this.isDecal = true;

		this.type = 'Decal';

		/**
		 * The image of the decal.
		 *
		 * @type {?Texture}
		 * @default null
		 */
		this.map = map;

		/**
		 * The color of the decal, multiplied with the map.
		 *
		 * @type {Color}
		 * @default (1,1,1)
		 */
		this.color = new Color( color );

		/**
		 * The opacity of the decal, multiplied with the alpha of the map.
		 *
		 * @type {number}
		 * @default 1
		 */
		this.opacity = opacity;

		this.addEventListener( 'added', () => {

			if ( this.parent.isMesh !== true ) {

				throw new Error( 'TRUCE.Decal: A decal is painted by the shader of its parent, which must be a mesh. Add the Decal to the mesh it should appear on.' );

			}

		} );

	}

	copy( source, recursive ) {

		super.copy( source, recursive );

		this.map = source.map;
		this.color.copy( source.color );
		this.opacity = source.opacity;

		return this;

	}

}

/**
 * Returns the n-th visible decal among the children of the given object.
 *
 * @private
 * @param {Object3D} object - The host object.
 * @param {number} n - The index among the visible decals.
 * @return {?Decal} The decal, or `null` if there are not that many.
 */
function nthDecal( object, n ) {

	const children = object.children;

	for ( let i = 0, l = children.length; i < l; i ++ ) {

		const child = children[ i ];

		if ( child.isDecal === true && child.visible === true && n -- === 0 ) return child;

	}

	return null;

}

export { Decal, nthDecal };
