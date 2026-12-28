import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, Scene } from '../../../../../../src/Three.Core.js';
import NodeMaterialObserver from '../../../../../../src/materials/nodes/manager/NodeMaterialObserver.js';

const output = {};
const renderer = { getRenderTarget: () => output };

function createRenderObject( lights = [] ) {

	const object = new Mesh( new BoxGeometry(), new MeshBasicMaterial() );

	return {
		object, renderer, geometry: object.geometry, material: object.material, scene: new Scene(),
		lightsNode: { getBuiltinLights: () => lights }, context: { width: 1, height: 1 },
		_geometries: { attributes: { disposeVersion: 0 } }, kind: 0, bundle: null, monitorData: null
	};

}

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
			const observer = new NodeMaterialObserver( { object: renderObject.object, material: renderObject.material, context: {} } );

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

	} );

} );
