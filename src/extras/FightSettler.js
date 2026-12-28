import { getZLayer } from '../core/Object3D.js';
import { FightEntry, FightFinder, drain, isSameMaterial } from './FightFinder.js';

// Half a layer is the smallest part that keeps two surfaces apart, see ZLayer.js.
const STEP = 0.5;

// The levels stay below this number of layers if possible. A mesh that is in front of too many others for it gets the
// lowest free one instead, so that a row of overlapping tiles does not climb towards the camera.
const MAX_OFFSET = 2;

// A mesh that moves forward takes along what is this close in front of it, for example a pane of glass.
const REACH = 0.02;

const MAX_CONTACTS = 64;

/**
 * Gives meshes different layers if they are on the same plane and have the same layer, so that they do not flicker. The
 * one with the higher `renderOrder` gets in front, a transparent one, or the smaller one.
 *
 * This is made for loaded models: many of them consist of parts that touch each other, and {@link Renderer#checkFights}
 * throws an error for them. For your own objects, it is better to decide yourself which one is in front.
 *
 * ```js
 * const { scene: model } = await loader.loadAsync( 'car.glb' );
 * model.zLayer = 0;
 * settleFights( model );
 * scene.add( model );
 * ```
 *
 * The meshes must be at their places, relative to each other. Skinned meshes are not checked, and a mesh that
 * flickers with itself can not be fixed by a layer.
 *
 * @param {Object3D} object - The object whose descendants are checked. It gets layer 0 if it has none.
 * @return {Array<Mesh>} The meshes that got another layer.
 */
function settleFights( object ) {

	object.updateWorldMatrix( true, true );
	object.updateMatrixWorld( true ); // some helpers place themselves in an override of this method

	if ( object.isScene !== true && getZLayer( object ) === null ) object.zLayer = 0;

	const finder = new FightFinder( {
		gap: REACH,
		strict: true,
		maxContacts: MAX_CONTACTS,
		accept: ( a, b ) => Math.abs( a.zLayer - b.zLayer ) <= MAX_OFFSET,
		onNear: ( front, back ) => {

			front.behind.add( back );
			back.inFront.add( front );

		}
	} );

	const entries = [];

	object.traverseVisible( ( mesh ) => {

		if ( ! mesh.isMesh || mesh.isSkinnedMesh || ! mesh.geometry || ! mesh.material || Number.isFinite( getZLayer( mesh ) ) === false ) return;

		const entry = new FightEntry( mesh );
		entry.behind = new Set(); // what is close behind it
		entry.inFront = new Set();
		entry.level = entry.zLayer;
		entries.push( entry );
		drain( finder.update( entry ) );

	} );

	// everything that is connected with a fight

	const connected = new Set( entries.filter( ( entry ) => getOpponents( entry ).length > 0 ) );

	for ( const entry of connected ) {

		for ( const other of [ ...entry.contacts.keys(), ...entry.behind, ...entry.inFront ] ) connected.add( other );

	}

	// what is drawn last gets in front, and otherwise the smaller one

	const order = Array.from( connected );

	for ( const entry of order ) {

		entry.transparent = [ entry.material ].flat().every( ( material ) => material?.transparent === true );
		entry.rank = Math.round( Math.log2( entry.size ) * 100 ); // rotations round the size

	}

	order.sort( ( a, b ) => a.zLayer - b.zLayer || a.object.renderOrder - b.object.renderOrder || a.transparent - b.transparent || b.rank - a.rank || a.object.id - b.object.id );
	order.forEach( ( entry, i ) => entry.place = i );

	// meshes can be in front of each other in a circle and push each other up to the limit. then only the fights count

	if ( setLevels( order, true ) === false ) setLevels( order, false );

	const settled = order.filter( ( { level, zLayer } ) => level !== zLayer );

	for ( const { object: mesh, level } of settled ) {

		// its children keep their layer

		for ( const child of mesh.children ) if ( child.zLayer === null ) child.zLayer = getZLayer( child );

		mesh.zLayer = level;

	}

	return settled.map( ( { object: mesh } ) => mesh );

}

function getOpponents( entry ) {

	return Array.from( entry.contacts.keys() ).filter( ( other ) => other.zLayer === entry.zLayer && isSameMaterial( entry, other ) === false );

}

// Returns whether all levels are below the limit.

function setLevels( order, keepOrder ) {

	let changed = true;
	let isLimited = false;

	for ( const entry of order ) entry.level = entry.zLayer;

	for ( let pass = 0; pass < 8 && changed; pass ++ ) {

		changed = false;

		for ( const entry of order ) {

			const { level, isFree } = getLevel( entry, keepOrder );

			if ( level !== entry.level ) changed = true;
			if ( isFree === false ) isLimited = true;
			entry.level = level;

		}

	}

	return isLimited === false;

}

function getLevel( entry, keepOrder ) {

	const { zLayer, place } = entry;
	const max = zLayer + MAX_OFFSET;
	const opponents = getOpponents( entry ).filter( ( other ) => other.place < place );

	let lowest = zLayer; // that the layers of the user allow

	for ( const other of [ ...entry.contacts.keys(), ...entry.behind ] ) {

		if ( other.zLayer < zLayer ) lowest = Math.max( lowest, other.level + Math.min( STEP, zLayer - other.zLayer ) );

	}

	let level = lowest;

	for ( const other of opponents ) level = Math.max( level, other.level + STEP );

	if ( keepOrder === true ) {

		// what is close in front stays there

		for ( const other of entry.behind ) {

			if ( other.zLayer === zLayer && entry.inFront.has( other ) === false ) level = Math.max( level, Math.min( other.level, max ) );

		}

	}

	if ( level <= max ) return { level, isFree: true };

	level = lowest;

	while ( opponents.some( ( other ) => Math.abs( other.level - level ) < STEP ) ) level += STEP;

	return { level, isFree: false };

}

export { settleFights };
