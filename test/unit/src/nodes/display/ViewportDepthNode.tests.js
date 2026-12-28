import {
	ArrayCamera, DepthTexture, FloatType, Group, Mesh, MeshBasicMaterial, NearestFilter, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
	RenderTarget, Scene, Vector2, Vector3, Vector4, getConsoleFunction, setConsoleFunction
} from '../../../../../src/Three.Core.js';
import { MeshBasicNodeMaterial, RenderPipeline } from 'three/webgpu';
import {
	Fn, depth, float, fog, instanceIndex, instancedArray, ivec2, linearDepth, pass, reflector, screenUV, texture, textureLoad, vec3, vec4,
	viewDepth, viewportDepthTexture, viewportLinearDepth
} from 'three/tsl';
import { createLogarithmicRenderer } from '../../renderers/common/ZLayer.tests.js';
import { getSharedRenderer } from '../tsl/gpu-test-utils.js';

const plane = new PlaneGeometry( 1e4, 1e4 );

// A surface in front of the camera, whose color is the given node.
function createSurface( distance, node = vec4( 1 ), parameters = {} ) {

	const mesh = new Mesh( plane, new MeshBasicNodeMaterial( { fragmentNode: node, ...parameters } ) );
	mesh.position.z = - distance;
	mesh.zLayer = 0;
	return mesh;

}

// Draws into 16 x 16 pixels of 32 bit floats and returns the red and the green value of one of them.
async function getNumbers( renderer, draw, x = 8, y = 8 ) {

	const target = new RenderTarget( 16, 16, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter } );
	const previousTarget = renderer.getRenderTarget();
	renderer.setRenderTarget( target );

	try {

		draw();

	} finally {

		renderer.setRenderTarget( previousTarget );

	}

	const pixel = await renderer.readRenderTargetPixelsAsync( target, x, y, 1, 1 );
	target.dispose();
	return Array.from( pixel.slice( 0, 2 ) );

}

// Looks through a pane of glass, which shows the given nodes, at some walls.
function getNumbersOfGlass( renderer, camera, [ red, green = float( 0 ) ], walls, distance, x, y ) {

	const glass = createSurface( distance, vec4( red, green, 0, 1 ), { transparent: true } );
	const scene = new Scene().add( glass, ...walls );

	return getNumbers( renderer, () => renderer.render( scene, camera ), x, y );

}

// Looks at some walls in post-processing, which shows the given nodes.
async function getNumbersOfPass( renderer, camera, getNodes, walls, x, y, options ) {

	const scenePass = pass( new Scene().add( ...walls ), camera, options );
	const [ red, green = float( 0 ) ] = getNodes( scenePass );
	const pipeline = new RenderPipeline( renderer, vec4( red, green, 0, 1 ) );
	pipeline.outputColorTransform = false;

	const numbers = await getNumbers( renderer, () => pipeline.render(), x, y );
	pipeline.dispose();
	scenePass.dispose();
	return numbers;

}

const getNodesOfPass = ( scenePass ) => [ scenePass.getViewDepthNode(), viewDepth( scenePass.getTextureNode( 'depth' ).sample( screenUV ).r ) ];

