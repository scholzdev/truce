import { BackSide, DoubleSide } from '../constants.js';
import { getZLayer } from '../core/Object3D.js';
import { Box3 } from '../math/Box3.js';
import { Matrix4 } from '../math/Matrix4.js';
import { Vector3 } from '../math/Vector3.js';

const AXES = [ 'x', 'y', 'z' ];
const PARALLEL = Math.cos( 0.5 * Math.PI / 180 );

// The triangles of a surface are grouped in the order of the geometry, which is mostly local.
const LEAF_SIZE = 32;
const BRANCH_SIZE = 8;
const BLOCK_LEAVES = 16;

// Many meshes can share a geometry, each with a material of its own that must not be kept forever.
const MAX_CACHED_PARTS = 100;

const _box = /*@__PURE__*/ new Box3();
const _point = /*@__PURE__*/ new Vector3();
const _matrixA = /*@__PURE__*/ new Matrix4();
const _corners = [ /*@__PURE__*/ new Vector3(), /*@__PURE__*/ new Vector3(), /*@__PURE__*/ new Vector3() ];

const _geometries = /*@__PURE__*/ new WeakMap();

/**
 * Runs a generator to its end.
 *
 * @private
 * @param {Generator} generator - The generator.
 */
function drain( generator ) {

	while ( generator.next().done !== true );

}

// A range of triangles of a geometry, with a tree of boxes that is built when it is needed for the first time.

class Surface {

	constructor( mesh, start, end ) {

		const { index, attributes } = mesh.geometry;

		this.index = index;
		this.position = attributes.position;
		this.morphed = isMorphed( mesh ) ? mesh : null;
		this.start = start;
		this.count = Math.max( 0, Math.floor( ( end - start ) / 3 ) );
		this.levels = null;

	}

	getPoint( corner, target ) {

		const vertex = this.index !== null ? this.index.getX( corner ) : corner;

		return this.morphed !== null ? this.morphed.getVertexPosition( vertex, target ) : target.fromBufferAttribute( this.position, vertex );

	}

	* build() {

		const levels = [];
		let count = Math.ceil( this.count / LEAF_SIZE );
		let boxes = createBoxes( count );

		for ( let i = 0; i < this.count; i ++ ) {

			const leaf = Math.floor( i / LEAF_SIZE );

			for ( let k = 0; k < 3; k ++ ) {

				const { x, y, z } = this.getPoint( this.start + i * 3 + k, _point );
				expand( boxes, leaf * 6, x, y, z, x, y, z );

			}

			if ( i % 256 === 255 ) yield;

		}

		levels.push( boxes );

		while ( count > 1 ) {

			const children = boxes;
			const childCount = count;

			count = Math.ceil( childCount / BRANCH_SIZE );
			boxes = createBoxes( count );

			for ( let i = 0; i < childCount; i ++ ) {

				const c = i * 6;
				expand( boxes, Math.floor( i / BRANCH_SIZE ) * 6, children[ c ], children[ c + 1 ], children[ c + 2 ], children[ c + 3 ], children[ c + 4 ], children[ c + 5 ] );

			}

			levels.push( boxes );

		}

		this.levels = levels;

	}

	// Collects the leaves that touch a box in the space of the geometry.

	query( box, target, level = this.levels.length - 1, from = 0, to = this.levels[ level ].length / 6 ) {

		const boxes = this.levels[ level ];
		const { min, max } = box;

		for ( let i = from; i < to; i ++ ) {

			const o = i * 6;

			if ( boxes[ o ] > max.x || boxes[ o + 3 ] < min.x || boxes[ o + 1 ] > max.y || boxes[ o + 4 ] < min.y || boxes[ o + 2 ] > max.z || boxes[ o + 5 ] < min.z ) continue;

			if ( level === 0 ) target.push( i );
			else this.query( box, target, level - 1, i * BRANCH_SIZE, Math.min( ( i + 1 ) * BRANCH_SIZE, this.levels[ level - 1 ].length / 6 ) );

		}

		return target;

	}

}

function createBoxes( count ) {

	const boxes = new Float64Array( count * 6 );

	for ( let i = 0; i < boxes.length; i ++ ) boxes[ i ] = i % 6 < 3 ? Infinity : - Infinity;

	return boxes;

}

function expand( boxes, o, minX, minY, minZ, maxX, maxY, maxZ ) {

	if ( minX < boxes[ o ] ) boxes[ o ] = minX;
	if ( minY < boxes[ o + 1 ] ) boxes[ o + 1 ] = minY;
	if ( minZ < boxes[ o + 2 ] ) boxes[ o + 2 ] = minZ;
	if ( maxX > boxes[ o + 3 ] ) boxes[ o + 3 ] = maxX;
	if ( maxY > boxes[ o + 4 ] ) boxes[ o + 4 ] = maxY;
	if ( maxZ > boxes[ o + 5 ] ) boxes[ o + 5 ] = maxZ;

}

// Up to BLOCK_LEAVES leaves of triangles in world space.

class Block {

