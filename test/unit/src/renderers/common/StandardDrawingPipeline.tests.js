import { BoxGeometry, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Scene, Sprite, VSMShadowMap } from '../../../../../src/Truce.Core.js';
import StandardDrawingPipeline from '../../../../../src/renderers/common/StandardDrawingPipeline.js';

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'StandardDrawingPipeline', () => {

		QUnit.test( 'a shadow map holds only the objects that cast a shadow', ( assert ) => {

			const pipeline = new StandardDrawingPipeline();
			const camera = new PerspectiveCamera();
			const scene = new Scene();
			let culled = 0;

			const add = ( object, name, castShadow, receiveShadow ) => {

				const { intersectsFrustum } = object;
				object.intersectsFrustum = function ( ...args ) {

					culled ++;
					return intersectsFrustum.apply( this, args );

				};

				scene.add( Object.assign( object, { name, castShadow, receiveShadow, zLayer: 0 } ) );
				object.position.z = - 5;

			};

			add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ), 'caster', true, false );
			add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ), 'receiver', false, true );
			add( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ), 'none', false, false );
			add( new Sprite(), 'sprite', false, false );
			scene.updateMatrixWorld();

			// returns the names of the objects in the render list

			const project = ( renderObjectFunction ) => {

				const names = [];

				culled = 0;
				pipeline.renderer = { sortObjects: false, getRenderObjectFunction: () => renderObjectFunction };
				pipeline.begin( camera, {} );
				pipeline.project( scene, camera, 0, { push: ( { name } ) => names.push( name ) }, { shadowPass: false } );

				return names.join( ' ' );

			};

			const createFunction = ( properties ) => Object.assign( () => {}, properties );

			assert.strictEqual( project( null ), 'caster receiver none sprite', 'the picture' );
			assert.strictEqual( project( createFunction() ), 'caster receiver none sprite', 'a pass with a function of its own' );
			assert.strictEqual( project( createFunction( { shadowType: PCFShadowMap } ) ), 'caster', 'a shadow map' );
			assert.strictEqual( culled, 1, 'the others are not compared with its frustum' );
			assert.strictEqual( project( createFunction( { shadowType: VSMShadowMap } ) ), 'caster receiver', 'VSM also needs the receivers' );
			assert.strictEqual( project( null ), 'caster receiver none sprite', 'the picture after a shadow map' );

			// the error does not depend on what an object casts

			scene.children[ 2 ].zLayer = null;
			project( createFunction( { shadowType: PCFShadowMap } ) );
			assert.true( pipeline.missesZLayer, 'an object without a layer' );

		} );

	} );

} );
