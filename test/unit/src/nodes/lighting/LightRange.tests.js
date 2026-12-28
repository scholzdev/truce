import {
	DataTexture, LinearSRGBColorSpace, Mesh, OrthographicCamera, PlaneGeometry, PointLight, RenderTarget, RGBAFormat, Scene, SpotLight, Vector3
} from '../../../../../src/Truce.Core.js';
import { MeshLambertNodeMaterial, MeshPhongNodeMaterial, MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, MeshStandardNodeMaterial, MeshToonNodeMaterial } from 'truce/webgpu';
import { getSharedRenderer } from '../tsl/gpu-test-utils.js';

const SIZE = 32;

const materials = {
	Lambert: () => new MeshLambertNodeMaterial( { color: 0xffaa88 } ),
	Phong: () => new MeshPhongNodeMaterial( { color: 0xffaa88, shininess: 20 } ),
	Standard: () => new MeshStandardNodeMaterial( { color: 0xffaa88, roughness: 0.4, metalness: 0.3 } ),
	Physical: () => new MeshPhysicalNodeMaterial( { roughness: 0.5, clearcoat: 0.5, sheen: 1, sheenRoughness: 0.4, iridescence: 1, anisotropy: 0.5 } ),
	SSS: () => {

		const material = new MeshSSSNodeMaterial( { roughness: 0.5 } );
		material.thicknessColorNode = material.thicknessColorNode || null;
		return material;

	},
	Toon: () => {

		const gradientMap = new DataTexture( new Uint8Array( [ 80, 80, 80, 255, 255, 255, 255, 255 ] ), 2, 1, RGBAFormat );
		gradientMap.needsUpdate = true;
		return new MeshToonNodeMaterial( { gradientMap } );

	}
};

// A wall with lamps in front of it. Most of them only reach a part of the wall.
function createScene( material, distance ) {

	const scene = new Scene();
	const camera = new OrthographicCamera( - 2, 2, 2, - 2, 0.1, 10 );
	camera.position.z = 5;

	const wall = new Mesh( new PlaneGeometry( 4, 4 ), material );
	wall.zLayer = 0;
	scene.add( wall );

	for ( const [ x, y, z ] of [[ - 1, - 1, 0.5 ], [ 1.2, 0.4, 0.3 ], [ 0, 0, 0.8 ]] ) {

		const light = new PointLight( 0xffffff, 2, distance );
		light.position.set( x, y, z );
		scene.add( light );

	}

	for ( const penumbra of [ 0, 0.5 ] ) {

		const light = new SpotLight( 0x88aaff, 6, distance * 2, 0.4, penumbra );
		light.position.set( - 1 + penumbra * 3, 1, 1.5 );
		light.target.position.copy( light.position ).add( new Vector3( 0.1, 0, - 1 ) );
		scene.add( light, light.target );

	}

	return { scene, camera, wall };

}

async function getPixels( renderer, { scene, camera } ) {

	const target = new RenderTarget( SIZE, SIZE );
	target.texture.colorSpace = LinearSRGBColorSpace;

	const previousTarget = renderer.getRenderTarget();
	renderer.setRenderTarget( target );
	renderer.render( scene, camera );
	renderer.setRenderTarget( previousTarget );

	const pixels = await renderer.readRenderTargetPixelsAsync( target, 0, 0, SIZE, SIZE );
	target.dispose();
	return Array.from( pixels );

}

// Makes the material compute all lamps for each pixel.
function disableRange( material ) {

	const { setupLightingModel } = material;

	material.setupLightingModel = function ( ...args ) {

		const lightingModel = setupLightingModel.apply( this, args );
		lightingModel.isProportional = false;
		return lightingModel;

	};

	return material;

}

export default QUnit.module( 'Nodes', () => {

	QUnit.module( 'Lighting', () => {

		QUnit.module( 'Range of the lights', () => {

			for ( const backend of [ 'webgpu', 'webgl' ] ) {

				const rangeTest = ( name, run ) => QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					await run( assert, renderer );

				} );

				const count = async ( renderer, setup ) => {

					await getPixels( renderer, setup ); // notices the changes
					const { fragmentShader } = await renderer.debug.getShaderAsync( setup.scene, setup.camera, setup.wall );
					return ( fragmentShader.match( /\bif \(/g ) || [] ).length;

				};


				for ( const [ name, createMaterial ] of Object.entries( materials ) ) {

					rangeTest( `The same picture with a ${ name } material`, async ( assert, renderer ) => {

						for ( const distance of [ 0, 1 ] ) {

							const setup = createScene( createMaterial(), distance );
							const pixels = await getPixels( renderer, setup );
							const reference = await getPixels( renderer, createScene( disableRange( createMaterial() ), distance ) );

							assert.deepEqual( pixels, reference, `distance ${ distance }` );
							assert.ok( pixels.some( ( value, i ) => i % 4 === 0 && value > 20 ), 'some pixels are lit' );
							if ( distance > 0 ) assert.ok( pixels.some( ( value, i ) => i % 4 === 0 && value === 0 ), 'some are not' );

						}

					} );

				}

				rangeTest( 'Only lights with a limit need a condition', async ( assert, renderer ) => {

					const setup = createScene( materials.Standard(), 1 );
					const { scene } = setup;
					const reference = await count( renderer, { ...setup, ...createScene( disableRange( materials.Standard() ), 1 ) } );

					assert.strictEqual( await count( renderer, setup ), reference + 5, 'three lamps and two spot lights' );

					for ( const light of scene.children ) if ( light.isPointLight ) light.distance = 0;
					assert.strictEqual( await count( renderer, setup ), reference + 2, 'the spot lights still have a cone' );

					for ( const light of scene.children ) if ( light.isPointLight ) light.distance = 3;
					assert.strictEqual( await count( renderer, setup ), reference + 5, 'the lamps got a distance again' );

				} );

			}

		} );

	} );

} );