	constructor() {

		const size = LEAF_SIZE * BLOCK_LEAVES;

		this.count = 0;
		this.points = new Float64Array( size * 9 );
		this.normals = new Float64Array( size * 3 ); // of the visible side
		this.boxes = new Float64Array( size * 6 );
		this.ids = new Uint32Array( size );
		this.doubleSided = false;
		this.box = new Box3();

	}

	load( surface, material, leaves, from, matrix, region ) {

		const { points, normals, boxes, ids } = this;

		// Truce flips the front face of mirrored objects, see WebGLRenderer.renderBufferDirect()
		const flip = ( matrix.determinant() < 0 ? - 1 : 1 ) * ( material.side === BackSide ? - 1 : 1 );

		this.doubleSided = material.side === DoubleSide;
		this.box.makeEmpty();
		this.count = 0;

		const [ a, b, c ] = _corners;

		for ( let l = from; l < Math.min( from + BLOCK_LEAVES, leaves.length ); l ++ ) {

			const first = leaves[ l ] * LEAF_SIZE;

			for ( let i = first; i < Math.min( first + LEAF_SIZE, surface.count ); i ++ ) {

				for ( let k = 0; k < 3; k ++ ) surface.getPoint( surface.start + i * 3 + k, _corners[ k ] ).applyMatrix4( matrix );

				_box.makeEmpty().expandByPoint( a ).expandByPoint( b ).expandByPoint( c );

				if ( _box.intersectsBox( region ) === false ) continue;

				const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
				const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
				const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
				const length = Math.sqrt( nx * nx + ny * ny + nz * nz );
				const longestSq = Math.max( ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, b.distanceToSquared( c ) );

				// slivers have no reliable normal
				if ( ! ( length * 0.5 > longestSq * 1e-7 ) ) continue;

				const t = this.count ++;

				for ( let k = 0; k < 3; k ++ ) _corners[ k ].toArray( points, t * 9 + k * 3 );

				normals[ t * 3 ] = nx / length * flip;
				normals[ t * 3 + 1 ] = ny / length * flip;
				normals[ t * 3 + 2 ] = nz / length * flip;
				_box.min.toArray( boxes, t * 6 );
				_box.max.toArray( boxes, t * 6 + 3 );
				ids[ t ] = i;
				this.box.union( _box );

			}

		}

	}

	getTriangle( t ) {

		const points = [ 0, 1, 2 ].map( ( k ) => new Vector3().fromArray( this.points, t * 9 + k * 3 ) );

		return { points, normal: new Vector3().fromArray( this.normals, t * 3 ), doubleSided: this.doubleSided };

	}

}

// A uniform grid per size of the boxes. A box is only in the cell of its minimum.

class Grid {

	constructor() {

		this.levels = new Map();

	}

	add( item ) {

		const { box } = item;
		const size = Math.max( box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z );

		item.level = Math.min( Math.max( Math.ceil( Math.log2( size ) ) + 1, - 30 ), 60 );

		const cell = 2 ** item.level;
		item.cell = hash( Math.floor( box.min.x / cell ), Math.floor( box.min.y / cell ), Math.floor( box.min.z / cell ) );

		let level = this.levels.get( item.level );
		if ( level === undefined ) this.levels.set( item.level, level = new Map() );

		const items = level.get( item.cell );
		if ( items === undefined ) level.set( item.cell, [ item ] );
		else items.push( item );

	}

	remove( item ) {

		const level = this.levels.get( item.level );
		const items = level.get( item.cell );

		items[ items.indexOf( item ) ] = items[ items.length - 1 ];
		items.pop();

		if ( items.length === 0 ) level.delete( item.cell );
		if ( level.size === 0 ) this.levels.delete( item.level );

	}

	// Collects the items whose boxes are closer than reach.

	query( box, reach, target ) {

		for ( const [ key, level ] of this.levels ) {

			const cell = 2 ** key;
			const margin = cell / 2 + reach;

			const minX = Math.floor( ( box.min.x - margin ) / cell ), maxX = Math.floor( ( box.max.x + reach ) / cell );
			const minY = Math.floor( ( box.min.y - margin ) / cell ), maxY = Math.floor( ( box.max.y + reach ) / cell );
			const minZ = Math.floor( ( box.min.z - margin ) / cell ), maxZ = Math.floor( ( box.max.z + reach ) / cell );

			// a large box covers more small cells than there are

			if ( ( maxX - minX + 1 ) * ( maxY - minY + 1 ) * ( maxZ - minZ + 1 ) > level.size ) {

				for ( const items of level.values() ) collect( items, box, reach, target );
				continue;

			}

			for ( let x = minX; x <= maxX; x ++ ) {

				for ( let y = minY; y <= maxY; y ++ ) {

					for ( let z = minZ; z <= maxZ; z ++ ) {

						const items = level.get( hash( x, y, z ) );
						if ( items !== undefined ) collect( items, box, reach, target );

					}

				}

			}

		}

		return target;

	}

}

