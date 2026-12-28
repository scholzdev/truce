import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, Scene, Texture } from '../../../../../../src/Three.Core.js';
import { RenderObjectRefreshType } from '../../../../../../src/constants.js';
import NodeMaterialObserver from '../../../../../../src/materials/nodes/manager/NodeMaterialObserver.js';

const output = {};
const renderer = { getRenderTarget: () => output, getMRT: () => null };

function createRenderObject( lights = [] ) {

	const object = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );

	return {
		object, renderer, geometry: object.geometry, material: object.material, scene: new Scene(),
		lightsNode: { getBuiltinLights: () => lights }, context: { width: 1, height: 1 },
		_geometries: { attributes: { disposeVersion: 0 } }, _sourceMaterial: null, version: 0, getDynamicCacheKey: () => 0,
		getNodeBuilderState: () => ( { isObserved: true } ), kind: 0, bundle: null, monitorData: null
	};

}

const createObserver = ( { object, material } ) => new NodeMaterialObserver( { object, material, context: {} } );

function createLight() {

	const light = new DirectionalLight();
	light.castShadow = true;

	return light;

}

export default QUnit.module( 'Materials', () => {

	QUnit.module( 'NodeMaterialObserver', () => {

		QUnit.test( 'lights are added and removed', ( assert ) => {

			const lights = [ createLight() ];
			const renderObject = createRenderObject( lights );
			const observer = createObserver( renderObject );

			let renderId = 0;
			const isEqual = () => observer.equals( renderObject, observer.getLights( renderObject.lightsNode, ++ renderId ), renderId );

			observer.firstInitialization( renderObject );
			assert.true( isEqual(), 'unchanged' );

			lights.push( createLight() );
			assert.false( isEqual(), 'added' );
			assert.true( isEqual(), 'unchanged after it was added' );

			lights.pop();
			assert.false( isEqual(), 'removed' );
			assert.true( isEqual(), 'unchanged after it was removed' );

		} );

		QUnit.test( 'custom code changes a material during a render call', ( assert ) => {

			const renderObject = createRenderObject();
			const observer = createObserver( renderObject );
			const renderId = 1;

			observer.needsRefresh( renderObject, { renderer, renderId } );
			observer.needsRefresh( renderObject, { renderer, renderId } );
			assert.true( observer.isUnchanged( renderObject, renderId, renderId ), 'first epoch' );
			assert.true( observer.isUnchanged( renderObject, renderId, 2 ), 'callback without a change' );

			renderObject.material.color.set( 0xff0000 );
			assert.true( observer.isUnchanged( renderObject, renderId, 2 ), 'checked once per epoch' );
			assert.false( observer.isUnchanged( renderObject, renderId, 3 ), 'callback with a change' );

			observer.needsRefresh( renderObject, { renderer, renderId }, 3 );
			assert.true( observer.isUnchanged( renderObject, renderId, 3 ), 'refreshed' );

		} );

		QUnit.test( 'a texture that a compute shader writes', ( assert ) => {

			const isRefreshed = ( properties ) => {

				const renderObject = createRenderObject();
				renderObject.material.map = Object.assign( new Texture(), { isStorageTexture: true, mipmapsAutoUpdate: true, generateMipmaps: true }, properties );

				const observer = createObserver( renderObject );
				observer.firstInitialization( renderObject );
				observer.needsRefresh( renderObject, { renderer, renderId: 1 } );

				return observer.needsRefresh( renderObject, { renderer, renderId: 2 } ) === RenderObjectRefreshType.FULL;

			};

			assert.true( isRefreshed( {} ), 'its mipmaps are updated in each render call' );
			assert.false( isRefreshed( { generateMipmaps: false } ), 'no mipmaps' );
			assert.false( isRefreshed( { mipmapsAutoUpdate: false } ), 'the app updates the mipmaps' );

		} );

	} );

} );
