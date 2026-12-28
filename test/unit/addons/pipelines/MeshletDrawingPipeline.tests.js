import { Group, LOD, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, PerspectiveCamera, TorusKnotGeometry } from 'truce/webgpu';
import { MeshletDrawingPipeline } from '../../../../examples/jsm/pipelines/MeshletDrawingPipeline.js';
import { ready as clusterProcessingReady } from '../../../../examples/jsm/utils/MeshletGeometryUtils.js';

// draws nothing, but supports the GPU-driven pipeline

function createRenderer() {

	return {
		_callDepth: 0,
		_compilationPromises: [],
		backend: { isWebGPUBackend: true },
		library: { getMaterialNodeClass: () => MeshStandardNodeMaterial },
		shadowMap: { type: 0 },
		getRenderTarget: () => null,
		getDrawingBufferSize: ( target ) => target.set( 800, 600 ),
		getRenderObjectFunction: () => null,
		contextNode: { getFlowContextData: () => ( {} ) }
	};

}

function createFixture() {

	const pipeline = new MeshletDrawingPipeline();
	const renderer = {
		_callDepth: 1,
		backend: { isWebGPUBackend: true },
		getRenderTarget: () => null,
		getRenderObjectFunction: () => null,
		contextNode: { getFlowContextData: () => ( {} ) }
	};
	pipeline.renderer = renderer;

	const removed = {
		vertexArray: new Float32Array( 32 ),
		indexArray: new Uint32Array( [ 0, 1, 2, 0, 2, 3 ] ),
		stride: 2
	};
	const kept = {
		vertexArray: new Float32Array( 24 ).fill( 7 ),
		indexArray: new Uint32Array( [ 0, 1, 2 ] ),
		stride: 2
	};
	const pool = pipeline._geometryPool;
	pool.add( removed );
	pool.add( kept );
	pool.remove( removed );

	const index = pool.indexAttribute;
	let disposals = 0;
	index.addEventListener( 'dispose', () => disposals ++ );

	return { pipeline, renderer, pool, index, disposals: () => disposals };

}

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'Pipelines', () => {

		QUnit.module( 'MeshletDrawingPipeline', () => {

			QUnit.test( 'nested renders retain the parent geometry pool buffers', ( assert ) => {

				for ( const depth of [ 1, 2 ] ) {

					const f = createFixture();
					f.renderer._callDepth = depth;
					f.pipeline.begin( new PerspectiveCamera(), { frustumArray: null } );
					assert.strictEqual( f.pool.indexAttribute, f.index, 'parent buffer remains valid' );
					assert.strictEqual( f.disposals(), 0, 'nested render does not dispose the buffer' );
					assert.strictEqual( f.pool.version, 0, 'compaction is deferred' );

					f.renderer._callDepth = 0;
					f.pipeline.begin( new PerspectiveCamera(), { frustumArray: null } );
					assert.notStrictEqual( f.pool.indexAttribute, f.index, 'next outer render compacts the pool' );
					assert.strictEqual( f.disposals(), 1, 'old buffer is disposed once' );
					assert.strictEqual( f.pool.version, 1, 'pool compacts once' );
					assert.deepEqual( Array.from( f.pool.indexArray.slice( 0, 3 ) ), [ 0, 2, 4 ], 'kept indices are relocated' );
					assert.deepEqual( Array.from( f.pool.vertexArray.slice( 0, 24 ) ), new Array( 24 ).fill( 7 ), 'kept vertices are preserved' );
					f.pipeline.dispose();

				}

			} );

			QUnit.test( 'outer renders and standalone precompilation reclaim unused geometry', ( assert ) => {

				for ( const depth of [ 0, - 1 ] ) {

					const f = createFixture();
					f.renderer._callDepth = depth;
					f.pipeline.begin( new PerspectiveCamera(), { frustumArray: null } );
					assert.strictEqual( f.disposals(), 1, 'unused geometry is reclaimed' );
					assert.strictEqual( f.pool.version, 1, 'pool compacts once' );
					f.pipeline.dispose();

				}

			} );

			QUnit.test( 'lodTransition separates opaque and dithered draw queues', async ( assert ) => {

				await clusterProcessingReady;

				const defaultPipeline = new MeshletDrawingPipeline();
				assert.strictEqual( defaultPipeline.lodTransition, 0, 'transitions are disabled by default' );
				defaultPipeline.dispose();

				const pipeline = new MeshletDrawingPipeline( { lodTransition: 0.15, occlusionCulling: false } );
				await Promise.resolve();
				assert.strictEqual( pipeline.lodTransition, 0.15, 'constructor sets lodTransition' );

				pipeline.renderer = createRenderer();

				const geometry = new TorusKnotGeometry( 1, 0.3, 128, 32 );
				const material = new MeshStandardMaterial();
				const mesh = new Mesh( geometry, material );
				mesh.updateMatrixWorld();

				const camera = new PerspectiveCamera( 50, 800 / 600, 0.1, 100 );
				camera.position.set( 0, 0, 5 );
				camera.updateMatrixWorld();
				camera.updateProjectionMatrix();

				const items = [];
				const renderList = {
					begin: () => {},
					push: ( object ) => items.push( object ),
					finish: () => {}
				};

				const clippingContext = { unionPlanes: [], intersectionPlanes: [] };

				mesh.zLayer = 0;

				const draw = () => {

					items.length = 0;
					pipeline.begin( camera, { frustumArray: null } );
					pipeline.beginRenderList( renderList );
					pipeline.project( mesh, camera, 0, renderList, clippingContext );
					pipeline.finishRenderList( renderList );

				};

				draw();
				draw();

				assert.strictEqual( items.length, 2, 'submits opaque and dithered meshes when lodTransition > 0' );
				assert.strictEqual( items[ 0 ].renderOrder, 0, 'opaque queue renders first' );
				assert.strictEqual( items[ 0 ].material.maskNode, null, 'opaque queue stays unmasked for early-Z' );
				assert.strictEqual( items[ 1 ].renderOrder, 1, 'dither queue renders after opaque draws' );
				assert.notStrictEqual( items[ 1 ].material.maskNode, null, 'dither queue carries screen-door mask' );

				pipeline.lodTransition = 0;
				draw();

				assert.strictEqual( items.length, 1, 'skips dithered mesh when lodTransition === 0' );
				assert.strictEqual( items[ 0 ].renderOrder, 0, 'retains opaque mesh' );

				pipeline.depthPrepass = true;
				draw();

				assert.deepEqual( items.map( ( item ) => item.renderOrder ), [ 0, - 1 ], 'depth prepass skips both dither meshes when lodTransition === 0' );

				pipeline.lodTransition = 0.15;
				draw();

				assert.deepEqual( items.map( ( item ) => item.renderOrder ), [ 0, - 1, 2, 1 ], 'depth prepass orders opaque prepass/shade before dither prepass/shade' );

				pipeline.dispose();
				geometry.dispose();
				material.dispose();

			} );

			QUnit.test( 'only draws the base layer', async ( assert ) => {

				await clusterProcessingReady;

				const pipeline = new MeshletDrawingPipeline( { occlusionCulling: false } );
				await Promise.resolve();
				pipeline.renderer = createRenderer();

				const geometry = new TorusKnotGeometry( 1, 0.3, 128, 32 );
				const near = new Mesh( geometry, new MeshStandardMaterial() );
				const far = new Mesh( geometry, new MeshStandardMaterial( { color: 0xff0000 } ) );

				const camera = new PerspectiveCamera( 50, 800 / 600, 0.1, 100 );
				camera.position.set( 0, 0, 5 );
				camera.updateMatrixWorld();

				const items = [];
				const renderList = { begin: () => {}, push: ( object ) => items.push( object ), finish: () => {} };
				const clippingContext = { unionPlanes: [], intersectionPlanes: [] };

				const draw = ( object ) => {

					items.length = 0;
					pipeline.begin( camera, { frustumArray: null } );
					pipeline.beginRenderList( renderList );
					pipeline.project( object, camera, 0, renderList, clippingContext );
					pipeline.finishRenderList( renderList );

				};

				const group = new Group().add( near );
				group.updateMatrixWorld();
				group.zLayer = 0;

				for ( let i = 0; i < 2; i ++ ) draw( group );

				assert.strictEqual( items.includes( near ), false, 'drawn as meshlets on layer 0' );
				assert.strictEqual( items.length, 1, 'one batch' );

				group.zLayer = 1;
				draw( group );
				assert.deepEqual( items.map( ( item ) => item === near ), [ true ], 'drawn by the regular pipeline on layer 1' );

				group.zLayer = null;
				draw( group );
				assert.deepEqual( items.map( ( item ) => item === near ), [ true ], 'culls nothing on the GPU without a layer' );
				assert.throws( () => pipeline.throwZLayerError(), /1 object has no zLayer/ );

				// two levels with one geometry are only drawn as one object if both are on the base layer

				const lod = new LOD().addLevel( near, 0 ).addLevel( far, 10 );
				lod.updateMatrixWorld();
				lod.zLayer = 0;
				draw( lod );
				assert.strictEqual( items.length, 2, 'one batch with a draw per material' );
				assert.strictEqual( items.includes( near ) || items.includes( far ), false, 'merged levels are drawn as meshlets' );

				near.zLayer = far.zLayer = 1;
				draw( lod );
				assert.deepEqual( items.map( ( item ) => item === near ), [ true ], 'the selected level is drawn by the regular pipeline' );

				pipeline.dispose();
				geometry.dispose();
				near.material.dispose();
				far.material.dispose();

			} );

		} );

	} );

} );
