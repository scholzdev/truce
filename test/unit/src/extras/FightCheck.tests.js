import { assertNoFights } from '../../../../src/extras/FightCheck.js';

import { BackSide, DoubleSide } from '../../../../src/constants.js';
import { BoxGeometry } from '../../../../src/geometries/BoxGeometry.js';
import { PlaneGeometry } from '../../../../src/geometries/PlaneGeometry.js';
import { PlaneHelper } from '../../../../src/helpers/PlaneHelper.js';
import { MeshBasicMaterial } from '../../../../src/materials/MeshBasicMaterial.js';
import { Plane } from '../../../../src/math/Plane.js';
import { Color } from '../../../../src/math/Color.js';
import { Matrix4 } from '../../../../src/math/Matrix4.js';
import { Vector3 } from '../../../../src/math/Vector3.js';
import { BatchedMesh } from '../../../../src/objects/BatchedMesh.js';
import { Group } from '../../../../src/objects/Group.js';
import { InstancedMesh } from '../../../../src/objects/InstancedMesh.js';
import { Mesh } from '../../../../src/objects/Mesh.js';
import { Scene } from '../../../../src/scenes/Scene.js';

function plane( name, size = 1, parameters = {}, segments = 1 ) {

	const mesh = new Mesh( new PlaneGeometry( size, size, segments, segments ), new MeshBasicMaterial( parameters ) );
	mesh.name = name;
	return mesh;

}

function box( name, parameters = {} ) {

	const mesh = new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshBasicMaterial( parameters ) );
	mesh.name = name;
	return mesh;

}

function scene( ...objects ) {

	return new Scene().add( ...objects );

}

function getMessage( root, minGap ) {

	try {

		assertNoFights( root, minGap );

	} catch ( e ) {

		return e.message;

	}

	return '';

}

