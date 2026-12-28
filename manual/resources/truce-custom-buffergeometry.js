import * as TRUCE from 'truce';
import { truceLessonUtils } from './truce-lesson-utils.js';

{

	const loader = new TRUCE.TextureLoader();
	const texture = loader.load( '/manual/examples/resources/images/star-light.png' );
	texture.wrapS = TRUCE.RepeatWrapping;
	texture.wrapT = TRUCE.RepeatWrapping;
	texture.repeat.set( 3, 1 );

	function makeMesh( geometry ) {

		const material = new TRUCE.MeshPhongMaterial( {
			color: 'hsl(300,50%,50%)',
			side: TRUCE.DoubleSide,
			map: texture,
		} );
		return new TRUCE.Mesh( geometry, material );

	}

	truceLessonUtils.addDiagrams( {
		geometryCylinder: {
			create() {

				return new TRUCE.Object3D();

			},
		},
		bufferGeometryCylinder: {
			create() {

				const numSegments = 24;
				const positions = [];
				const uvs = [];
				for ( let s = 0; s <= numSegments; ++ s ) {

					const u = s / numSegments;
					const a = u * Math.PI * 2;
					const x = Math.sin( a );
					const z = Math.cos( a );
					positions.push( x, - 1, z );
					positions.push( x, 1, z );
					uvs.push( u, 0 );
					uvs.push( u, 1 );

				}

				const indices = [];
				for ( let s = 0; s < numSegments; ++ s ) {

					const ndx = s * 2;
					indices.push(
						ndx, ndx + 2, ndx + 1,
						ndx + 1, ndx + 2, ndx + 3,
					);

				}

				const positionNumComponents = 3;
				const uvNumComponents = 2;
				const geometry = new TRUCE.BufferGeometry();
				geometry.setAttribute(
					'position',
					new TRUCE.BufferAttribute( new Float32Array( positions ), positionNumComponents ) );
				geometry.setAttribute(
					'uv',
					new TRUCE.BufferAttribute( new Float32Array( uvs ), uvNumComponents ) );

				geometry.setIndex( indices );
				geometry.computeVertexNormals();
				geometry.scale( 5, 5, 5 );
				return makeMesh( geometry );

			},
		},
	} );

}
