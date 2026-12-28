import { Bone, BoxGeometry, Group, MeshBasicMaterial, Skeleton, SkinnedMesh } from 'truce';
import { clone } from '../../../../examples/jsm/utils/SkeletonUtils.js';

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Utils', () => {

		QUnit.module( 'SkeletonUtils', () => {

			QUnit.test( 'clone', ( assert ) => {

				const hips = new Bone();
				const spine = new Bone();
				hips.add( spine );

				const createMesh = ( skeleton ) => {

					const mesh = new SkinnedMesh( new BoxGeometry(), new MeshBasicMaterial() );
					mesh.position.x = 2;
					mesh.updateMatrixWorld();
					mesh.bind( skeleton );
					return mesh;

				};

				const skeleton = new Skeleton( [ hips, spine ] );
				const source = new Group().add( hips, createMesh( skeleton ), createMesh( skeleton ), createMesh( new Skeleton( [ spine ] ) ) );
				const copy = clone( source );
				const [ copiedHips, body, head, weapon ] = copy.children;

				assert.notStrictEqual( body.skeleton, skeleton, 'a skeleton of its own' );
				assert.deepEqual( body.skeleton.bones, [ copiedHips, copiedHips.children[ 0 ] ], 'with the copied bones' );
				assert.strictEqual( head.skeleton, body.skeleton, 'meshes that share a skeleton still do' );
				assert.notStrictEqual( weapon.skeleton, body.skeleton, 'another skeleton stays another one' );
				assert.deepEqual( weapon.skeleton.bones, [ copiedHips.children[ 0 ] ], 'with its own bones' );
				assert.ok( body.bindMatrix.equals( source.children[ 1 ].bindMatrix ), 'the bind matrix is copied' );
				assert.notStrictEqual( clone( source ).children[ 1 ].skeleton, body.skeleton, 'each copy moves on its own' );

			} );

		} );

	} );

} );
