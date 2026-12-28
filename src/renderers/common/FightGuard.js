import { getZLayer } from '../../core/Object3D.js';
import { Vector3 } from '../../math/Vector3.js';
import { FightEntry, FightFinder, describeFight, isPlainMaterial } from '../../extras/FightFinder.js';
import { error } from '../../utils.js';
import { describe } from './StandardDrawingPipeline.js';

// Milliseconds per frame. A scene that is drawn for the first time compiles its shaders in that frame anyway,
// so there is time to find a mistake before the first picture.
const BUDGET = 1;
const FIRST_BUDGET = 250;

// The objects that are checked for changes per frame.
const VISITS = 500;

const GAP = 0.001;
const MAX_CONTACTS = 64;
const MAX_LINES = 20;

// The sides of a box. The first fight of two boxes can be at the bottom, where nobody sees it.
const MAX_FIGHTS = 6;

// Things can bump into each other all the time, so the console is only written to this many times per scene.
const MAX_REPORTS = 20;

const _vector = /*@__PURE__*/ new Vector3();

/**
 * What is known about a scene.
 *
 * @private
 */
class SceneState {

	constructor() {

		// only surfaces on exactly the same plane, because the depth buffer keeps the smallest gaps apart. and only if they face
		// the same direction, because nobody can see the bottom of a double sided box that stands on the floor

		this.finder = new FightFinder( { gap: GAP, strict: true, maxFights: MAX_FIGHTS, maxContacts: MAX_CONTACTS, accept: ( a, b ) => a.zLayer === b.zLayer } );

		this.frameId = - 1;
		this.first = true;

		this.entries = new Map();
		this.stack = [];
		this.cycle = 0;
		this.seen = 0; // in this cycle

		this.queue = [];
		this.selfQueue = [];
		this.job = null;

		this.fights = new Set();
		this.reports = 0;

	}

}

/**
 * Finds meshes of the same layer that are on the same plane, so that the renderer can throw an error instead of
 * drawing a flickering picture, see {@link Renderer#checkFights}.
 *
 * @private
 */
class FightGuard {

	/**
	 * Constructs a new guard.
	 */
	constructor() {

		/**
		 * The states of the scenes.
		 *
		 * @type {WeakMap<Scene,SceneState>}
		 */
		this._states = new WeakMap();

	}

	/**
	 * Continues the search in a scene, once per frame. The world matrices must be up to date.
	 *
	 * @param {Scene} scene - The scene.
	 * @param {Camera} camera - The camera.
	 * @param {number} frameId - The current frame.
	 * @throws {Error} If the camera can see meshes that flicker through each other.
	 */
	check( scene, camera, frameId ) {

		let state = this._states.get( scene );

		if ( state === undefined ) this._states.set( scene, state = new SceneState() );

		if ( state.frameId !== frameId ) {

			state.frameId = frameId;
			this._search( state, scene );

		}

		if ( state.fights.size > 0 ) this._report( state, scene, camera );

	}

	/**
	 * Searches for the time that a frame has for it.
	 *
	 * @private
	 * @param {SceneState} state - The state of the scene.
	 * @param {Scene} scene - The scene.
	 */
	_search( state, scene ) {

		const deadline = performance.now() + ( state.first ? FIRST_BUDGET : BUDGET );

		this._visit( state, scene, state.first ? Infinity : VISITS, deadline );

		// a scene that is still empty has its first frame later

		if ( state.entries.size > 0 ) state.first = false;

		if ( state.job === null && ( state.queue.length > 0 || state.selfQueue.length > 0 ) ) state.job = work( state );

		while ( state.job !== null && performance.now() < deadline ) {

			if ( state.job.next().done === true ) state.job = null;

		}

	}

