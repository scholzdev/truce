import {
	BoxGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, EventDispatcher, InstancedBufferAttribute, InstancedMesh, InterleavedBuffer,
	InterleavedBufferAttribute, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, ObjectSpaceNormalMap, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
	PointLight, RenderTarget, Scene, SpotLight, TangentSpaceNormalMap
} from '../../../../../src/Truce.Core.js';
import NodeManager from '../../../../../src/renderers/common/nodes/NodeManager.js';
import ObjectTable, { PLAIN } from '../../../../../src/renderers/common/ObjectTable.js';
import RenderObjects from '../../../../../src/renderers/common/RenderObjects.js';
import { BundleGroup, MeshBasicNodeMaterial, Node, NodeUpdateType } from 'truce/webgpu';
import { color, float, fog, positionLocal, uniform, vec3, vec4 } from 'truce/tsl';
import { countBuiltPrograms, getSharedRenderer } from '../../nodes/tsl/gpu-test-utils.js';

const scene = new Scene();
const camera = new PerspectiveCamera();
const lightsNode = new EventDispatcher();
const context = {};

// Render objects without a GPU. All objects with the same material use the same shader.
function createRenderObjects() {

	const renderer = { _currentSourceMaterial: null, contextNode: { id: 0, version: 0 }, _openRenderCalls: 0 };
	const shaders = new Map();
	const freedBindings = new Set();

	const getShader = ( material ) => {

		if ( shaders.has( material ) === false ) shaders.set( material, { usedTimes: 0 } );
		return shaders.get( material );

	};

	const nodes = {
		getCacheKey: () => 0,
		getCustomProgramCacheKey: () => 0,
		get: ( { material } ) => ( { nodeBuilderState: getShader( material ) } ),
		delete: ( { material } ) => getShader( material ).usedTimes --
	};

	const renderObjects = new RenderObjects(
		renderer, nodes, { deleteVertexState: () => {}, deleteNodeAttributes: () => {} },
		{ get: () => ( {} ), delete: () => {} }, { deleteForRender: ( renderObject ) => freedBindings.add( renderObject ) }, {}
	);

	const { createRenderObject } = renderObjects;

	renderObjects.createRenderObject = ( ...args ) => {

		const renderObject = createRenderObject.apply( renderObjects, args );
		getShader( renderObject.material ).usedTimes ++;
		return renderObject;

	};

	const get = ( mesh, kind ) => renderObjects.get( mesh, mesh.material, scene, camera, lightsNode, context, null, 'default', kind );
	const isUsed = ( material ) => getShader( material ).usedTimes > 0;

	return { renderer, renderObjects, freedBindings, get, getShader, isUsed };

}

