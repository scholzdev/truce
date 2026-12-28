import {
	ArrayCamera, DirectionalLight, DoubleSide, LinearSRGBColorSpace, Mesh, MeshLambertMaterial, OrthographicCamera, PlaneGeometry, PointLight, RenderTarget,
	Scene, ShadowMaterial, SpotLight
} from '../../../../../src/Truce.Core.js';
import { MeshLambertNodeMaterial } from 'truce/webgpu';
import { lights, modelViewMatrix, positionLocal, vec4 } from 'truce/tsl';
import { getSharedRenderer } from '../tsl/gpu-test-utils.js';

const SIZE = 16;

// A wall behind a plane that only shades the left half of it. The camera does not see the plane. Another wall is far away.
function createScene( light ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
	camera.position.z = 5;

	const material = new MeshLambertMaterial( { side: DoubleSide } );

	const wall = new Mesh( new PlaneGeometry( 2, 2 ), material );
	wall.position.z = - 1;
	wall.receiveShadow = true;

	const farWall = wall.clone();
	farWall.position.x = 20;

	const caster = new Mesh( new PlaneGeometry( 4, 8 ), material );
	caster.position.x = - 2;
	caster.castShadow = true;
	caster.layers.set( 1 );

	light.position.z = 3;
	light.castShadow = true;
	light.shadow.camera.layers.enable( 1 );

	wall.zLayer = farWall.zLayer = caster.zLayer = 0;
	scene.add( wall, farWall, caster, light );

	const dispose = () => {

		for ( const object of [ wall.geometry, caster.geometry, material, light ] ) object.dispose();

	};

	return { scene, camera, wall, caster, light, dispose };

}