function hash( x, y, z ) {

	return Math.imul( x, 73856093 ) ^ Math.imul( y, 19349663 ) ^ Math.imul( z, 83492791 );

}

function collect( items, { min, max }, reach, target ) {

	for ( const item of items ) {

		const b = item.box;

		if ( b.min.x > max.x + reach || min.x > b.max.x + reach ||
			b.min.y > max.y + reach || min.y > b.max.y + reach ||
			b.min.z > max.z + reach || min.z > b.max.z + reach ) continue;

		target.push( item );

	}

}

/**
 * What a {@link FightFinder} knows about a mesh.
 *
 * @private
 */
class FightEntry {

	constructor( object ) {

		this.object = object;
		this.zLayer = null;
		this.geometry = null;
		this.position = null;
		this.index = null;
		this.material = null;
		this.version = - 1;
		this.instanceVersion = - 1;
		this.drawStart = 0;
		this.drawCount = 0;
		this.matrix = new Matrix4();

		this.items = []; // one per instance
		this.active = false; // whether the items are where the object is
		this.plain = false; // whether all of its surfaces look the same
		this.size = 0;
		this.contacts = new Map(); // the fights with each other mesh
		this.selfFights = [];

		this.read();

		this.moved = false; // whether the object or one of its instances has moved since then

	}

	/**
	 * Takes over the state of the object.
	 *
	 * @return {boolean} Whether something changed that can start or end a fight.
	 */
	read() {

		const { object, matrix } = this;
		const { geometry, material } = object;
		const { index } = geometry;
		const { position } = geometry.attributes;
		const { start, count } = geometry.drawRange;
		const zLayer = getZLayer( object );
		const elements = object.matrixWorld.elements;

		// versions only grow

		let version = Array.isArray( material ) ? material.length : material.version;
		if ( position !== undefined ) version += position.isInterleavedBufferAttribute ? position.data.version : position.version;
		if ( index !== null ) version += index.version;

		let instanceVersion = 0;
		if ( object.isInstancedMesh ) instanceVersion = object.instanceMatrix.version + object.count;
		if ( object.isBatchedMesh ) instanceVersion = object._matricesTexture.version + object.instanceCount;

		let changed = this.version !== version || this.geometry !== geometry || this.position !== position || this.index !== index ||
			this.material !== material || this.zLayer !== zLayer || this.drawStart !== start || this.drawCount !== count;

		let moved = this.instanceVersion !== instanceVersion;

		for ( let i = 0; i < 16 && moved === false; i ++ ) moved = matrix.elements[ i ] !== elements[ i ];

		if ( moved ) this.moved = changed = true;

		if ( changed ) {

			this.version = version;
			this.instanceVersion = instanceVersion;
			this.geometry = geometry;
			this.position = position;
			this.index = index;
			this.material = material;
			this.zLayer = zLayer;
			this.drawStart = start;
			this.drawCount = count;
			matrix.copy( object.matrixWorld );

		}

		return changed;

	}

}

/**
 * Finds the pairs of meshes with overlapping triangles on (nearly) the same plane that can be seen
 * from the same side. All work is done by generators, so that it can be spread over frames.
 *
 * @private
 */
class FightFinder {

	/**
	 * Constructs a new finder.
	 *
	 * @param {Object} options - The options.
	 * @param {number} options.gap - Surfaces closer than this distance fight.
	 * @param {boolean} [options.strict=false] - Whether two meshes only fight if the surfaces are on the same plane, apart from rounding errors, and face the same direction.
	 * @param {number} [options.maxFights=1] - The number of fights per pair of meshes. The surfaces of each further one face another direction.
	 * @param {number} [options.maxContacts=Infinity] - Two objects that both have this number of contacts are not tested against each other any more.
	 * @param {function(FightEntry, FightEntry):boolean} options.accept - Whether a pair has to be tested.
	 * @param {?function(FightEntry, FightEntry, number)} [options.onNear=null] - Called with two meshes and their distance if a surface of the first one is close in front of the second one. Only used if `strict` is `true`.
	 */
	constructor( { gap, strict = false, maxFights = 1, maxContacts = Infinity, accept, onNear = null } ) {

		this.gap = gap;
		this.strict = strict;
		this.maxFights = maxFights;
		this.maxContacts = maxContacts;
		this.accept = accept;
		this.onNear = onNear;

		this._grid = new Grid();
		this._blockA = new Block();
		this._blockB = new Block();
		this._order = new Uint16Array( LEAF_SIZE * BLOCK_LEAVES * 2 );

	}

	/**
	 * Removes a mesh.
	 *
	 * @param {FightEntry} entry - The mesh.
	 */
	* remove( entry ) {

		entry.active = false;

		for ( let i = 0; i < entry.items.length; i ++ ) {

			this._grid.remove( entry.items[ i ] );
			if ( i % 64 === 63 ) yield;

		}

		entry.items.length = 0;

	}

