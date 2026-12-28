import {
	AmbientLight,
	Mesh,
	PerspectiveCamera,
	PlaneGeometry,
	PointLight,
	Scene,
	WebGLRenderer,
} from 'truce';
import { MeshBasicNodeMaterial } from 'truce/webgpu';
import { WebGLNodesHandler } from '../../../../examples/jsm/tsl/WebGLNodesHandler.js';

export default QUnit.module( 'Addons', () => {

	QUnit.module( 'TSL', () => {

		QUnit.module( 'WebGLNodesHandler', () => {

			QUnit.test( 'nested render lifecycle', ( assert ) => {

				const handler = new WebGLNodesHandler();
				handler.setRenderer( {
					extensions: {},
					getContext: () => ( {} ),
				} );
				assert.strictEqual( handler.nodeFrame.renderer, handler.renderer, 'initializes the renderer proxy' );

				const scene = new Scene();
				const outerCamera = new PerspectiveCamera();
				const nestedCamera = new PerspectiveCamera();
				const outerLight = new AmbientLight();
				const nestedLight = new PointLight();

				handler.renderStart( scene, outerCamera );
				handler.updateLights( [ outerLight ] );
				handler.renderStart( scene, nestedCamera );
				handler.updateLights( [ nestedLight ] );
				handler.renderEnd();

				const sceneContext = handler.renderStack[ 0 ].sceneContext;
				assert.deepEqual( sceneContext.lightsNode.getLights(), [ outerLight ], 'restores lights for the outer render' );
				assert.strictEqual( handler.nodeFrame.camera, outerCamera, 'restores the outer camera' );

				handler.renderEnd();
				assert.strictEqual( handler.renderStack.length, 0, 'balances the render stack' );

			} );

			QUnit.test( 'ignores zLayer', ( assert ) => {

				const renderer = new WebGLRenderer();
				renderer.setNodesHandler( new WebGLNodesHandler() );
				renderer.setSize( 1, 1 );

				const geometry = new PlaneGeometry( 10, 10 );
				const poster = new Mesh( geometry, new MeshBasicNodeMaterial( { color: 0x00ff00 } ) );
				const wall = new Mesh( geometry, new MeshBasicNodeMaterial( { color: 0xff0000 } ) );
				poster.zLayer = 1;
				wall.renderOrder = 1;

				const camera = new PerspectiveCamera();
				camera.position.z = 3;
				renderer.render( new Scene().add( poster, wall ), camera );

				const pixel = new Uint8Array( 4 );
				const gl = renderer.getContext();
				gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel );
				assert.deepEqual( Array.from( pixel ), [ 255, 0, 0, 255 ], 'The mesh drawn last wins' );

				renderer.dispose();

			} );

		} );

	} );

} );
