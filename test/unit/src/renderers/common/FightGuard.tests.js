import FightGuard from '../../../../../src/renderers/common/FightGuard.js';

import {
	BoxGeometry, CubeCamera, DoubleSide, Group, InstancedMesh, LOD, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene
} from '../../../../../src/Truce.Core.js';
import { getConsoleFunction, setConsoleFunction } from '../../../../../src/utils.js';
import CubeRenderTarget from '../../../../../src/renderers/common/CubeRenderTarget.js';
import { getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

function createPlane( name, size, z = 0, zLayer = 0 ) {

	const mesh = new Mesh( new PlaneGeometry( size, size ), new MeshBasicMaterial() );
	mesh.name = name;
	mesh.position.z = z;
	mesh.zLayer = zLayer;
	return mesh;

}

function createCamera( z = 5 ) {

	const camera = new PerspectiveCamera();
	camera.position.z = z;
	camera.updateMatrixWorld();
	return camera;

}

// Returns a function that runs as many frames as it takes to see that everything is at rest, and returns the last error message.
function createRun( scene, camera = createCamera() ) {

	const guard = new FightGuard();
	let frame = 0;

	return ( frames = 10 ) => {

		let message = '';

		for ( let i = 0; i < frames; i ++ ) {

			scene.updateMatrixWorld();
			message = '';

			try {

				guard.check( scene, camera, frame ++ );

			} catch ( error ) {

				message = error.message;

			}

		}

		return message;

	};

}

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'FightGuard', () => {

		QUnit.test( 'Names two meshes on the same plane until it is fixed', ( assert ) => {

			const poster = createPlane( 'poster', 1 );
			const wall = createPlane( 'wall', 4 );
			const run = createRun( new Scene().add( poster, wall, createPlane( 'far', 4, - 1 ) ) );

			const message = run( 1 );
			assert.ok( message.startsWith( 'TRUCE.WebGPURenderer: 1 pair of meshes flickers' ), 'In the first frame' );
			assert.ok( message.includes( 'Mesh "poster" in Scene' ) && message.includes( 'Mesh "wall" in Scene' ), 'Names both' );
			assert.notOk( message.includes( 'far' ), 'Names no other mesh' );
			assert.ok( message.includes( 'at point (' ) && message.includes( 'zLayer = 1' ), 'Says where it is and how to fix it' );
			assert.strictEqual( run(), message, 'Again in each frame' );

			poster.zLayer = 1;
			assert.strictEqual( run(), '', 'Another layer' );

			poster.zLayer = 0;
			assert.notStrictEqual( run(), '', 'The same layer again' );

			poster.position.z = 0.001;
			assert.strictEqual( run(), '', 'A small gap is enough' );

		} );

		QUnit.test( 'Lists a pair once', ( assert ) => {

			const crates = [ 0, 0.5 ].map( ( x ) => {

				const crate = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );
				crate.zLayer = 0;
				crate.position.x = x;
				return crate;

			} );

			const camera = createCamera();
			camera.position.set( 5, 5, 5 );
			camera.updateMatrixWorld();

			const message = createRun( new Scene().add( ...crates ), camera )();
			assert.ok( message.includes( '1 pair of meshes flickers' ), 'although both their tops and their fronts fight' );
			assert.ok( message.includes( 'settleFights( model )' ), 'Says what to do with a loaded model' );

		} );

		QUnit.test( 'Two render calls in one frame', ( assert ) => {

			const scene = new Scene().add( createPlane( 'a', 1 ), createPlane( 'b', 2 ) );
			const guard = new FightGuard();
			scene.updateMatrixWorld();

			assert.throws( () => guard.check( scene, createCamera(), 1 ), 'The first one' );
			assert.throws( () => guard.check( scene, createCamera(), 1 ), 'The second one' );

		} );

		QUnit.test( 'Hidden, removed and changed objects', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const poster = createPlane( 'poster', 1 );
			const scene = new Scene().add( wall, poster );
			const run = createRun( scene );
			assert.notStrictEqual( run(), '', 'On the wall' );

			wall.visible = false;
			assert.strictEqual( run( 1 ), '', 'The wall is hidden' );

			wall.visible = true;
			assert.notStrictEqual( run(), '', 'The wall is back' );

			scene.remove( wall );
			assert.strictEqual( run( 1 ), '', 'The wall is removed' );

			scene.add( createPlane( 'new wall', 4 ) );
			assert.ok( run().includes( 'new wall' ), 'Another wall' );

			poster.position.z = 1;
			assert.strictEqual( run( 1 ), '', 'Moved away, without an error in the next frame' );

		} );

		QUnit.test( 'Objects that move onto the same plane', ( assert ) => {

			const crate = createPlane( 'crate', 1, 1 );
			const run = createRun( new Scene().add( createPlane( 'floor', 4 ), crate ) );

			const messages = [];
			const previous = getConsoleFunction();
			setConsoleFunction( ( type, message ) => messages.push( type + ' ' + message ) );

			try {

				assert.strictEqual( run(), '', 'Apart' );

				crate.position.z = 0;
				assert.strictEqual( run( 30 ), '', 'The app does not stop' );
				assert.strictEqual( messages.length, 1, 'One message' );
				assert.ok( messages[ 0 ].startsWith( 'error' ) && messages[ 0 ].includes( 'Mesh "crate" in Scene' ) && messages[ 0 ].includes( 'they have moved to the same plane' ), 'Says why' );

				for ( let i = 0; i < 60; i ++ ) {

					crate.position.x = i % 2 * 0.1;
					run( 3 );

				}

				assert.strictEqual( messages.length, 20, 'Not more than 20 messages' );

			} finally {

				setConsoleFunction( previous );

			}

		} );

		QUnit.test( 'Many objects', ( assert ) => {

			const scene = new Scene().add( createPlane( 'wall', 400 ) );

			for ( let i = 0; i < 150; i ++ ) {

				const poster = createPlane( `poster ${ i }`, 1 );
				poster.position.x = i * 2 - 150;
				scene.add( poster );

			}

			const message = createRun( scene )( 200 );
			assert.ok( message.includes( '150 pairs of meshes flicker' ), 'Finds all of them' );
			assert.ok( message.includes( '- and 130 more' ), 'Lists the first ones' );

		} );

		QUnit.test( 'Silent where nobody can see it', ( assert ) => {

			const floor = createPlane( 'floor', 4 );
			const crate = new Mesh( new BoxGeometry(), new MeshBasicMaterial( { side: DoubleSide } ) );
			crate.zLayer = 0;
			crate.position.z = 0.5;

			assert.strictEqual( createRun( new Scene().add( floor, crate ) )(), '', 'A crate stands on the floor' );

			// its bottom is found first, but its top is a fight

			const plate = createPlane( 'plate', 2, 1 );
			assert.ok( createRun( new Scene().add( floor, crate, plate ) )().includes( 'plate' ), 'A plate on the plane of its top' );

			// two of them also overlap at their bottoms, which face away from the camera

			const crates = [ 1, 2 ].map( ( height ) => {

				const mesh = new Mesh( new BoxGeometry( 1, 1, height ), new MeshBasicMaterial() );
				mesh.name = `crate ${ height }`;
				mesh.zLayer = 0;
				mesh.position.set( height * 0.4, height * 0.3, height / 2 );
				return mesh;

			} );

			const camera = createCamera();
			const run = createRun( new Scene().add( ...crates ), camera );
			assert.strictEqual( run(), '', 'Two crates stand on the floor' );

			camera.position.z = - 5;
			camera.updateMatrixWorld();
			assert.notStrictEqual( run(), '', 'Seen from below' );

			camera.position.z = 5;
			camera.updateMatrixWorld();
			crates[ 1 ].scale.z = 0.5;
			crates[ 1 ].position.z = 0.5;
			assert.ok( createRun( new Scene().add( ...crates ), camera )().includes( 'normal (0, 0, 1)' ), 'Their tops are on the same plane, too' );

			const material = new MeshBasicMaterial();
			const a = createPlane( 'a', 2 ), b = createPlane( 'b', 1 );
			a.material = b.material = material;
			assert.strictEqual( createRun( new Scene().add( a, b ) )(), '', 'The same plain material' );

			const twice = createPlane( 'twice', 1 );
			twice.geometry.addGroup( 0, Infinity, 0 );
			twice.geometry.addGroup( 0, Infinity, 1 );
			twice.material = [ material, new MeshBasicMaterial( { transparent: true } ) ];
			assert.strictEqual( createRun( new Scene().add( twice ) )(), '', 'The same triangles with two materials' );

			const highlight = new Mesh( floor.geometry, new MeshBasicMaterial( { transparent: true } ) );
			highlight.zLayer = 0;
			assert.strictEqual( createRun( new Scene().add( floor, highlight ) )(), '', 'The same triangles as a second mesh' );

			const waves = new InstancedMesh( new PlaneGeometry(), new MeshBasicMaterial(), 2 );
			waves.zLayer = 0;
			waves.material.positionNode = {};
			waves.setMatrixAt( 0, new Matrix4() );
			waves.setMatrixAt( 1, new Matrix4() );
			assert.strictEqual( createRun( new Scene().add( waves ) )(), '', 'Placed by a shader' );

			const mirrored = createPlane( 'mirrored', 1 );
			mirrored.layers.set( 1 );
			const scene = new Scene().add( floor, mirrored );
			assert.strictEqual( createRun( scene )(), '', 'The camera does not see one of them' );

			camera.layers.enable( 1 );
			assert.notStrictEqual( createRun( scene, camera )(), '', 'The camera sees both' );

		} );

		QUnit.test( 'Levels of detail', ( assert ) => {

			const near = createPlane( 'near', 1 ), far = createPlane( 'far', 1.5 );
			const lod = new LOD().addLevel( near, 0 ).addLevel( far, 10 );
			const scene = new Scene().add( lod );

			// more objects than one frame can visit, so the guard still knows the last level when it finds the next one

			for ( let i = 0; i < 1500; i ++ ) scene.add( new Group() );

			const camera = new PerspectiveCamera();
			const run = createRun( scene, camera );
			let messages = '';

			for ( let i = 0; i < 30; i ++ ) {

				camera.position.z = i % 2 === 0 ? 1 : 20;
				camera.updateMatrixWorld();
				lod.update( camera );
				messages += run( 1 + i % 4 );

			}

			assert.strictEqual( messages, '', 'Only one of them is visible at a time' );

		} );

		QUnit.test( 'Instances', ( assert ) => {

			const wall = createPlane( 'wall', 4 );
			const tiles = new InstancedMesh( new PlaneGeometry(), new MeshBasicMaterial(), 2 );
			tiles.name = 'tiles';
			tiles.zLayer = 0;
			tiles.setMatrixAt( 0, new Matrix4().makeTranslation( 0, 0, 1 ) );
			tiles.setMatrixAt( 1, new Matrix4().makeTranslation( 0, 0, 2 ) );

			assert.strictEqual( createRun( new Scene().add( wall, tiles ) )(), '', 'Apart' );

			tiles.setMatrixAt( 1, new Matrix4() );
			assert.ok( createRun( new Scene().add( wall, tiles ) )().includes( 'Mesh "wall" in Scene' ), 'One instance is on the wall' );

			tiles.setMatrixAt( 0, new Matrix4().makeTranslation( 0.5, 0, 0 ) );
			tiles.material.transparent = true;

			const messages = [];
			const previous = getConsoleFunction();
			setConsoleFunction( ( type, message ) => messages.push( message ) );

			try {

				const run = createRun( new Scene().add( tiles ) );
				assert.strictEqual( run(), '', 'Two instances do not stop the app, because no layer can fix it' );
				assert.strictEqual( messages.length, 1, 'One message' );
				assert.ok( messages[ 0 ].includes( 'its instances 0 and 1' ), 'Names them' );
				assert.ok( messages[ 0 ].includes( 'polygonOffset = true' ), 'Says how to accept it' );

				tiles.material.polygonOffset = true;
				createRun( new Scene().add( tiles ) )();
				assert.strictEqual( messages.length, 1, 'Accepted' );

			} finally {

				setConsoleFunction( previous );

			}

		} );

		for ( const backend of [ 'webgpu', 'webgl' ] ) {

			QUnit.test( `Nothing is drawn (${ backend })`, async ( assert ) => {

				const renderer = await getSharedRenderer( backend );

				if ( renderer === null ) {

					assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
					return;

				}

				const size = 16;
				const target = new RenderTarget( size, size );
				target.texture.colorSpace = LinearSRGBColorSpace;

				const camera = new PerspectiveCamera( 50, 1, 0.1, 100 );
				camera.position.z = 3;

				const wall = createPlane( 'wall', 10 );
				const poster = createPlane( 'poster', 6 );
				wall.material.color.set( 0xff0000 );
				poster.material.color.set( 0x00ff00 );
				const scene = new Scene().add( wall, poster );

				const previousTarget = renderer.getRenderTarget();
				let drawCalls = 0;
				const { draw } = renderer.backend;

				const render = async () => {

					await new Promise( requestAnimationFrame );
					drawCalls = 0;
					renderer.setRenderTarget( target );

					try {

						renderer.render( scene, camera );
						return Array.from( ( await renderer.readRenderTargetPixelsAsync( target, 8, 8, 1, 1 ) ).slice( 0, 2 ) ).join();

					} catch ( error ) {

						return error.message;

					} finally {

						renderer.setRenderTarget( previousTarget );

					}

				};

				renderer.backend.draw = function ( ...args ) {

					drawCalls ++;
					return draw.apply( this, args );

				};

				try {

					assert.ok( ( await render() ).includes( 'on the same plane' ), 'Error' );
					assert.strictEqual( drawCalls, 0, 'No draw call' );

					const cubeCamera = new CubeCamera( 0.1, 100, new CubeRenderTarget( 4 ) );
					cubeCamera.position.z = 3;
					cubeCamera.updateMatrixWorld();
					cubeCamera.update( renderer, scene );
					assert.ok( drawCalls > 0, 'Pictures of the surroundings are not checked' );
					cubeCamera.renderTarget.dispose();

					poster.zLayer = 1;
					assert.strictEqual( await render(), '0,255', 'The renderer works after the fix' );

					poster.zLayer = 0;
					renderer.checkFights = false;
					await render();
					assert.strictEqual( drawCalls, 2, 'Turned off' );

				} finally {

					renderer.checkFights = true;
					renderer.backend.draw = draw;
					target.dispose();

				}

			} );

		}

	} );

} );