export default QUnit.module( 'Extras', () => {

	QUnit.module( 'FightCheck', () => {

		QUnit.test( 'poster on a wall', ( assert ) => {

			const wall = plane( 'wall', 4 );
			const poster = plane( 'poster' );
			const root = scene( wall, poster );

			const message = getMessage( root );
			assert.ok( message.includes( '"wall"' ) && message.includes( '"poster"' ), 'names both' );
			assert.ok( message.includes( 'normal (0, 0, 1)' ), 'reports the normal' );
			assert.ok( message.includes( 'gap 0 at point (' ), 'reports gap and point' );

			poster.position.z = 0.0001;
			assert.throws( () => assertNoFights( root ), '0.0001 apart' );

			poster.position.z = 0.001;
			assertNoFights( root );
			assert.ok( true, 'moved by exactly minGap' );

			poster.position.z = 0.01;
			assertNoFights( root );
			assert.throws( () => assertNoFights( root, 0.1 ), 'custom minGap' );

		} );

		QUnit.test( 'layers', ( assert ) => {

			const wall = plane( 'wall', 4 );
			const poster = plane( 'poster' );
			const group = new Group();
			const root = scene( wall, group.add( poster ) );

			poster.zLayer = 1;
			assert.ok( getMessage( root ).includes( 'poster.zLayer = 1' ), 'Fights as long as the wall has no layer, and offers one' );

			wall.zLayer = 1;
			assert.throws( () => assertNoFights( root ), 'The same layer' );

			wall.zLayer = 0;
			assertNoFights( root );

			poster.zLayer = null;
			group.zLayer = 1;
			assertNoFights( root );

			group.zLayer = 0;
			assert.throws( () => assertNoFights( root ), 'The same layer, taken over from the group' );

		} );

		QUnit.test( 'nested and rotated', ( assert ) => {

			const outer = new Group();
			outer.position.set( 100, - 20, 7 );
			outer.rotation.set( 0.3, 1.2, - 0.7 );
			const inner = new Group();
			inner.rotation.y = Math.PI / 2;
			inner.scale.setScalar( 3 );

			const wall = plane( 'wall', 4 );
			const poster = plane( 'poster' );
			poster.position.x = 0.5;
			outer.add( inner.add( wall, poster ) );

			assert.throws( () => assertNoFights( scene( outer ) ) );

		} );

		QUnit.test( 'neighbouring tiles', ( assert ) => {

			const group = new Group();
			group.position.set( 1000.1, 3.3, - 500.7 );
			group.rotation.set( 0.4, 0.5, 0.6 );

			for ( let x = 0; x < 3; x ++ ) {

				for ( let y = 0; y < 3; y ++ ) {

					const tile = plane( `tile ${ x } ${ y }` );
					tile.position.set( x, y, 0 );
					group.add( tile );

				}

			}

			assert.strictEqual( getMessage( scene( group ) ), '' );

		} );

		QUnit.test( 'sides', ( assert ) => {

			const lower = box( 'lower' );
			const upper = box( 'upper' );
			upper.position.y = 1;
			assert.strictEqual( getMessage( scene( lower, upper ) ), '', 'stacked boxes' );

			lower.material.side = DoubleSide;
			upper.material.side = DoubleSide;
			assert.throws( () => assertNoFights( scene( lower, upper ) ), 'double sided stacked boxes' );

			const front = plane( 'front' );
			const back = plane( 'back' );
			back.rotation.y = Math.PI;
			assert.strictEqual( getMessage( scene( front, back ) ), '', 'opposite planes' );

			back.material.side = BackSide;
			assert.throws( () => assertNoFights( scene( front, back ) ), 'BackSide' );

		} );

		QUnit.test( 'mirrored scale', ( assert ) => {

			const wall = plane( 'wall', 4 );
			const poster = plane( 'poster' );

			poster.scale.x = - 1;
			assert.throws( () => assertNoFights( scene( wall, poster ) ), 'mirrored in the plane' );

			poster.scale.set( 1, 1, - 1 );
			assert.strictEqual( getMessage( scene( wall, poster ) ), '', 'mirrored along the normal, faces away' );

			poster.rotation.y = Math.PI;
			assert.throws( () => assertNoFights( scene( wall, poster ) ), 'mirrored and turned back' );

		} );

		QUnit.test( 'skipped', ( assert ) => {

			const wall = plane( 'wall', 4 );
			const poster = plane( 'poster' );
			const group = new Group().add( poster );
			const root = scene( wall, group );

			group.visible = false;
			assert.strictEqual( getMessage( root ), '', 'invisible parent' );
			group.visible = true;

			poster.material.visible = false;
			assert.strictEqual( getMessage( root ), '', 'invisible material' );
			poster.material.visible = true;

			poster.material.polygonOffset = true;
			assert.strictEqual( getMessage( root ), '', 'polygonOffset' );
			poster.material.polygonOffset = false;

			wall.material.depthTest = false;
			assert.strictEqual( getMessage( root ), '', 'depthTest' );
			wall.material.depthTest = true;

			poster.rotation.x = 0.5;
			assert.strictEqual( getMessage( root ), '', 'crossing planes' );
			poster.rotation.x = 0;

			assert.throws( () => assertNoFights( root ) );

		} );

		QUnit.test( 'material array and non indexed geometry', ( assert ) => {

			const floor = plane( 'floor', 4 );
			floor.rotation.x = - Math.PI / 2;

			const materials = [];
			for ( let i = 0; i < 6; i ++ ) materials.push( new MeshBasicMaterial() );

			const crate = new Mesh( new BoxGeometry().toNonIndexed(), materials );
			crate.position.y = - 0.5; // top face on the floor
			const root = scene( floor, crate );

			assert.throws( () => assertNoFights( root ) );

			materials[ 2 ].polygonOffset = true; // +y
			assert.strictEqual( getMessage( root ), '' );

		} );

		QUnit.test( 'one line per pair', ( assert ) => {

			const a = plane( 'a', 1, {}, 4 );
			const b = plane( 'b', 1, {}, 4 );
			const c = plane( '' );
			const d = plane( 'd' );
			c.position.x = 10;
			d.position.x = 10;

			const lines = getMessage( scene( a, b, c, d ) ).split( '\n' ).filter( line => line.startsWith( '- ' ) );
			assert.strictEqual( lines.length, 2 );
			assert.ok( lines[ 1 ].includes( `Mesh ${ c.uuid }` ), 'unnamed mesh' );

		} );

		QUnit.test( 'helpers that place themselves', ( assert ) => {

			const wall = plane( 'wall', 4 );
			const helper = new PlaneHelper( new Plane( new Vector3( 0, 0, 1 ), - 3 ), 2 );
			const root = scene( wall, helper );

			assert.strictEqual( getMessage( root ), '', 'The helper is in front of the wall' );

			wall.position.z = 3;
			assert.ok( getMessage( root ).includes( '"wall"' ), 'The helper lies on the wall' );

		} );

		QUnit.test( 'different tessellation', ( assert ) => {

			const coarse = plane( 'coarse' );
			const fine = plane( 'fine', 1, {}, 7 );
			coarse.rotation.y = fine.rotation.y = Math.PI / 2; // all of x equal

			assert.throws( () => assertNoFights( scene( coarse, fine ) ) );

		} );

		QUnit.test( 'names a place that one can see', ( assert ) => {

			const crates = [ 0, 0.5 ].map( ( x, i ) => {

				const crate = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );
				crate.name = `crate ${ i }`;
				crate.position.set( x, 0.5, x );
				return crate;

			} );

			assert.ok( getMessage( scene( ...crates ) ).includes( 'normal (0, 1, 0)' ), 'the tops, not the bottoms' );

		} );

		QUnit.test( 'without depth', ( assert ) => {

			const a = plane( 'a', 1, { depthWrite: false } );
			const b = plane( 'b', 1, { depthWrite: false } );
			assert.strictEqual( getMessage( scene( a, b ) ), '', 'neither writes depth' );

			a.material.depthWrite = true;
			assert.throws( () => assertNoFights( scene( a, b ) ), 'one of them does' );

		} );

		QUnit.test( 'within one mesh', ( assert ) => {

			// the first two triangles once more

			const geometry = new PlaneGeometry();
			geometry.setIndex( [ ...geometry.index.array, ...geometry.index.array ] );
			geometry.addGroup( 0, 6, 0 );
			geometry.addGroup( 6, 6, 1 );

			const sign = new Mesh( geometry, new MeshBasicMaterial() );
			sign.name = 'sign';
			assert.strictEqual( getMessage( scene( sign ) ), '', 'nobody can see it with one plain material' );

			sign.material.vertexColors = true;
			assert.ok( getMessage( scene( sign ) ).includes( '"sign", two surfaces of the same mesh: gap 0 at point (' ), 'vertex colors' );

			sign.material = [ new MeshBasicMaterial(), new MeshBasicMaterial() ];
			assert.ok( getMessage( scene( sign ) ).includes( 'A layer cannot fix this' ), 'two materials' );

			geometry.index.array.set( [ 6, 7, 8 ].map( ( i ) => geometry.index.array[ i ] ).reverse(), 6 );
			geometry.index.array.set( [ 9, 10, 11 ].map( ( i ) => geometry.index.array[ i ] ).reverse(), 9 );
			geometry.index.needsUpdate = true;
			assert.strictEqual( getMessage( scene( sign ) ), '', 'back to back' );

			const smooth = plane( 'smooth', 1, { vertexColors: true }, 20 );
			assert.strictEqual( getMessage( scene( smooth ) ), '', 'neighbouring triangles' );

		} );

		QUnit.test( 'instances', ( assert ) => {

			const wall = plane( 'wall', 1 );
			wall.position.x = 5;

			const tiles = new InstancedMesh( new PlaneGeometry(), new MeshBasicMaterial(), 3 );
			tiles.name = 'tiles';
			for ( let i = 0; i < 3; i ++ ) tiles.setMatrixAt( i, new Matrix4().makeTranslation( i * 2.5, 0, 0 ) );

			assert.ok( getMessage( scene( wall, tiles ) ).includes( '"wall" and "tiles" (instance 2)' ), 'with another mesh' );

			wall.zLayer = 0;
			tiles.zLayer = 1;
			assert.strictEqual( getMessage( scene( wall, tiles ) ), '', 'layers' );

			tiles.setMatrixAt( 1, new Matrix4().makeTranslation( 0.5, 0, 0 ) );
			assert.strictEqual( getMessage( scene( wall, tiles ) ), '', 'they look the same' );

			tiles.setColorAt( 0, new Color( 1, 0, 0 ) );
			assert.ok( getMessage( scene( wall, tiles ) ).includes( '"tiles", its instances 0 and 1' ), 'with each other' );

			tiles.setMatrixAt( 1, new Matrix4().makeScale( 0, 0, 0 ) );
			assert.strictEqual( getMessage( scene( wall, tiles ) ), '', 'hidden instance' );

		} );

		QUnit.test( 'batched meshes', ( assert ) => {

			const batch = new BatchedMesh( 3, 100, 100, new MeshBasicMaterial( { vertexColors: true } ) );
			batch.name = 'batch';
			const crate = batch.addGeometry( new BoxGeometry() );
			const poster = batch.addGeometry( new PlaneGeometry( 0.5, 0.5 ) );

			batch.addInstance( crate );
			const second = batch.addInstance( poster );
			assert.strictEqual( getMessage( scene( batch ) ), '', 'the poster is in the crate' );

			batch.setMatrixAt( second, new Matrix4().makeTranslation( 0, 0, 0.5 ) );
			assert.ok( getMessage( scene( batch ) ).includes( '"batch", its instances 0 and 1' ), 'on the crate' );

			batch.setVisibleAt( second, false );
			assert.strictEqual( getMessage( scene( batch ) ), '', 'hidden instance' );

			const other = plane( 'other', 0.5 );
			other.position.z = 0.5;
			assert.ok( getMessage( scene( batch, other ) ).includes( '"batch" (instance 0) and "other"' ), 'with another mesh' );

		} );

	} );

} );