export default QUnit.module( 'Nodes', () => {

	QUnit.module( 'Display', () => {

		QUnit.module( 'ViewportDepthNode', ( hooks ) => {

			let logarithmicRenderer;

			function getRenderer( backend ) {

				if ( backend !== 'webgl, logarithmic' ) return getSharedRenderer( backend );
				if ( logarithmicRenderer === undefined ) logarithmicRenderer = createLogarithmicRenderer();
				return logarithmicRenderer;

			}

			hooks.after( async () => {

				const renderer = await logarithmicRenderer;
				if ( renderer ) renderer.dispose();

			} );

			for ( const backend of [ 'webgpu', 'webgl', 'webgl, logarithmic' ] ) {

				function depthTest( name, run ) {

					QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

						const renderer = await getRenderer( backend );

						if ( renderer === null ) {

							assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
							return;

						}

						// Checks the metres of a wall and of a pane of glass in front of it, in materials and in post-processing.
						async function check( camera, distance, message, tolerance = 2e-6 * distance, x = 8, y = 8 ) {

							const walls = () => [ createSurface( distance ) ];
							const [ glass, wall ] = await getNumbersOfGlass( renderer, camera, [ viewDepth(), viewDepth( viewportDepthTexture() ) ], walls(), distance / 2, x, y );
							const [ byMethod, byTexture ] = await getNumbersOfPass( renderer, camera, getNodesOfPass, walls(), x, y );

							assert.closeTo( glass, distance / 2, tolerance, `${ message }: the surface that is drawn` );
							assert.closeTo( wall, distance, tolerance, `${ message }: the scene behind it` );
							assert.closeTo( byMethod, distance, tolerance, `${ message }: a pass` );
							assert.closeTo( byTexture, distance, tolerance, `${ message }: the depth texture of a pass` );

						}

						await run( assert, renderer, check );

					} );

				}

				depthTest( 'viewDepth() returns metres', async ( assert, renderer, check ) => {

					// an orthographic depth has the same precision everywhere, here 0.06 mm

					const cameras = {
						perspective: [ new PerspectiveCamera( 50, 1, 0.1, 1000 ) ],
						orthographic: [ new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 1000 ), 2e-4 ]
					};

					for ( const [ type, [ camera, tolerance ]] of Object.entries( cameras ) ) {

						for ( const distance of [ 0.5, 900 ] ) await check( camera, distance, `${ type }, ${ distance } m`, tolerance );

						camera.zoom = 3;
						camera.setViewOffset( 100, 100, 60, 10, 20, 30 );
						await check( camera, 20, `${ type }, zoom and view offset`, tolerance );

						new Group().add( camera ).scale.setScalar( 4 );
						await check( camera, 20, `${ type }, scaled parent`, tolerance );

					}

				} );

				depthTest( 'viewDepth() is precise far away', async ( assert, renderer, check ) => {

					for ( const distance of [ 1000, 100000 ] ) await check( new PerspectiveCamera( 50, 1, 0.1, 1e6 ), distance, `${ distance } m` );

				} );

				depthTest( 'viewDepth() is the distance along the view direction', async ( assert, renderer, check ) => {

					// the way to the corner of this picture is 2.6 times as long

					await check( new PerspectiveCamera( 120, 1, 0.1, 1000 ), 20, 'In the corner', undefined, 0, 0 );

				} );

				depthTest( 'viewDepth() returns the far value where nothing was drawn', async ( assert, renderer ) => {

					for ( const camera of [ new PerspectiveCamera( 50, 1, 0.1, 1e6 ), new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 1e6 ) ] ) {

						const [ behind ] = await getNumbersOfGlass( renderer, camera, [ viewDepth( viewportDepthTexture() ) ], [], 20 );
						const numbers = await getNumbersOfPass( renderer, camera, getNodesOfPass, [] );

						assert.deepEqual( [ behind, ...numbers ], [ 1e6, 1e6, 1e6 ], camera.type );

					}

				} );

				depthTest( 'viewDepth() with an array camera', async ( assert, renderer ) => {

					const createCamera = ( width, height, ...cameras ) => new ArrayCamera( cameras.map( ( camera, i ) => {

						camera.viewport = new Vector4( i * width / 2, 0, width / 2, height );
						camera.position.z = i * 30;
						camera.updateMatrixWorld();
						return camera;

					} ) );

					// near and far of the array camera itself are 0.1 and 2000

					const cameras = {
						perspective: createCamera( 16, 16, new PerspectiveCamera( 50, 1, 0.5, 1e5 ), new PerspectiveCamera( 50, 1, 2, 500 ) ),
						orthographic: createCamera( 16, 16, new OrthographicCamera( - 1, 1, 1, - 1, 0.5, 1000 ), new OrthographicCamera( - 1, 1, 1, - 1, 2, 500 ) )
					};

					for ( const [ type, camera ] of Object.entries( cameras ) ) {

						for ( const i of [ 0, 1 ] ) {

							const [ glass, wall ] = await getNumbersOfGlass( renderer, camera, [ viewDepth(), viewDepth( viewportDepthTexture() ) ], [ createSurface( 100 ) ], 50, 4 + i * 8 );

							assert.closeTo( glass, 50 + i * 30, 2e-4, `${ type }, camera ${ i }: the surface that is drawn` );
							assert.closeTo( wall, 100 + i * 30, 2e-4, `${ type }, camera ${ i }: the scene behind it` );

						}

					}

					// a pass has the size of the canvas

					const { x: width, y: height } = renderer.getDrawingBufferSize( new Vector2() );
					const camera = createCamera( width, height, new PerspectiveCamera( 50, 1, 0.5, 5000 ), new PerspectiveCamera( 50, 1, 0.5, 5000 ) );

					for ( const i of [ 0, 1 ] ) {

						const numbers = await getNumbersOfPass( renderer, camera, getNodesOfPass, [ createSurface( 100 ) ], 4 + i * 8 );

						for ( const number of numbers ) assert.closeTo( number, 100 + i * 30, 2e-4, `In a pass, camera ${ i }` );

					}

				} );

				depthTest( 'viewDepth() with the depth texture of another camera', async ( assert, renderer ) => {

					const camera = new PerspectiveCamera( 50, 1, 0.1, 1000 );
					const otherCamera = new PerspectiveCamera( 50, 1, 2, 5000 );
					const target = new RenderTarget( 16, 16, { depthTexture: new DepthTexture( 16, 16, FloatType ) } );

					const previousTarget = renderer.getRenderTarget();

					renderer.setRenderTarget( target );
					renderer.render( new Scene().add( createSurface( 3000 ) ), otherCamera );
					renderer.setRenderTarget( previousTarget );

					const node = viewDepth( texture( target.depthTexture ), otherCamera );
					const [ inMaterial ] = await getNumbersOfGlass( renderer, camera, [ node ], [], 20 );
					const [ inPass ] = await getNumbersOfPass( renderer, camera, () => [ node ], [ createSurface( 20 ) ] );

					assert.closeTo( inMaterial, 3000, 6e-3, 'In a material' );
					assert.closeTo( inPass, 3000, 6e-3, 'In post-processing' );

					const buffer = instancedArray( 1, 'float' );

					await renderer.computeAsync( Fn( () => {

						buffer.element( instanceIndex ).assign( viewDepth( textureLoad( target.depthTexture, ivec2( 8, 8 ) ), otherCamera ) );

					} )().compute( 1 ) );

					const [ inCompute ] = new Float32Array( await renderer.getArrayBufferAsync( buffer.value ) );

					assert.closeTo( inCompute, 3000, 6e-3, 'In a compute shader' );

					target.dispose();

				} );

				depthTest( 'viewDepth() in a mirror', async ( assert, renderer ) => {

					// The mirror is 10 m in front of the camera, the glass 20 m and the wall 40 m behind the camera.
					const mirror = reflector();
					mirror.target.position.z = - 10;
					mirror.target.rotation.x = 0.3;
					mirror.target.add( createSurface( 0, vec4( mirror.rgb, 1 ) ) );

					const glass = createSurface( - 20, vec4( viewDepth(), viewDepth( viewportDepthTexture() ), 0, 1000 ).div( 1000 ), { transparent: true } );
					const wall = createSurface( - 40 );
					glass.rotation.y = wall.rotation.y = Math.PI;

					const scene = new Scene().add( mirror.target, glass, wall );
					const camera = new PerspectiveCamera( 50, 1, 0.1, 1000 );

					const normal = new Vector3( 0, 0, 1 ).applyEuler( mirror.target.rotation );
					const { z } = camera.position.clone().sub( mirror.target.position ).reflect( normal ).add( mirror.target.position ); // of the mirrored camera

					for ( const y of [ 2, 8, 13 ] ) {

						const [ surface, behind ] = await getNumbers( renderer, () => renderer.render( scene, camera ), 8, y );

						assert.ok( surface > 0.03 && surface < 0.07, `The mirror shows the glass: ${ surface }` );
						assert.closeTo( behind / surface, ( 40 - z ) / ( 20 - z ), 0.03, `The scene behind the glass, row ${ y }` );

					}

					wall.visible = false;
					assert.strictEqual( ( await getNumbers( renderer, () => renderer.render( scene, camera ) ) )[ 1 ], 1, 'Nothing behind the glass' );

				} );

				depthTest( 'viewDepth() with layers, samples, functions and plain materials', async ( assert, renderer ) => {

					const camera = new PerspectiveCamera( 50, 1, 0.1, 1000 );

					const poster = createSurface( 100 );
					poster.zLayer = 2;
					const [ behind ] = await getNumbersOfGlass( renderer, camera, [ viewDepth( viewportDepthTexture() ) ], [ poster ], 50 );
					assert.closeTo( behind, 100 / ( 1 + 2 * 0.00028 ), 2e-4, 'The shift of two layers' );

					const [ multisampled ] = await getNumbersOfPass( renderer, camera, getNodesOfPass, [ createSurface( 100 ) ], 8, 8, { samples: 4 } );
					assert.closeTo( multisampled, 100, 2e-4, 'A pass with 4 samples' );

					const getMetres = Fn( ( [ value ] ) => viewDepth( value ), { value: 'float', return: 'float' } );
					const [ inFunction ] = await getNumbersOfGlass( renderer, camera, [ getMetres( viewportDepthTexture() ) ], [ createSurface( 100 ) ], 50 );
					assert.closeTo( inFunction, 100, 2e-4, 'A function with a layout' );

					// two meshes that can share a draw call, the nearer one is visible

					const scene = new Scene();
					scene.fogNode = fog( vec3( viewDepth(), 0, 0 ), float( 1 ) );
					const material = new MeshBasicMaterial();

					for ( const distance of [ 30, 20 ] ) {

						const mesh = new Mesh( plane, material );
						mesh.position.z = - distance;
						mesh.zLayer = 0;
						scene.add( mesh );

					}

					const [ plain ] = await getNumbers( renderer, () => renderer.render( scene, camera ) );
					assert.closeTo( plain, 20, 4e-5, 'A plain material with a fog node' );

				} );

				depthTest( 'The other depth nodes return the same as in three.js', async ( assert, renderer ) => {

					// from 0 at the near plane to 1 at the far plane

					const linear = ( distance ) => ( distance - 1 ) / 99;
					const perspective = ( distance ) => 100 * ( distance - 1 ) / ( 99 * distance );

					for ( const camera of [ new PerspectiveCamera( 50, 1, 1, 100 ), new OrthographicCamera( - 1, 1, 1, - 1, 1, 100 ) ] ) {

						const { type, isOrthographicCamera } = camera;
						const walls = () => [ createSurface( 50 ) ];
						const inMaterial = ( ...nodes ) => getNumbersOfGlass( renderer, camera, nodes, walls(), 20 );

						const [ own, metres ] = await inMaterial( depth, viewDepth( depth ) );
						assert.closeTo( own, isOrthographicCamera ? linear( 20 ) : perspective( 20 ), 1e-6, `${ type }: depth` );
						assert.closeTo( metres, 20, 4e-5, `${ type }: viewDepth( depth )` );

						const [ ownLinear, behindLinear ] = await inMaterial( linearDepth(), viewportLinearDepth );
						assert.closeTo( ownLinear, linear( 20 ), 1e-6, `${ type }: linearDepth()` );
						assert.closeTo( behindLinear, linear( 50 ), 1e-6, `${ type }: viewportLinearDepth` );

						const [ viewZ, passLinear ] = await getNumbersOfPass( renderer, camera, ( scenePass ) => [ scenePass.getViewZNode(), scenePass.getLinearDepthNode() ], walls() );
						assert.closeTo( viewZ, - 50, 1e-4, `${ type }: getViewZNode()` );
						assert.closeTo( passLinear, linear( 50 ), 1e-6, `${ type }: getLinearDepthNode()` );

						// from 1 to 0, if it is not logarithmic

						const [ raw ] = await inMaterial( viewportDepthTexture() );
						const standard = isOrthographicCamera ? linear( 50 ) : perspective( 50 );
						const logarithmic = isOrthographicCamera ? standard : Math.log( 50 ) / Math.log( 100 );
						assert.closeTo( raw, renderer.reversedDepthBuffer ? 1 - standard : logarithmic, 1e-6, `${ type }: viewportDepthTexture()` );

					}

				} );

			}

			QUnit.test( 'viewDepth() asks for the camera in a full-screen pass', async ( assert ) => {

				const renderer = await getRenderer( 'webgpu' ) || await getRenderer( 'webgl' );

				if ( renderer === null ) {

					assert.ok( true, 'SKIPPED: No backend is available in this environment.' );
					return;

				}

				const camera = new PerspectiveCamera( 50, 1, 0.1, 1000 );
				const messages = [];
				const previousConsole = getConsoleFunction();
				setConsoleFunction( ( type, message ) => messages.push( message ) );

				try {

					await getNumbersOfPass( renderer, camera, getNodesOfPass, [ createSurface( 20 ) ] );
					assert.deepEqual( messages, [], 'The camera of a pass is known' );

					await getNumbersOfPass( renderer, camera, ( scenePass ) => [ viewDepth( texture( scenePass.getTexture( 'depth' ) ) ), scenePass.r ], [ createSurface( 20 ) ] );
					assert.ok( messages.length === 1 && messages[ 0 ].includes( 'getViewDepthNode()' ), messages.join() );

				} finally {

					setConsoleFunction( previousConsole );

				}

			} );

		} );

	} );

} );
