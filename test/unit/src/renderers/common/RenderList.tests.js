import { AdditiveBlending, BoxGeometry, GreaterDepth, Matrix4, Mesh, MeshBasicMaterial, Scene } from '../../../../../src/Truce.Core.js';
import RenderList from '../../../../../src/renderers/common/RenderList.js';
import RenderLists from '../../../../../src/renderers/common/RenderLists.js';

const geometries = [ new BoxGeometry(), new BoxGeometry() ];
const materials = [ new MeshBasicMaterial(), new MeshBasicMaterial() ];

// The projected z of this camera is the distance.
const camera = { reversedDepth: false, projectionMatrix: new Matrix4().makeScale( 1, 1, - 1 ) };

function createMesh( name, geometry = 0, material = materials[ 0 ], properties = {} ) {

	return Object.assign( new Mesh( geometries[ geometry ], material ), { name, _effectiveZLayer: 0 }, properties );

}

function createList() {

	return new RenderList( { getNode: () => ( { setLights() {} } ) }, new Scene(), camera );

}

// Each entry holds a mesh, its depth and its group order. Returns the names in the order of the draw calls.
function sort( entries, list = 'opaque', renderList = createList(), customSort = null ) {

	renderList.begin();

	for ( const [ mesh, z, groupOrder = 0 ] of entries ) {

		const { geometry, material } = mesh;

		if ( Array.isArray( material ) ) material.forEach( ( part, i ) => renderList.push( mesh, geometry, part, groupOrder, z, geometry.groups[ i ], null ) );
		else renderList.push( mesh, geometry, material, groupOrder, z, null, null );

	}

	renderList.finish();
	renderList.sort( customSort, null );

	return renderList[ list ].map( ( { object, group } ) => object.name + ( group ? group.materialIndex : '' ) ).join( ' ' );

}

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'RenderList', () => {

		QUnit.test( 'objects of one draw call are neighbors', ( assert ) => {

			const [ first, second ] = materials;
			const mirrored = createMesh( 'mirrored' );
			mirrored.scale.x = - 1;
			mirrored.updateMatrixWorld();

			assert.strictEqual( sort( [
				[ createMesh( 'd2', 1, second ), 5 ], [ createMesh( 'a2' ), 6 ], [ createMesh( 'b1', 1 ), 2 ], [ createMesh( 'c1', 0, second ), 1 ],
				[ createMesh( 'a1' ), 3 ], [ createMesh( 'd1', 1, second ), 4 ], [ createMesh( 'b2', 1, first ), 8 ], [ createMesh( 'c2', 0, second ), 7 ]
			] ), 'c1 c2 b1 b2 a1 a2 d1 d2', 'material, geometry, depth' );

			assert.strictEqual( sort( [
				[ mirrored, 1 ], [ createMesh( 'shadow2', 0, first, { receiveShadow: true } ), 4 ], [ createMesh( 'plain1' ), 3 ],
				[ createMesh( 'shadow1', 0, first, { receiveShadow: true } ), 2 ], [ createMesh( 'plain2' ), 5 ]
			] ), 'mirrored shadow1 shadow2 plain1 plain2', 'kind' );

		} );

		QUnit.test( 'draw calls are sorted by their nearest object', ( assert ) => {

			const walls = [ 3, 1, 2 ].map( ( z ) => [ createMesh( `wall${ z }`, 0, new MeshBasicMaterial() ), z ] );
			assert.strictEqual( sort( walls ), 'wall1 wall2 wall3', 'front to back' );

			const [ first, second ] = materials;

			assert.strictEqual( sort( [
				[ createMesh( 'b2', 0, second ), 1 ], [ createMesh( 'a2', 0, first ), 9 ], [ createMesh( 'b1', 0, second ), 1 ], [ createMesh( 'a1', 0, first ), 1 ], [ createMesh( 'c', 1, first ), 1 ]
			] ), 'a1 a2 c b2 b1', 'the same depth: material, geometry, id' );

		} );

		QUnit.test( 'draw calls at a similar distance are sorted by material', ( assert ) => {

			const [ first, second ] = materials;
			const entries = ( distance ) => [
				[ createMesh( 'd', 1, second ), 4.3 * distance ], [ createMesh( 'c', 0, second ), 4.1 * distance ],
				[ createMesh( 'b', 1, first ), 4.2 * distance ], [ createMesh( 'a', 0, first ), 4 * distance ]
			];

			assert.strictEqual( sort( entries( 1 ) ), 'a b c d', 'near' );
			assert.strictEqual( sort( entries( 256 ) ), 'a b c d', 'the steps grow with the distance' );
			assert.strictEqual( sort( [[ createMesh( 'far', 0, first ), 6 ], [ createMesh( 'near', 1, second ), 4 ]] ), 'near far', 'another step' );

		} );

		QUnit.test( 'the order of the user comes first', ( assert ) => {

			const [ first, second ] = materials;

			assert.strictEqual( sort( [
				[ createMesh( 'group', 0, first ), 1, 1 ], [ createMesh( 'order', 0, first, { renderOrder: 1 } ), 1 ], [ createMesh( 'layer', 0, first, { _effectiveZLayer: 1 } ), 1 ],
				[ createMesh( 'base', 0, second ), 9 ], [ createMesh( 'below', 0, second, { _effectiveZLayer: - 1 } ), 9 ]
			] ), 'below base layer order group' );

			assert.strictEqual( sort( [[ createMesh( 'b', 0, second, { _effectiveZLayer: null } ), 1 ], [ createMesh( 'c', 1, second ), 1 ], [ createMesh( 'a', 0, first ), 1 ]] ), 'a b c', 'no layer is layer 0' );

		} );

		QUnit.test( 'objects whose order is visible are sorted by depth', ( assert ) => {

			for ( const properties of [ { depthTest: false }, { depthWrite: false }, { colorWrite: false }, { stencilWrite: true }, { blending: AdditiveBlending }, { depthFunc: GreaterDepth } ] ) {

				const [ first, second ] = materials.map( () => new MeshBasicMaterial( properties ) );
				const [ d, e, f ] = [ createMesh( 'd', 0, second ), createMesh( 'e', 1, first ), createMesh( 'f', 0, second ) ];

				assert.strictEqual( sort( [
					[ f, 3 ], [ e, 3 ], [ createMesh( 'c', 0, first ), 2 ], [ createMesh( 'b', 0, second ), 1 ], [ createMesh( 'a', 0, first ), 0 ], [ d, 3 ],
					[ createMesh( 'far' ), 4 ], [ createMesh( 'near' ), 1.5 ]
				] ), 'a b near c d e f far', Object.keys( properties )[ 0 ] );

			}

			// layers and other objects in front do not change the order around them

			const glow = createMesh( 'glow', 0, new MeshBasicMaterial( { blending: AdditiveBlending } ), { _effectiveZLayer: 1 } );
			const [ first, behind, behind2, front ] = [ 'first', 'behind', 'behind2', 'front' ].map( ( name ) => createMesh( name ) );
			assert.strictEqual( sort( [[ glow, 2 ], [ behind, 3 ], [ behind2, 4 ]] ), 'glow behind behind2', 'nothing in front' );
			assert.strictEqual( sort( [[ glow, 2 ], [ behind, 3 ], [ behind2, 4 ], [ front, 1 ], [ first, 0 ]] ), 'first front glow behind behind2', 'objects of the same draw call in front' );

			// all groups of an object have the same depth and id

			const groups = createMesh( 'groups', 0, materials.map( () => new MeshBasicMaterial( { depthTest: false } ) ).reverse() );
			assert.strictEqual( sort( [[ groups, 1 ]] ), 'groups0 groups1', 'groups' );

			const transparent = materials.map( () => new MeshBasicMaterial( { transparent: true } ) );
			assert.strictEqual( sort( [[ createMesh( 'c', 0, transparent[ 0 ] ), 1 ], [ createMesh( 'b', 0, transparent[ 1 ] ), 2 ], [ createMesh( 'a', 0, transparent[ 0 ] ), 3 ]], 'transparent' ), 'a b c', 'transparent' );

		} );

		QUnit.test( 'the last frame does not change the order', ( assert ) => {

			const [ first, second ] = materials;
			const a = createMesh( 'a', 0, first );
			const b = createMesh( 'b', 0, second );
			const c = createMesh( 'c', 0, first );
			const d = createMesh( 'd', 1, second );
			const e = createMesh( 'e', 0, new MeshBasicMaterial( { depthTest: false } ) );
			const glass = createMesh( 'glass', 0, new MeshBasicMaterial( { transparent: true } ) );
			const tested = createMesh( 'tested', 0, first, { occlusionTest: true } );

			const descending = ( x, y ) => y.object.name.localeCompare( x.object.name );
			const keep = () => 0;

			const frames = [
				[ 'first', [[ a, 1 ], [ b, 2 ], [ c, 3 ], [ d, 4 ], [ e, 5 ]], 'a c b d e' ],
				[ 'move', [[ a, 9 ], [ b, 6 ], [ c, 3 ], [ d, 1 ], [ e, 2 ]], 'd e c a b' ],
				[ 'same depth', [[ a, 1 ], [ b, 1 ], [ c, 1 ], [ d, 1 ], [ e, 1 ]], 'a c b d e' ],
				[ 'enter', [[ glass, 0 ], [ a, 9 ], [ b, 6 ], [ c, 3 ], [ d, 1 ], [ e, 2 ]], 'd e c a b' ],
				[ 'another place is transparent', [[ a, 9 ], [ glass, 0 ], [ b, 6 ], [ c, 3 ], [ d, 1 ], [ e, 2 ]], 'd e c a b' ],
				[ 'leave', [[ a, 9 ], [ c, 3 ], [ e, 2 ]], 'e c a' ],
				[ 'one', [[ b, 1 ]], 'b' ],
				[ 'others', [[ d, 5 ], [ b, 1 ], [ e, 0 ]], 'e b d' ],
				[ 'custom sort', [[ d, 5 ], [ b, 1 ], [ e, 0 ]], 'e d b', descending ],
				[ 'custom sort gets the order of the scene', [[ d, 5 ], [ b, 1 ], [ e, 0 ]], 'd b e', keep ],
				[ 'custom sort removed', [[ d, 0 ], [ b, 1 ], [ e, 2 ]], 'd b e' ],
				[ 'occlusion query', [[ a, 0 ], [ tested, 2 ], [ d, 1 ]], 'a d tested' ],
				[ 'occlusion query removed', [[ a, 0 ], [ c, 2 ], [ d, 1 ]], 'a c d' ]
			];

			const renderList = createList();
			const otherList = createList();

			for ( const [ name, entries, expected, customSort ] of frames ) {

				assert.strictEqual( sort( entries, 'opaque', renderList, customSort ), expected, name );

				const others = entries.slice( 1 ).reverse();
				assert.strictEqual( sort( others, 'opaque', otherList, customSort ), sort( others, 'opaque', createList(), customSort ), name + ', another list' );

			}

			// groups with one material only differ in their place in the scene

			const groups = createMesh( 'groups', 0, [ first, first ] );
			groups.geometry = new BoxGeometry();
			groups.geometry.groups[ 1 ].materialIndex = 0;

			sort( [[ a, 2 ], [ c, 1 ]], 'opaque', renderList );
			sort( [[ groups, 1 ]], 'opaque', renderList );
			assert.deepEqual( renderList.opaque.map( ( { group } ) => groups.geometry.groups.indexOf( group ) ), [ 0, 1 ], 'groups' );

		} );

		QUnit.test( 'a removed object does not stay in memory', ( assert ) => {

			const renderList = createList();
			const renderObject = {}; // the renderer stores the last one of an item
			const mesh = createMesh( 'mesh' );

			sort( [[ mesh, 1 ]], 'opaque', renderList );
			const [ renderItem ] = renderList.opaque;
			renderItem.renderObject = renderObject;

			sort( [[ createMesh( 'same geometry and material' ), 1 ]], 'opaque', renderList );
			assert.strictEqual( renderItem.renderObject, renderObject, 'the render object is shared' );

			sort( [[ createMesh( 'other geometry', 1 ), 1 ]], 'opaque', renderList );
			assert.strictEqual( renderItem.renderObject, null, 'other geometry' );

			renderItem.renderObject = renderObject;
			sort( [[ createMesh( 'other material', 1, materials[ 1 ] ), 1 ]], 'opaque', renderList );
			assert.strictEqual( renderItem.renderObject, null, 'other material' );

			renderItem.renderObject = renderObject;
			sort( [], 'opaque', renderList );
			assert.strictEqual( renderItem.renderObject, null, 'unused item' );

		} );

		QUnit.test( 'an occlusion query needs the objects in front first', ( assert ) => {

			const [ first, second ] = materials;
			const tested = createMesh( 'tested', 0, first, { occlusionTest: true } );
			assert.strictEqual( sort( [[ tested, 2 ], [ createMesh( 'front', 0, second ), 1 ], [ createMesh( 'nearest', 0, first ), 0 ]] ), 'nearest front tested' );

		} );

		QUnit.test( 'objects enter and leave the view', ( assert ) => {

			let seed = 1;
			const random = ( n ) => Math.floor( ( seed = seed * 16807 % 2147483647 ) / 2147483647 * n );

			const meshes = Array.from( { length: 1000 }, ( _, i ) => createMesh( `${ i }`, i % 2, materials[ random( 2 ) ] ) );
			for ( let i = 0; i < 1000; i += 10 ) meshes[ i ] = createMesh( `${ i }`, 0, materials ); // several items

			const { groups } = geometries[ 0 ];
			geometries[ 0 ].groups = [ { materialIndex: 0 }, { materialIndex: 1 } ];

			const { sort: arraySort } = Array.prototype;
			let comparisons = 0;

			// returns the number of comparisons per item, and the order

			const sortFrame = ( renderList, depths, inView ) => {

				comparisons = 0;
				Array.prototype.sort = function ( compare ) {

					return arraySort.call( this, ( a, b ) => {

						comparisons ++;
						return compare( a, b );

					} );

				};

				const entries = meshes.map( ( mesh, i ) => [ mesh, depths[ i ] ] ).filter( ( _, i ) => inView( i ) );
				const order = sort( entries, 'opaque', renderList );
				Array.prototype.sort = arraySort;

				return { order, comparisons: comparisons / renderList.opaque.length };

			};

			try {

				const renderList = createList();
				const depths = meshes.map( () => random( 500 ) );

				assert.ok( sortFrame( renderList, depths, ( i ) => i < 900 ).comparisons > 5, 'the first frame' );
				assert.ok( sortFrame( renderList, depths, ( i ) => i < 900 ).comparisons < 2, 'the same view' );

				for ( let frame = 0; frame < 20; frame ++ ) {

					// some leave the view, others enter it or move, and one gets another material

					const start = frame * 5;
					const inView = ( i ) => i >= start && i < start + 900 + frame % 3 && i % 97 !== frame;
					depths[ random( 1000 ) ] = random( 500 );
					if ( frame % 5 === 4 ) meshes[ start + 1 ].material = materials[ random( 2 ) ];

					const { order, comparisons } = sortFrame( renderList, depths, inView );
					assert.ok( comparisons < 3, `frame ${ frame }: ${ comparisons.toFixed( 1 ) } comparisons per item` );
					assert.strictEqual( order, sortFrame( createList(), depths, inView ).order, `frame ${ frame }: the order of a new list` );

				}

			} finally {

				Array.prototype.sort = arraySort;
				geometries[ 0 ].groups = groups;

			}

		} );

		QUnit.test( 'object tables', ( assert ) => {

			const lists = new RenderLists();
			const lighting = { getNode: () => ( { setLights() {} } ) };
			const nodes = { hasNodes: () => false };
			const mesh = createMesh( 'mesh' );
			let disposed = 0;

			const fill = ( table ) => {

				table.begin( { opaque: [ { object: mesh, geometry: mesh.geometry, material: mesh.material, group: null, clippingContext: null } ], transparentDoublePass: [], transparent: [] } );
				table.texture.addEventListener( 'dispose', () => disposed ++ );
				return table;

			};

			// each view has its own table

			lists.update( 0 );
			const list = lists.get( new Scene(), camera, lighting );
			const table = fill( list.getObjectTable( nodes, 0, 0 ) );
			assert.strictEqual( list.getObjectTable( nodes, 0, 0 ), table, 'the same view' );
			assert.strictEqual( new Set( [ 0, 1, 2, 3, 4, 5 ].flatMap( ( face ) => [ 0, 1 ].map( ( callDepth ) => list.getObjectTable( nodes, callDepth, face ) ) ) ).size, 12, 'cube faces and nested render calls' );
			assert.strictEqual( new Set( Array.from( { length: 200 }, ( _, layer ) => list.getObjectTable( nodes, 0, layer ) ) ).size, 6, 'many layers share them' );

			// they are freed together with the render items

			fill( list.getObjectTable( nodes, 1, 3 ) );
			lists.update( 10 );
			assert.strictEqual( disposed, 0, 'a list that was used a moment ago' );
			lists.update( 11 );
			assert.strictEqual( disposed, 2, 'a list that is not used anymore' );

			assert.notStrictEqual( list.getObjectTable( nodes, 0, 0 ), table, 'a new one if it is used again' );

			fill( lists.get( new Scene(), camera, lighting ).getObjectTable( nodes, 0, 0 ) );
			lists.dispose();
			assert.strictEqual( disposed, 3, 'dispose' );

		} );

	} );

} );
