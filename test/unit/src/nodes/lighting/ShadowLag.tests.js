import {
	BatchedMesh, BoxGeometry, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SpotLight, Vector3
} from '../../../../../src/Truce.Core.js';
import ShadowMotion from '../../../../../src/nodes/lighting/ShadowMotion.js';
import { isShadowLate } from '../../../../../src/nodes/lighting/ShadowLag.js';

// A box above the ground, seen from above: 100 pixels high for a height of 10 m, so 1 m is 10 pixels.
function createScene( object = new Mesh( new BoxGeometry() ), light = new DirectionalLight() ) {

	const scene = new Scene();
	const camera = new PerspectiveCamera( 2 * Math.atan( 5 / 20 ) * 180 / Math.PI, 1, 0.1, 100 );
	camera.position.set( 0, 20, 0 );
	camera.lookAt( 0, 0, 0 );

	light.position.set( 30, 30, 0 );
	if ( light.isDirectionalLight ) Object.assign( light.shadow.camera, { left: - 50, right: 50, top: 50, bottom: - 50, far: 100 } );
	light.shadow.camera.updateProjectionMatrix();

	const ground = new Mesh( new PlaneGeometry( 100, 100 ) );
	ground.rotation.x = - Math.PI / 2;
	ground.receiveShadow = true;

	object.position.y = 2;
	object.castShadow = object.receiveShadow = true;
	scene.add( camera, light, light.target, ground, object );

	const renderer = { shadowMap: { type: PCFShadowMap }, getRenderTarget: () => null, getDrawingBufferSize: ( target ) => target.set( 100, 100 ) };
	const frame = { frameId: 0, scene, camera, renderer };
	const motion = new ShadowMotion();

	const capture = () => {

		scene.updateMatrixWorld();
		light.shadow.updateMatrices( light );
		frame.frameId ++;
		motion.capture( frame, light.shadow, light );

	};

	const isLate = () => {

		scene.updateMatrixWorld();
		frame.frameId ++;
		return isShadowLate( motion, light.shadow, light, frame );

	};

	capture();

	return { scene, camera, light, ground, object, capture, isLate };

}

