import * as TRUCE from 'truce';
import { truceLessonUtils } from './truce-lesson-utils.js';
import { GUI } from '../../examples/jsm/libs/lil-gui.module.min.js';

{

	class DegRadHelper {

		constructor( obj, prop ) {

			this.obj = obj;
			this.prop = prop;

		}
		get value() {

			return TRUCE.MathUtils.radToDeg( this.obj[ this.prop ] );

		}
		set value( v ) {

			this.obj[ this.prop ] = TRUCE.MathUtils.degToRad( v );

		}

	}

	function scaleCube( zOffset ) {

		const root = new TRUCE.Object3D();

		const size = 3;
		const geometry = new TRUCE.BoxGeometry( size, size, size );
		geometry.applyMatrix4( new TRUCE.Matrix4().makeTranslation( 0, 0, zOffset * size ) );
		const material = new TRUCE.MeshBasicMaterial( {
			color: 'red',
		} );
		const cube = new TRUCE.Mesh( geometry, material );
		root.add( cube );
		cube.add( new TRUCE.LineSegments(
			new TRUCE.EdgesGeometry( geometry ),
			new TRUCE.LineBasicMaterial( { color: 'white' } ) ) );

		[[ 0, 0 ], [ 1, 0 ], [ 0, 1 ]].forEach( ( rot ) => {

			const size = 10;
			const divisions = 10;
			const gridHelper = new TRUCE.GridHelper( size, divisions );
			root.add( gridHelper );
			gridHelper.rotation.x = rot[ 0 ] * Math.PI * .5;
			gridHelper.rotation.z = rot[ 1 ] * Math.PI * .5;

		} );

		return {
			obj3D: root,
			update: ( time ) => {

				const s = TRUCE.MathUtils.lerp( 0.5, 2, Math.sin( time ) * .5 + .5 );
				cube.scale.set( s, s, s );

			},
		};

	}

	truceLessonUtils.addDiagrams( {
		scaleCenter: {
			create() {

				return scaleCube( 0 );

			},
		},
		scalePositiveZ: {
			create() {

				return scaleCube( .5 );

			},
		},
		lonLatPos: {
			create( info ) {

				const { scene, camera, renderInfo } = info;
				const size = 10;
				const divisions = 10;
				const gridHelper = new TRUCE.GridHelper( size, divisions );
				scene.add( gridHelper );

				const geometry = new TRUCE.BoxGeometry( 1, 1, 1 );

				const lonHelper = new TRUCE.Object3D();
				scene.add( lonHelper );
				const latHelper = new TRUCE.Object3D();
				lonHelper.add( latHelper );
				const positionHelper = new TRUCE.Object3D();
				latHelper.add( positionHelper );

				{

					const lonMesh = new TRUCE.Mesh( geometry, new TRUCE.MeshBasicMaterial( { color: 'green' } ) );
					lonMesh.scale.set( 0.2, 1, 0.2 );
					lonHelper.add( lonMesh );

				}

				{

					const latMesh = new TRUCE.Mesh( geometry, new TRUCE.MeshBasicMaterial( { color: 'blue' } ) );
					latMesh.scale.set( 1, 0.25, 0.25 );
					latHelper.add( latMesh );

				}

				{

					const geometry = new TRUCE.SphereGeometry( 0.1, 24, 12 );
					const posMesh = new TRUCE.Mesh( geometry, new TRUCE.MeshBasicMaterial( { color: 'red' } ) );
					posMesh.position.z = 1;
					positionHelper.add( posMesh );

				}

				camera.position.set( 1, 1.5, 1.5 );
				camera.lookAt( 0, 0, 0 );

				const gui = new GUI( { autoPlace: false } );
				renderInfo.elem.appendChild( gui.domElement );
				gui.add( new DegRadHelper( lonHelper.rotation, 'y' ), 'value', - 180, 180 ).name( 'lonHelper x rotation' );
				gui.add( new DegRadHelper( latHelper.rotation, 'x' ), 'value', - 90, 90 ).name( 'latHelper y rotation' );

				return {
					trackball: false,
				};

			},
		},
	} );

}

