import {
	BoxGeometry, DirectionalLight, DoubleSide, InstancedMesh, LinearSRGBColorSpace, Matrix4,
	Mesh, MeshLambertMaterial, OrthographicCamera, PCFShadowMap, RenderTarget, Scene, Vector3
} from '../../../../../src/Three.Core.js';
import ShadowMotion, { hasShadowMotion } from '../../../../../src/nodes/lighting/ShadowMotion.js';
import { getSharedRenderer } from '../tsl/gpu-test-utils.js';

const SIZE = 32;

// A box in the sun that fills the view, so every pixel is lit unless the box lies in its own old shadow.
function createScene( object ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 0.4, 0.4, 0.4, - 0.4, 0.1, 20 );
	camera.position.z = 10;

	const light = new DirectionalLight( 0xffffff, 3 );
	light.position.set( 1, 1, 5 );
	light.castShadow = true;
	light.shadow.bias = - 0.0005;
	light.shadow.camera.far = 20;
	light.shadow.autoUpdate = false;

	object.castShadow = object.receiveShadow = true;
	object.zLayer = 0;
	scene.add( light, object );

	return { scene, camera, light };

}

// Returns the share of the lit pixels.
async function draw( renderer, scene, camera ) {

	await new Promise( requestAnimationFrame ); // shadow maps are drawn once per frame

	const target = new RenderTarget( SIZE, SIZE );
	target.texture.colorSpace = LinearSRGBColorSpace;

	const previousTarget = renderer.getRenderTarget();
	const { enabled } = renderer.shadowMap;

	renderer.shadowMap.enabled = true;
	renderer.setRenderTarget( target );
	renderer.render( scene, camera );
	renderer.setRenderTarget( previousTarget );
	renderer.shadowMap.enabled = enabled;

	const pixels = await renderer.readRenderTargetPixelsAsync( target, 0, 0, SIZE, SIZE );
	target.dispose();

	let lit = 0;

	for ( let i = 0; i < SIZE * SIZE; i ++ ) if ( pixels[ i * 4 ] > 100 ) lit ++;

	return lit / ( SIZE * SIZE );

}

export default QUnit.module( 'Nodes', () => {

	QUnit.module( 'Lighting', () => {

		QUnit.module( 'ShadowMotion', () => {

			QUnit.test( 'remembers where objects were', ( assert ) => {

				const scene = new Scene();
				const mesh = new Mesh( new BoxGeometry() );
				const receiver = new Mesh( new BoxGeometry() );
				mesh.castShadow = mesh.receiveShadow = receiver.receiveShadow = true;
				scene.add( mesh, receiver );
				mesh.position.set( 1000, 2, 3 );
				mesh.rotation.set( 0.1, 0.2, 0.3 );
				scene.updateMatrixWorld();

				const { shadow } = new DirectionalLight();
				const frame = { scene, camera: new OrthographicCamera(), renderer: { shadowMap: { type: PCFShadowMap } }, frameId: 1 };
				const motion = new ShadowMotion();
				const getMatrix = ( object ) => {

					motion.matrixNode.update( { object } );
					return motion.matrixNode.value;

				};

				assert.ok( getMatrix( mesh ).equals( new Matrix4() ), 'Identity before the map was drawn' );

				motion.capture( frame, shadow );

				assert.ok( getMatrix( mesh ).equals( new Matrix4() ), 'Exactly the identity if the object stands still' );
				assert.notOk( hasShadowMotion( mesh ), 'No motion' );

				const point = new Vector3( 0.5, 0.5, 0.5 );
				const then = point.clone().applyMatrix4( mesh.matrixWorld );

				mesh.position.x += 2;
				mesh.rotation.y += 1;
				receiver.position.x = 5;
				scene.updateMatrixWorld();

				const now = point.clone().applyMatrix4( mesh.matrixWorld );

				assert.ok( hasShadowMotion( mesh ), 'Motion' );
				assert.ok( now.applyMatrix4( getMatrix( mesh ) ).distanceTo( then ) < 1e-9, 'A point goes back to its old place' );
				assert.notOk( hasShadowMotion( receiver ), 'Something that casts no shadow has no old shadow' );

				motion.capture( frame, shadow );

				assert.notOk( hasShadowMotion( mesh ), 'No motion after the map was drawn again' );

				mesh.position.x += 2;
				mesh.updateMatrixWorld();
				motion.dispose();

				assert.notOk( hasShadowMotion( mesh ), 'No motion after dispose()' );

			} );

			for ( const backend of [ 'webgpu', 'webgl' ] ) {

				const test = ( name, callback ) => QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					await callback( assert, renderer );

				} );

				test( 'a moving mesh does not lie in its old shadow', async ( assert, renderer ) => {

					const mesh = new Mesh( new BoxGeometry( 2, 2, 1 ), new MeshLambertMaterial( { side: DoubleSide } ) );
					const { scene, camera, light } = createScene( mesh );

					// the first map is drawn while the materials still belong to a map that is drawn every frame

					light.shadow.autoUpdate = true;
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit' );
					light.shadow.autoUpdate = false;
					light.shadow.needsUpdate = true;
					await draw( renderer, scene, camera );
					light.shadow.needsUpdate = true;
					await draw( renderer, scene, camera );

					mesh.position.z = - 0.5; // away from the light, behind the lit side in the map
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit after it moved' );
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit while it stands' );

					light.shadow.needsUpdate = true;
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit when the map is drawn again' );
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit in the frame after that' );

					mesh.geometry.dispose();
					mesh.material.dispose();
					light.dispose();

				} );

				test( 'a moving instance does not lie in its old shadow', async ( assert, renderer ) => {

					const mesh = new InstancedMesh( new BoxGeometry( 2, 2, 1 ), new MeshLambertMaterial( { side: DoubleSide } ), 1 );
					const { scene, camera, light } = createScene( mesh );

					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit' );

					mesh.setMatrixAt( 0, new Matrix4().makeTranslation( 0, 0, - 0.5 ) );
					mesh.instanceMatrix.needsUpdate = true;
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit after it moved' );

					light.shadow.needsUpdate = true;
					assert.equal( await draw( renderer, scene, camera ), 1, 'Lit when the map is drawn again' );

					mesh.dispose();
					mesh.geometry.dispose();
					mesh.material.dispose();
					light.dispose();

				} );

				test( 'other objects still cast shadows on a moving mesh', async ( assert, renderer ) => {

					const mesh = new Mesh( new BoxGeometry( 2, 2, 1 ), new MeshLambertMaterial( { side: DoubleSide } ) );
					const { scene, camera, light } = createScene( mesh );
					const roof = new Mesh( new BoxGeometry( 4, 4, 0.1 ), mesh.material );
					roof.position.set( 0.5, 0.5, 3 );
					roof.castShadow = true;
					roof.zLayer = 0;
					roof.layers.set( 1 ); // the camera does not see it
					light.shadow.camera.layers.enable( 1 );
					scene.add( roof );

					assert.equal( await draw( renderer, scene, camera ), 0, 'Dark' );

					mesh.position.z = - 0.5;
					assert.equal( await draw( renderer, scene, camera ), 0, 'Dark after it moved' );

					mesh.geometry.dispose();
					roof.geometry.dispose();
					mesh.material.dispose();
					light.dispose();

				} );

			}

		} );

	} );

} );
