import { AdditiveBlending, BoxGeometry, Mesh, MeshBasicMaterial, Scene } from '../../../../../src/Three.Core.js';
import RenderList from '../../../../../src/renderers/common/RenderList.js';

const geometries = [ new BoxGeometry(), new BoxGeometry() ];
const materials = [ new MeshBasicMaterial(), new MeshBasicMaterial() ];

function createMesh( name, geometry = 0, material = materials[ 0 ], properties = {} ) {

	return Object.assign( new Mesh( geometries[ geometry ], material ), { name, _effectiveZLayer: 0 }, properties );

}

// Each entry holds a mesh, its depth and its group order. Returns the names in the order of the draw calls.
function sort( entries, list = 'opaque' ) {

	const renderList = new RenderList( { getNode: () => null }, new Scene(), {} );

	renderList.begin();

	for ( const [ mesh, z, groupOrder = 0 ] of entries ) renderList.push( mesh, mesh.geometry, mesh.material, groupOrder, z, null, null );

	renderList.sort( null, null );

	return renderList[ list ].map( ( { object } ) => object.name ).join( ' ' );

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

		QUnit.test( 'the order of the user comes first', ( assert ) => {

			const [ first, second ] = materials;

			assert.strictEqual( sort( [
				[ createMesh( 'group', 0, first ), 1, 1 ], [ createMesh( 'order', 0, first, { renderOrder: 1 } ), 1 ], [ createMesh( 'layer', 0, first, { _effectiveZLayer: 1 } ), 1 ],
				[ createMesh( 'base', 0, second ), 9 ], [ createMesh( 'below', 0, second, { _effectiveZLayer: - 1 } ), 9 ]
			] ), 'below base layer order group' );

			assert.strictEqual( sort( [[ createMesh( 'b', 0, second, { _effectiveZLayer: null } ), 1 ], [ createMesh( 'c', 1, second ), 1 ], [ createMesh( 'a', 0, first ), 1 ]] ), 'a b c', 'no layer is layer 0' );

		} );

		QUnit.test( 'objects whose order is visible are sorted by depth', ( assert ) => {

			for ( const properties of [ { depthTest: false }, { depthWrite: false }, { stencilWrite: true }, { blending: AdditiveBlending } ] ) {

				const [ first, second ] = materials.map( () => new MeshBasicMaterial( properties ) );
				const [ d, e, f ] = [ createMesh( 'd', 0, second ), createMesh( 'e', 1, first ), createMesh( 'f', 0, second ) ];

				assert.strictEqual( sort( [
					[ f, 3 ], [ e, 3 ], [ createMesh( 'c', 0, first ), 2 ], [ createMesh( 'b', 0, second ), 1 ], [ createMesh( 'a', 0, first ), 0 ], [ d, 3 ],
					[ createMesh( 'far' ), 4 ], [ createMesh( 'near' ), 1.5 ]
				] ), 'a b near far c d e f', Object.keys( properties )[ 0 ] );

			}

			// all groups of an object have the same depth and id

			const groups = createMesh( 'groups', 0, [ 0, 1, 2 ].map( () => new MeshBasicMaterial( { depthTest: false } ) ).reverse() );
			const renderList = new RenderList( { getNode: () => null }, new Scene(), {} );
			renderList.begin();
			groups.geometry.groups.slice( 0, 3 ).forEach( ( group ) => renderList.push( groups, groups.geometry, groups.material[ group.materialIndex ], 0, 0, group, null ) );
			renderList.sort( null, null );
			assert.deepEqual( renderList.opaque.map( ( { group } ) => group.materialIndex ), [ 0, 1, 2 ], 'groups' );

			const transparent = materials.map( () => new MeshBasicMaterial( { transparent: true } ) );
			assert.strictEqual( sort( [[ createMesh( 'c', 0, transparent[ 0 ] ), 1 ], [ createMesh( 'b', 0, transparent[ 1 ] ), 2 ], [ createMesh( 'a', 0, transparent[ 0 ] ), 3 ]], 'transparent' ), 'a b c', 'transparent' );

		} );

		QUnit.test( 'an occlusion query needs the objects in front first', ( assert ) => {

			const [ first, second ] = materials;
			const tested = createMesh( 'tested', 0, first, { occlusionTest: true } );
			assert.strictEqual( sort( [[ tested, 2 ], [ createMesh( 'front', 0, second ), 1 ]] ), 'front tested' );

		} );

	} );

} );