	/**
	 * Adds a mesh or updates it after a change, and tests it against all others.
	 *
	 * @param {FightEntry} entry - The mesh.
	 */
	* update( entry ) {

		const { contacts, matrix } = entry;

		yield* this.remove( entry );

		for ( const other of contacts.keys() ) other.contacts.delete( entry );

		contacts.clear();

		entry.plain = isPlain( entry.object );
		entry.selfFights = [];
		entry.size = 0;

		yield* this._createItems( entry );

		entry.active = true;

		const scale = matrix.getMaxScaleOnAxis();
		const candidates = [];
		let work = 0;

		for ( const item of entry.items ) {

			candidates.length = 0;
			this._grid.query( item.box, this.gap, candidates );

			for ( const other of candidates ) {

				if ( ++ work % 64 === 0 ) yield;

				if ( other.entry === entry ) {

					// tells every pair of instances once, instances that look the same have nothing to flicker

					if ( other.instance >= item.instance || entry.plain || entry.selfFights.length >= this.maxFights ) continue;

				} else {

					// a wall can have any number of posters, only a heap of objects on one spot is limited

					if ( other.entry.active === false || contacts.size >= this.maxContacts && other.entry.contacts.size >= this.maxContacts ) continue;

					if ( contacts.has( other.entry ) && contacts.get( other.entry ).length >= this.maxFights ) continue;
					if ( this.accept( entry, other.entry ) === false ) continue;

				}

				yield* this._testItems( item, other );

			}

		}

		entry.size *= scale;

	}

	/**
	 * Looks for fights between the surfaces of one mesh, and stores them in `entry.selfFights`.
	 *
	 * @param {FightEntry} entry - The mesh.
	 */
	* testSelf( entry ) {

		if ( entry.plain || entry.selfFights.length > 0 ) return;

		const tested = new Set();

		for ( const item of entry.items ) {

			// instances share their triangles

			if ( tested.has( item.parts ) ) continue;
			tested.add( item.parts );

			const matrix = getItemMatrix( item, new Matrix4() );
			const scale = matrix.getMaxScaleOnAxis();

			// neither do other meshes with the same geometry and materials need a second test, unless they are smaller

			if ( scale >= item.parts.testedScale * 0.99 ) continue;

			for ( let i = 0; i < item.parts.length; i ++ ) {

				for ( let j = i; j < item.parts.length; j ++ ) {

					const a = item.parts[ i ], b = item.parts[ j ];

					if ( a.material === b.material && isPlainMaterial( a.material ) ) continue;

					yield* this._testParts( a, matrix, b, matrix, item.box, ( fight ) => {

						if ( fight.opposite || fight.samePlane === false ) return false;

						return this._add( entry.selfFights, fight, item, item );

					} );

				}

			}

			if ( entry.selfFights.length > 0 ) return;

			item.parts.testedScale = scale;

		}

	}

	* _createItems( entry ) {

		const { object, items } = entry;

		if ( entry.position === undefined || entry.position.count === 0 ) return;

		const cache = getCache( entry );
		const count = object.isBatchedMesh ? object._instanceInfo.length : object.isInstancedMesh ? object.count : 1;
		const several = object.isBatchedMesh || object.isInstancedMesh;

		for ( let i = 0; i < count; i ++ ) {

			let geometryId = - 1;

			if ( object.isBatchedMesh ) {

				const info = object._instanceInfo[ i ];
				if ( info === undefined || info.active === false || info.visible === false ) continue;
				geometryId = info.geometryIndex;

			}

			let shape = cache.shapes.get( geometryId );

			if ( shape === undefined ) {

				shape = createShape( object, geometryId );
				yield* computeBox( shape, object );
				cache.shapes.set( geometryId, shape );

			}

			const parts = getParts( cache, object, geometryId, shape );
			if ( parts.length === 0 || shape.box.isEmpty() ) continue;

			const item = { entry, instance: several ? i : - 1, parts, box: new Box3(), level: 0, cell: 0 };
			getItemMatrix( item, _matrixA );

			// nothing to see, for example an unused instance

			if ( Math.abs( _matrixA.determinant() ) > 0 === false ) continue;

			item.box.copy( shape.box ).applyMatrix4( _matrixA );
			if ( Number.isFinite( item.box.min.x + item.box.min.y + item.box.min.z + item.box.max.x + item.box.max.y + item.box.max.z ) === false ) continue;

			items.push( item );
			this._grid.add( item );
			entry.size = Math.max( entry.size, shape.size );

			if ( i % 32 === 31 ) yield;

		}

	}

