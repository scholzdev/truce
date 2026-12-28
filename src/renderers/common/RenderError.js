import Node from '../../nodes/core/Node.js';
import NodeError from '../../nodes/core/NodeError.js';

/**
 * Describes an object in a way that lets its author find it.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @return {string} The description.
 */
export function describeObject( object ) {

	const { name, type, geometry, parent } = object;

	let text = type;

	if ( name ) text += ` "${ name }"`;
	else if ( geometry ) text += ` with a ${ geometry.type }`;

	if ( parent ) {

		if ( ! name ) text += `, children[ ${ parent.children.indexOf( object ) } ]`;

		text += ` in ${ parent.type }${ parent.name ? ` "${ parent.name }"` : '' }`;

	}

	return text;

}

/**
 * Describes something with a type and a name, like a material, a texture or a compute node.
 *
 * @private
 * @param {{type: string, name: string}} object - The object.
 * @return {string} The description.
 */
export function describe( { type, name } ) {

	return name ? `${ type } "${ name }"` : type;

}

/**
 * Returns the lines of code around an error.
 *
 * @private
 * @param {string} code - The code.
 * @param {number} line - The line of the error, the first one is 1.
 * @param {number} [column=0] - The column of the error, the first one is 1.
 * @return {string} The lines with their numbers.
 */
export function getCodeExcerpt( code, line, column = 0 ) {

	const lines = code.split( '\n' );
	const excerpt = [];

	for ( let i = Math.max( line - 4, 0 ); i < Math.min( line + 3, lines.length ); i ++ ) {

		const isError = i + 1 === line;
		const number = `${ isError ? '>' : ' ' } ${ i + 1 }: `;

		excerpt.push( number + lines[ i ] );

		if ( isError && column > 0 ) excerpt.push( ( number + lines[ i ].slice( 0, column - 1 ) ).replace( /[^\t]/g, ' ' ) + '^' );

	}

	return excerpt.join( '\n' );

}

/**
 * Returns what an error of a render object belongs to. It is gone when one of the sources has another version.
 *
 * @private
 * @param {RenderObject} renderObject - The render object.
 * @return {{place: string, sources: Array<Material>, versions: Array<number>}} The cause.
 */
export function getRenderCause( { object, material, _sourceMaterial } ) {

	const sources = _sourceMaterial ? [ _sourceMaterial, material ] : [ material ];
	const place = `\nObject: ${ describeObject( object ) }\nMaterial: ${ sources.map( describe ).join( ', drawn with ' ) }`;

	return { place, sources, versions: sources.map( ( { version } ) => version ) };

}

/**
 * Returns what an error of a compute node belongs to.
 *
 * @private
 * @param {ComputeNode} computeNode - The compute node.
 * @return {{place: string, sources: Array<ComputeNode>, versions: Array<number>}} The cause.
 */
export function getComputeCause( computeNode ) {

	const place = `\nCompute node: ${ computeNode.name ? `"${ computeNode.name }"` : 'without a name, see setName()' }`;

	return { place, sources: [ computeNode ], versions: [ computeNode.version ] };

}

/**
 * An error of the renderer that names the object and the material, or the compute node, that it belongs to.
 *
 * @private
 * @augments Error
 */
class RenderError extends Error {

	/**
	 * Constructs a new render error.
	 *
	 * @param {any} error - The original error.
	 * @param {string} place - The lines that say where it happened.
	 */
	constructor( error, place ) {

		let message = error instanceof Error ? error.message : String( error );

		if ( message.startsWith( 'THREE.' ) === false ) message = `THREE.Renderer: ${ message }`;

		message += place;

		if ( error instanceof NodeError && error.stackTrace === null && Node.captureStackTrace === false ) {

			message += '\nSet Node.captureStackTrace = true before the nodes are created, then this error tells the line of code.';

		}

		super( message, { cause: error } );

	}

	/**
	 * Returns an error that names the object and the material of a render object. If it already belongs to
	 * another one, for example of a nested render call, it stays as it is.
	 *
	 * @param {any} error - The original error.
	 * @param {RenderObject} renderObject - The render object.
	 * @return {RenderError} The error.
	 */
	static fromRenderObject( error, renderObject ) {

		return error instanceof RenderError ? error : new RenderError( error, getRenderCause( renderObject ).place );

	}

	/**
	 * Returns an error that names the object that can't be added to a render list.
	 *
	 * @param {any} error - The original error.
	 * @param {Object3D} scene - The rendered scene or 3D object.
	 * @return {RenderError} The error.
	 */
	static fromScene( error, scene ) {

		if ( error instanceof RenderError ) return error;

		let faulty = null;

		scene.traverse( ( object ) => {

			if ( faulty !== null || object.geometry === undefined ) return;

			if ( ! object.material ) {

				faulty = object;
				error = new Error( `THREE.Renderer: The material of an object is ${ object.material }.` );
				return;

			}

			try {

				if ( object.geometry.boundingSphere === null ) object.geometry.computeBoundingSphere();

			} catch ( _ ) {

				faulty = object; // this is the original error

			}

		} );

		return new RenderError( error, faulty !== null ? `\nObject: ${ describeObject( faulty ) }` : '' );

	}

	/**
	 * Returns an error that names a compute node.
	 *
	 * @param {any} error - The original error.
	 * @param {ComputeNode} computeNode - The compute node.
	 * @return {RenderError} The error.
	 */
	static fromComputeNode( error, computeNode ) {

		return error instanceof RenderError ? error : new RenderError( error, getComputeCause( computeNode ).place );

	}

}

export default RenderError;