	/**
	 * Walks through a part of the scene and queues what is new, gone or has come to rest.
	 *
	 * @private
	 * @param {SceneState} state - The state of the scene.
	 * @param {Scene} scene - The scene.
	 * @param {number} count - The number of objects.
	 * @param {number} deadline - The time when the search has to stop.
	 */
	_visit( state, scene, count, deadline ) {

		const { stack, entries } = state;

		if ( stack.length === 0 ) {

			stack.push( scene );
			state.cycle ++;
			state.seen = 0;

		}

		for ( let i = 1; stack.length > 0 && i <= count; i ++ ) {

			const object = stack.pop();
			if ( object.visible === false ) continue;

			if ( object.isMesh === true && object.isSkinnedMesh !== true ) this._visitMesh( state, object );

			const children = object.children;
			for ( let c = children.length - 1; c >= 0; c -- ) stack.push( children[ c ] );

			if ( i % 64 === 0 && performance.now() > deadline ) break;

		}

		if ( stack.length === 0 && state.seen !== entries.size ) {

			for ( const [ object, entry ] of entries ) {

				if ( entry.cycle === state.cycle ) continue;

				entries.delete( object );
				entry.active = false;
				entry.gone = true;
				state.queue.push( entry );

			}

		}

	}

	/**
	 * Queues a mesh if it is new or if it has come to rest.
	 *
	 * @private
	 * @param {SceneState} state - The state of the scene.
	 * @param {Mesh} object - The mesh.
	 */
	_visitMesh( state, object ) {

		let entry = state.entries.get( object );

		if ( entry === undefined ) {

			// the renderer complains about these

			if ( Number.isFinite( getZLayer( object ) ) === false ) return;

			// tested where it is, because the parts of something that moves are at rest relative to each other

			entry = new FightEntry( object );
			entry.moving = false;
			entry.gone = false;
			entry.queued = true;

			state.entries.set( object, entry );
			state.queue.push( entry );

		} else if ( entry.read() ) {

			entry.moving = true;
			entry.active = false;

		} else if ( entry.moving ) {

			entry.moving = false;

			if ( entry.queued === false ) {

				entry.queued = true;
				state.queue.push( entry );

			}

		}

		entry.cycle = state.cycle;
		state.seen ++;

	}

	/**
	 * Throws an error if one of the fights still exists and if the camera can see it. Meshes that have moved there
	 * are only written to the console, because an app must not stop when two crates bump into each other.
	 *
	 * @private
	 * @param {SceneState} state - The state of the scene.
	 * @param {Scene} scene - The scene.
	 * @param {Camera} camera - The camera.
	 * @throws {Error} If there is such a fight.
	 */
	_report( state, scene, camera ) {

		const { fights } = state;
		const placed = { pairs: [], inside: [] }, moved = { pairs: [], inside: [] };

		for ( const fight of fights ) {

			const [ { entry: a, instance: instanceA }, { entry: b, instance: instanceB } ] = fight.items;

			// an object that has changed since the last visit is tested again when it is at rest

			for ( const entry of [ a, b ] ) {

				if ( entry.gone === false && entry.read() === true ) {

					entry.moving = true;
					entry.active = false;

				}

			}

			if ( a.gone || b.gone || a.active === false || b.active === false ) {

				fights.delete( fight );
				continue;

			}

			// for example two levels of a LOD, something that only the camera of a mirror sees, or the bottoms of two crates

			if ( isVisible( a.object, scene, camera ) === false || isVisible( b.object, scene, camera ) === false || facesCamera( fight, camera ) === false ) continue;

			const { pairs, inside } = a.moved || b.moved ? moved : placed;

			if ( a !== b ) pairs.push( `- ${ describe( a.object ) } and ${ describe( b.object ) }: ${ describeFight( fight ) }` );
			else if ( instanceA !== instanceB ) inside.push( `- ${ describe( a.object ) }, its instances ${ instanceB } and ${ instanceA }: ${ describeFight( fight ) }` );
			else inside.push( `- ${ describe( a.object ) }, two of its surfaces: ${ describeFight( fight ) }` );

			// told once

			if ( a.moved || b.moved ) fights.delete( fight );

		}

		if ( moved.pairs.length + moved.inside.length > 0 && state.reports ++ < MAX_REPORTS ) {

			error( `WebGPURenderer: ${ getMessage( moved, '. They have moved there, so the renderer does not stop' ) }` );

		}

		if ( placed.pairs.length + placed.inside.length > 0 ) {

			throw new Error( `THREE.WebGPURenderer: ${ getMessage( placed, ', so nothing was drawn' ) }\nrenderer.checkFights = false turns this check off everywhere.` );

		}

	}

}

/**
 * Returns the message for the given fights.
 *
 * @private
 * @param {{pairs: Array<string>, inside: Array<string>}} lines - One line per fight between two meshes, and one per mesh that fights with itself.
 * @param {string} consequence - What the renderer does.
 * @return {string} The message.
 */