	* _testItems( itemA, itemB ) {

		const { entry: a } = itemA;
		const { entry: b } = itemB;
		const matrixA = getItemMatrix( itemA, new Matrix4() );
		const matrixB = getItemMatrix( itemB, new Matrix4() );
		const region = new Box3().copy( itemA.box ).expandByScalar( this.gap );
		region.intersect( _box.copy( itemB.box ).expandByScalar( this.gap ) );

		const onFight = ( fight ) => {

			if ( a === b ) {

				return fight.opposite || fight.samePlane === false ? false : this._add( a.selfFights, fight, itemA, itemB );

			}

			if ( this.strict === true && ( fight.opposite || fight.samePlane === false ) ) {

				if ( this.onNear !== null && fight.opposite === false ) {

					if ( fight.isBehind || fight.doubleSided ) this.onNear( a, b, fight.gap );
					if ( fight.isBehind === false || fight.doubleSided ) this.onNear( b, a, fight.gap );

				}

				return false;

			}

			if ( a.contacts.has( b ) === false ) {

				const fights = [];
				a.contacts.set( b, fights );
				b.contacts.set( a, fights );

			}

			return this._add( a.contacts.get( b ), fight, itemA, itemB );

		};

		for ( const partA of itemA.parts ) {

			for ( const partB of itemB.parts ) {

				// surfaces that do not write depth cannot hide each other

				if ( partA.material.depthWrite === false && partB.material.depthWrite === false ) continue;

				yield* this._testParts( partA, matrixA, partB, matrixB, region, onFight );

				const fights = a === b ? a.selfFights : a.contacts.get( b );
				if ( fights !== undefined && fights.length >= this.maxFights ) return;

			}

		}

	}

	// Adds a fight if it faces another direction than the known ones, and returns whether there are enough of them.

	_add( fights, fight, itemA, itemB ) {

		if ( fights.every( ( { normal } ) => normal.dot( fight.normal ) < PARALLEL ) ) {

			fights.push( { ...fight, items: [ itemA, itemB ] } );

		}

		return fights.length >= this.maxFights;

	}

	// Calls onFight() for the pairs of triangles that are closer than reach, until it returns true.

	* _testParts( partA, matrixA, partB, matrixB, region, onFight ) {

		const { surface: a } = partA;
		const { surface: b } = partB;
		const { _blockA: blockA, _blockB: blockB, gap: reach } = this;

		if ( a.count === 0 || b.count === 0 ) return;
		if ( a.levels === null ) yield* a.build();
		if ( b.levels === null ) yield* b.build();

		const self = partA === partB && matrixA === matrixB;

		// a triangle that is drawn twice always has the same depth, for example with several materials, or by a copy of the
		// mesh that highlights it

		const shift = matrixA.equals( matrixB ) && a.index === b.index && a.position === b.position ? ( a.start - b.start ) / 3 : NaN;
		const leavesA = a.query( getLocalBox( region, matrixA ), [] );
		const leavesB = [];

		for ( let i = 0; i < leavesA.length; i += BLOCK_LEAVES ) {

			yield;

			// nothing else uses the blocks before this generator ends, because the finder tests one pair at a time

			blockA.load( a, partA.material, leavesA, i, matrixA, region );
			if ( blockA.count === 0 ) continue;

			const blockRegion = blockA.box.clone().expandByScalar( reach ).intersect( region );

			leavesB.length = 0;
			b.query( getLocalBox( blockRegion, matrixB ), leavesB );

			for ( let j = 0; j < leavesB.length; j += BLOCK_LEAVES ) {

				if ( self && leavesB[ Math.min( j + BLOCK_LEAVES, leavesB.length ) - 1 ] < leavesA[ i ] ) continue;

				blockB.load( b, partB.material, leavesB, j, matrixB, blockRegion );

				if ( blockB.count > 0 && ( yield* this._testBlocks( self, shift, onFight ) ) === true ) return;

				yield;

			}

		}

	}

	* _testBlocks( self, shift, onFight ) {

		const { _blockA: a, _blockB: b, gap: reach } = this;
		const order = this._order.subarray( 0, a.count + b.count );

		// sweeping the longest axis, a wall facing the x axis would otherwise pair all its triangles

		const size = a.box.getSize( _point ).toArray();
		const axis = size.indexOf( Math.max( ...size ) );
		const getMin = ( i ) => i < a.count ? a.boxes[ i * 6 + axis ] : b.boxes[ ( i - a.count ) * 6 + axis ];

		for ( let i = 0; i < order.length; i ++ ) order[ i ] = i;
		order.sort( ( i, j ) => getMin( i ) - getMin( j ) );

		let work = 0;

		for ( let i = 0; i < order.length; i ++ ) {

			const inA = order[ i ] < a.count;
			const p = inA ? a : b;
			const q = inA ? b : a;
			const t = inA ? order[ i ] : order[ i ] - a.count;
			const max = p.boxes[ t * 6 + 3 + axis ] + reach;

			for ( let j = i + 1; j < order.length; j ++ ) {

				if ( ( order[ j ] < a.count ) === inA ) continue;

				const s = inA ? order[ j ] - a.count : order[ j ];

				if ( q.boxes[ s * 6 + axis ] > max ) break;
				if ( ++ work % 2048 === 0 ) yield;

				const ta = inA ? t : s;
				const tb = inA ? s : t;

				if ( self ? a.ids[ ta ] >= b.ids[ tb ] : a.ids[ ta ] + shift === b.ids[ tb ] ) continue;
				if ( canFight( a, ta, b, tb, reach ) === false ) continue;

				// the normal belongs to a one sided surface if there is one

				const swap = a.doubleSided && b.doubleSided === false;
				const fight = swap ? testTriangles( b.getTriangle( tb ), a.getTriangle( ta ), reach ) : testTriangles( a.getTriangle( ta ), b.getTriangle( tb ), reach );

				if ( fight === null ) continue;

				fight.doubleSided = a.doubleSided && b.doubleSided;
				if ( swap ) fight.isBehind = ! fight.isBehind;

				if ( onFight( fight ) === true ) return true;

			}

		}

		return false;

	}

}