export default QUnit.module( 'Nodes', () => {

	QUnit.module( 'Lighting', () => {

		QUnit.module( 'ShadowNode', () => {

			for ( const backend of [ 'webgpu', 'webgl' ] ) {

				// `draw()` returns whether the left and the right half of the wall are lit, and counts the passes of the shadow maps

				const test = ( name, callback ) => QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					const target = new RenderTarget( SIZE, SIZE );
					target.texture.colorSpace = LinearSRGBColorSpace;

					const { backend: rendererBackend, shadowMap } = renderer;
					const { beginRender, clear } = rendererBackend;
					const { enabled } = shadowMap;

					let passes = 0;

					const draw = async ( scene, camera, isNewFrame = true ) => {

						if ( isNewFrame ) renderer.updateFrame();

						const previousTarget = renderer.getRenderTarget();
						renderer.setRenderTarget( target );
						passes = 0;
						renderer.render( scene, camera );
						const count = passes - 1;
						renderer.setRenderTarget( previousTarget );

						const pixels = await renderer.readRenderTargetPixelsAsync( target, 0, SIZE / 2, SIZE, 1 );

						return { lit: [ pixels[ SIZE ] > 20, pixels[ SIZE * 3 ] > 20 ], passes: count };

					};

					shadowMap.enabled = true;
					renderer.frameAutoUpdate = false; // shadow maps are drawn once per frame
					rendererBackend.beginRender = function ( ...args ) {

						passes ++;
						return beginRender.apply( this, args );

					};

					// the clear() of a renderer is a pass of its own, WebGL also calls it with 5 parameters in each pass

					rendererBackend.clear = function ( ...args ) {

						if ( args.length === 4 ) passes ++;
						return clear.apply( this, args );

					};

					try {

						await callback( assert, draw, renderer );

					} finally {

						Object.assign( rendererBackend, { beginRender, clear } );
						shadowMap.enabled = enabled;
						renderer.frameAutoUpdate = true;
						target.dispose();

					}

				} );

				test( 'one pass for each face of a point light', async ( assert, draw, renderer ) => {

					const { scene, camera, caster, dispose } = createScene( new PointLight( 0xffffff, 100 ) );
					const { autoClear } = renderer;

					try {

						assert.deepEqual( await draw( scene, camera ), { lit: [ false, true ], passes: 6 }, 'a shadow on the left' );

						caster.position.x = 2;
						assert.deepEqual( await draw( scene, camera ), { lit: [ true, false ], passes: 6 }, 'the old shadow is cleared' );

						caster.visible = renderer.autoClear = false;
						assert.deepEqual( await draw( scene, camera ), { lit: [ true, true ], passes: 6 }, 'also if there is nothing to draw, and the app clears on its own' );
						assert.false( renderer.autoClear, 'the setting of the app is kept' );

					} finally {

						renderer.autoClear = autoClear;
						dispose();

					}

				} );

				const reaches = {
					'point light': { light: () => new PointLight( 0xffffff, 100, 8 ), count: 6 },
					'spot light': { light: () => new SpotLight( 0xffffff, 100, 8, 0.6 ), count: 1 }
				};

				for ( const name in reaches ) {

					const { light: createLight, count } = reaches[ name ];
					const left = [ false, true ], right = [ true, false ], none = [ false, false ];

					test( `a ${ name } that lights nothing in view has no shadow map`, async ( assert, draw ) => {

						const { scene, camera, caster, light, dispose } = createScene( createLight() );

						try {

							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: count }, 'in view' );

							camera.position.x = 20;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'the camera looks at something else' );

							caster.position.x = 2;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'something moves' );

							light.shadow.needsUpdate = true;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: count }, 'the app needs the map' );
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'only once' );

							caster.position.x = - 2;
							camera.position.x = 0;
							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: count }, 'back in view, the map is new in the same frame' );

							light.intensity = 0;
							caster.position.x = 2;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'switched off' );

							light.intensity = 100;
							assert.deepEqual( await draw( scene, camera ), { lit: right, passes: count }, 'switched on, the map is new in the same frame' );

							light.shadow.intensity = 0;
							assert.deepEqual( await draw( scene, camera ), { lit: [ true, true ], passes: 0 }, 'an invisible shadow' );
							light.shadow.intensity = 1;

							// how far the light reaches

							camera.position.x = 19;
							light.position.x = 9.5;
							light.distance = 8;
							assert.strictEqual( ( await draw( scene, camera ) ).passes, 0, 'not into the view' );
							light.distance = 9;
							assert.strictEqual( ( await draw( scene, camera ) ).passes, count, 'a larger distance' );

							// a distance of 0 means that there is no limit

							light.distance = 0;
							light.position.x = - 1000;
							assert.strictEqual( ( await draw( scene, camera ) ).passes, count, 'a light without a distance' );

							light.distance = 8;
							assert.strictEqual( ( await draw( scene, camera ) ).passes, 0, 'a light with a distance' );
							const { map } = light.shadow; // an effect can use it for something else than the light
							assert.ok( map, 'there is a map' );
							assert.strictEqual( ( await draw( scene, camera ) ).passes, count, 'the app reads the map' );

						} finally {

							dispose();

						}

					} );

					test( `several cameras see a ${ name }`, async ( assert, draw ) => {

						const { scene, camera, caster, wall, dispose } = createScene( createLight() );
						const other = camera.clone();
						const target = new RenderTarget( SIZE, SIZE );
						other.position.x = 20;

						try {

							await draw( scene, camera );

							for ( const x of [ - 2, 2 ] ) {

								const lit = x < 0 ? left : right;

								caster.position.x = x;
								assert.deepEqual( await draw( scene, other ), { lit: none, passes: 0 }, 'the first camera does not see it' );
								assert.deepEqual( await draw( scene, camera, false ), { lit, passes: count }, 'the second one does' );

								caster.position.x = - x;
								assert.deepEqual( await draw( scene, camera ), { lit: x < 0 ? right : left, passes: count }, 'the other way round' );
								assert.deepEqual( await draw( scene, other, false ), { lit: none, passes: 0 }, 'the second one does not' );

							}

							// a mirror sees the light, but the camera does not

							let mirrorPixels = null;

							const mirror = new Mesh( wall.geometry, new MeshLambertMaterial( { emissive: 0xffffff } ) );
							mirror.position.set( 20, 0, - 0.9 );
							mirror.zLayer = 0;
							mirror.receiveShadow = true;
							mirror.onBeforeRender = ( renderer ) => {

								const previousTarget = renderer.getRenderTarget();
								renderer.setRenderTarget( target );
								renderer.render( scene, camera );
								renderer.setRenderTarget( previousTarget );
								mirrorPixels = renderer.readRenderTargetPixelsAsync( target, 0, SIZE / 2, SIZE, 1 );

							};

							scene.add( mirror );

							for ( const x of [ - 2, 2 ] ) {

								caster.position.x = x;
								const { passes } = await draw( scene, other );
								assert.strictEqual( passes, count + 1, 'the mirror and the map for it' );
								const pixels = await mirrorPixels;
								assert.deepEqual( [ pixels[ SIZE ] > 20, pixels[ SIZE * 3 ] > 20 ], x < 0 ? left : right, 'the shadow in the mirror' );

							}

							mirror.material.dispose();

							// the views of an array camera

							const cameras = new ArrayCamera( [ camera, other ] );
							camera.viewport = other.viewport = target.viewport.clone();
							camera.updateMatrixWorld();
							other.updateMatrixWorld();
							scene.remove( mirror );
							assert.strictEqual( ( await draw( scene, cameras ) ).passes, count, 'an array camera' );

						} finally {

							target.dispose();
							dispose();

						}

					} );

					test( `the shadow map of a ${ name } is held`, async ( assert, draw ) => {

						const { scene, camera, caster, light, dispose } = createScene( createLight() );
						const { shadow } = light;

						try {

							shadow.autoUpdate = false;
							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: count }, 'the first map' );
							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: 0 }, 'nothing has moved' );

							// something moves while the light is out of view

							camera.position.x = 20;
							caster.position.x = 2;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'out of view' );
							camera.position.x = 0;
							assert.deepEqual( await draw( scene, camera ), { lit: right, passes: count }, 'the shadow would be late' );
							assert.deepEqual( await draw( scene, camera ), { lit: right, passes: 0 }, 'only once' );

							// drawn every frame for a while

							shadow.maxLag = Infinity;
							shadow.autoUpdate = true;
							assert.deepEqual( await draw( scene, camera ), { lit: right, passes: count }, 'every frame' );
							camera.position.x = 20;
							caster.position.x = - 2;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'out of view' );
							shadow.autoUpdate = false;
							assert.deepEqual( await draw( scene, camera ), { lit: none, passes: 0 }, 'held again' );
							camera.position.x = 0;
							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: count }, 'the map was not up to date' );

							caster.position.x = 2;
							assert.deepEqual( await draw( scene, camera ), { lit: left, passes: 0 }, 'now it is' );

							// the same, but the light is seen in the last frame before the map is held

							shadow.autoUpdate = true;
							await draw( scene, camera );
							shadow.autoUpdate = false;
							assert.deepEqual( await draw( scene, camera ), { lit: right, passes: 0 }, 'nothing is missing' );

						} finally {

							dispose();

						}

					} );

				}

				test( 'shaders that show the shadow of a light that is off or out of view', async ( assert, draw ) => {

					const { scene, camera, wall, light, dispose } = createScene( new PointLight( 0xffffff, 100, 8 ) );
					const materials = [];

					const add = ( material ) => {

						const mesh = new Mesh( wall.geometry, material );
						mesh.receiveShadow = true;
						mesh.zLayer = 1;
						mesh.position.set( 20, 0, - 1 );
						scene.add( mesh );
						materials.push( material );
						return mesh;

					};

					try {

						await draw( scene, camera );
						camera.position.x = 20;
						assert.strictEqual( ( await draw( scene, camera ) ).passes, 0, 'out of view' );

						// a material that draws the picture of the wall somewhere else, like one that bakes a light map

						const picture = add( Object.assign( new MeshLambertNodeMaterial(), {
							vertexNode: vec4( positionLocal.xy, 0.5, 1 ),
							lightsNode: lights( [ light ] ).context( { positionView: modelViewMatrix.mul( positionLocal ).xyz.toVarying() } )
						} ) );
						picture.position.x = 0;
						picture.frustumCulled = false;
						assert.deepEqual( await draw( scene, camera ), { lit: [ false, true ], passes: 6 }, 'in the same frame' );
						assert.deepEqual( await draw( scene, camera ), { lit: [ false, true ], passes: 6 }, 'and later' );

					} finally {

						for ( const material of materials ) material.dispose();
						dispose();

					}

					// a material that only consists of shadows

					const other = createScene( new DirectionalLight( 0xffffff, 0 ) );

					try {

						other.wall.material = new ShadowMaterial( { color: 0xffffff, opacity: 1 } );
						assert.deepEqual( await draw( other.scene, other.camera ), { lit: [ true, false ], passes: 1 }, 'the shadow is white' );
						assert.deepEqual( await draw( other.scene, other.camera ), { lit: [ true, false ], passes: 1 }, 'in each frame' );
						other.wall.material.dispose();

					} finally {

						other.dispose();

					}

				} );

			}

		} );

	} );

} );