function getMessage( { pairs, inside }, consequence ) {

	const messages = [];

	if ( pairs.length > 0 ) {

		messages.push( `${ pairs.length === 1 ? '1 pair of meshes flickers' : pairs.length + ' pairs of meshes flicker' }, because both are on the same plane and in the same zLayer${ consequence }:\n${ list( pairs ) }\nGive the mesh that should be visible a higher zLayer than the other one (poster.zLayer = 1 on wall.zLayer = 0), or move one of them along the listed normal.` );

	}

	if ( inside.length > 0 ) {

		messages.push( `${ inside.length === 1 ? '1 mesh flickers' : inside.length + ' meshes flicker' }, because two of its own surfaces are on the same plane${ consequence }:\n${ list( inside ) }\nA zLayer belongs to a whole mesh, so it can not fix this. Remove one of the surfaces, move it along the listed normal, or make it a mesh of its own with a higher zLayer. If you can not change the model, material.polygonOffset = true turns the check off for its material.` );

	}

	return messages.join( '\n' );

}

/**
 * Returns whether the camera draws an object of the scene.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @param {Scene} scene - The scene.
 * @param {Camera} camera - The camera.
 * @return {boolean} Whether the object is drawn or not.
 */
function isVisible( object, scene, camera ) {

	if ( object.layers.test( camera.layers ) === false ) return false;

	while ( object !== scene ) {

		if ( object === null || object.visible === false ) return false;

		object = object.parent;

	}

	return true;

}

/**
 * Returns whether the camera is on the side from which one can see the surfaces of a fight.
 *
 * @private
 * @param {Object} fight - The fight.
 * @param {Camera} camera - The camera.
 * @return {boolean} Whether the surfaces face the camera or not.
 */
function facesCamera( fight, camera ) {

	if ( fight.doubleSided === true ) return true;
	if ( camera.isArrayCamera === true ) return camera.cameras.some( ( subCamera ) => facesCamera( fight, subCamera ) );

	// the direction to the viewer

	if ( camera.isOrthographicCamera === true ) _vector.setFromMatrixColumn( camera.matrixWorld, 2 );
	else _vector.setFromMatrixPosition( camera.matrixWorld ).sub( fight.point );

	return fight.normal.dot( _vector ) > 0;

}

function list( lines ) {

	return lines.slice( 0, MAX_LINES ).join( '\n' ) + ( lines.length > MAX_LINES ? `\n- and ${ lines.length - MAX_LINES } more` : '' );

}

/**
 * Tests the queued objects against all others.
 *
 * @private
 * @param {SceneState} state - The state of the scene.
 */
function* work( state ) {

	const { finder, queue, selfQueue, fights } = state;

	for ( let i = 0; i < queue.length; i ++ ) {

		const entry = queue[ i ];
		entry.queued = false;

		if ( entry.gone ) {

			yield* finder.remove( entry );

			for ( const other of entry.contacts.keys() ) other.contacts.delete( entry );

			entry.contacts.clear();

		} else if ( entry.moving === false ) {

			yield* finder.update( entry );

			for ( const [ other, found ] of entry.contacts ) {

				if ( isSameMaterial( entry, other ) === false ) found.forEach( ( fight ) => fights.add( fight ) );

			}

			entry.selfFights.forEach( ( fight ) => fights.add( fight ) );

			if ( entry.selfFights.length === 0 ) selfQueue.push( entry );

		}

		// new objects can arrive as fast as others are done

		if ( i === 1023 ) {

			queue.splice( 0, i + 1 );
			i = - 1;

		}

		yield;

	}

	queue.length = 0;

	while ( selfQueue.length > 0 && queue.length === 0 ) {

		const entry = selfQueue.pop();

		if ( entry.gone || entry.active === false ) continue;

		yield* finder.testSelf( entry );

		entry.selfFights.forEach( ( fight ) => fights.add( fight ) );

		yield;

	}

}

/**
 * Returns whether nobody could tell the surfaces of two meshes apart.
 *
 * @private
 * @param {FightEntry} a - The first mesh.
 * @param {FightEntry} b - The second mesh.
 * @return {boolean} Whether both have the same plain material or not.
 */
function isSameMaterial( a, b ) {

	return a.material === b.material && Array.isArray( a.material ) === false && isPlainMaterial( a.material );

}

export default FightGuard;
