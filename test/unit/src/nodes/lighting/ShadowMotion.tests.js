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

				const light = new DirectionalLight();
				const frame = { scene, camera: new OrthographicCamera(), renderer: { shadowMap: { type: PCFShadowMap } }, frameId: 1 };
				const motion = new ShadowMotion();
				const getMatrix = ( object ) => {

					motion.matrixNode.update( { object } );
					return motion.matrixNode.value;

				};

				assert.ok( getMatrix( mesh ).equals( new Matrix4() ), 'Identity before the map was drawn' );

				motion.capture( frame, light.shadow, light );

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

				motion.capture( frame, light.shadow, light );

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

				test( 'meshes that share a draw call have their own motion', async ( assert, renderer ) => {

					const size = 64;
					const geometry = new BoxGeometry( 0.8, 0.8, 0.4 );
					const material = new MeshLambertMaterial();
					const target = new RenderTarget( size, size );
					const camera = new OrthographicCamera( - 2, 2, 2, - 2, 0.1, 20 );
					camera.position.z = 10;

					// a callback makes the renderer draw each mesh on its own, that is the reference

					const create = ( isShared ) => {

						const scene = new Scene();
						const lights = [ new DirectionalLight( 0xffffff, 2 ), new DirectionalLight( 0xffffff, 1 ) ];

						lights.forEach( ( light, i ) => {

							light.position.set( i === 0 ? 1 : - 2, 1, 5 );
							light.castShadow = true;
							light.shadow.bias = - 0.002;
							light.shadow.normalBias = 0.01;
							light.shadow.camera.far = 20;
							light.shadow.autoUpdate = false;
							light.shadow.maxLag = Infinity;
							light.shadow.needsUpdate = true;

						} );

						const meshes = Array.from( { length: 12 }, ( _, i ) => {

							const mesh = new Mesh( geometry, material );
							mesh.position.set( i % 4 - 1.5, Math.floor( i / 4 ) - 1, 0 );
							mesh.castShadow = mesh.receiveShadow = true;
							mesh.zLayer = 0;
							if ( isShared === false ) mesh.onBeforeRender = () => {};

							return mesh;

						} );

						// it is drawn first, and its callback can change the others in the middle of a render call

						const first = new Mesh( geometry, material );
						first.position.set( 0, 0, - 5 );
						first.zLayer = 0;
						first.renderOrder = - 1;
						first.onBeforeRender = () => {};

						scene.add( ...lights, ...meshes, first );

						return { scene, lights, meshes, first };

					};

					const { backend: { draw: backendDraw }, backend } = renderer;
					const { enabled } = renderer.shadowMap;
					const previousTarget = renderer.getRenderTarget();

					let drawCalls = 0;

					const render = async ( scene ) => {

						await new Promise( requestAnimationFrame );
						drawCalls = 0;
						renderer.setRenderTarget( target );
						renderer.render( scene, camera );
						renderer.setRenderTarget( previousTarget );
						return Array.from( await renderer.readRenderTargetPixelsAsync( target, 0, 0, size, size ) );

					};

					renderer.shadowMap.enabled = true;
					backend.draw = function ( ...args ) {

						drawCalls ++;
						return backendDraw.apply( this, args );

					};

					try {

						const shared = create( true );
						const single = create( false );

						// moves some meshes, and draws the map of one light again

						const steps = [
							[ 'nothing moved', () => {} ],
							[ 'different motions', ( { meshes } ) => meshes.forEach( ( mesh, i ) => {

								mesh.position.z = - 0.1 * ( i % 5 );
								mesh.rotation.z = 0.1 * ( i % 3 );
								mesh.scale.setScalar( 1 - 0.05 * ( i % 2 ) );

							} ) ],
							[ 'one map is new', ( { lights, meshes } ) => {

								lights[ 1 ].shadow.needsUpdate = true;
								meshes[ 3 ].position.z = - 1;

							} ],
							[ 'both maps have other motions', ( { meshes } ) => {

								meshes[ 3 ].position.z = - 0.5;
								meshes[ 7 ].position.z = - 0.5;

							} ],
							[ 'other rows', ( { meshes } ) => {

								meshes[ 0 ].visible = false;
								meshes[ 5 ].position.x += 0.1;

							} ],
							[ 'both maps are new', ( { lights } ) => lights.forEach( ( { shadow } ) => shadow.needsUpdate = true ) ],
							[ 'stands still', () => {} ],
							[ 'one mesh moves', ( { meshes } ) => meshes[ 6 ].position.z -= 0.4 ],
							[ 'a callback moves another one', ( { meshes, first } ) => first.onBeforeRender = () => {

								meshes[ 9 ].position.z = - 0.6;
								meshes[ 9 ].updateMatrixWorld();

							} ],
							[ 'both maps are new again', ( { lights, first } ) => {

								first.onBeforeRender = () => {};

								lights.forEach( ( { shadow } ) => shadow.needsUpdate = true );

							} ],
							// the shaders already know that nothing has moved, so the meshes are drawn one by one
							[ 'a callback moves the first one', ( { meshes, first } ) => first.onBeforeRender = () => {

								meshes[ 2 ].position.z = - 0.9;
								meshes[ 2 ].updateMatrixWorld();

							}, 13 ],
							[ 'and the next picture', ( { first } ) => first.onBeforeRender = () => {} ]
						];

						for ( const [ name, change, maxCalls = 4 ] of steps ) {

							change( shared );
							change( single );

							const pixels = await render( shared.scene );
							const calls = drawCalls;
							const reference = await render( single.scene );

							let wrong = 0;
							for ( let i = 0; i < pixels.length; i ++ ) if ( Math.abs( pixels[ i ] - reference[ i ] ) > 1 ) wrong ++;

							assert.equal( wrong, 0, `${ name }: same pixels` );
							assert.ok( calls <= maxCalls && drawCalls >= 12, `${ name }: ${ calls } instead of ${ drawCalls } draw calls` );

						}

						shared.lights.concat( single.lights ).forEach( ( light ) => light.dispose() );

					} finally {

						backend.draw = backendDraw;
						renderer.shadowMap.enabled = enabled;
						target.dispose();
						geometry.dispose();
						material.dispose();

					}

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
