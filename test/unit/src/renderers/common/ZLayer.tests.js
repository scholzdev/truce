import {
	ArrayCamera, BoxGeometry, BufferGeometry, CubeCamera, DataTexture, DirectionalLight, DoubleSide, EquirectangularReflectionMapping, Group, LinearSRGBColorSpace, LOD, Line, LineBasicMaterial, LineSegments,
	Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial,
	RenderTarget, Scene, Sprite, SpriteMaterial, Vector3, Vector4
} from '../../../../../src/Three.Core.js';
import { BundleGroup, CubeRenderTarget, MeshBasicNodeMaterial, PMREMGenerator, RenderPipeline, WebGPURenderer } from 'truce/webgpu';
import { modelViewProjection, pass, positionLocal } from 'truce/tsl';
import { countBuiltPrograms, getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

const RED = [ 255, 0, 0 ];
const GREEN = [ 0, 255, 0 ];

const plane = new PlaneGeometry( 2, 2 );

function createMesh( name, color, zLayer = null ) {

	const mesh = new Mesh( plane, new MeshBasicMaterial( { color } ) );
	mesh.name = name;
	mesh.zLayer = zLayer;
	return mesh;

}

// Draws into 16 x 16 pixels, which a surface of 2 x 2 units at the origin fills.
function createSetup( renderer, samples = 0 ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
	camera.position.z = 5;
	const target = new RenderTarget( 16, 16, { samples } );
	target.texture.colorSpace = LinearSRGBColorSpace;

	async function getPixels( draw, ...area ) {

		const previousTarget = renderer.getRenderTarget();
		renderer.setRenderTarget( target );

		try {

			draw();

		} finally {

			renderer.setRenderTarget( previousTarget );

		}

		return renderer.readRenderTargetPixelsAsync( target, ...area );

	}

	async function getColor( draw = () => renderer.render( scene, camera ) ) {

		const pixel = await getPixels( draw, 8, 8, 1, 1 );
		return Array.from( pixel.slice( 0, 3 ) );

	}

	return { scene, camera, target, getPixels, getColor };

}

function getMessage( run ) {

	try {

		run();

	} catch ( e ) {

		return e.message;

	}

	return '';

}

async function testTouchingObjects( assert, renderer, { scene, camera, getColor } ) {

	// Drawn last, also after the sprite, the wall takes every tie.
	const wall = createMesh( 'wall', 0xff0000, 0 );
	wall.material.transparent = true;
	wall.renderOrder = 1;

	// Lines and points go through the centers of the four middle pixels.
	const line = new BufferGeometry().setFromPoints( [ - 1, 1 ].flatMap( ( y ) => [ new Vector3( - 1, y / 16, 0 ), new Vector3( 1, y / 16, 0 ) ] ) );
	const points = new BufferGeometry().setFromPoints( [ - 1, 1 ].flatMap( ( y ) => [ new Vector3( - 1 / 16, y / 16, 0 ), new Vector3( 1 / 16, y / 16, 0 ) ] ) );

	const custom = new MeshBasicNodeMaterial( { color: 0x00ff00 } );
	custom.vertexNode = modelViewProjection.mul( 1 );

	const moved = new MeshBasicNodeMaterial( { color: 0x00ff00 } );
	moved.positionNode = positionLocal.mul( 1 );

	const posters = {
		mesh: createMesh( 'mesh', 0x00ff00 ),
		line: new LineSegments( line, new LineBasicMaterial( { color: 0x00ff00 } ) ),
		points: new Points( points, new PointsMaterial( { color: 0x00ff00 } ) ),
		sprite: new Sprite( new SpriteMaterial( { color: 0x00ff00 } ) ),
		vertexNode: new Mesh( plane, custom ),
		positionNode: new Mesh( plane, moved )
	};

	// The projection of the orthographic camera, with y up and down.
	const flipped = new OrthographicCamera( - 1, 1, - 1, 1, 0.1, 10 );
	const perspective = new PerspectiveCamera( 2 * Math.atan( 1 / 5 ) * 180 / Math.PI, 1, 0.1, 10 );
	flipped.position.z = perspective.position.z = 5;

	scene.add( wall );

	for ( const [ name, poster ] of Object.entries( posters ) ) {

		scene.add( poster );

		for ( const [ view, viewCamera ] of Object.entries( { orthographic: camera, perspective } ) ) {

			const draw = () => renderer.render( scene, viewCamera );

			// Two different shaders can round the logarithmic depth of a tie differently, in three.js as well.
			if ( renderer.logarithmicDepthBuffer === false || name !== 'vertexNode' || view !== 'perspective' ) {

				poster.zLayer = 0;
				assert.deepEqual( await getColor( draw ), RED, `${ name }, ${ view }: layer 0 on layer 0` );

			}

			poster.zLayer = 1;
			assert.deepEqual( await getColor( draw ), GREEN, `${ name }, ${ view }: layer 1 on layer 0` );
			poster.zLayer = - 1;
			assert.deepEqual( await getColor( draw ), RED, `${ name }, ${ view }: layer - 1 on layer 0` );

		}

		scene.remove( poster );

	}

	wall.material.side = posters.mesh.material.side = DoubleSide;
	scene.add( posters.mesh );
	posters.mesh.zLayer = 1;
	assert.deepEqual( await getColor( () => renderer.render( scene, flipped ) ), GREEN, 'A camera with y down' );

}

// The fallback of the WebGL 2 backend for browsers without EXT_clip_control. Returns null if there is no WebGL 2.
export async function createLogarithmicRenderer() {

	const { WebGL2RenderingContext } = globalThis;

	if ( WebGL2RenderingContext === undefined ) return null;

	const { getExtension, getSupportedExtensions } = WebGL2RenderingContext.prototype;
	const hidden = 'EXT_clip_control';

	WebGL2RenderingContext.prototype.getExtension = function ( name ) {

		return name === hidden ? null : getExtension.call( this, name );

	};

	WebGL2RenderingContext.prototype.getSupportedExtensions = function () {

		return getSupportedExtensions.call( this ).filter( ( name ) => name !== hidden );

	};

	try {

		const renderer = new WebGPURenderer( { antialias: false, forceWebGL: true } );
		await renderer.init();
		return renderer;

	} catch {

		return null;

	} finally {

		Object.assign( WebGL2RenderingContext.prototype, { getExtension, getSupportedExtensions } );

	}

}

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'ZLayer', () => {

		for ( const backend of [ 'webgpu', 'webgl' ] ) {

			function layerTest( name, run ) {

				QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					const setup = createSetup( renderer );

					try {

						await run( assert, renderer, setup );

					} finally {

						setup.target.dispose();

					}

				} );

			}

			layerTest( 'Lists every object without a layer', async ( assert, renderer, { scene, camera } ) => {

				const room = new Group();
				room.name = 'room';
				scene.add( room );
				scene.zLayer = 0;

				const hidden = createMesh( 'hidden', 0xff0000 );
				hidden.visible = false;

				const unseen = createMesh( 'unseen', 0xff0000 );
				unseen.layers.set( 3 );

				const outside = createMesh( 'outside', 0xff0000 );
				outside.position.x = 1000;

				room.add( createMesh( 'wall', 0xff0000, 0 ), createMesh( 'poster', 0xff0000 ), hidden, unseen );
				room.children[ 0 ].add( createMesh( 'inherits', 0xff0000 ) );
				scene.add( outside, new Line( plane, new LineBasicMaterial() ), new Points( plane, new PointsMaterial() ), new Sprite( new SpriteMaterial() ) );

				const calls = renderer.info.render.drawCalls;
				let message;
				const programs = await countBuiltPrograms( renderer, () => {

					message = getMessage( () => renderer.render( scene, camera ) );

				} );

				assert.deepEqual( message.split( '\n' ).slice( 0, - 1 ), [
					'THREE.WebGPURenderer: 5 objects have no zLayer, so nothing was drawn:',
					'- Mesh "poster" in Group "room"',
					'- Mesh "outside" in Scene',
					'- Line with a PlaneGeometry, children[ 2 ] in Scene',
					'- Points with a PlaneGeometry, children[ 3 ] in Scene',
					'- Sprite with a BufferGeometry, children[ 4 ] in Scene'
				] );
				assert.ok( message.includes( 'object.zLayer = 0' ), 'Tells the fix' );
				assert.strictEqual( renderer.info.render.drawCalls, calls, 'Nothing was drawn' );
				assert.strictEqual( programs, 0, 'Nothing was compiled' );

				assert.ok( getMessage( () => renderer.render( room.children[ 1 ], camera ) ).includes( '1 object has no zLayer' ), 'An object without a scene' );

			} );

			layerTest( 'Lists at most 20 objects', async ( assert, renderer, { scene, camera } ) => {

				for ( let i = 0; i < 23; i ++ ) scene.add( createMesh( `mesh ${ i }`, 0xff0000 ) );

				const lines = getMessage( () => renderer.render( scene, camera ) ).split( '\n' );

				assert.strictEqual( lines.length, 23, 'A head line, 20 objects, the rest and the fix' );
				assert.strictEqual( lines[ 21 ], '- and 3 more' );

			} );

			layerTest( 'Lists a model once, by its root', async ( assert, renderer, { scene, camera } ) => {

				const model = new Group();
				model.name = 'Sketchfab_Scene';

				for ( let i = 0; i < 60; i ++ ) model.add( new Group().add( createMesh( `Object_${ i }`, 0xff0000 ) ) );

				const helper = new Object3D().add( new Mesh( plane ), createMesh( 'X', 0xff0000 ) );
				const broken = new Group().add( createMesh( 'a', 0xff0000 ), createMesh( 'b', 0xff0000 ) );
				broken.zLayer = '1';

				scene.add( model, createMesh( 'floor', 0xff0000 ), helper, new Group().add( broken ) );

				assert.deepEqual( getMessage( () => renderer.render( scene, camera ) ).split( '\n' ).slice( 0, - 1 ), [
					'THREE.WebGPURenderer: 65 objects have no zLayer, so nothing was drawn:',
					'- 60 objects in the tree of Group "Sketchfab_Scene" in Scene: Mesh "Object_0", Mesh "Object_1", Mesh "Object_2", Mesh "Object_3", Mesh "Object_4", ...',
					'- Mesh "floor" in Scene',
					'- 2 objects in the tree of Object3D, children[ 2 ] in Scene: Mesh, Mesh "X"',
					'- 2 objects in the tree of Group, children[ 0 ] in Group: its zLayer "1" is not a finite number: Mesh "a", Mesh "b"'
				] );

			} );

			layerTest( 'Refuses values that are no finite number', async ( assert, renderer, { scene, camera } ) => {

				const group = new Group();
				const mesh = createMesh( 'mesh', 0xff0000 );
				group.zLayer = 0;
				scene.add( group.add( mesh ) );

				for ( const zLayer of [ '1', NaN, Infinity, undefined ] ) {

					mesh.zLayer = zLayer;
					assert.ok( getMessage( () => renderer.render( scene, camera ) ).includes( 'is not a finite number' ), String( zLayer ) );

				}

			} );

			layerTest( 'Checks the hidden levels of a LOD', async ( assert, renderer, { scene, camera, getColor } ) => {

				const far = new Group().add( createMesh( 'far', 0xff0000 ) );
				const lod = new LOD().addLevel( createMesh( 'near', 0x00ff00, 0 ), 0 ).addLevel( far, 50 );
				scene.add( lod );

				for ( let i = 0; i < 2; i ++ ) assert.throws( () => renderer.render( scene, camera ), /1 object has no zLayer.*\n- Mesh "far"/, `Frame ${ i }` );

				far.children[ 0 ].visible = false;
				assert.deepEqual( await getColor(), GREEN, 'Hidden by the user' );
				far.children[ 0 ].visible = true;

				for ( const object of [ far.children[ 0 ], far, lod ] ) {

					object.zLayer = 0;
					assert.deepEqual( await getColor(), GREEN, `Layer on the ${ object.type }` );
					object.zLayer = null;

				}

			} );

			layerTest( 'Draws correctly after the layer was set', async ( assert, renderer, { scene, camera, getColor } ) => {

				const mesh = createMesh( 'mesh', 0x00ff00 );
				const bundle = new BundleGroup();
				scene.add( bundle.add( mesh ) );

				await assert.rejects( getColor(), /no zLayer/ );
				await assert.rejects( renderer.compileAsync( scene, camera ), /1 object has no zLayer.*\n- Mesh "mesh" in BundleGroup/ );

				mesh.zLayer = 0;
				await renderer.compileAsync( scene, camera );
				assert.deepEqual( await getColor(), GREEN );
				assert.strictEqual( renderer.getRenderTarget(), null, 'The render target is restored' );

			} );

			layerTest( 'A pass throws at the end and draws correctly afterwards', async ( assert, renderer, { scene, camera, getColor } ) => {

				const mesh = createMesh( 'mesh', 0x00ff00 );
				const overlay = new Scene().add( createMesh( 'overlay', 0x000000 ) );
				scene.add( mesh );

				const state = () => [ renderer.toneMapping, renderer.outputColorSpace, renderer.getMRT(), renderer.autoClear, renderer.xr.enabled, scene.name, scene.overrideMaterial ];
				const before = state();
				const pipeline = new RenderPipeline( renderer, pass( scene, camera ).add( pass( overlay, camera ) ) );

				await assert.rejects( getColor( () => pipeline.render() ), /2 objects have no zLayer.*\n- Mesh "\w+".*\n- Mesh "\w+"/ );
				assert.deepEqual( state(), before, 'The state is restored' );

				mesh.zLayer = overlay.children[ 0 ].zLayer = 0;
				assert.deepEqual( await getColor( () => pipeline.render() ), GREEN );

				pipeline.dispose();

			} );

			layerTest( 'A nested error restores the renderer', async ( assert, renderer, { scene, camera, getColor } ) => {

				const mesh = createMesh( 'mesh', 0x00ff00 );
				const screen = new Mesh( plane, new MeshBasicNodeMaterial( { colorNode: pass( new Scene().add( mesh ), camera ) } ) );
				screen.zLayer = 0;
				scene.add( screen );

				let calls = 0;
				scene.onBeforeRender = () => calls ++;
				scene.onAfterRender = () => calls --;

				const state = () => [ renderer.autoClear, renderer.xr.enabled, renderer.getRenderTarget(), renderer.info.currentCall, calls ];
				const { enabled } = renderer.xr;
				renderer.xr.enabled = true;

				try {

					const before = state();

					// The canvas needs an output pass, which is drawn after the nested error.
					assert.throws( () => renderer.render( scene, camera ), /1 object has no zLayer.*\n- Mesh "mesh"/ );
					assert.deepEqual( state(), before, 'After an error in a pass' );

					mesh.zLayer = 0;
					renderer.render( scene, camera );
					assert.deepEqual( state(), before, 'After the next render' );
					assert.deepEqual( await getColor(), GREEN );

					screen.zLayer = null;
					assert.throws( () => renderer.render( scene, camera ), /no zLayer/ );
					assert.deepEqual( state(), before, 'After an error in the scene' );

					const hud = new Scene().add( createMesh( 'hud', 0x0000ff, 0 ) );
					scene.onAfterRender = () => {

						calls --;
						renderer.autoClear = false;
						renderer.render( hud, camera );
						renderer.autoClear = before[ 0 ];

					};

					assert.throws( () => renderer.render( scene, camera ), /no zLayer/ );
					assert.deepEqual( state(), before, 'After an error with a render call in onAfterRender' );

				} finally {

					renderer.xr.enabled = enabled;

				}

			} );

			layerTest( 'An environment map from a failed frame is complete', async ( assert, renderer, { scene, getColor } ) => {

				const camera = new PerspectiveCamera( 50, 1, 0.1, 10 );
				camera.position.z = 5;

				const mesh = createMesh( 'mesh', 0xff0000 );
				mesh.scale.setScalar( 0.1 );
				mesh.position.x = 0.9;
				scene.add( mesh );

				const background = new DataTexture( new Uint8Array( [ 0, 255, 0, 255, 0, 255, 0, 255 ] ), 2, 1 );
				background.mapping = EquirectangularReflectionMapping;
				background.needsUpdate = true;
				scene.background = background;

				const pipeline = new RenderPipeline( renderer, pass( scene, camera ) );

				await assert.rejects( getColor( () => pipeline.render() ), /no zLayer/ );
				mesh.zLayer = 0;
				assert.deepEqual( await getColor( () => pipeline.render() ), GREEN );

				pipeline.dispose();
				background.dispose();

			} );

			layerTest( 'Objects that only a shadow camera sees', async ( assert, renderer, { scene, getColor } ) => {

				const floor = new Mesh( new PlaneGeometry( 2, 2 ), new MeshLambertMaterial( { color: 0x00ff00 } ) );
				floor.receiveShadow = true;
				floor.zLayer = 0;

				const caster = new Mesh( new BoxGeometry( 0.1, 0.1, 0.1 ), new MeshBasicMaterial() );
				caster.name = 'caster';
				caster.castShadow = true;
				caster.position.set( 0.8, 0.8, 0.5 );
				caster.layers.set( 1 );

				const light = new DirectionalLight( 0xffffff, 2 * Math.PI );
				light.position.z = 5;
				light.castShadow = true;
				light.shadow.camera.layers.enable( 1 );

				scene.add( floor, caster, light );

				const { enabled } = renderer.shadowMap;
				renderer.shadowMap.enabled = true;

				try {

					await assert.rejects( getColor(), /1 object has no zLayer.*\n- Mesh "caster"/ );
					assert.strictEqual( scene.overrideMaterial, null, 'The scene is restored' );

					caster.zLayer = 0;
					assert.deepEqual( await getColor(), GREEN );

				} finally {

					renderer.shadowMap.enabled = enabled;
					light.dispose();

				}

			} );

			layerTest( 'Cube cameras and environment maps restore the renderer', async ( assert, renderer, { scene, getColor } ) => {

				const mesh = createMesh( 'mesh', 0x00ff00 );
				scene.add( mesh );

				const cubeTarget = new CubeRenderTarget( 16 );
				const generator = new PMREMGenerator( renderer );

				assert.throws( () => new CubeCamera( 0.1, 10, cubeTarget ).update( renderer, scene ), /no zLayer/ );
				assert.throws( () => generator.fromScene( scene, 0.1 ), /no zLayer/ );
				assert.strictEqual( renderer.getRenderTarget(), null, 'Render target' );
				assert.strictEqual( scene.background, null, 'Background' );

				mesh.zLayer = 0;
				assert.deepEqual( await getColor(), GREEN );

				cubeTarget.dispose();
				generator.dispose();

			} );

			layerTest( 'The higher layer is visible where objects touch', testTouchingObjects );

			layerTest( 'An orthographic camera does not clip shifted objects', async ( assert, renderer, { scene, getColor } ) => {

				const poster = createMesh( 'poster', 0x00ff00 );
				const wall = createMesh( 'wall', 0xff0000, 0 );
				scene.add( poster, wall );

				for ( const [ size, near, far, z, layer ] of [[ 540, 0.1, 10, 1, 3 ], [ 1, 0, 1, 0, 1 ]] ) {

					const camera = new OrthographicCamera( - size, size, size, - size, near, far );
					camera.position.z = z;
					poster.scale.setScalar( size );
					wall.scale.setScalar( size );
					poster.zLayer = layer;
					assert.deepEqual( await getColor( () => renderer.render( scene, camera ) ), GREEN, `Layer ${ layer }, ${ z } in front of the camera` );

				}

				const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
				camera.position.z = 1;
				poster.visible = false;
				wall.zLayer = - 1;
				assert.deepEqual( await getColor( () => renderer.render( scene, camera ) ), RED, 'Layer - 1 at the far plane' );

				// Both layers reach the end of the depth range, the nearer object still covers the other one.
				const pixelCamera = new OrthographicCamera( - 540, 540, 540, - 540, 0.1, 10 );
				pixelCamera.position.z = 1;
				poster.visible = true;
				poster.position.z = 0.5;
				poster.scale.setScalar( 540 );
				wall.scale.setScalar( 540 );
				poster.zLayer = wall.zLayer = 3;
				assert.deepEqual( await getColor( () => renderer.render( scene, pixelCamera ) ), GREEN, 'The nearer object on the same layer' );

			} );

			layerTest( 'An orthographic camera that sees far', async ( assert, renderer, { scene, target, getPixels } ) => {

				// Different triangles, so the depths are interpolated differently. Drawn last, the wall takes every tie.
				const poster = createMesh( 'poster', 0x00ff00, 1 );
				const wall = createMesh( 'wall', 0xff0000, 0 );
				poster.scale.setScalar( 1.9 );
				wall.scale.setScalar( 2.2 );
				wall.renderOrder = 1;

				const pivot = new Group();
				pivot.rotation.x = - Math.PI / 4;
				scene.add( pivot.add( poster, wall ) );

				const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 100000 );
				camera.position.z = 100;
				target.setSize( 64, 64 );

				const pixels = await getPixels( () => renderer.render( scene, camera ), 0, 0, 64, 64 );
				assert.strictEqual( pixels.filter( ( value, i ) => i % 4 === 0 && value > 0 ).length, 0, 'No pixel of the wall' );
				assert.strictEqual( pixels.filter( ( value, i ) => i % 4 === 1 && value === 255 ).length, 64 * 64, 'Only the poster' );

				// Both planes begin behind the camera.
				poster.scale.set( 10, 500, 1 );
				wall.scale.set( 12, 500, 1 );
				poster.position.y = wall.position.y = 484.44;

				const floorCamera = new OrthographicCamera( - 5, 5, 5, - 5, 0.1, 2000 );
				floorCamera.position.z = 10;

				const floor = await getPixels( () => renderer.render( scene, floorCamera ), 0, 0, 64, 64 );
				assert.strictEqual( floor.filter( ( value, i ) => i % 4 === 0 && value > 0 ).length, 0, 'Behind the camera: no pixel of the wall' );
				assert.strictEqual( floor.filter( ( value, i ) => i % 4 === 1 && value === 255 ).length, 64 * 64, 'Behind the camera: only the poster' );

			} );

			layerTest( 'Every camera of an ArrayCamera uses its own projection', async ( assert, renderer, { scene, getPixels } ) => {

				const wall = createMesh( 'wall', 0xff0000, 0 );
				wall.renderOrder = 1;
				scene.add( wall, createMesh( 'poster', 0x00ff00, 1 ) );

				const cameras = [ 0.1, 2 ].map( ( near, i ) => {

					const camera = new PerspectiveCamera( 2 * Math.atan( 1 / 5 ) * 180 / Math.PI, 1, near, 10 );
					camera.viewport = new Vector4( i * 8, 0, 8, 16 );
					camera.position.z = 5;
					camera.updateMatrixWorld();
					return camera;

				} );

				const camera = new ArrayCamera( cameras );
				camera.position.z = 5;

				const pixels = await getPixels( () => renderer.render( scene, camera ), 0, 0, 16, 16 );

				for ( const i of [ 0, 1 ] ) {

					const half = pixels.filter( ( value, j ) => ( j >> 5 ) % 2 === i );
					assert.strictEqual( half.filter( ( value, j ) => j % 4 === 0 && value > 0 ).length, 0, `Camera ${ i }: no pixel of the wall` );
					assert.strictEqual( half.filter( ( value, j ) => j % 4 === 1 && value === 255 ).length, 8 * 16, `Camera ${ i }: only the poster` );

				}

			} );

			layerTest( 'Layer 0 adds nothing to the shader', async ( assert, renderer, { scene, camera } ) => {

				const mesh = createMesh( 'mesh', 0x00ff00, 0 );
				scene.add( mesh );

				const base = await renderer.debug.getShaderAsync( scene, camera, mesh );
				mesh.zLayer = 1;
				const shifted = await renderer.debug.getShaderAsync( scene, camera, mesh );

				assert.ok( shifted.vertexShader.length > base.vertexShader.length );

			} );

			layerTest( 'Follows changes when nothing else changes', async ( assert, renderer, { scene, getColor } ) => {

				const wall = createMesh( 'wall', 0xff0000, 0 );
				wall.renderOrder = 1;

				const group = new Group();
				scene.add( wall, group.add( createMesh( 'poster', 0x00ff00 ) ) );

				for ( const target of [ group, group.children[ 0 ] ] ) {

					for ( const [ wallLayer, layer, expected ] of [[ 0, 0, RED ], [ 0, 1, GREEN ], [ 2, 1, RED ], [ 2, 3, GREEN ], [ 2, 2, RED ], [ 0, 2, GREEN ], [ 0, 0, RED ]] ) {

						wall.zLayer = wallLayer;
						target.zLayer = layer;
						assert.deepEqual( await getColor(), expected, `${ target.type }: ${ layer } on ${ wallLayer }` );

					}

				}

			} );

			layerTest( 'Changes in a render bundle', async ( assert, renderer, { scene, getColor } ) => {

				// The objects of a bundle are not sorted, so the wall is drawn last and takes every tie.
				const poster = createMesh( 'poster', 0x00ff00, 0 );
				const wall = createMesh( 'wall', 0xff0000, 0 );
				wall.renderOrder = 1;

				const bundle = new BundleGroup();
				bundle.static = false;
				scene.add( bundle.add( poster, wall ) );

				assert.deepEqual( await getColor(), RED, '0 on 0' );

				poster.zLayer = 1;
				bundle.needsUpdate = true;
				assert.deepEqual( await getColor(), GREEN, '1 on 0 needs an update' );

				poster.zLayer = - 1;
				assert.deepEqual( await getColor(), RED, '-1 on 0' );

				poster.zLayer = 2;
				assert.deepEqual( await getColor(), GREEN, '2 on 0' );

			} );

			layerTest( 'Transparent surfaces blend from the lower to the higher layer', async ( assert, renderer, { scene, getColor } ) => {

				const poster = createMesh( 'poster', 0x00ff00, 1 );
				const wall = createMesh( 'wall', 0xff0000, 0 );

				for ( const { material } of [ poster, wall ] ) {

					material.transparent = true;
					material.opacity = 0.5;

				}

				scene.add( poster, wall );

				const [ red, green ] = await getColor();
				assert.ok( Math.abs( red - 64 ) < 3 && Math.abs( green - 128 ) < 3, `The poster covers the wall: ${ red }, ${ green }` );

			} );

			layerTest( 'Does not move the shadow', async ( assert, renderer, { scene, getColor } ) => {

				const floor = new Mesh( plane, new MeshLambertMaterial( { color: 0x00ff00 } ) );
				floor.receiveShadow = true;
				floor.zLayer = 0;

				// Below the floor, which the layer would change, and only visible for the shadow camera.
				const caster = createMesh( 'caster', 0xffffff, 1000 );
				caster.castShadow = true;
				caster.material.side = DoubleSide;
				caster.position.z = - 0.5;
				caster.layers.set( 1 );

				const light = new DirectionalLight( 0xffffff, 2 * Math.PI );
				light.position.z = 5;
				light.castShadow = true;
				light.shadow.camera.layers.enable( 1 );

				scene.add( floor, caster, light );

				const { enabled } = renderer.shadowMap;
				renderer.shadowMap.enabled = true;

				try {

					assert.deepEqual( await getColor(), GREEN, 'Below the floor' );

					// The shadow map is drawn once per animation frame.
					await new Promise( requestAnimationFrame );
					caster.position.z = 0.5;
					assert.deepEqual( await getColor(), [ 0, 0, 0 ], 'Above the floor' );

				} finally {

					renderer.shadowMap.enabled = enabled;
					light.dispose();

				}

			} );

		}

		QUnit.test( 'Logarithmic depth (webgl)', async ( assert ) => {

			const renderer = await createLogarithmicRenderer();

			if ( renderer === null ) {

				assert.ok( true, 'SKIPPED: "webgl" backend is not available in this environment.' );
				return;

			}

			const setup = createSetup( renderer );
			const multisampled = createSetup( renderer, 4 );

			try {

				assert.strictEqual( renderer.logarithmicDepthBuffer, true );
				await testTouchingObjects( assert, renderer, setup );

				const wall = createMesh( 'wall', 0xff0000, 0 );
				wall.renderOrder = 1;
				multisampled.scene.add( wall, createMesh( 'poster', 0x00ff00, 1 ) );

				const camera = new PerspectiveCamera( 20, 1, 0.1, 10 );
				camera.position.z = 5;
				assert.deepEqual( await multisampled.getColor( () => renderer.render( multisampled.scene, camera ) ), GREEN, '4 samples' );

			} finally {

				setup.target.dispose();
				multisampled.target.dispose();
				renderer.dispose();

			}

		} );

	} );

} );