export default QUnit.module( 'Nodes', () => {

	QUnit.module( 'Lighting', () => {

		QUnit.module( 'ShadowLag', () => {

			QUnit.test( 'nothing is late if nothing that casts a shadow moves', ( assert ) => {

				const { scene, camera, light, isLate } = createScene();

				assert.notOk( isLate(), 'Everything stands' );

				camera.rotation.z = 1;
				camera.position.x = 1;
				assert.notOk( isLate(), 'The camera moves' );

				const mesh = new Mesh( new BoxGeometry() );
				mesh.receiveShadow = true;
				scene.add( mesh );
				assert.notOk( isLate(), 'Something without a shadow appears' );

				light.position.x += 1;
				light.target.position.x += 1;
				assert.notOk( isLate(), 'A directional light moves together with its target' );

			} );

			QUnit.test( 'the lag is measured in pixels', ( assert ) => {

				const { light, object, isLate, capture } = createScene();

				object.position.x = 0.09;
				assert.notOk( isLate(), '0.9 pixels' );

				object.position.x = 0.12;
				assert.ok( isLate(), '1.2 pixels' );

				light.shadow.maxLag = 2;
				assert.notOk( isLate(), '1.2 of 2 pixels' );

				light.shadow.maxLag = Infinity;
				object.position.x = 1;
				assert.notOk( isLate(), 'No limit' );

				light.shadow.maxLag = 1;
				capture();
				assert.notOk( isLate(), 'The shadow map was drawn again' );

				object.position.x -= 1;
				object.position.y -= 1;
				assert.notOk( isLate(), 'The shadow stays in its place if something moves along the light' );

			} );

			QUnit.test( 'only what one can see is late', ( assert ) => {

				const { object, ground, isLate, camera, capture } = createScene();

				object.position.x = 30;
				capture();
				object.position.x = 32;
				assert.notOk( isLate(), 'The shadow is out of view' );

				camera.position.x = 28;
				assert.ok( isLate(), 'The camera looks there' );

				ground.receiveShadow = false;
				assert.notOk( isLate(), 'Nothing receives the shadow' );

			} );

			QUnit.test( 'parts that move together', ( assert ) => {

				const group = new Group();
				const { ground, object, isLate, capture } = createScene( group );
				const deck = new Mesh( new BoxGeometry( 3, 0.2, 3 ) );
				const cabin = new Mesh( new BoxGeometry() );
				cabin.position.y = 0.6;
				deck.castShadow = deck.receiveShadow = cabin.castShadow = cabin.receiveShadow = true;
				group.add( deck, cabin );
				ground.receiveShadow = false;
				capture();

				object.position.x = 1;
				assert.notOk( isLate(), 'The deck takes the shadow of the cabin along' );

				cabin.position.x = 0.5;
				assert.ok( isLate(), 'The cabin moves on the deck' );

				cabin.position.x = 0;
				object.rotation.z = 0.3;
				assert.ok( isLate(), 'The boat rolls, so the light comes from another side' );

			} );

			QUnit.test( 'casters appear and vanish, the light moves', ( assert ) => {

				const { scene, light, object, isLate, capture } = createScene();

				object.visible = false;
				assert.ok( isLate(), 'Hidden' );
				capture();
				assert.notOk( isLate(), 'Hidden when the shadow map was drawn' );
				object.visible = true;
				assert.ok( isLate(), 'Shown' );
				capture();
				scene.remove( object );
				assert.ok( isLate(), 'Removed' );
				capture();
				scene.add( object );
				assert.ok( isLate(), 'Added' );
				capture();
				light.position.x += 10;
				assert.ok( isLate(), 'The light has moved' );

			} );

			QUnit.test( 'something moves under a thing that stands still', ( assert ) => {

				const { scene, ground, object, isLate, capture } = createScene();
				ground.receiveShadow = false;
				const roof = new Mesh( new BoxGeometry( 1, 0.1, 1 ) );
				roof.position.set( 2, 4, 0 );
				roof.castShadow = true;
				scene.add( roof );
				object.position.x = - 4;
				capture();

				object.position.x = - 5;
				assert.notOk( isLate(), 'Not between the light and the object' );
				object.position.x = 0;
				assert.ok( isLate(), 'The roof shades the object now' );
				object.castShadow = false;
				capture();
				object.position.x = - 4;
				assert.notOk( isLate(), 'Something that casts no shadow looks the shadow map up where it is' );

			} );

			QUnit.test( 'a spot light turns', ( assert ) => {

				const { light, object, isLate, capture } = createScene( undefined, new SpotLight( 0xffffff, 1, 0, 0.2 ) );

				light.target.position.x = 0.1;
				assert.notOk( isLate(), 'The object stays inside the shadow map' );
				light.target.position.set( 0, 0, 30 );
				capture();
				light.target.position.z = 0;
				assert.ok( isLate(), 'The light finds something that is not in the shadow map' );
				object.castShadow = false;
				capture();
				light.target.position.z = 30;
				assert.notOk( isLate(), 'Nothing casts a shadow' );

			} );

			QUnit.test( 'instances of a batch appear and vanish', ( assert ) => {

				const batch = new BatchedMesh( 2, 24, 36 );
				const id = batch.addInstance( batch.addGeometry( new BoxGeometry() ) );
				const { isLate, capture } = createScene( batch );

				assert.notOk( isLate(), 'Nothing has changed' );
				batch.setVisibleAt( id, false );
				assert.ok( isLate(), 'Hidden' );
				capture();
				assert.notOk( isLate(), 'Hidden when the shadow map was drawn' );
				batch.setVisibleAt( id, true );
				assert.ok( isLate(), 'Shown' );
				capture();
				batch.deleteInstance( id );
				assert.ok( isLate(), 'Deleted' );

			} );

			QUnit.test( 'instances', ( assert ) => {

				const mesh = new InstancedMesh( new BoxGeometry(), undefined, 2 );
				const position = new Vector3();
				const { isLate, capture } = createScene( mesh );

				mesh.setMatrixAt( 1, new Matrix4().setPosition( position.setX( 0.05 ) ) );
				mesh.instanceMatrix.needsUpdate = true;
				assert.notOk( isLate(), '0.5 pixels' );

				mesh.setMatrixAt( 1, new Matrix4().setPosition( position.setX( 0.2 ) ) );
				mesh.instanceMatrix.needsUpdate = true;
				assert.ok( isLate(), '2 pixels' );

				capture();
				mesh.count = 1;
				assert.ok( isLate(), 'One instance less' );

			} );

		} );

	} );

} );