function isMorphed( { geometry, morphTargetInfluences } ) {

	return geometry.morphAttributes.position !== undefined && morphTargetInfluences !== undefined;

}

// The shapes of a geometry are shared by all meshes that use it, except for morphed ones.

function getCache( { object, geometry, position, index } ) {

	const key = isMorphed( object ) ? object : geometry;
	const version = ( position.isInterleavedBufferAttribute ? position.data.version : position.version ) + ( index !== null ? index.version : 0 );

	let cache = _geometries.get( key );

	if ( cache === undefined || cache.version !== version || cache.position !== position || cache.index !== index || key === object ) {

		cache = { version, position, index, shapes: new Map(), surfaces: new Map(), parts: new Map() };
		_geometries.set( key, cache );

	}

	return cache;

}

function createShape( { geometry, isBatchedMesh, _geometryInfo }, geometryId ) {

	const count = geometry.attributes.position.count;

	if ( isBatchedMesh !== true ) return { start: 0, count, box: new Box3(), size: 0 };

	const info = _geometryInfo[ geometryId ];
	return { start: info.vertexStart, count: info.vertexCount, box: new Box3(), size: 0 };

}

function* computeBox( shape, mesh ) {

	const { position } = mesh.geometry.attributes;
	const morphed = isMorphed( mesh );

	for ( let i = shape.start; i < shape.start + shape.count; i ++ ) {

		if ( morphed ) mesh.getVertexPosition( i, _point );
		else _point.fromBufferAttribute( position, i );

		if ( Number.isFinite( _point.x + _point.y + _point.z ) ) shape.box.expandByPoint( _point );

		if ( i % 1024 === 1023 ) yield;

	}

	// the largest side, a pole is smaller than the wall behind it

	const [ , middle, large ] = shape.box.getSize( _point ).toArray().sort( ( a, b ) => a - b );
	shape.size = Math.sqrt( Math.max( 0, middle * large ) );

}

// The ranges of triangles with their materials, without those that cannot fight.

function getParts( cache, mesh, geometryId ) {

	const { geometry, material } = mesh;
	const { index, drawRange, groups } = geometry;
	const materials = Array.isArray( material ) ? material : [ material ];

	const state = materials.map( ( m ) => m ? `${ m.id }${ canMaterialFight( m ) }` : '' ).join();
	const key = `${ geometryId }:${ drawRange.start }:${ drawRange.count }:${ Array.isArray( material ) }:${ state }`;

	let parts = cache.parts.get( key );
	if ( parts !== undefined ) return parts;

	if ( cache.parts.size >= MAX_CACHED_PARTS && mesh.isBatchedMesh !== true ) {

		cache.parts.clear();
		cache.surfaces.clear();

	}

	parts = [];
	parts.testedScale = Infinity; // the smallest scale without a fight between the parts

	let start = drawRange.start;
	let end = Math.min( index !== null ? index.count : geometry.attributes.position.count, start + drawRange.count );

	if ( mesh.isBatchedMesh ) {

		const info = mesh._geometryInfo[ geometryId ];
		start = info.start;
		end = info.start + info.count;

	}

	const ranges = Array.isArray( material ) && mesh.isBatchedMesh !== true ? groups : [ { start: 0, count: Infinity, materialIndex: 0 } ];

	for ( const range of ranges ) {

		const rangeMaterial = materials[ range.materialIndex ];
		if ( ! rangeMaterial || canMaterialFight( rangeMaterial ) === false ) continue;

		const from = Math.max( start, range.start );
		const to = Math.min( end, range.start + range.count );
		const surfaceKey = `${ from }:${ to }`;

		let surface = cache.surfaces.get( surfaceKey );
		if ( surface === undefined ) cache.surfaces.set( surfaceKey, surface = new Surface( mesh, from, to ) );

		parts.push( { surface, material: rangeMaterial } );

	}

	cache.parts.set( key, parts );

	return parts;

}

function canMaterialFight( material ) {

	// where a shader moves its vertices to is not known here

	if ( material.positionNode || material.vertexNode || material.displacementMap ) return false;

	return material.visible && material.polygonOffset === false && material.depthTest;

}

// Whether nobody could tell two overlapping surfaces with this material apart.

function isPlainMaterial( material ) {

	if ( material.transparent || material.vertexColors ) return false;

	for ( const key in material ) {

		const value = material[ key ];
		if ( value !== null && typeof value === 'object' && ( value.isTexture || value.isNode ) && key !== 'envMap' ) return false;

	}

	return true;

}

