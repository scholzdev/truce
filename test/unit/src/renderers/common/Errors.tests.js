import { hasRenderErrors } from '../../../../../src/nodes/core/NodeUtils.js';
import {
	AddOperation, AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, Color, CubeTexture, CustomBlending, DataTexture, DirectionalLight, DoubleSide, Fog, Light, LightProbe, LineBasicMaterial, LineLoop, LinearSRGBColorSpace,
	Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, MultiplyBlending, NoToneMapping, Object3D, OrthographicCamera, PlaneGeometry, PointLight, RenderTarget, Scene, ShaderMaterial, SubtractiveBlending, Texture, Vector3
} from '../../../../../src/Truce.Core.js';
import { BlendMode, BundleGroup, MeshBasicNodeMaterial, MeshLambertNodeMaterial, Node, NodeUpdateType, PMREMGenerator, RenderPipeline } from 'truce/webgpu';
import { Fn, If, Loop, atomicAdd, attribute, color, float, glslFn, instancedArray, instanceIndex, mix, mrt, normalLocal, output, pass, positionLocal, rtt, struct, texture, uv, vec2, vec3, vec4, wgslFn, workgroupBarrier } from 'truce/tsl';
import { getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

const GREEN = [ 0, 255, 0 ];
const BLUE = [ 0, 0, 255 ];

const plane = new PlaneGeometry( 2, 2 );

// Draws into 8 x 8 pixels, which a surface of 2 x 2 units at the origin fills.
function createSetup( renderer ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
	camera.position.z = 5;
	const target = new RenderTarget( 8, 8 );
	target.texture.colorSpace = LinearSRGBColorSpace;

	const materials = new Set();

	function createMesh( name, material, zLayer = 0 ) {

		materials.add( material );

		const mesh = new Mesh( plane, material );
		mesh.name = name;
		mesh.zLayer = zLayer;
		return mesh;

	}

	function render( object = scene ) {

		const previousTarget = renderer.getRenderTarget();
		renderer.setRenderTarget( target );

		try {

			renderer.render( object, camera );

		} finally {

			renderer.setRenderTarget( previousTarget );

		}

	}

	async function getColor() {

		const pixel = await renderer.readRenderTargetPixelsAsync( target, 4, 4, 1, 1 );
		return Array.from( pixel.slice( 0, 3 ) );

	}

	const other = new Scene().add( createMesh( 'other', new MeshBasicMaterial( { color: 0x0000ff } ) ) );

	// The shaders of a material stay in memory until it is disposed, which would change the results of other tests.

	function dispose() {

		for ( const material of materials ) material.dispose();
		scene.traverse( ( { material } ) => material && material.dispose() );
		target.dispose();

	}

	return { renderer, scene, camera, target, createMesh, render, getColor, other, dispose };

}

function getMessage( run ) {

	try {

		run();

	} catch ( e ) {

		return e.message;

	}

	return '';

}

function getState( renderer ) {

	const { xr, info, toneMapping, outputColorSpace, autoClear } = renderer;

	return [
		renderer.getRenderTarget(), renderer.getMRT(), renderer.getRenderObjectFunction(), renderer.contextNode, xr.enabled, toneMapping, outputColorSpace, autoClear,
		info.currentCall, renderer._callDepth, renderer._openRenderCalls, renderer._errors.length, renderer._currentRenderContext, renderer._currentSourceMaterial, renderer._currentRenderBundle, renderer.lighting._cache.length
	];

}

const createTexture = ( parameters = {} ) => {

	const map = Object.assign( new DataTexture( new Uint8Array( [ 0, 255, 0, 255 ] ), 1, 1 ), parameters );
	map.needsUpdate = true;
	return map;

};

const createTriangle = () => new BufferGeometry().setFromPoints( [ new Vector3( - 1, - 1 ), new Vector3( 3, - 1 ), new Vector3( - 1, 3 ) ] );

const createNodeMaterial = ( parameters ) => Object.assign( new MeshBasicNodeMaterial( { name: 'faulty' } ), parameters );

// The mistakes of a material, and what the message has to contain. Each function returns the material, or an object with a geometry too.
const materialMistakes = {

	// TSL

	'too many values': [ () => createNodeMaterial( { colorNode: vec3( uv(), uv() ) } ), /vec3\( vec2, vec2 \).*too many values/ ],
	'a Fn() that is not called': [ () => createNodeMaterial( { colorNode: Fn( () => vec3( 1 ) ) } ), /Fn\(\).*not called/ ],
	'a Fn() without a value': [ () => createNodeMaterial( { colorNode: Fn( () => {} )() } ), /Does a Fn\(\) return nothing/ ],
	'a mistake in a Fn()': [ () => createNodeMaterial( { colorNode: Fn( () => uv().unknown.mul( 2 ) )() } ), /Cannot read|undefined/ ],
	'an unknown swizzle': [ () => createNodeMaterial( { colorNode: Fn( () => vec3( 1 ).mul( uv().xyq ) )() } ), /Parameter 2 of "mul\(\)" is undefined/ ],
	'a swizzle out of range': [ () => createNodeMaterial( { colorNode: vec3( uv().z ) } ), /"\.z" does not exist, because the type of this node is "vec2"/ ],
	'an unknown member': [ () => createNodeMaterial( { colorNode: struct( { a: 'vec3' } )( vec3( 1 ) ).get( 'b' ) } ), /no member "b"/ ],
	'a missing input': [ () => createNodeMaterial( { colorNode: Fn( ( { a, b } ) => a.add( b ), { a: 'vec3', b: 'vec3', return: 'vec3' } )( { a: vec3( 1 ) } ) } ), /undefined|missing/ ],
	'an invalid loop': [ () => createNodeMaterial( { colorNode: Fn( () => {

		const sum = vec3( 0 ).toVar();
		Loop( { start: 0, end: 2, update: true }, () => sum.addAssign( 1 ) );
		return sum;

	} )() } ), /"update" of a Loop\(\)/ ],
	'the value of a loop': [ () => createNodeMaterial( { colorNode: Fn( () => vec4( Loop( 2, () => vec3( 1 ) ) ) )() } ), /A value of the type "vec4" is needed, but this node of the type "LoopNode" has none/ ],
	'a return in a branch': [ () => createNodeMaterial( { colorNode: Fn( () => {

		If( uv().x.greaterThan( 0 ), () => vec3( 1 ) );
		return vec3( 0 );

	} )() } ), /If\(\) can only return a value/ ],
	'a derivative in the vertex stage': [ () => createNodeMaterial( { positionNode: positionLocal.add( positionLocal.dFdx() ) } ), /dFdx\(\)" can't be used in the vertex stage/ ],
	'a barrier in a material': [ () => createNodeMaterial( { colorNode: Fn( () => {

		workgroupBarrier();
		return vec3( 1 );

	} )() } ), /workgroupBarrier\(\)" can't be used in the fragment stage/ ],
	'a missing attribute': [ () => createNodeMaterial( { colorNode: attribute( 'temperature', 'vec3' ) } ), /no attribute "temperature"/ ],
	'a missing normal': [ () => ( { material: createNodeMaterial( { positionNode: positionLocal.add( normalLocal ) } ), geometry: createTriangle() } ), /no attribute "normal".*computeVertexNormals/ ],
	'a missing uv': [ () => ( { material: new MeshBasicMaterial( { name: 'faulty', map: createTexture() } ), geometry: createTriangle() } ), /no attribute "uv"/ ],
	'missing vertex colors': [ () => new MeshBasicMaterial( { name: 'faulty', vertexColors: true } ), /no attribute "color"/ ],
	'a removed method': [ () => createNodeMaterial( { colorNode: Fn( () => texture( createTexture(), uv() ).setUpdateMatrix( true ) )() } ), /setUpdateMatrix\(\)" of a texture node has been removed/ ],
	'a texture node without a texture': [ () => createNodeMaterial( { colorNode: texture( {} ) } ), /texture\( value \)/ ],
	'no node': [ () => createNodeMaterial( { colorNode: 'red' } ), /material\.colorNode must be a node/ ],
	'a function that is not called': [ () => createNodeMaterial( { colorNode: () => vec3( 1 ) } ), /A parameter of "vec4\(\)" is a function\. Call it/ ],
	'an undefined node': [ () => Object.assign( createNodeMaterial( {} ), { colorNode: undefined } ), /material\.colorNode is undefined/ ],
	'an invalid context': [ () => createNodeMaterial( { contextNode: vec3( 1 ) } ), /material\.contextNode/ ],

	// materials

	'a material of WebGLRenderer': [ () => new ShaderMaterial( { name: 'faulty' } ), /ShaderMaterial only works with WebGLRenderer/ ],
	'blending without premultiplied alpha': [ () => new MeshBasicMaterial( { name: 'faulty', transparent: true, blending: MultiplyBlending } ), /MultiplyBlending needs material\.premultipliedAlpha = true/ ],
	'subtractive blending': [ () => new MeshBasicMaterial( { name: 'faulty', transparent: true, blending: SubtractiveBlending } ), /SubtractiveBlending needs material\.premultipliedAlpha = true/ ],
	'an unknown blending': [ () => new MeshBasicMaterial( { name: 'faulty', transparent: true, blending: 99 } ), /blending: 99/ ],
	'an unknown blend factor': [ () => new MeshBasicMaterial( { name: 'faulty', transparent: true, blending: CustomBlending, blendSrc: 99 } ), /blendSrc.*: 99/ ],
	'an unknown blend equation': [ () => new MeshBasicMaterial( { name: 'faulty', transparent: true, blending: CustomBlending, blendEquation: 99 } ), /blendEquation: 99/ ],
	'an unknown depth function': [ () => new MeshBasicMaterial( { name: 'faulty', depthFunc: 99 } ), /depthFunc: 99/ ],
	'an unknown stencil function': [ () => new MeshBasicMaterial( { name: 'faulty', stencilWrite: true, stencilFunc: 99 } ), /stencilFunc: 99/ ],
	'an unknown stencil operation': [ () => new MeshBasicMaterial( { name: 'faulty', stencilWrite: true, stencilZPass: 99 } ), /stencilZPass: 99/ ],
	'an unknown side': [ () => new MeshBasicMaterial( { name: 'faulty', side: 99 } ), /side: 99/ ],
	'an unknown type of a normal map': [ () => new MeshLambertMaterial( { name: 'faulty', normalMap: createTexture(), normalMapType: 99 } ), /normalMapType: 99/ ],
	'an unknown combine operation': [ () => {

		const envMap = new CubeTexture( new Array( 6 ).fill( { data: new Uint8Array( 4 ), width: 1, height: 1 } ) );
		envMap.needsUpdate = true;
		return new MeshBasicMaterial( { name: 'faulty', envMap, combine: AddOperation + 99 } );

	}, /material\.combine/ ],

	// textures

	'a texture without an image': [ () => new MeshBasicMaterial( { name: 'faulty', map: Object.assign( new Texture(), { name: 'photo', needsUpdate: true } ) } ), /The texture "photo" has needsUpdate = true, but no image/ ],
	'a texture whose image is not loaded': [ () => new MeshBasicMaterial( { name: 'faulty', map: Object.assign( new Texture( { complete: false, width: 1, height: 1 } ), { needsUpdate: true } ) } ), /not loaded yet/ ],
	'a cube texture with five images': [ () => {

		const envMap = new CubeTexture( new Array( 5 ).fill( { data: new Uint8Array( 4 ), width: 1, height: 1 } ) );
		envMap.needsUpdate = true;
		return new MeshBasicMaterial( { name: 'faulty', envMap } );

	}, /6 images, but it has 5/ ],
	'an unknown format': [ () => new MeshBasicMaterial( { name: 'faulty', map: createTexture( { format: 99 } ) } ), /format/ ],
	'an unknown type': [ () => new MeshBasicMaterial( { name: 'faulty', map: createTexture( { type: 99 } ) } ), /type/ ]

};

// The mistakes of a scene. Each function changes the scene.
const sceneMistakes = {

	'a background that is no texture': [ ( scene ) => scene.background = '#ff0000', /scene\.background/ ],
	'a background node that is no node': [ ( scene ) => scene.backgroundNode = createTexture(), /scene\.backgroundNode/ ],
	'an environment that is no texture': [ ( scene ) => {

		scene.environment = {};
		scene.add( new Mesh( plane, new MeshStandardMaterial() ) ).children.at( - 1 ).zLayer = 2;

	}, /scene\.environment/ ],
	'a fog that is no fog': [ ( scene ) => scene.fog = {}, /scene\.fog/ ],
	'a fog node that is no node': [ ( scene ) => scene.fogNode = new Fog( 0xffffff ), /scene\.fogNode/ ],
	'a light without a node': [ ( scene ) => {

		scene.add( Object.assign( new Light(), { name: 'candle' } ), new Mesh( plane, new MeshLambertMaterial() ) ).children.at( - 1 ).zLayer = 2;

	}, /Light "candle"/ ],
	'a line loop': [ ( scene ) => {

		const loop = new LineLoop( plane, new LineBasicMaterial() );
		loop.name = 'ring';
		loop.zLayer = 1;
		scene.add( loop );

	}, /LineLoop "ring" in Scene/ ],
	'positions that are no numbers': [ ( scene ) => {

		const geometry = new BufferGeometry().setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, NaN, 0 ] ), 3 ) );
		const mesh = new Mesh( geometry, new MeshBasicMaterial() );
		mesh.name = 'broken';
		mesh.zLayer = 1;
		scene.add( mesh );

	}, /The vertex 0 of a BufferGeometry has a position with NaN.*\nObject: Mesh "broken" in Scene/ ],
	'no material': [ ( scene ) => scene.children[ 0 ].material = undefined, /The material of an object is undefined.*\nObject: Mesh "wall" in Scene/ ],
	'a missing material of a group': [ ( scene ) => {

		const mesh = new Mesh( new BoxGeometry(), [ new MeshBasicMaterial(), null ] );
		mesh.name = 'box';
		mesh.zLayer = 1;
		scene.add( mesh );

	}, /needs the material 2, but the object only has 2.*\nObject: Mesh "box" in Scene/ ],
	'several materials without groups': [ ( scene ) => scene.children[ 0 ].material = [ new MeshBasicMaterial() ], /needs a geometry with groups.*\nObject: Mesh "wall" in Scene/ ],
	'a light probe': [ ( scene ) => {

		scene.add( new LightProbe(), new Mesh( plane, new MeshLambertMaterial() ) ).children.at( - 1 ).zLayer = 2;

	}, /LightProbe shines\. Use a LightProbeGrid/ ]

};

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'Errors', () => {

		QUnit.test( 'WebGLRenderer can use the nodes, but knows no interrupted render calls', ( assert ) => {

			assert.strictEqual( hasRenderErrors( {} ), false );
			assert.strictEqual( hasRenderErrors( { _hasErrors: () => true } ), true );

		} );

		for ( const backend of [ 'webgpu', 'webgl' ] ) {

			function errorTest( name, run ) {

				QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					const setup = createSetup( renderer );

					try {

						await run( assert, setup );

					} finally {

						setup.dispose();

					}

				} );

			}

			// Expects that a render call throws and draws nothing, and that the renderer works afterwards.

			async function checkMistake( assert, setup, message, name = '' ) {

				const { renderer, render, getColor, other } = setup;
				const state = getState( renderer );

				render( other );

				for ( let i = 0; i < 2; i ++ ) {

					const actual = getMessage( () => render() );

					assert.ok( message.test( actual ), `${ name } says what is wrong: ${ actual }` );

				}

				assert.deepEqual( getState( renderer ), state, `${ name } restores the renderer` );

				const [ red ] = await getColor();
				assert.strictEqual( red, 0, `${ name } draws nothing` );

				render( other );
				assert.deepEqual( await getColor(), BLUE, `${ name } does not disturb the next picture` );

			}

			errorTest( 'Mistakes of a material', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				scene.add( createMesh( 'wall', new MeshBasicMaterial( { color: 0xff0000 } ) ), new AmbientLight(), new DirectionalLight() );

				for ( const [ name, [ create, message ]] of Object.entries( materialMistakes ) ) {

					const result = create();
					const { material, geometry = plane } = result.isMaterial === true ? { material: result } : result;

					const poster = createMesh( 'poster', material, 1 );
					poster.geometry = geometry;
					scene.add( poster );

					await checkMistake( assert, setup, message, name );

					const actual = getMessage( () => render() );
					assert.ok( actual.includes( `Object: Mesh "poster" in Scene\nMaterial: ${ material.type } "faulty"` ), `${ name } says where it is: ${ actual }` );

					poster.material = new MeshBasicMaterial( { color: 0x00ff00 } );
					render();
					assert.deepEqual( await getColor(), GREEN, `${ name }: the object with another material` );

					scene.remove( poster );
					material.dispose();

				}

			} );

			errorTest( 'Mistakes of a scene', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				for ( const [ name, [ change, message ]] of Object.entries( sceneMistakes ) ) {

					scene.add( createMesh( 'wall', new MeshBasicMaterial( { color: 0xff0000 } ) ) );
					change( scene );

					await checkMistake( assert, setup, message, name );

					scene.clear();
					scene.background = scene.environment = scene.fog = null;
					scene.backgroundNode = scene.fogNode = null;

					scene.add( createMesh( 'wall', new MeshBasicMaterial( { color: 0x00ff00 } ) ) );
					render();
					assert.deepEqual( await getColor(), GREEN, `${ name }: the scene without it` );

					scene.clear();

				}

			} );

			errorTest( 'A material that is fixed', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				const material = createNodeMaterial( { colorNode: vec3( uv(), uv() ) } );
				scene.add( createMesh( 'wall', material ) );

				await checkMistake( assert, setup, /too many values/ );

				material.colorNode = color( 0x00ff00 );
				material.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN, 'Another node' );

				const map = new Texture();
				map.needsUpdate = true;
				scene.children[ 0 ].material = new MeshBasicMaterial( { map } );

				await checkMistake( assert, setup, /no image/ );

				map.image = new ImageData( new Uint8ClampedArray( [ 0, 255, 0, 255 ] ), 1, 1 );
				map.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN, 'Another image' );

				map.dispose();

			} );

			errorTest( 'What is no mistake', async ( assert, { renderer, scene, createMesh, render, getColor } ) => {

				// a swizzle can repeat components, and a color without alpha is opaque

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: vec3( uv().xyxy.w.mul( 0 ), vec3( 0 ).a, 0 ) } ) );
				scene.add( wall );
				render();
				assert.deepEqual( await getColor(), GREEN, 'Swizzles' );

				// the clear color stays the same while the six sides of the shadow are drawn

				const light = new PointLight( 0xffffff, 100 );
				light.position.z = 3;
				light.castShadow = true;
				wall.material = new MeshLambertMaterial();
				wall.material.color.set( 0x00ff00 );
				wall.receiveShadow = true;
				scene.add( light );

				const { enabled } = renderer.shadowMap;
				const clearColor = renderer.getClearColor( new Color() );
				const clearAlpha = renderer.getClearAlpha();
				renderer.shadowMap.enabled = true;
				renderer.setClearColor( 0x123456, 0.5 );

				try {

					render();
					assert.deepEqual( await getColor(), GREEN, 'A point light with a shadow' );
					assert.deepEqual( [ renderer.getClearColor( new Color() ).getHex(), renderer.getClearAlpha() ], [ 0x123456, 0.5 ] );

				} finally {

					renderer.shadowMap.enabled = enabled;
					renderer.setClearColor( clearColor, clearAlpha );
					light.dispose();

				}

			} );

			errorTest( 'A tone mapping that does not exist', async ( assert, { renderer, scene, camera, createMesh, render, getColor } ) => {

				scene.add( createMesh( 'wall', new MeshBasicMaterial( { color: 0x00ff00 } ) ) );

				renderer.toneMapping = 99;

				try {

					assert.throws( () => renderer.render( scene, camera ), /toneMapping: 99/ );

				} finally {

					renderer.toneMapping = NoToneMapping;

				}

				renderer.render( scene, camera );
				render();
				assert.deepEqual( await getColor(), GREEN );

			} );

			// Passes, shadows and other nodes that render something before the scene. They are created with the faulty scene.

			const nested = {

				'a pass': ( { camera }, inner ) => ( { colorNode: pass( inner, camera ) } ),
				'a pass in a pass': ( { camera, createMesh }, inner ) => ( { colorNode: pass( new Scene().add( createMesh( 'screen', createNodeMaterial( { colorNode: pass( inner, camera ) } ) ) ), camera ) } ),
				'a callback': ( { renderer, camera }, inner, target ) => ( { colorNode: texture( target.texture ), onBeforeRender: () => {

					const previousTarget = renderer.getRenderTarget();
					renderer.setRenderTarget( target );
					renderer.render( inner, camera );
					renderer.setRenderTarget( previousTarget );

				} } )

			};

			for ( const [ name, create ] of Object.entries( nested ) ) {

				errorTest( `A mistake in ${ name }`, async ( assert, setup ) => {

					const { scene, createMesh, render, getColor } = setup;

					const faulty = createMesh( 'faulty', createNodeMaterial( { colorNode: vec3( uv(), uv() ) } ), 1 );
					const inner = new Scene().add( createMesh( 'wall', new MeshBasicMaterial( { color: 0xff0000 } ) ), faulty );
					const innerTarget = new RenderTarget( 8, 8 );

					const { colorNode, onBeforeRender } = create( setup, inner, innerTarget );
					const screen = createMesh( 'screen', createNodeMaterial( { colorNode } ) );
					if ( onBeforeRender !== undefined ) scene.onBeforeRender = onBeforeRender;
					scene.add( screen );

					await checkMistake( assert, setup, /too many values.*\nObject: Mesh "faulty" in Scene/ );

					faulty.material.colorNode = color( 0x00ff00 );
					faulty.material.needsUpdate = true;
					render();
					assert.deepEqual( await getColor(), GREEN );

					innerTarget.dispose();

				} );

			}

			errorTest( 'A mistake in the shader of a shadow', async ( assert, setup ) => {

				const { renderer, scene, createMesh, render, getColor } = setup;

				const floor = createMesh( 'floor', new MeshLambertMaterial( { color: 0x00ff00 } ) );
				floor.receiveShadow = true;

				const caster = new Mesh( new BoxGeometry( 0.1, 0.1, 0.1 ), createNodeMaterial( { castShadowPositionNode: vec3( uv(), uv() ) } ) );
				caster.name = 'caster';
				caster.castShadow = true;
				caster.zLayer = 0;
				caster.position.set( 0.8, 0.8, 0.5 );

				const light = new DirectionalLight( 0xffffff, 2 * Math.PI );
				light.position.z = 5;
				light.castShadow = true;
				light.shadow.autoUpdate = false;
				light.shadow.needsUpdate = true;

				scene.add( floor, caster, light );

				const { enabled } = renderer.shadowMap;
				renderer.shadowMap.enabled = true;

				try {

					await checkMistake( assert, setup, /too many values.*\nObject: Mesh "caster" in Scene ".*"\nMaterial: MeshBasicNodeMaterial "faulty", drawn with/ );

					assert.strictEqual( scene.overrideMaterial, null, 'The scene is restored' );
					assert.strictEqual( light.shadow.needsUpdate, true, 'The shadow is still missing' );

					caster.material.castShadowPositionNode = null;
					caster.material.needsUpdate = true;
					render();
					assert.deepEqual( await getColor(), GREEN );
					assert.strictEqual( light.shadow.needsUpdate, false );

				} finally {

					renderer.shadowMap.enabled = enabled;
					light.dispose();

				}

			} );

			errorTest( 'A mistake in post-processing', async ( assert, { renderer, scene, camera, target, createMesh, getColor } ) => {

				const wall = createMesh( 'wall', new MeshBasicMaterial( { color: 0x00ff00 } ) );
				scene.add( wall );

				const scenePass = pass( scene, camera );
				const pipeline = new RenderPipeline( renderer, vec4( uv(), uv(), 1 ) );
				pipeline.outputColorTransform = false;

				const state = getState( renderer );

				renderer.setRenderTarget( target );

				try {

					for ( let i = 0; i < 2; i ++ ) assert.throws( () => pipeline.render(), /too many values.*\nObject: Mesh "Render Pipeline"/ );

					pipeline.outputNode = scenePass;
					pipeline.needsUpdate = true;
					pipeline.render();

				} finally {

					renderer.setRenderTarget( null );

				}

				assert.deepEqual( getState( renderer ), state );
				assert.deepEqual( await getColor(), GREEN );

				pipeline.dispose();
				scenePass.dispose();

			} );

			errorTest( 'A mistake in a render bundle', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: vec3( uv(), uv() ) } ) );
				const bundle = new BundleGroup();
				scene.add( bundle.add( createMesh( 'back', new MeshBasicMaterial( { color: 0xff0000 } ), - 1 ), wall ) );

				await checkMistake( assert, setup, /too many values.*\nObject: Mesh "wall" in BundleGroup/ );

				wall.material.colorNode = color( 0x00ff00 );
				wall.material.needsUpdate = true;
				bundle.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN );

			} );

			errorTest( 'Several textures of a render target', async ( assert, { renderer, scene, camera, createMesh } ) => {

				const wall = createMesh( 'wall', new MeshBasicMaterial( { transparent: true } ) );
				scene.add( wall );

				const target = new RenderTarget( 8, 8, { count: 2 } );
				target.textures[ 0 ].name = 'output';
				target.textures[ 1 ].name = 'normals';

				const state = getState( renderer );

				const draw = async ( mrtNode ) => {

					renderer.setRenderTarget( target );
					renderer.setMRT( mrtNode );

					try {

						renderer.render( scene, camera );

					} finally {

						renderer.setMRT( null );
						renderer.setRenderTarget( null );

					}

					const pixel = await renderer.readRenderTargetPixelsAsync( target, 4, 4, 1, 1, 1 );
					return Array.from( pixel.slice( 0, 3 ) );

				};

				const green = vec4( 0, 1, 0, 1 );

				await assert.rejects( draw( mrt( { output, normal: green } ) ), /The texture 1 of the render target has the name "normals", but mrt\(\) has no output with this name.*output, normal\..*\nObject: Mesh "wall"/ );
				assert.deepEqual( getState( renderer ), state );
				assert.deepEqual( await draw( mrt( { output, normals: green } ) ), GREEN );

				// they can have their own blending, if the device supports it

				if ( backend === 'webgl' && renderer.backend.drawBuffersIndexedExt === null ) return;

				const blendMode = new BlendMode( MultiplyBlending );
				const multiplied = mrt( { output, normals: green } ).setBlendMode( 'normals', blendMode );
				multiplied.setClearColor( 'normals', 0xffffff );

				await assert.rejects( draw( multiplied ), /MultiplyBlending needs .*premultiply?i?e?d?Alpha = true/ );
				assert.deepEqual( getState( renderer ), state );

				blendMode.premultiplyAlpha = true;
				wall.material.needsUpdate = true;
				assert.deepEqual( await draw( multiplied ), GREEN );

				target.dispose();

			} );

			errorTest( 'A transparent object with two sides keeps them', async ( assert, setup ) => {

				const { scene, createMesh } = setup;

				const material = createNodeMaterial( { colorNode: vec3( uv(), uv() ), transparent: true, side: DoubleSide } );
				scene.add( createMesh( 'wall', material ) );

				await checkMistake( assert, setup, /too many values/ );
				assert.strictEqual( material.side, DoubleSide );

			} );

			errorTest( 'An environment map that can not be drawn', async ( assert, { renderer, scene, createMesh } ) => {

				const generator = new PMREMGenerator( renderer );
				const state = getState( renderer );

				scene.add( createMesh( 'wall', createNodeMaterial( { colorNode: vec3( uv(), uv() ) } ) ) );
				assert.throws( () => generator.fromScene( scene ), /too many values/ );
				assert.deepEqual( getState( renderer ), state );

				generator.dispose();

			} );

			errorTest( 'A custom node that throws an error or has no update()', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				class CustomNode extends Node {

					constructor() {

						super( 'vec3' );
						this.updateBeforeType = NodeUpdateType.RENDER;

					}

					generate( builder ) {

						return vec3( 0, 1, 0 ).build( builder, 'vec3' );

					}

				}

				const node = new CustomNode();
				scene.add( createMesh( 'wall', createNodeMaterial( { colorNode: node } ) ) );

				await checkMistake( assert, setup, /does not implement updateBefore\(\)/ );

				node.updateBefore = ( { renderer } ) => {

					renderer.setRenderTarget( null );
					renderer.autoClear = false;
					renderer.xr.enabled = ! renderer.xr.enabled;
					throw new Error( 'Expected' );

				};

				await checkMistake( assert, setup, /Expected\nObject: Mesh "wall"/ );

				node.updateBefore = () => {};

				render();
				assert.deepEqual( await getColor(), GREEN );

			} );

			// Mistakes in native code, which only the compiler of the graphics card finds.

			const faultyFn = backend === 'webgpu' ? wgslFn( 'fn faulty() -> vec3<f32> { return vec3<f32>( unknownValue ); }' ) : glslFn( 'vec3 faulty() { return vec3( unknownValue ); }' );

			errorTest( 'Code that does not compile', async ( assert, setup ) => {

				const { renderer, scene, createMesh, render, getColor, other } = setup;

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: faultyFn() } ) );
				scene.add( wall );

				const check = ( message ) => {

					assert.ok( /The fragment shader does not compile: .*unknownValue/.test( message ), `The message of the compiler: ${ message }` );
					assert.ok( /\n> \d+: .*return vec3.*unknownValue/.test( message ), 'The line of code' );
					assert.ok( message.split( '\n' ).length < 20, 'Not the whole shader' );
					assert.ok( message.includes( 'Object: Mesh "wall" in Scene\nMaterial: MeshBasicNodeMaterial "faulty"' ), 'The object and the material' );

				};

				if ( backend === 'webgpu' ) {

					// reported later

					render();
					await assert.rejects( renderer._checkDevice(), /does not compile/ );

					// until it is fixed, every call throws

					assert.throws( () => render( other ), /does not compile/, 'Another scene' );

				}

				for ( let i = 0; i < 2; i ++ ) check( getMessage( () => render() ) );

				wall.material.colorNode = color( 0x00ff00 );
				wall.material.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN, 'Fixed' );

				wall.material.colorNode = faultyFn();
				wall.material.needsUpdate = true;

				if ( backend === 'webgpu' ) {

					render();
					await assert.rejects( renderer._checkDevice(), /does not compile/ );

				}

				assert.throws( () => render(), /does not compile/ );

				wall.material.dispose();
				render( other );
				assert.deepEqual( await getColor(), BLUE, 'Disposed' );

			} );

			errorTest( 'compileAsync() rejects', async ( assert, { renderer, scene, camera, createMesh, render, getColor, other } ) => {

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: vec3( uv(), uv() ) } ) );
				scene.add( wall );

				const state = getState( renderer );

				await assert.rejects( renderer.compileAsync( scene, camera ), /too many values.*\nObject: Mesh "wall"/, 'TSL' );
				assert.deepEqual( getState( renderer ), state );

				wall.material.colorNode = faultyFn();
				wall.material.needsUpdate = true;

				await assert.rejects( renderer.compileAsync( scene, camera ), /does not compile.*unknownValue/, 'Native code' );
				assert.deepEqual( getState( renderer ), state );
				assert.throws( () => render(), /does not compile/, 'The next render call' );

				wall.material.colorNode = color( 0x00ff00 );
				wall.material.needsUpdate = true;

				await renderer.compileAsync( scene, camera );
				render();
				assert.deepEqual( await getColor(), GREEN, 'Fixed' );

				render( other );
				assert.deepEqual( await getColor(), BLUE );

			} );

			errorTest( 'renderAsync() rejects', async ( assert, { renderer, scene, camera, createMesh } ) => {

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: faultyFn() } ) );
				scene.add( wall );

				await assert.rejects( renderer.renderAsync( scene, camera ), /does not compile.*unknownValue/ );

				wall.material.dispose();
				wall.material = new MeshBasicMaterial();
				await renderer.renderAsync( scene, camera );
				assert.ok( true, 'Resolves' );

			} );

			errorTest( 'Mistakes of a compute node', async ( assert, { renderer, scene, createMesh, render, getColor } ) => {

				const buffer = instancedArray( 4, 'float' );
				const create = ( getValue ) => Fn( () => {

					buffer.element( instanceIndex ).assign( getValue() );

				} )().compute( 4 ).setName( 'physics' );

				const mistakes = {
					TSL: [ create( () => vec2( vec2( 1 ), vec2( 2 ) ).x ), /too many values.*\nCompute node: "physics"/ ],
					'an attribute': [ create( () => attribute( 'temperature', 'float' ) ), /temperature/ ],
					'an atomic function': [ create( () => {

						atomicAdd( buffer.element( 0 ), undefined );
						return float( 1 );

					} ), /undefined/ ]
				};

				scene.add( createMesh( 'wall', new MeshBasicMaterial( { color: 0x00ff00 } ) ) );

				const state = getState( renderer );

				for ( const [ name, [ node, message ]] of Object.entries( mistakes ) ) {

					for ( let i = 0; i < 2; i ++ ) assert.throws( () => renderer.compute( node ), message, name );
					await assert.rejects( renderer.computeAsync( node ), message, name );
					await assert.rejects( renderer.compileComputeAsync( node ), message, name );
					assert.deepEqual( getState( renderer ), state, name );
					node.dispose();

				}

				const code = backend === 'webgpu' ? wgslFn( 'fn faulty() -> f32 { return unknownValue; }' ) : glslFn( 'float faulty() { return unknownValue; }' );
				const node = create( () => code() );

				await assert.rejects( renderer.compileComputeAsync( node ), /does not compile.*unknownValue/, 'compileComputeAsync()' );
				await assert.rejects( renderer.computeAsync( node ), /does not compile.*unknownValue[^]*\nCompute node: "physics"/, 'computeAsync()' );
				assert.throws( () => renderer.compute( node ), /does not compile.*unknownValue/, 'compute()' );

				node.dispose();

				const correct = create( () => float( 3 ) );
				await renderer.computeAsync( correct );
				assert.deepEqual( Array.from( new Float32Array( await renderer.getArrayBufferAsync( buffer.value ) ) ), [ 3, 3, 3, 3 ], 'A correct node' );

				render();
				assert.deepEqual( await getColor(), GREEN );

				if ( backend === 'webgl' ) {

					const grid = Fn( () => {} )().compute( [ 2, 2, 1 ] );
					assert.throws( () => renderer.compute( grid ), /needs a number as the count/ );
					grid.dispose();

				}

				correct.dispose();

			} );

			errorTest( 'A nested compute call', async ( assert, setup ) => {

				const { renderer, scene, createMesh, render, getColor } = setup;

				const kernel = Fn( () => instancedArray( 1, 'float' ).element( 0 ).assign( vec2( vec2( 1 ), vec2( 2 ) ).x ) )().compute( 1 );
				const wall = createMesh( 'wall', new MeshBasicMaterial( { color: 0x00ff00 } ) );
				wall.onBeforeRender = () => renderer.compute( kernel );
				scene.add( wall );

				await checkMistake( assert, setup, /Compute node/ );

				delete wall.onBeforeRender;
				render();
				assert.deepEqual( await getColor(), GREEN );
				kernel.dispose();

			} );

			errorTest( 'rtt() of a mistake', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				const wall = createMesh( 'wall', createNodeMaterial( { colorNode: rtt( vec4( vec3( uv(), uv() ), 1 ), 8, 8 ) } ) );
				scene.add( wall );

				await checkMistake( assert, setup, /too many values/ );

				wall.material.colorNode = color( 0x00ff00 );
				wall.material.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN );

			} );

			errorTest( 'A mistake with a light', async ( assert, setup ) => {

				const { scene, createMesh, render, getColor } = setup;

				const wall = createMesh( 'wall', Object.assign( new MeshLambertNodeMaterial( { color: 0x00ff00 } ), { emissiveNode: vec3( uv(), uv() ) } ) );
				scene.add( wall, new AmbientLight( 0xffffff, Math.PI ) );

				await checkMistake( assert, setup, /too many values/ );

				wall.material.emissiveNode = null;
				wall.material.needsUpdate = true;
				render();
				assert.deepEqual( await getColor(), GREEN );

			} );

		}

		QUnit.test( 'The parameters of a TSL function', ( assert ) => {

			const mistakes = {
				'mix( 1, 2 )': [ () => mix( 1, 2 ), /"mix\(\)" needs at least 3 parameters, but it got 2/ ],
				'float().add()': [ () => float( 1 ).add(), /"add\(\)" needs at least 2 parameters, but it got 1/ ],
				'sin( 1, 2, 3 )': [ () => float( 1 ).sin( 2, 3 ), /takes at most/ ],
				'vec3( undefined )': [ () => vec3( undefined ), /A parameter of "vec3\(\)" is undefined/ ],
				'vec3( null )': [ () => vec3( null ), /A parameter of "vec3\(\)" is null/ ],
				'vec3( {} )': [ () => vec3( {} ), /A parameter of "vec3\(\)" is neither a node nor a number/ ],
				'vec3( [ 1, 2, 3 ] )': [ () => vec3( [ 1, 2, 3 ] ), /A parameter of "vec3\(\)" is an array\. Use "vec3\( \.\.\.array \)"/ ],
				'float( 1 ).mul( undefined )': [ () => float( 1 ).mul( new Object3D().unknown ), /Parameter 2 of "mul\(\)" is undefined/ ],
				'assign outside of a Fn': [ () => vec3( 1 ).assign( 2 ), /only be assigned inside of a Fn\(\)/ ],
				'If outside of a Fn': [ () => If( float( 1 ).greaterThan( 0 ), () => {} ), /"If\(\)" can only be used inside of a Fn\(\)/ ],
				'Loop outside of a Fn': [ () => Loop( 2, () => {} ), /"Loop\(\)" can only be used inside of a Fn\(\)/ ],
				'an invalid layout': [ () => Fn( () => vec3( 1 ), 5 ), /Invalid layout/ ],
				'an invalid workgroup size': [ () => Fn( () => {} )().compute( 1, [ 0 ] ), /workgroupSize/ ]
			};

			for ( const [ name, [ run, message ]] of Object.entries( mistakes ) ) assert.throws( run, message, name );

		} );

	} );

} );