// Draws meshes like the renderer with the object table, but with a fake node builder. The shaders for which
// `readsObject( nodeBuilder )` is true read the matrix of the object in the fragment shader, which the table can't replace.
function createDrawTest( readsObject ) {

	const tableNode = { isTextureNode: true, getBase: () => tableNode };

	const createNodeBuilder = ( object ) => ( {
		object, context: {}, uniforms: { fragment: [] }, observer: { isUnchanged: () => false }, objectSpecific: false,
		updateNodes: [], updateBeforeNodes: [], updateAfterNodes: [], getAttributesArray: () => [ { name: 'position' } ], getBindings: () => [],
		build() {

			test.builds ++;
			if ( readsObject( this ) ) this.uniforms.fragment.push( { node: tableNode } );

		}
	} );

	const onNodeBuilderCreated = ( nodeBuilder, renderObject ) => {

		nodeBuilder.renderContext = renderObject.context;

	};

	const renderer = {
		_currentSourceMaterial: null, _objectTableNode: tableNode, contextNode: { id: 0, version: 0 }, _errors: [],
		lighting: { enabled: false }, debug: { onNodeBuilderCreated }, getOutputRenderTarget: () => null
	};

	const nodes = new NodeManager( renderer, { createNodeBuilder } );
	const geometries = { deleteVertexState: () => {}, getIndex: ( { geometry } ) => geometry.index };
	const renderObjects = new RenderObjects( renderer, nodes, geometries, { delete: () => {} }, { deleteForRender: () => {} }, {} );
	const renderItems = new Map();
	const scene = new Scene();
	let frame = 0;

	const { createRenderObject } = renderObjects;

	renderObjects.createRenderObject = ( ...args ) => {

		test.created ++;
		return createRenderObject.apply( renderObjects, args );

	};

	const test = {

		scene,
		builds: 0, // node builders
		created: 0, // render objects, also the ones that were disposed
		getCount: () => renderObjects._renderObjects.size,

		// Draws a frame and returns how many of the meshes can share their render object with others.
		draw( meshes, renderContext = context, shadowMaterial = null ) {

			nodes.nodeFrame.renderId = ++ frame;

			return meshes.filter( ( mesh ) => {

				renderer._currentSourceMaterial = shadowMaterial !== null ? mesh.material : null;

				if ( renderItems.has( mesh ) === false ) renderItems.set( mesh, { renderObject: null } );

				const args = [ mesh, shadowMaterial || mesh.material, scene, camera, lightsNode, renderContext, null, 'default' ];
				const run = { kind: PLAIN | ( mesh.receiveShadow ? 1 : 0 ), start: 0, list: [ renderItems.get( mesh ) ] };

				if ( renderObjects.getShared( { run, epoch: frame, version: 0 }, frame, ...args ) !== null ) return true;

				renderObjects.get( ...args ).getNodeBuilderState();
				return false;

			} ).length;

		}

	};

	return test;

}

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'RenderObjects', () => {

		QUnit.test( 'dispose of shared render objects', ( assert ) => {

			const { renderObjects, freedBindings, get, getShader, isUsed } = createRenderObjects();
			const material = new MeshBasicMaterial();
			const mesh = new Mesh( new BoxGeometry(), material );
			const { geometry } = mesh;

			const first = get( mesh, 0 );
			assert.strictEqual( get( mesh, 0 ), first, 'reused' );

			// the shader stays, because the next geometry with the material needs it

			geometry.dispose();
			assert.deepEqual( [ ...freedBindings ], [ first ], 'the bindings are freed at once' );
			assert.true( isUsed( material ), 'the material keeps its shader' );
			assert.deepEqual( [ first.geometry, first.object, first.scene ], [ null, null, null ], 'but no model' );

			const second = get( mesh, 0 );
			assert.notStrictEqual( second, first, 'a disposed geometry is used again' );

			mesh.geometry = new BoxGeometry();
			get( mesh, 0 );
			geometry.dispose();
			mesh.geometry.dispose();
			assert.strictEqual( getShader( material ).usedTimes, 1, 'one render object is enough to keep it' );

			material.dispose();
			assert.false( isUsed( material ), 'freed with the material' );
			assert.strictEqual( renderObjects._renderObjects.size, 0, 'nothing is left' );

			// the material is disposed first

			get( mesh, 0 );
			material.dispose();
			mesh.geometry.dispose();
			assert.false( isUsed( material ), 'the other way round' );

			// a renderer that is disposed

			get( mesh, 0 );
			mesh.geometry.dispose();
			renderObjects.dispose();
			assert.false( isUsed( material ), 'freed with the renderer' );

		} );

		QUnit.test( 'dispose of shared render objects during a render call', ( assert ) => {

			const { renderer, renderObjects, freedBindings, get, isUsed } = createRenderObjects();
			const [ a, b, c ] = [ 0, 1, 2 ].map( () => new Mesh( new BoxGeometry(), new MeshBasicMaterial() ) );

			for ( const mesh of [ a, b, c ] ) get( mesh, 0 );

			renderer._openRenderCalls = 1;
			a.geometry.dispose();
			b.material.dispose();
			c.geometry.dispose();
			c.material.dispose();
			const renderObject = get( a, 0 );
			assert.strictEqual( freedBindings.size, 0, 'a draw call can still use the bindings' );

			renderer._openRenderCalls = 0;
			renderObjects.finishRender();
			assert.strictEqual( freedBindings.size, 3, 'freed after the render call' );
			assert.deepEqual( [ a, b, c ].map( ( { material } ) => isUsed( material ) ), [ true, false, false ], 'shaders' );
			assert.strictEqual( get( a, 0 ), renderObject, 'the new render object stays' );

		} );

		QUnit.test( 'shared render objects that are not used anymore', ( assert ) => {

			const { renderObjects, freedBindings, get, isUsed } = createRenderObjects();
			const material = new MeshBasicMaterial();
			const meshes = Array.from( { length: 40 }, () => new Mesh( new BoxGeometry(), material ) );
			const used = get( meshes[ 0 ], 0 );
			const unused = meshes.slice( 1 ).map( ( mesh ) => get( mesh, 0 ) );
			let renderId = 0;

			const render = ( count ) => {

				for ( let i = 0; i < count; i ++ ) {

					used.renderId = ++ renderId;
					renderObjects.finishRender();

				}

			};

			unused.forEach( ( renderObject ) => renderObject.renderId = 1 );
			render( 60 );
			assert.true( unused.every( ( { geometry } ) => geometry !== null ), 'they were used before the first check' );

			render( 1 );
			assert.true( unused.every( ( { geometry, object, scene } ) => geometry === null && object === null && scene === null ), 'they let go of their geometry' );
			assert.strictEqual( used.geometry, meshes[ 0 ].geometry, 'the one that is still used does not' );
			assert.strictEqual( freedBindings.size, 0, 'the bindings stay' );

			// one is used again

			assert.strictEqual( get( meshes[ 1 ], 0 ), unused[ 0 ], 'it is found again' );
			assert.deepEqual( [ unused[ 0 ].geometry, unused[ 0 ].object, unused[ 0 ].scene ], [ meshes[ 1 ].geometry, meshes[ 1 ], scene ], 'and complete' );

			// a geometry with other attributes needs another render object

			meshes[ 2 ].geometry.deleteAttribute( 'uv' );
			material.version ++;
			const replaced = get( meshes[ 2 ], 0 );
			assert.true( replaced !== unused[ 1 ] && freedBindings.has( unused[ 1 ] ), 'changed attributes are noticed' );
			assert.strictEqual( get( meshes[ 2 ], 0 ), replaced, 'and the new one stays' );

			// a geometry is disposed

			meshes[ 3 ].geometry.dispose();
			assert.true( freedBindings.has( unused[ 2 ] ), 'freed with the geometry' );
			assert.notStrictEqual( get( meshes[ 3 ], 0 ), unused[ 2 ], 'a disposed geometry is used again' );

			// the browser has collected a geometry

			unused[ 3 ]._geometryReference = { deref: () => undefined };
			unused[ 3 ].onGeometryDispose();
			assert.true( freedBindings.has( unused[ 3 ] ), 'freed without a dispose()' );

			material.dispose();
			assert.false( isUsed( material ), 'the shader is freed with the material' );
			assert.strictEqual( renderObjects._renderObjects.size, 0, 'nothing is left' );

		} );

		QUnit.test( 'dispose of the render object of a single object', ( assert ) => {

			const { freedBindings, get, isUsed } = createRenderObjects();
			const mesh = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );
			const renderObject = get( mesh, null );

			mesh.geometry.dispose();
			assert.strictEqual( get( mesh, null ), renderObject, 'it does not belong to the geometry' );

			mesh.material.dispose();
			assert.deepEqual( [ ...freedBindings ], [ renderObject ], 'freed with the material' );
			assert.false( isUsed( mesh.material ), 'and its shader' );

		} );

		QUnit.test( 'shaders that read more of an object than the object table holds', ( assert ) => {

			const test = createDrawTest( ( { object, material, fogNode, renderContext } ) =>
				object.receiveShadow || material.normalMapType === ObjectSpaceNormalMap || fogNode !== null || renderContext.mrt === true
			);
			const { scene, draw } = test;

			const material = new MeshLambertMaterial( { normalMapType: ObjectSpaceNormalMap } );
			const meshes = [ 0, 1, 2 ].map( () => new Mesh( new BoxGeometry(), material ) );

			assert.strictEqual( draw( meshes ), 0, 'three geometries with a material that reads the object' );
			assert.strictEqual( test.getCount(), 3, 'one render object per mesh' );
			assert.strictEqual( test.builds, 2, 'one shader with the object table and one without it' );

			for ( let i = 0; i < 3; i ++ ) draw( meshes );
			assert.strictEqual( test.created, 4, 'only the first mesh needed another render object to find out' );

			meshes.push( new Mesh( new BoxGeometry(), material.clone() ) );
			assert.strictEqual( draw( meshes ), 0, 'another material with the same shader' );
			material.needsUpdate = true;
			assert.strictEqual( draw( meshes ), 0, 'another version of the material' );
			assert.deepEqual( [ test.getCount(), test.builds ], [ 4, 2 ], 'the shaders are known' );
			assert.strictEqual( draw( meshes, context, new MeshBasicMaterial() ), 4, 'the shadow pass does not read the object' );

			for ( const { material } of meshes ) {

				material.normalMapType = TangentSpaceNormalMap;
				material.needsUpdate = true;

			}

			assert.strictEqual( draw( meshes ), 4, 'the materials do not read the object anymore' );

			scene.fogNode = { isNode: true, getCacheKey: () => 1 };
			assert.strictEqual( draw( meshes ), 0, 'the fog reads the object' );
			scene.fogNode = null;
			assert.strictEqual( draw( meshes ), 4, 'without fog' );

			assert.strictEqual( draw( meshes, { mrt: true, buildKey: 'mrt' } ), 0, 'the MRT reads the object' );
			assert.strictEqual( draw( meshes ), 4, 'without MRT' );

			meshes[ 0 ].receiveShadow = true;
			assert.strictEqual( draw( meshes ), 3, 'the received shadow reads the object' );
			meshes.push( new Mesh( new BoxGeometry(), material ) );
			assert.strictEqual( draw( meshes ), 4, 'another mesh without a shadow' );

			for ( const { material } of meshes ) material.dispose();
			assert.strictEqual( test.getCount(), 0, 'nothing is left' );

		} );

		QUnit.test( 'attributes that need a render object per mesh', ( assert ) => {

			const { draw } = createDrawTest( () => false );
			const material = new MeshBasicMaterial();
			const { array } = new BoxGeometry().attributes.position;

			const isShared = ( change ) => {

				const mesh = new Mesh( new BoxGeometry(), material );
				change( mesh.geometry );
				return draw( [ mesh ] ) === 1;

			};

			assert.true( isShared( () => {} ), 'static attributes' );
			assert.false( isShared( ( { attributes } ) => attributes.position.setUsage( DynamicDrawUsage ) ), 'dynamic attribute' );
			assert.false( isShared( ( { index } ) => index.setUsage( DynamicDrawUsage ) ), 'dynamic index' );
			assert.false( isShared( ( geometry ) => geometry.setAttribute( 'position', new InterleavedBufferAttribute( new InterleavedBuffer( array, 3 ).setUsage( DynamicDrawUsage ), 3, 0 ) ) ), 'dynamic interleaved buffer' );
			assert.false( isShared( ( geometry ) => geometry.setAttribute( 'position', new InstancedBufferAttribute( array, 3 ) ) ), 'instanced attribute' );
			assert.true( isShared( ( { attributes } ) => attributes.uv.setUsage( DynamicDrawUsage ) ), 'an attribute that the shader does not use' );

			const mesh = new Mesh( new BoxGeometry(), material );
			const { position } = mesh.geometry.attributes;
			assert.strictEqual( draw( [ mesh ] ), 1, 'static attribute' );
			mesh.geometry.setAttribute( 'position', new InstancedBufferAttribute( array, 3 ) );
			assert.strictEqual( draw( [ mesh ] ), 0, 'replaced by an instanced one' );
			mesh.geometry.setAttribute( 'position', position );
			assert.strictEqual( draw( [ mesh ] ), 1, 'static again' );
			mesh.geometry.setAttribute( 'position', position.clone().setUsage( DynamicDrawUsage ) );
			assert.strictEqual( draw( [ mesh ] ), 0, 'replaced by a dynamic one' );

		} );

		for ( const backend of [ 'webgpu', 'webgl' ] ) {

			// `draw()` returns the red values of a row of 16 pixels, which a surface of 2 x 2 units at the origin fills.

			const pixelTest = ( name, run ) => QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

				const renderer = await getSharedRenderer( backend );

				if ( renderer === null ) {

					assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
					return;

				}

				const scene = new Scene();
				const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
				camera.position.z = 5;
				const defaultTarget = new RenderTarget( 16, 16 );
				defaultTarget.texture.colorSpace = LinearSRGBColorSpace;

				const draw = async ( target = defaultTarget ) => {

					const previousTarget = renderer.getRenderTarget();
					renderer.setRenderTarget( target );

					try {

						renderer.render( scene, camera );

					} finally {

						renderer.setRenderTarget( previousTarget );

					}

					const pixels = await renderer.readRenderTargetPixelsAsync( target, 0, 8, 16, 1 );
					return Array.from( { length: 16 }, ( _, i ) => pixels[ i * 4 ] );

				};

				try {

					await run( assert, scene, draw, renderer );

				} finally {

					defaultTarget.dispose();

					scene.traverse( ( { geometry, material } ) => {

						if ( geometry ) geometry.dispose();
						if ( material ) material.dispose();

					} );

				}

			} );

			pixelTest( 'object-space normal maps', async ( assert, scene, draw, renderer ) => {

				const light = new DirectionalLight( 0xffffff, Math.PI );
				light.position.z = 5;
				scene.add( light );

				// All normals point out of the plane, so both types of normal maps look the same.
				const normalMap = new DataTexture( new Uint8Array( [ 128, 128, 255, 255 ] ), 1, 1 );
				normalMap.needsUpdate = true;
				const material = new MeshLambertMaterial( { normalMap, normalMapType: ObjectSpaceNormalMap } );

				const add = ( x ) => {

					const mesh = new Mesh( new PlaneGeometry( 1, 2 ), material );
					mesh.position.x = x;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				};

				const left = add( - 0.5 );
				const right = add( 0.5 );
				let full = null;

				// Turns the planes away from the light and compares their brightness with the one of a plane that faces it.

				const check = async ( angles, message ) => {

					[ left.rotation.y, right.rotation.y ] = angles.map( ( angle ) => angle * Math.PI / 180 );

					const pixels = await draw();
					const colors = [ pixels[ 4 ], pixels[ 12 ] ];
					if ( full === null ) full = colors[ 0 ];
					assert.ok( full > 200 && angles.every( ( angle, i ) => Math.abs( Math.cos( angle * Math.PI / 180 ) * full - colors[ i ] ) < 4 ), `${ message }: ${ colors }` );

				};

				const setType = ( type ) => {

					material.normalMapType = type;
					material.needsUpdate = true;

				};

				await check( [ 0, 60 ], 'object space' );
				await check( [ 60, 30 ], 'moved' );

				const count = renderer._objects._renderObjects.size;
				add( 5 ).frustumCulled = false;
				await check( [ 60, 30 ], 'another geometry' );
				assert.strictEqual( renderer._objects._renderObjects.size, count + 1, 'one render object per mesh' );

				setType( TangentSpaceNormalMap );
				await check( [ 30, 60 ], 'tangent space' );

				setType( ObjectSpaceNormalMap );
				await check( [ 60, 0 ], 'object space again' );

				normalMap.dispose();

			} );

			pixelTest( 'a shader that returns to its first render target', async ( assert, scene, draw, renderer ) => {

				// Like post-processing that is switched on, and off again after the model was replaced.

				const otherTarget = new RenderTarget( 16, 16, { samples: 4 } );
				otherTarget.texture.colorSpace = LinearSRGBColorSpace;

				const replace = ( color ) => {

					for ( const mesh of scene.children ) {

						mesh.geometry.dispose();
						mesh.material.dispose();

					}

					const mesh = new Mesh( new PlaneGeometry( 2, 2 ), new MeshBasicMaterial( { color } ) );
					mesh.zLayer = 0;
					scene.clear();
					scene.add( mesh );

				};

				const check = async ( red, message, target ) => assert.deepEqual( await draw( target ), new Array( 16 ).fill( red ), message );

				replace( 0xff0000 );
				await check( 255, 'first target' );
				await check( 255, 'second target', otherTarget );

				replace( 0x000000 );

				for ( let i = 0; i < 4; i ++ ) {

					renderer.updateFrame();
					await check( 0, `second target, frame ${ i }`, otherTarget );

				}

				await check( 0, 'first target again' );
				scene.children[ 0 ].material.color.set( 0xff0000 );
				await check( 255, 'another color' );

				otherTarget.dispose();

			} );

			// Four planes next to each other with one geometry and one material. Each one is 4 pixels wide.

			const createRow = ( scene ) => {

				const geometry = new PlaneGeometry( 0.5, 2 );
				const material = new MeshBasicMaterial();

				return [ - 0.75, - 0.25, 0.25, 0.75 ].map( ( x ) => {

					const mesh = new Mesh( geometry, material );
					mesh.position.x = x;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				} );

			};

			const move = ( meshes ) => meshes.forEach( ( mesh ) => mesh.position.z -= 0.01 );
			const toPixels = ( colors ) => colors.flatMap( ( color ) => new Array( 4 ).fill( color ) );

			pixelTest( 'a callback colors a shared material', async ( assert, scene, draw ) => {

				const [ a, b, c, d ] = createRow( scene );
				const { color } = a.material;
				let red = 1;

				b.renderOrder = 1;
				b.onBeforeRender = () => color.setRGB( red, 0, 0 );
				b.onAfterRender = () => color.setRGB( 1, 1, 1 );

				for ( red of [ 0.2, 0.4, 0, 0.6 ] ) {

					move( [ a, c, d ] );
					assert.deepEqual( await draw(), toPixels( [ 255, red * 255, 255, 255 ] ), `${ red }, only the others move` );

				}

				// a second one, and the color stays after the callback

				d.renderOrder = 2;
				d.onBeforeRender = () => color.setRGB( 1 - red, 0, 0 );
				d.onAfterRender = () => color.setRGB( 1, 1, 1 );

				for ( red of [ 0.6, 0.6, 0.2 ] ) assert.deepEqual( await draw(), toPixels( [ 255, red * 255, 255, Math.round( ( 1 - red ) * 255 ) ] ), `${ red }, two callbacks` );

				delete b.onAfterRender;
				c.renderOrder = 3;
				assert.deepEqual( await draw(), toPixels( [ 255, 51, 255, 204 ] ), 'the second callback restores the color' );
				delete d.onAfterRender;
				assert.deepEqual( await draw(), toPixels( [ 255, 51, 204, 204 ] ), 'nothing restores the color' );
				assert.deepEqual( await draw(), toPixels( [ 204, 51, 204, 204 ] ), 'the next frame begins with the last color' );

			} );

			pixelTest( 'static objects share a draw call', async ( assert, scene, draw, renderer ) => {

				const meshes = createRow( scene );
				const [ a, b, c, d ] = meshes;
				const { material } = a;
				a.static = b.static = d.static = true; // the first one speaks for all

				const check = async ( colors, message ) => {

					renderer.updateFrame(); // the counters begin at 0
					const pixels = draw();
					const { drawCalls } = renderer.info.render;
					assert.deepEqual( await pixels, toPixels( colors ), message );
					assert.strictEqual( drawCalls, 1, `${ message }: draw calls` );

				};

				await check( [ 255, 255, 255, 255 ], 'static objects and another one' );
				await check( [ 255, 255, 255, 255 ], 'nothing changed' );

				material.color.setRGB( 0.2, 0, 0 );
				await check( [ 51, 51, 51, 51 ], 'another color' );

				material.color.setRGB( 0.4, 0, 0 );
				material.needsUpdate = true;
				await check( [ 102, 102, 102, 102 ], 'another version of the material' );

				c.position.y = 5;
				await check( [ 102, 102, 0, 102 ], 'the other one moves' );

				// not promised, but better than a hole in the picture

				a.position.x = 0.25;
				await check( [ 0, 102, 102, 102 ], 'a static object moves' );

			} );

			pixelTest( 'a callback replaces an attribute', async ( assert, scene, draw ) => {

				const [ a, b, c, d ] = createRow( scene );
				const { geometry } = a;

				b.renderOrder = 1;
				c.renderOrder = d.renderOrder = 2;

				await draw();

				b.onBeforeRender = () => {

					const position = geometry.attributes.position.clone();
					for ( let i = 0; i < position.count; i ++ ) position.setX( i, position.getX( i ) / 2 );
					geometry.setAttribute( 'position', position );

				};

				move( [ a, c, d ] );
				const wide = [ 255, 255, 255, 255 ];
				const narrow = [ 0, 255, 255, 0 ];
				assert.deepEqual( await draw(), [ wide, narrow, narrow, narrow ].flat(), 'only the objects behind the callback' );

				delete b.onBeforeRender;

				for ( let i = 0; i < 2; i ++ ) {

					move( [ a, c, d ] );
					assert.deepEqual( await draw(), [ narrow, narrow, narrow, narrow ].flat(), 'all objects' );

				}

			} );

			pixelTest( 'two materials with the same shader', async ( assert, scene, draw, renderer ) => {

				const meshes = [ 0, 1 ].map( ( i ) => {

					const mesh = new Mesh( new PlaneGeometry( 2, 2 ), new MeshLambertMaterial( { emissive: 0xffffff } ) );
					mesh.zLayer = 0;
					mesh.position.z = - i;
					scene.add( mesh );
					return mesh;

				} );

				const [ a, b ] = meshes;
				await draw();

				scene.remove( a );
				a.geometry.dispose();
				await draw();

				scene.remove( b );
				b.geometry.dispose();
				b.material.dispose();
				await draw();

				a.geometry = new PlaneGeometry( 2, 2 );
				scene.add( a );

				let picture;
				const built = await countBuiltPrograms( renderer, async () => picture = await draw() );
				assert.deepEqual( picture, new Array( 16 ).fill( 255 ), 'picture' );
				assert.strictEqual( built, 0, 'the first one still has its shader' );

			} );

			pixelTest( 'a listener disposes the geometry again', async ( assert, scene, draw ) => {

				const { geometry } = createRow( scene )[ 0 ];

				geometry.addEventListener( 'dispose', function listener() {

					geometry.removeEventListener( 'dispose', listener );
					geometry.dispose();

				} );

				await draw();
				geometry.dispose();
				assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), 'it can be used again' );

			} );

			pixelTest( 'a replaced attribute', async ( assert, scene, draw, renderer ) => {

				const [ mesh ] = createRow( scene );
				await draw();
				const { attributes } = renderer.info.memory;

				for ( let i = 0; i < 3; i ++ ) {

					mesh.geometry = mesh.geometry.clone();
					await draw();
					mesh.geometry.setAttribute( 'position', mesh.geometry.getAttribute( 'position' ).clone() );
					mesh.geometry.dispose();

				}

				assert.strictEqual( renderer.info.memory.attributes, attributes, 'all buffers are freed' );
				mesh.geometry = new PlaneGeometry( 0.5, 2 );
				assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), 'picture' );

			} );

			pixelTest( 'materials that cannot use the object table with new lights', async ( assert, scene, draw, renderer ) => {

				const normalMap = new DataTexture( new Uint8Array( [ 128, 128, 255, 255 ] ), 1, 1 );
				normalMap.needsUpdate = true;
				const material = new MeshLambertMaterial( { normalMap, normalMapType: ObjectSpaceNormalMap } );
				for ( const mesh of createRow( scene ) ) mesh.material = material;

				const sizes = [];

				for ( let i = 0; i < 6; i ++ ) {

					const light = new DirectionalLight();
					scene.add( light );
					await draw();
					scene.remove( light );
					light.dispose();

					const [ { context } ] = renderer._objects._renderObjects;
					sizes.push( renderer._bindings._sharedBindGroups.get( context ).size );

				}

				assert.strictEqual( sizes[ 5 ], sizes[ 1 ], `the shared bind groups do not pile up: ${ sizes }` );
				normalMap.dispose();

			} );

			pixelTest( 'a callback throws an error', async ( assert, scene, draw, renderer ) => {

				const [ mesh ] = createRow( scene );
				await draw();
				const { size } = renderer._objects._renderObjects;

				mesh.onBeforeRender = () => {

					throw new Error( 'Expected' );

				};

				for ( let i = 0; i < 3; i ++ ) await assert.rejects( ( async () => await draw() )(), /Expected/, 'the app gets it' );

				delete mesh.onBeforeRender;
				assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), 'the next picture is right' );
				assert.ok( renderer._objects._renderObjects.size <= size + 1, `no new render objects: ${ size }, ${ renderer._objects._renderObjects.size }` );

			} );

			pixelTest( 'objects that leave the picture and come back', async ( assert, scene, draw, renderer ) => {

				const material = new MeshLambertMaterial( { emissive: 0xffffff } );

				const meshes = Array.from( { length: 40 }, ( _, i ) => {

					const mesh = new Mesh( new PlaneGeometry( 0.5, 2 ), material );
					mesh.position.x = ( i % 4 - 1.5 ) / 2;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				} );

				const white = new Array( 16 ).fill( 255 );
				assert.deepEqual( await draw(), white, 'before' );

				const setVisible = ( isVisible ) => meshes.forEach( ( mesh, i ) => mesh.visible = isVisible || i === 0 );

				setVisible( false );

				for ( let i = 0; i < 130; i ++ ) draw();

				assert.deepEqual( await draw(), white.map( ( value, i ) => i < 4 ? value : 0 ), 'without them' );

				const unused = Array.from( renderer._objects._renderObjects ).filter( ( { kind, geometry } ) => kind !== null && geometry === null );
				assert.ok( unused.length >= 39, `${ unused.length } render objects let go of their geometry` );

				setVisible( true );
				let picture;
				const built = await countBuiltPrograms( renderer, async () => picture = await draw() );
				assert.deepEqual( picture, white, 'after' );
				assert.strictEqual( built, 0, 'no new shaders' );

				meshes.forEach( ( { geometry } ) => geometry.dispose() );

			} );

			pixelTest( 'a callback disposes a geometry that others still use', async ( assert, scene, draw, renderer ) => {

				const [ a, b, c, d ] = createRow( scene );

				b.geometry = b.geometry.clone();
				b.renderOrder = 1;
				c.renderOrder = d.renderOrder = 2;

				b.onBeforeRender = () => a.geometry.dispose();
				await draw();

				delete b.onBeforeRender;

				// WebGPU loses this frame, because the first object uses a destroyed buffer, which is reported later

				if ( renderer.backend.isWebGPUBackend === true ) await assert.rejects( renderer._checkDevice(), /destroyed/ );

				for ( let i = 0; i < 2; i ++ ) assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), `frame ${ i } after it` );

			} );

			pixelTest( 'a callback that removes itself', async ( assert, scene, draw ) => {

				const [ a, b, c, d ] = createRow( scene );

				b.renderOrder = 1;
				c.renderOrder = d.renderOrder = 2;
				await draw();

				b.onBeforeRender = () => {

					delete b.onBeforeRender;
					a.material.color.setRGB( 0.2, 0, 0 );

				};

				move( [ a, c, d ] );
				assert.deepEqual( await draw(), toPixels( [ 255, 51, 51, 51 ] ), 'the objects behind it' );
				assert.deepEqual( await draw(), toPixels( [ 51, 51, 51, 51 ] ), 'all objects' );

			} );

			pixelTest( 'callbacks that need more than one copy of the bindings', async ( assert, scene, draw ) => {

				// Eight planes, each one 2 pixels wide. The odd ones have callbacks that change the material of the even ones.

				const geometry = new PlaneGeometry( 0.25, 2 );
				const material = new MeshBasicMaterial();
				const { color } = material;

				const meshes = Array.from( { length: 8 }, ( _, i ) => {

					const mesh = new Mesh( geometry, i % 2 ? new MeshBasicMaterial( { color: 0 } ) : material );
					mesh.position.x = ( i - 3.5 ) / 4;
					mesh.renderOrder = i;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				} );

				const check = async ( colors, message ) => {

					color.setRGB( 1, 1, 1 );
					assert.deepEqual( await draw(), colors.flatMap( ( red ) => [ red, red, 0, 0 ] ), message );

				};

				await check( [ 255, 255, 255, 255 ], 'without callbacks' );

				meshes[ 1 ].onBeforeRender = () => color.setRGB( 0.2, 0, 0 );
				meshes[ 3 ].onBeforeRender = () => {

					color.setRGB( 0.4, 0, 0 );
					material.needsUpdate = true;

				};

				meshes[ 5 ].onBeforeRender = () => color.setRGB( 0.6, 0, 0 );

				material.side = DoubleSide; // noticed with the new version

				for ( let i = 0; i < 3; i ++ ) await check( [ 255, 51, 102, 153 ], `frame ${ i }` );

			} );

			pixelTest( 'a value that changes back', async ( assert, scene, draw ) => {

				const createMap = ( red ) => {

					const map = new DataTexture( new Uint8Array( [ red, 0, 0, 255 ] ), 1, 1 );
					map.needsUpdate = true;
					return map;

				};

				const maps = [ createMap( 51 ), createMap( 102 ) ];
				const mesh = new Mesh( new PlaneGeometry( 2, 2 ), new MeshBasicMaterial( { map: maps[ 0 ] } ) );
				mesh.zLayer = 0;
				scene.add( mesh );

				const check = async ( red, message ) => {

					mesh.position.z -= 0.01;
					assert.deepEqual( await draw(), new Array( 16 ).fill( red ), message );

				};

				await check( 51, 'first map' );
				await check( 51, 'the values to compare with are up to date' );

				mesh.material.map = maps[ 1 ];
				mesh.material.side = DoubleSide;
				mesh.material.needsUpdate = true;
				await check( 102, 'second map and another shader' );

				mesh.material.map = maps[ 0 ];
				await check( 51, 'first map again' );

				maps.forEach( ( map ) => map.dispose() );

			} );

			pixelTest( 'geometries that share the values of a material', async ( assert, scene, draw, renderer ) => {

				// Four planes with different geometries, each one a quarter of the picture.

				const material = new MeshBasicMaterial();
				const { color } = material;

				const meshes = [ 0, 1, 2, 3 ].map( ( i ) => {

					const mesh = new Mesh( new PlaneGeometry( 0.5, 2 ), material );
					mesh.position.x = ( i - 1.5 ) / 2;
					mesh.renderOrder = i;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				} );

				const { uniformBuffers } = renderer.info.memory;

				const check = async ( colors, message ) => assert.deepEqual( await draw(), colors.flatMap( ( red ) => new Array( 4 ).fill( red ) ), message );

				await check( [ 255, 255, 255, 255 ], 'white' );
				const count = renderer.info.memory.uniformBuffers - uniformBuffers;
				assert.ok( count <= 4, `${ count } new uniform buffers` );

				color.setRGB( 0.2, 0, 0 );
				await check( [ 51, 51, 51, 51 ], 'the color changes' );

				// the last two are not drawn while the color changes, and it changes back

				meshes[ 2 ].visible = meshes[ 3 ].visible = false;
				color.setRGB( 0.4, 0, 0 );
				await check( [ 102, 102, 0, 0 ], 'only the first two' );
				meshes[ 0 ].visible = meshes[ 1 ].visible = false;
				meshes[ 2 ].visible = meshes[ 3 ].visible = true;
				color.setRGB( 0.2, 0, 0 );
				await check( [ 0, 0, 51, 51 ], 'only the last two' );

				// a callback between them

				meshes[ 0 ].visible = meshes[ 1 ].visible = true;
				const other = new Mesh( new PlaneGeometry( 0.01, 0.01 ), new MeshBasicMaterial() );
				other.position.y = 5;
				other.frustumCulled = false;
				other.renderOrder = 1.5;
				other.zLayer = 0;
				other.onBeforeRender = () => color.setRGB( 0.6, 0, 0 );
				scene.add( other );

				for ( let i = 0; i < 3; i ++ ) {

					color.setRGB( 0.2, 0, 0 );
					meshes.forEach( ( mesh ) => mesh.position.z -= 0.01 );
					await check( [ 51, 51, 153, 153 ], `with a callback, picture ${ i }` );

				}

				other.onBeforeRender = () => {};

				await check( [ 153, 153, 153, 153 ], 'the callback changes nothing anymore' );

				// one of them is removed

				scene.remove( meshes[ 1 ] );
				meshes[ 1 ].geometry.dispose();
				color.setRGB( 0.2, 0, 0 );
				await check( [ 51, 0, 51, 51 ], 'the others keep the values' );

			} );

			pixelTest( 'values that change together and back again', async ( assert, scene, draw ) => {

				// drawn without the object table

				const createMesh = ( x, mesh ) => {

					mesh.position.x = x;
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				};

				const geometry = new PlaneGeometry( 1, 4 );
				const instances = createMesh( - 0.5, new InstancedMesh( geometry, new MeshBasicMaterial(), 1 ) );
				instances.setMatrixAt( 0, new Matrix4() );
				const mesh = createMesh( 0.5, new Mesh( geometry, new MeshBasicMaterial() ) );
				mesh.onBeforeRender = () => {};

				const check = async ( red, y, message ) => {

					for ( const { position, material } of [ instances, mesh ] ) {

						position.y = y;
						material.color.setRGB( red, 0, 0 );

					}

					assert.deepEqual( await draw(), new Array( 16 ).fill( red * 255 ), message );

				};

				await check( 1, 0, 'first picture' );
				await check( 1, 0, 'second picture' );
				await check( 0.2, 0.5, 'the position and the color change' );
				await check( 1, 0.5, 'the color changes back' );

			} );

			pixelTest( 'nodes that render the scene again', async ( assert, scene, draw ) => {

				const target = new RenderTarget( 4, 4 );
				let count = 0;

				class NestedNode extends Node {

					constructor() {

						super( 'float' );
						this.updateBeforeType = NodeUpdateType.RENDER;
						this.isRendering = false;

					}

					updateBefore( { renderer, scene, camera } ) {

						if ( this.isRendering === true || count > 100 ) return;

						const previousTarget = renderer.getRenderTarget();
						this.isRendering = true;
						renderer.setRenderTarget( target );
						renderer.render( scene, camera );
						renderer.setRenderTarget( previousTarget );
						this.isRendering = false;
						count ++;

					}

					setup() {

						return uniform( 0 );

					}

				}

				createRow( scene );
				scene.fogNode = fog( color( 0 ), new NestedNode() );

				for ( let i = 0; i < 2; i ++ ) {

					count = 0;
					assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), `picture ${ i }` );
					assert.ok( count <= 2, `${ count } nested render calls` );

				}

				target.dispose();

			} );

			pixelTest( 'a callback renders the scene again with the same camera', async ( assert, scene, draw, renderer ) => {

				// The first plane is already drawn when the callback moves it for the inner picture. The outer one must not change.

				const target = new RenderTarget( 16, 16 );
				const meshes = createRow( scene );
				const [ first, , , last ] = meshes;
				const inner = [];
				let isInner = false;

				last.onBeforeRender = ( renderer, scene, camera ) => {

					if ( isInner === true ) return;

					isInner = true;
					first.position.y = 5;
					const previousTarget = renderer.getRenderTarget();
					renderer.setRenderTarget( target );
					renderer.render( scene, camera );
					renderer.setRenderTarget( previousTarget );
					first.position.y = 0;
					first.updateMatrixWorld();
					isInner = false;

				};

				for ( let i = 0; i < 2; i ++ ) {

					assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), `outer picture ${ i }` );
					const pixels = await renderer.readRenderTargetPixelsAsync( target, 0, 8, 16, 1 );
					inner.push( Array.from( { length: 16 }, ( _, x ) => pixels[ x * 4 ] ) );

				}

				for ( const pixels of inner ) assert.deepEqual( pixels, Array.from( { length: 16 }, ( _, x ) => x < 4 ? 0 : 255 ), 'inner picture' );

				target.dispose();

			} );

			pixelTest( 'several views of things that stand still', async ( assert, scene, draw, renderer ) => {

				const material = new MeshLambertMaterial();

				for ( const mesh of createRow( scene ) ) {

					mesh.material = material;
					mesh.castShadow = mesh.receiveShadow = true;

				}

				const lights = [ new DirectionalLight(), new SpotLight(), new PointLight() ];

				for ( const light of lights ) {

					light.position.set( 0.1, 0.2, 5 );
					light.castShadow = true;
					scene.add( light );

				}

				const { backend } = renderer;
				const { updateTexture } = backend;
				const isEnabled = renderer.shadowMap.enabled;
				let uploads = 0;

				renderer.shadowMap.enabled = true;
				renderer.frameAutoUpdate = false; // what is not used for a few frames is freed
				backend.updateTexture = function ( texture, options ) {

					if ( texture.name === 'ObjectTable' ) uploads ++;
					return updateTexture.call( this, texture, options );

				};

				const countUploads = async () => {

					uploads = 0;
					renderer.updateFrame();
					await draw();
					return uploads;

				};

				try {

					assert.ok( await countUploads() > 0, 'new objects' );
					assert.strictEqual( await countUploads(), 0, 'nothing moved, so all rows are still there' );

					scene.children[ 0 ].position.y = 0.1;
					const count = await countUploads();
					assert.ok( count === 4, `an object moves, ${ count } views see it` );
					assert.strictEqual( await countUploads(), 0, 'it stands still again' );

					// a new camera in each frame

					const { memory } = renderer.info;
					const target = new RenderTarget( 16, 16 );
					let textures = 0;

					for ( let i = 0; i < 40; i ++ ) {

						if ( i === 20 ) ( { textures } = memory );
						const camera = new OrthographicCamera( - 1, 1, 1, - 1, 0.1, 10 );
						camera.position.z = 5;
						renderer.updateFrame();
						const previousTarget = renderer.getRenderTarget();
						renderer.setRenderTarget( target );
						renderer.render( scene, camera );
						renderer.setRenderTarget( previousTarget );

					}

					assert.strictEqual( memory.textures, textures, 'the tables of cameras that are not used anymore are freed' );
					target.dispose();

				} finally {

					backend.updateTexture = updateTexture;
					renderer.shadowMap.enabled = isEnabled;
					renderer.frameAutoUpdate = true;
					for ( const light of lights ) light.dispose();

				}

			} );

			pixelTest( 'a shadow callback changes other objects', async ( assert, scene, draw, renderer ) => {

				const meshes = createRow( scene );
				const material = new MeshLambertMaterial();
				const light = new DirectionalLight();
				light.position.z = 5;
				light.castShadow = true;
				scene.add( light );

				for ( const mesh of meshes ) {

					mesh.material = material;
					mesh.castShadow = mesh.receiveShadow = true;

				}

				const [ a, b, c ] = meshes;
				a.renderOrder = - 1;

				const isEnabled = renderer.shadowMap.enabled;
				renderer.shadowMap.enabled = true;

				const getCasters = async () => {

					renderer.updateFrame(); // a new shadow map, and the counters begin at 0
					const pixels = draw();
					const { triangles } = renderer.info.render;
					await pixels;
					return triangles / 2 - meshes.length;

				};

				try {

					assert.strictEqual( await getCasters(), 4, 'all cast a shadow' );
					a.onBeforeShadow = () => b.castShadow = false;
					assert.strictEqual( await getCasters(), 3, 'without the next one' );
					b.castShadow = true;
					a.onBeforeShadow = () => c.castShadow = false;
					assert.strictEqual( await getCasters(), 3, 'without a later one' );

				} finally {

					renderer.shadowMap.enabled = isEnabled;
					light.dispose();

				}

			} );

			pixelTest( 'custom code in a shadow pass moves other objects', async ( assert, scene, draw, renderer ) => {

				const meshes = createRow( scene );
				const material = new MeshLambertMaterial( { emissive: 0xffffff } );
				const light = new DirectionalLight();
				light.position.z = 5;
				light.castShadow = true;
				scene.add( light );

				for ( const mesh of meshes ) {

					mesh.material = material;
					mesh.castShadow = mesh.receiveShadow = true;

				}

				// something in the shadow map that the camera does not see

				const hidden = new Mesh( new PlaneGeometry( 0.1, 0.1 ), new MeshLambertMaterial() );
				hidden.castShadow = true;
				hidden.zLayer = 0;
				hidden.layers.set( 1 );
				light.shadow.camera.layers.enable( 1 );
				scene.add( hidden );

				const { shadowMap } = renderer;
				const isEnabled = shadowMap.enabled;
				const { updateRun } = ObjectTable.prototype;
				const [ , second, , last ] = meshes;
				let checks = 0;

				shadowMap.enabled = true;
				ObjectTable.prototype.updateRun = function () {

					checks ++;
					return updateRun.call( this );

				};

				const lift = () => {

					last.position.y = 5;
					last.updateMatrixWorld();

				};

				const inShadowPass = ( callback ) => () => {

					if ( scene.overrideMaterial !== null ) callback();

				};

				const callbackNode = ( type ) => {

					const node = uniform( 0 );
					node[ type ]( () => {

						lift();
						return 0;

					} );
					return positionLocal.add( vec3( 0, 0, node ) );

				};

				const { onBeforeRender, onAfterRender } = scene;

				const cases = {
					'nothing': () => {},
					'an object before it is drawn': () => hidden.onBeforeShadow = lift,
					'an object after it is drawn': () => hidden.onAfterRender = lift,
					'the scene before it is drawn': () => scene.onBeforeRender = inShadowPass( lift ),
					'the scene after it is drawn': () => scene.onAfterRender = inShadowPass( lift ),
					'a node of an object': () => hidden.material.positionNode = callbackNode( 'onObjectUpdate' ),
					'a node of a pass': () => hidden.material.castShadowPositionNode = callbackNode( 'onRenderUpdate' )
				};

				try {

					for ( const name in cases ) {

						// two pictures without the custom code. the second mesh is drawn on its own, after the shadow map

						second.receiveShadow = false;
						last.position.y = 0;
						for ( const type of [ 'onBeforeShadow', 'onAfterRender' ] ) hidden[ type ] = Mesh.prototype[ type ];
						Object.assign( scene, { onBeforeRender, onAfterRender } );
						hidden.material.dispose();
						hidden.material = new MeshLambertMaterial();

						for ( let i = 0; i < 2; i ++ ) {

							renderer.updateFrame();
							checks = 0;
							assert.deepEqual( await draw(), new Array( 16 ).fill( 255 ), `${ name }: picture ${ i } without custom code` );
							assert.strictEqual( checks, 0, `${ name }: no object is checked again` );

						}

						cases[ name ]();
						hidden.material.needsUpdate = true;
						renderer.updateFrame();
						assert.deepEqual( await draw(), toPixels( [ 255, 255, 255, name === 'nothing' ? 255 : 0 ] ), name );

					}

					// a render bundle only updates the nodes

					let isMoving = false;
					const bundle = new BundleGroup();
					bundle.add( hidden );
					scene.add( bundle );
					last.position.y = 0;
					hidden.material.castShadowPositionNode = positionLocal.add( vec3( 0, 0, uniform( 0 ).onObjectUpdate( () => {

						if ( isMoving === true ) lift();
						return 0;

					} ) ) );
					hidden.material.needsUpdate = true;

					for ( const isLifted of [ false, false, true ] ) {

						isMoving = isLifted;
						renderer.updateFrame();
						assert.deepEqual( await draw(), toPixels( [ 255, 255, 255, isLifted ? 0 : 255 ] ), `a node in a render bundle, moving: ${ isLifted }` );

					}

				} finally {

					ObjectTable.prototype.updateRun = updateRun;
					shadowMap.enabled = isEnabled;
					light.dispose();

				}

			} );

			pixelTest( 'materials that cast the same shadow', async ( assert, scene, draw, renderer ) => {

				// Four casters with different materials in front of a wall, the light shines along the view direction.

				const light = new DirectionalLight( 0xffffff, Math.PI );
				light.position.z = 5;
				light.castShadow = true;
				Object.assign( light.shadow.camera, { left: - 1, right: 1, top: 1, bottom: - 1 } );
				scene.add( light );

				const wall = new Mesh( new PlaneGeometry( 2, 2 ), new MeshLambertMaterial() );
				wall.position.z = - 1;
				wall.receiveShadow = true;
				wall.zLayer = 0;
				scene.add( wall );

				const alphaMap = new DataTexture( new Uint8Array( 4 ), 1, 1 );
				alphaMap.needsUpdate = true;

				const materials = [ 0xff0000, 0x00ff00, 0x0000ff, 0xffffff ].map( ( color ) => new MeshLambertMaterial( { color, side: DoubleSide } ) );

				const casters = createRow( scene ).map( ( mesh, i ) => {

					mesh.material = materials[ i ];
					mesh.castShadow = true;
					mesh.layers.set( 1 ); // only the shadow is visible
					return mesh;

				} );

				light.shadow.camera.layers.enable( 1 );

				const isEnabled = renderer.shadowMap.enabled;
				renderer.shadowMap.enabled = true;

				// compares which casters shade the wall, and the number of draw calls without the one of the wall

				const check = async ( isLit, drawCalls, message ) => {

					renderer.updateFrame(); // a new shadow map, and the counters begin at 0
					const pixels = draw();
					const count = renderer.info.render.drawCalls - 1;
					assert.deepEqual( ( await pixels ).map( ( red ) => red > 200 ), isLit.flatMap( ( value ) => new Array( 4 ).fill( value ) ), message );
					assert.strictEqual( count, drawCalls, `${ message }: draw calls` );

				};

				try {

					await check( [ false, false, false, false ], 1, 'one draw call for all shadows' );

					casters[ 1 ].position.x += 0.5;
					await check( [ false, true, false, false ], 1, 'one of them moves' );
					casters[ 1 ].position.x -= 0.5;

					materials[ 2 ].alphaMap = alphaMap;
					materials[ 2 ].alphaTest = 0.5;
					materials[ 2 ].needsUpdate = true;
					await check( [ false, false, true, false ], 2, 'an alpha test cuts a hole' );

					materials[ 2 ].alphaMap = null;
					materials[ 2 ].alphaTest = 0;
					materials[ 2 ].needsUpdate = true;
					await check( [ false, false, false, false ], 1, 'without it again' );

					casters[ 3 ].castShadow = false;
					await check( [ false, false, false, true ], 1, 'an object without a shadow' );

				} finally {

					renderer.shadowMap.enabled = isEnabled;
					light.dispose();
					alphaMap.dispose();

				}

			} );

			pixelTest( 'the shadow map changes a material that is already bound', async ( assert, scene, draw, renderer ) => {

				const material = new MeshLambertMaterial( { color: 0 } );
				const light = new DirectionalLight();
				light.position.z = 5;
				light.castShadow = true;
				scene.add( light );

				const meshes = createRow( scene );

				for ( const mesh of meshes ) {

					mesh.material = material;
					mesh.castShadow = mesh.receiveShadow = true;

				}

				meshes[ 3 ].renderOrder = 1;

				const isEnabled = renderer.shadowMap.enabled;
				renderer.shadowMap.enabled = true;

				try {

					for ( let i = 0; i < 2; i ++ ) {

						renderer.updateFrame();
						assert.deepEqual( await draw(), new Array( 16 ).fill( 0 ), 'black' );

					}

					// it is drawn last, but the shadow map is drawn before the first one

					for ( const red of [ 51, 102 ] ) {

						meshes[ 3 ].onBeforeRender = () => material.emissive.setRGB( red / 255, 0, 0 );
						renderer.updateFrame();
						assert.deepEqual( await draw(), new Array( 16 ).fill( red ), `red ${ red }` );

					}

				} finally {

					renderer.shadowMap.enabled = isEnabled;
					light.dispose();

				}

			} );

			pixelTest( 'nodes are updated after a frame with a shadow map', async ( assert, scene, draw, renderer ) => {

				let count = 0;

				class CounterNode extends Node {

					constructor() {

						super( 'float' );
						this.updateAfterType = NodeUpdateType.FRAME;

					}

					updateAfter() {

						count ++;

					}

					setup() {

						return float( 0 );

					}

				}

				const mesh = new Mesh( new PlaneGeometry( 2, 2 ), new MeshLambertMaterial() );
				mesh.zLayer = 0;
				mesh.castShadow = mesh.receiveShadow = true;
				const light = new DirectionalLight();
				light.position.z = 5;
				light.castShadow = true;
				scene.add( mesh, light );
				scene.fogNode = fog( color( 0 ), new CounterNode() );

				const isEnabled = renderer.shadowMap.enabled;
				renderer.shadowMap.enabled = true;

				try {

					for ( let i = 1; i < 5; i ++ ) {

						renderer.updateFrame();
						mesh.position.z -= 0.01;
						await draw();
						assert.strictEqual( count, i, `frame ${ i }` );

					}

				} finally {

					renderer.shadowMap.enabled = isEnabled;
					light.dispose();

				}

			} );

			pixelTest( 'objects that come and go', async ( assert, scene, draw, renderer ) => {

				const material = new MeshLambertMaterial();
				const { memory } = renderer.info;

				const spawn = () => {

					const mesh = new Mesh( new PlaneGeometry( 2, 2 ), material );
					mesh.zLayer = 0;
					scene.add( mesh );
					return mesh;

				};

				const remove = ( mesh ) => {

					scene.remove( mesh );
					mesh.geometry.dispose();

				};

				remove( spawn() );
				const { uniformBuffers, programs } = memory;

				const built = await countBuiltPrograms( renderer, async () => {

					for ( let i = 0; i < 3; i ++ ) {

						const mesh = spawn();
						await draw();
						remove( mesh );

						for ( let k = 0; k < 4; k ++ ) {

							renderer.updateFrame();
							await draw();

						}

					}

				} );

				assert.ok( built <= 2, 'the shaders are only built for the first one' ); // another test can have built them already

				// without a new frame, like pictures for an export

				const pictures = [];

				for ( let i = 0; i < 20; i ++ ) {

					const mesh = spawn();
					pictures.push( draw() );
					remove( mesh );

				}

				await Promise.all( pictures );
				assert.ok( memory.uniformBuffers <= uniformBuffers + 2, `the buffers are freed: ${ uniformBuffers }, ${ memory.uniformBuffers }` );

				// a new light needs another shader, the old ones must not pile up

				const renderObjects = renderer._objects._renderObjects;
				const { size } = renderObjects;

				for ( let i = 0; i < 20; i ++ ) {

					const mesh = spawn();
					const light = new DirectionalLight();
					scene.add( light );
					await draw();
					remove( mesh );
					scene.remove( light );
					light.dispose();

				}

				assert.strictEqual( renderObjects.size, size, 'only the last one is kept' );

				material.dispose();
				assert.ok( memory.programs <= programs + 4, 'only the shaders with and without the light are kept' );

			} );

			pixelTest( 'a lamp that is switched on and off', async ( assert, scene, draw, renderer ) => {

				const mesh = new Mesh( new PlaneGeometry( 2, 2 ), new MeshLambertMaterial() );
				mesh.zLayer = 0;
				scene.add( mesh );

				const lamp = new DirectionalLight();
				lamp.position.set( 0, 0, 1 );

				const switchLamp = async () => {

					if ( lamp.parent === null ) scene.add( lamp );
					else scene.remove( lamp );

					return draw();

				};

				const dark = await draw();
				const bright = await switchLamp();
				assert.notDeepEqual( bright, dark, 'the lamp shines' );

				const pictures = [];
				const built = await countBuiltPrograms( renderer, async () => {

					for ( let i = 0; i < 4; i ++ ) pictures.push( await switchLamp() );

				} );

				assert.strictEqual( built, 0, 'no shader is built again' );
				assert.deepEqual( pictures, [ dark, bright, dark, bright ], 'pictures' );

				// the shaders of things that do not come back must not pile up

				const pipelines = renderer._pipelines;

				for ( let i = 0; i < 80; i ++ ) {

					const effect = new Mesh( mesh.geometry, new MeshBasicNodeMaterial( { colorNode: vec4( i / 100, 0, 0, 1 ) } ) );
					effect.zLayer = 1;
					scene.add( effect );
					await draw();
					scene.remove( effect );
					effect.material.dispose();

				}

				assert.strictEqual( pipelines._unusedPipelines.size, 64, 'the last ones are kept' );
				assert.ok( pipelines.caches.size <= 64 + 20, 'the others are freed' );

			} );

			pixelTest( 'dynamic attributes of a moving mesh', async ( assert, scene, draw ) => {

				const mesh = new Mesh( new PlaneGeometry( 1, 2 ), new MeshBasicMaterial() );
				mesh.zLayer = 0;
				scene.add( mesh );

				const { position } = mesh.geometry.attributes;
				position.setUsage( DynamicDrawUsage );

				// Moves the plane to the left and its vertices to the right, without `needsUpdate`.

				for ( const [ x, offset ] of [[ - 0.5, 0 ], [ - 0.75, 1 ], [ - 1, 2 ]] ) {

					mesh.position.x = x;
					for ( let i = 0; i < 4; i ++ ) position.setX( i, i % 2 - 0.5 + offset );

					const start = ( x + offset + 0.5 ) * 8;
					assert.deepEqual( await draw(), Array.from( { length: 16 }, ( _, i ) => i >= start && i < start + 8 ? 255 : 0 ), `pixels from ${ start }` );

				}

			} );

		}

	} );

} );
