import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Scene } from 'truce';
import { SceneOptimizer } from '../../../../examples/jsm/utils/SceneOptimizer.js';

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Utils', () => {

		QUnit.module( 'SceneOptimizer', () => {

			QUnit.test( 'toBatchedMesh separates the layers', ( assert ) => {

				const geometry = new PlaneGeometry();

				const createGroup = ( name, color, zLayer ) => {

					const group = new Group();
					group.name = name;
					group.zLayer = zLayer;

					for ( let i = 0; i < 2; i ++ ) group.add( new Mesh( geometry, new MeshStandardMaterial( { color } ) ) );

					return group;

				};

				const walls = createGroup( 'walls', 0xff0000, 0 );
				const posters = createGroup( 'posters', 0x00ff00, 1 );

				// the own layer of an object wins

				const others = createGroup( 'others', 0x0000ff, 5 );
				for ( const mesh of others.children ) mesh.zLayer = 1;

				const scene = new Scene();
				scene.add( walls, posters, others );

				new SceneOptimizer( scene ).toBatchedMesh();

				const batches = [];

				scene.traverse( ( object ) => {

					if ( object.isBatchedMesh === true ) batches.push( [ object.parent.name, object.zLayer, object.instanceCount ] );

				} );

				assert.deepEqual( batches, [[ 'walls', null, 2 ], [ 'posters', null, 4 ]] );

			} );

		} );

	} );

} );
