import {
	DoubleSide, LinearSRGBColorSpace, Mesh, MeshLambertMaterial, OrthographicCamera, PlaneGeometry, PointLight, RenderTarget, Scene
} from '../../../../../src/Truce.Core.js';
import { getSharedRenderer } from '../tsl/gpu-test-utils.js';

const SIZE = 16;

// A wall behind a plane that only shades the left half of it. The camera does not see the plane.
function createScene( light ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
	camera.position.z = 5;

	const material = new MeshLambertMaterial( { side: DoubleSide } );

	const wall = new Mesh( new PlaneGeometry( 2, 2 ), material );
	wall.position.z = - 1;
	wall.receiveShadow = true;

	const caster = new Mesh( new PlaneGeometry( 4, 8 ), material );
	caster.position.x = - 2;
	caster.castShadow = true;
	caster.layers.set( 1 );

	light.position.z = 3;
	light.castShadow = true;
	light.shadow.camera.layers.enable( 1 );

	wall.zLayer = caster.zLayer = 0;
	scene.add( wall, caster, light );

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

			}

		} );

	} );

} );
