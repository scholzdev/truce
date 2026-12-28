import RenderObjects from '../../../../../src/renderers/common/RenderObjects.js';

import { BoxGeometry } from '../../../../../src/geometries/BoxGeometry.js';
import { EventDispatcher } from '../../../../../src/core/EventDispatcher.js';
import { MeshBasicMaterial } from '../../../../../src/materials/MeshBasicMaterial.js';
import { Mesh } from '../../../../../src/objects/Mesh.js';
import { PerspectiveCamera } from '../../../../../src/cameras/PerspectiveCamera.js';
import { Scene } from '../../../../../src/scenes/Scene.js';

const scene = new Scene();
const camera = new PerspectiveCamera();
const lightsNode = new EventDispatcher();
const context = {};

const createRenderObjects = ( freed ) => new RenderObjects(
	{ _currentSourceMaterial: null, contextNode: { id: 0, version: 0 } },
	{ getCacheKey: () => 0, getCustomProgramCacheKey: () => 0, delete: ( renderObject ) => freed.push( renderObject ) },
	{ deleteVertexState: () => {}, deleteNodeAttributes: () => {} },
	{ delete: () => {} }, { deleteForRender: () => {} }, {}
);

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'RenderObjects', () => {

		const get = ( renderObjects, mesh, kind ) => renderObjects.get( mesh, mesh.material, scene, camera, lightsNode, context, null, 'default', kind );

		QUnit.test( 'dispose of a shared render object', ( assert ) => {

			const freed = [];
			const renderObjects = createRenderObjects( freed );
			const mesh = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );

			renderObjects.update( 1 );
			const first = get( renderObjects, mesh, 0 );
			assert.strictEqual( get( renderObjects, mesh, 0 ), first, 'reused' );

			// replace the geometry between two frames

			mesh.geometry.dispose();
			mesh.geometry = new BoxGeometry();

			renderObjects.update( 2 );
			const second = get( renderObjects, mesh, 0 );
			assert.notStrictEqual( second, first, 'replaced' );
			assert.deepEqual( freed, [], 'the shader and the pipeline can be reused' );

			// the material changes while a pass is recorded

			mesh.material.dispose();
			const third = get( renderObjects, mesh, 0 );
			assert.notStrictEqual( third, second, 'replaced again' );
			assert.deepEqual( freed, [], 'the bindings can still be in use' );

			renderObjects.update( 3 );
			renderObjects.update( 4 );
			assert.strictEqual( freed.length, 2, 'both are freed' );
			assert.strictEqual( get( renderObjects, mesh, 0 ), third, 'the last one stays' );

			mesh.material.dispose();
			renderObjects.dispose();
			assert.strictEqual( freed.length, 3, 'freed with the renderer' );

			renderObjects.update( 5 );
			renderObjects.update( 6 );
			assert.strictEqual( new Set( freed ).size, freed.length, 'freed once' );

		} );

		QUnit.test( 'dispose of the render object of a single object', ( assert ) => {

			const freed = [];
			const renderObjects = createRenderObjects( freed );
			const mesh = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );
			const renderObject = get( renderObjects, mesh, null );

			mesh.material.dispose();
			assert.deepEqual( freed, [ renderObject ], 'freed at once' );

		} );

	} );

} );