// Whether nobody could tell the surfaces of two meshes apart.

function isSameMaterial( { material }, other ) {

	return material === other.material && Array.isArray( material ) === false && isPlainMaterial( material );

}

function isPlain( { material, instanceColor, _colorsTexture } ) {

	return Array.isArray( material ) === false && ! instanceColor && ! _colorsTexture && isPlainMaterial( material );

}

function getItemMatrix( { entry, instance }, target ) {

	if ( instance === - 1 ) return target.copy( entry.matrix );

	entry.object.getMatrixAt( instance, target );
	return target.premultiply( entry.matrix );

}

const _localBox = /*@__PURE__*/ new Box3();
const _inverse = /*@__PURE__*/ new Matrix4();

function getLocalBox( box, matrix ) {

	return _localBox.copy( box ).applyMatrix4( _inverse.copy( matrix ).invert() );

}

// Whether two triangles are close, parallel, seen from the same side and overlap. Without allocations, as most pairs fail here.

function canFight( a, ta, b, tb, reach ) {

	const boxesA = a.boxes, boxesB = b.boxes;
	const oa = ta * 6, ob = tb * 6;

	if ( boxesA[ oa ] > boxesB[ ob + 3 ] + reach || boxesB[ ob ] > boxesA[ oa + 3 ] + reach ||
		boxesA[ oa + 1 ] > boxesB[ ob + 4 ] + reach || boxesB[ ob + 1 ] > boxesA[ oa + 4 ] + reach ||
		boxesA[ oa + 2 ] > boxesB[ ob + 5 ] + reach || boxesB[ ob + 2 ] > boxesA[ oa + 5 ] + reach ) return false;

	const nx = a.normals[ ta * 3 ], ny = a.normals[ ta * 3 + 1 ], nz = a.normals[ ta * 3 + 2 ];
	const dot = nx * b.normals[ tb * 3 ] + ny * b.normals[ tb * 3 + 1 ] + nz * b.normals[ tb * 3 + 2 ];

	if ( Math.abs( dot ) < PARALLEL ) return false;
	if ( dot < 0 && ! a.doubleSided && ! b.doubleSided ) return false;

	const pa = a.points, pb = b.points;
	const ia = ta * 9, ib = tb * 9;

	let min = Infinity, max = - Infinity;

	for ( let k = 0; k < 9; k += 3 ) {

		const d = nx * ( pb[ ib + k ] - pa[ ia ] ) + ny * ( pb[ ib + k + 1 ] - pa[ ia + 1 ] ) + nz * ( pb[ ib + k + 2 ] - pa[ ia + 2 ] );
		if ( d < min ) min = d;
		if ( d > max ) max = d;

	}

	if ( min > reach || max < - reach ) return false;

	const drop = getDominantAxis( nx, ny, nz );
	const u = ( drop + 1 ) % 3, v = ( drop + 2 ) % 3;

	return isSeparated( pa, ia, pb, ib, u, v ) === false && isSeparated( pb, ib, pa, ia, u, v ) === false;

}

// Whether an edge of triangle p has all of triangle q on its outer side. Neighbours in a mesh share an edge or a corner.

function isSeparated( p, ip, q, iq, u, v ) {

	const area = ( p[ ip + 3 + u ] - p[ ip + u ] ) * ( p[ ip + 6 + v ] - p[ ip + v ] ) - ( p[ ip + 3 + v ] - p[ ip + v ] ) * ( p[ ip + 6 + u ] - p[ ip + u ] );
	const sign = area < 0 ? - 1 : 1;

	for ( let k = 0; k < 9; k += 3 ) {

		const x = p[ ip + k + u ], y = p[ ip + k + v ];
		const next = ( k + 3 ) % 9;
		const ex = ( p[ ip + next + u ] - x ) * sign, ey = ( p[ ip + next + v ] - y ) * sign;
		const tolerance = ( ex * ex + ey * ey ) * 1e-6;

		let outside = true;

		for ( let l = 0; l < 9 && outside; l += 3 ) {

			outside = ex * ( q[ iq + l + v ] - y ) - ey * ( q[ iq + l + u ] - x ) <= tolerance;

		}

		if ( outside ) return true;

	}

	return false;

}

function getDominantAxis( x, y, z ) {

	x = Math.abs( x );
	y = Math.abs( y );
	z = Math.abs( z );

	return x > y ? ( x > z ? 0 : 2 ) : ( y > z ? 1 : 2 );

}

// Returns the gap, a point and the normal if the two triangles are closer than reach, otherwise null.

