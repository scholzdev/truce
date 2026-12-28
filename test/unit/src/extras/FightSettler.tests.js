import {
	BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, assertNoFights, settleFights
} from '../../../../src/Truce.Core.js';

function createPlane( name, size, z = 0 ) {

	const mesh = new Mesh( new PlaneGeometry( size, size ), new MeshBasicMaterial() );
	mesh.name = name;
	mesh.position.z = z;
	return mesh;

}

const getNames = ( meshes ) => meshes.map( ( { name } ) => name ).sort().join();
const getLayers = ( ...objects ) => objects.map( ( { zLayer } ) => zLayer );

export default QUnit.module( 'Extras', () => {

	QUnit.module( 'FightSettler', () => {

		QUnit.test( 'the smaller mesh gets in front', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const poster = createPlane( 'poster', 1 );
			const far = createPlane( 'far', 4, - 1 );
			const model = new Group().add( poster, wall, far );
			assert.throws( () => assertNoFights( model ), 'before' );

			assert.strictEqual( getNames( settleFights( model ) ), 'poster', 'returns what it has changed' );
			assert.strictEqual( model.zLayer, 0, 'the model gets a layer' );
			assert.deepEqual( getLayers( wall, poster, far ), [ null, 0.5, null ], 'layers' );
			assert.strictEqual( settleFights( model ).length, 0, 'nothing left' );
			assertNoFights( model );

		} );

		QUnit.test( 'relative to the layer of the model', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const board = createPlane( 'board', 3 );
			const note = createPlane( 'note', 2 );
			const poster = createPlane( 'poster', 5 );
			poster.zLayer = 4;
			const model = new Group().add( wall, board, note, poster );
			model.zLayer = 3;

			settleFights( model );
			assert.deepEqual( getLayers( model, wall, board, note, poster ), [ 3, null, 3.5, 4, 4.5 ], 'the poster is still in front of all of them' );

			wall.renderOrder = 1;
			board.zLayer = note.zLayer = null;
			poster.visible = false;
			settleFights( model );
			assert.deepEqual( getLayers( wall, board, note ), [ 4, null, 3.5 ], 'the render order comes first' );

		} );

		QUnit.test( 'what is close in front stays there', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const picture = createPlane( 'picture', 1 );
			const glass = createPlane( 'glass', 1, 0.005 );
			const lamp = createPlane( 'lamp', 1, 0.5 );
			settleFights( new Group().add( wall, picture, glass, lamp ) );
			assert.deepEqual( getLayers( wall, picture, glass, lamp ), [ null, 0.5, 0.5, null ] );

			// the bottoms do not count, and neither does a mesh that looks the same

			const material = new MeshBasicMaterial();
			const crate = new Mesh( new BoxGeometry(), material );
			crate.position.z = 0.5;
			const floor = createPlane( 'floor', 4 );
			assert.strictEqual( settleFights( new Group().add( crate, floor ) ).length, 0, 'a crate on the floor' );

			floor.material = material;
			assert.strictEqual( settleFights( new Group().add( floor, new Mesh( new PlaneGeometry(), material ) ) ).length, 0, 'the same material' );

		} );

		QUnit.test( 'a row does not climb', ( assert ) => {

			const model = new Group();

			for ( let i = 0; i < 50; i ++ ) {

				const tile = createPlane( `tile ${ i }`, 1.1 );
				tile.position.x = i;
				model.add( tile );

			}

			settleFights( model );
			assert.ok( model.children.every( ( { zLayer } ) => zLayer <= 2 ), 'few layers' );
			assertNoFights( model );

		} );

		QUnit.test( 'children keep their layer', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const poster = createPlane( 'poster', 1 );
			const nail = createPlane( 'nail', 0.1, 1 );
			poster.add( nail );
			const scene = new Scene();
			wall.zLayer = poster.zLayer = 1;

			settleFights( scene.add( wall, poster, createPlane( 'without a layer', 1 ) ) );
			assert.deepEqual( getLayers( scene, wall, poster, nail ), [ null, 1, 1.5, 1 ] );
			assert.strictEqual( scene.children[ 2 ].zLayer, null, 'the renderer has to complain about this one' );

		} );

	} );

} );
