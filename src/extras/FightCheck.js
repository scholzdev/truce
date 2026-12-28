import { FightEntry, FightFinder, describeFight, drain } from './FightFinder.js';

/**
 * Throws if surfaces of a scene would z-fight: they have overlapping triangles
 * on (nearly) the same plane which can be seen from the same side. The check runs
 * on the CPU and needs no renderer. The message is meant to be read by whoever has
 * to fix the scene code, and lists one line per fighting pair of meshes, and one per
 * mesh that fights with itself.
 *
 * `WebGPURenderer` throws an error for most of these pairs on its own, see {@link Renderer#checkFights}.
 * This check finds all of them without drawing, for example in a test.
 *
 * Not checked: meshes with different layers (see {@link Object3D#zLayer}), invisible
 * objects, materials with `polygonOffset` enabled or `depthTest` disabled, two materials
 * without `depthWrite`, surfaces that a shader moves, skinned meshes, and copies of a mesh at
 * the same place. Overlaps within one mesh or between its instances are only reported if they
 * are on the same plane, face the same side and can look different, which means that they have
 * several materials, textures, vertex or instance colors, nodes or transparency.
 *
 * @param {Object3D} scene - The scene (or sub tree) to check.
 * @param {number} [minGap=0.001] - Surfaces closer than this distance, in world units, fight.
 * @throws {Error} If at least one pair of surfaces fights.
 */
function assertNoFights( scene, minGap = 0.001 ) {

	scene.updateWorldMatrix( true, true );
	scene.updateMatrixWorld( true ); // some helpers place themselves in an override of this method

	const finder = new FightFinder( {
		gap: minGap,
		maxFights: 6, // the sides of a box
		accept: ( a, b ) => a.zLayer === null || b.zLayer === null || a.zLayer === b.zLayer
	} );

	const entries = [];

	// shortcut: skinned meshes are not checked, add them when a scene builds its surfaces that way.
	scene.traverseVisible( ( object ) => {

		if ( ! object.isMesh || object.isSkinnedMesh || ! object.geometry || ! object.material ) return;

		const entry = new FightEntry( object );
		entries.push( entry );
		drain( finder.update( entry ) );
		drain( finder.testSelf( entry ) );

	} );

	const pairs = [], inside = [], listed = new Set();

	for ( const entry of entries ) {

		listed.add( entry );

		if ( entry.selfFights.length > 0 ) {

			const fight = getFirst( entry.selfFights );
			const [ a, b ] = fight.items;
			const where = a === b ? 'two surfaces of the same mesh' : `its instances ${ b.instance } and ${ a.instance }`;

			inside.push( `- "${ getName( entry.object ) }", ${ where }: ${ describeFight( fight ) }` );

		}

		for ( const [ other, fights ] of entry.contacts ) {

			if ( listed.has( other ) ) continue;

			const fight = getFirst( fights );

			const items = fight.items[ 0 ].entry === entry ? fight.items : [ fight.items[ 1 ], fight.items[ 0 ] ];
			const [ a, b ] = items.map( ( { entry: { object }, instance } ) => `"${ getName( object ) }"${ instance !== - 1 ? ` (instance ${ instance })` : '' }` );

			pairs.push( `- ${ a } and ${ b }: ${ describeFight( fight ) }` );

		}

	}

	const messages = [];

	if ( pairs.length > 0 ) {

		messages.push( `${ pairs.length } pair(s) of meshes z-fight (surfaces closer than ${ minGap }):\n${ pairs.join( '\n' ) }\nTo fix a pair, give the mesh that should be visible a higher zLayer (poster.zLayer = 1 on wall.zLayer = 0, only for WebGPURenderer), make the smaller mesh a Decal child of the other one (wall.add( new Decal( { map } ) )), or move one of them at least ${ minGap } along the listed normal.` );

	}

	if ( inside.length > 0 ) {

		messages.push( `${ inside.length } mesh(es) z-fight with themselves:\n${ inside.join( '\n' ) }\nA layer cannot fix this, because it belongs to the whole mesh. Remove one of the surfaces, move it at least ${ minGap } along the listed normal, or make it a mesh of its own with a higher zLayer.` );

	}

	if ( messages.length > 0 ) throw new Error( `THREE.assertNoFights(): ${ messages.join( '\n' ) }` );

}

// The one that is seen best: two crates on a floor also fight at their bottoms.

function getFirst( fights ) {

	return fights.reduce( ( a, b ) => b.normal.y > a.normal.y + 0.5 ? b : a );

}

function getName( object ) {

	return object.name || `${ object.type } ${ object.uuid }`;

}

export { assertNoFights };