function testTriangles( a, b, reach ) {

	// project to 2D by dropping the dominant axis of the normal

	const n = a.normal;
	const drop = getDominantAxis( n.x, n.y, n.z );
	const u = AXES[ ( drop + 1 ) % 3 ];
	const v = AXES[ ( drop + 2 ) % 3 ];

	const clip = project( a.points, u, v );
	let polygon = project( b.points, u, v );
	const areaA = getArea( clip ), areaB = getArea( polygon );

	for ( let i = 0; i < 3 && polygon.length > 0; i ++ ) {

		polygon = clipPolygon( polygon, clip[ i ], clip[ ( i + 1 ) % 3 ] );

	}

	// shared edges and corners leave no area, apart from rounding noise
	const area = getArea( polygon );
	if ( ! ( area > Math.min( areaA, areaB ) * 1e-4 ) ) return null;

	// area weighted centroid of the overlap, lifted back onto the plane of a

	let x = 0, y = 0;

	for ( let i = 1; i < polygon.length - 1; i ++ ) {

		const triangle = [ polygon[ 0 ], polygon[ i ], polygon[ i + 1 ] ];
		const weight = getArea( triangle ) / area / 3;

		for ( const p of triangle ) {

			x += p[ 0 ] * weight;
			y += p[ 1 ] * weight;

		}

	}

	const origin = a.points[ 0 ];
	const point = new Vector3();
	const w = AXES[ drop ];

	point[ u ] = x;
	point[ v ] = y;
	point[ w ] = origin[ w ] - ( n[ u ] * ( x - origin[ u ] ) + n[ v ] * ( y - origin[ v ] ) ) / n[ w ];

	// shortcut: the gap is sampled at the centroid only, take the minimum over the polygon if slightly tilted surfaces are missed.
	const opposite = b.normal.dot( n ) < 0;
	const height = b.normal.dot( _point.subVectors( b.points[ 0 ], point ) ) * ( opposite ? - 1 : 1 ); // of b above a
	const gap = Math.abs( height );

	// tolerance so that moving a mesh by exactly this distance is enough despite rounding
	if ( ! ( gap < reach * 0.999 ) ) return null;

	// curved surfaces that cross each other have triangles which are almost parallel, so all corners have to be close

	let maxGap = gap;

	for ( const p of polygon ) {

		const above = origin[ w ] - ( n[ u ] * ( p[ 0 ] - origin[ u ] ) + n[ v ] * ( p[ 1 ] - origin[ v ] ) ) / n[ w ];
		const { [ u ]: bu, [ v ]: bv, [ w ]: bw } = b.points[ 0 ];

		maxGap = Math.max( maxGap, Math.abs( b.normal[ u ] * ( bu - p[ 0 ] ) + b.normal[ v ] * ( bv - p[ 1 ] ) + b.normal[ w ] * ( bw - above ) ) );

	}

	const extent = Math.max( Math.abs( point.x ), Math.abs( point.y ), Math.abs( point.z ) );

	// the precision of 32 bit vertices, and what a layer could not keep apart either from as close as a small object is seen
	const samePlane = maxGap < Math.min( 1e-5, Math.sqrt( Math.max( areaA, areaB ) ) * 1e-4 ) + extent * 1e-7;

	return { gap, point, normal: n, opposite, samePlane, isBehind: height < 0 }; // whether b is behind a

}

// counter clockwise 2D corners

function project( points, u, v ) {

	const result = points.map( ( p ) => [ p[ u ], p[ v ] ] );

	if ( getSignedArea( result ) < 0 ) result.reverse();

	return result;

}

function getSignedArea( polygon ) {

	let area = 0;

	// relative to the first corner, to keep precision far from the origin
	for ( let i = 1; i < polygon.length - 1; i ++ ) {

		area += cross( polygon[ 0 ], polygon[ i ], polygon[ i + 1 ] );

	}

	return area * 0.5;

}

function getArea( polygon ) {

	return Math.abs( getSignedArea( polygon ) );

}

function cross( a, b, p ) {

	return ( b[ 0 ] - a[ 0 ] ) * ( p[ 1 ] - a[ 1 ] ) - ( b[ 1 ] - a[ 1 ] ) * ( p[ 0 ] - a[ 0 ] );

}

// Sutherland-Hodgman step: keeps the part of the polygon left of the edge a-b.

function clipPolygon( polygon, a, b ) {

	const result = [];

	for ( let i = 0; i < polygon.length; i ++ ) {

		const p = polygon[ i ];
		const q = polygon[ ( i + 1 ) % polygon.length ];
		const dp = cross( a, b, p );
		const dq = cross( a, b, q );

		if ( dp >= 0 ) result.push( p );

		if ( ( dp < 0 && dq > 0 ) || ( dp > 0 && dq < 0 ) ) {

			const t = dp / ( dp - dq );

			result.push( [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * t, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * t ] );

		}

	}

	return result;

}

function format( value ) {

	return String( Number( value.toFixed( 5 ) ) );

}

/**
 * Describes where two surfaces fight.
 *
 * @private
 * @param {Object} fight - The fight.
 * @return {string} The gap, the point and the normal.
 */
function describeFight( { gap, point, normal } ) {

	const formatVector = ( vector ) => vector.toArray().map( format ).join( ', ' );

	return `gap ${ format( gap ) } at point (${ formatVector( point ) }), normal (${ formatVector( normal ) })`;

}

export { FightEntry, FightFinder, describeFight, drain, isSameMaterial };
