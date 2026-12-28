import {
	AmbientLight, DataTexture, Decal, DirectionalLight, FrontSide, Group, InstancedMesh, LinearSRGBColorSpace, Matrix4, Mesh,
	MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PlaneGeometry, RenderTarget, Scene,
	getConsoleFunction, setConsoleFunction
} from '../../../../src/Three.Core.js';
import { MeshBasicNodeMaterial } from 'truce/webgpu';
import { vec4 } from 'truce/tsl';
import { getSharedRenderer } from '../nodes/tsl/gpu-test-utils.js';

const RED = [ 255, 0, 0 ];
const GREEN = [ 0, 255, 0 ];
const BLUE = [ 0, 0, 255 ];

function createTexture( color ) {

	const map = new DataTexture( new Uint8Array( [ ...color, 255 ] ), 1, 1 );
	map.needsUpdate = true;
	return map;

}

function createDecal( x, parameters = { color: 0x00ff00 } ) {

	const decal = new Decal( parameters );
	decal.position.x = x;
	decal.scale.set( 0.5, 0.5, 0.2 );
	return decal;

}

// The view is 4 x 2 units, drawn into 64 x 32 pixels, with room for one wall in each half.
function createSetup() {

	const geometry = new PlaneGeometry( 1.8, 1.8 );
	const material = new MeshBasicMaterial( { color: 0xff0000 } );
	const scene = new Scene();
	const camera = new OrthographicCamera( - 2, 2, 1, - 1, 0.1, 10 );
	camera.position.z = 5;
	const target = new RenderTarget( 64, 32 );
	target.texture.colorSpace = LinearSRGBColorSpace;

	function addWall( x, wallMaterial = material ) {

		const wall = new Mesh( geometry, wallMaterial );
		wall.position.x = x;
		wall.zLayer = 0;
		scene.add( wall );
		return wall;

	}

	async function check( renderer, assert, expected ) {

		const previousTarget = renderer.getRenderTarget();
		renderer.setRenderTarget( target );
		renderer.render( scene, camera );
		renderer.setRenderTarget( previousTarget );

		for ( const [ x, color, message ] of expected ) {

			const pixel = await renderer.readRenderTargetPixelsAsync( target, Math.floor( ( x + 2 ) * 16 ), 16, 1, 1 );
			assert.deepEqual( Array.from( pixel.slice( 0, 3 ) ), color, message );

		}

	}

	function dispose() {

		geometry.dispose();
		material.dispose();
		target.dispose();

	}

	return { scene, addWall, check, dispose };

}

export default QUnit.module( 'Objects', () => {

	QUnit.module( 'DecalRendering', () => {

		for ( const backend of [ 'webgpu', 'webgl' ] ) {

			function decalTest( name, run ) {

				QUnit.test( `${ name } (${ backend })`, async ( assert ) => {

					const renderer = await getSharedRenderer( backend );

					if ( renderer === null ) {

						assert.ok( true, `SKIPPED: "${ backend }" backend is not available in this environment.` );
						return;

					}

					const setup = createSetup();

					try {

						await run( assert, renderer, setup );

					} finally {

						setup.dispose();

					}

				} );

			}

			decalTest( 'Is lit like the wall', async ( assert, renderer, { scene, addWall, check } ) => {

				addWall( - 1, new MeshLambertMaterial( { color: 0xff0000 } ) ).add( createDecal( 0 ) );
				await check( renderer, assert, [[ - 1, [ 0, 0, 0 ], 'Black without a light' ]] );

				scene.add( new AmbientLight( 0xffffff, Math.PI ) );
				await check( renderer, assert, [[ - 1, GREEN, 'Visible with a light' ], [ - 1.6, RED, 'So is the wall' ]] );

			} );

			decalTest( 'Shows the wall through transparent texels', async ( assert, renderer, { addWall, check } ) => {

				const map = new DataTexture( new Uint8Array( [ 0, 255, 0, 0 ] ), 1, 1 );
				map.needsUpdate = true;
				addWall( - 1 ).add( createDecal( 0, { map } ) );
				await check( renderer, assert, [[ - 1, RED, 'The wall is visible' ]] );

			} );

			decalTest( 'Paints nothing when its box has no volume', async ( assert, renderer, { addWall, check } ) => {

				const decal = createDecal( 0 );
				decal.scale.x = 0;
				addWall( - 1 ).add( decal );
				await check( renderer, assert, [[ - 1, RED, 'Nothing in the middle' ], [ - 1.6, RED, 'Nothing outside' ]] );

			} );

			decalTest( 'Paints every instance', async ( assert, renderer, { scene, check } ) => {

				const walls = new InstancedMesh( new PlaneGeometry( 1.8, 1.8 ), new MeshBasicMaterial( { color: 0xff0000 } ), 2 );
				walls.setMatrixAt( 0, new Matrix4().makeTranslation( - 1, 0, 0 ) );
				walls.setMatrixAt( 1, new Matrix4().makeTranslation( 1, 0, 0 ) );
				walls.zLayer = 0;
				walls.add( createDecal( 0 ) );
				scene.add( walls );
				await check( renderer, assert, [[ - 1, GREEN, 'First' ], [ - 1.6, RED, 'Wall' ], [ 1, GREEN, 'Second' ], [ 0.4, RED, 'Wall' ]] );

			} );

			decalTest( 'Paints its map onto the wall', async ( assert, renderer, { addWall, check } ) => {

				const green = createTexture( GREEN );
				const blue = createTexture( BLUE );
				const decal = createDecal( 0, { map: green } );
				addWall( - 1 ).add( decal );

				await check( renderer, assert, [
					[ - 1, GREEN, 'The decal is visible' ],
					[ - 1.6, RED, 'The wall around it keeps its color' ]
				] );

				decal.map = blue;
				await check( renderer, assert, [[ - 1, BLUE, 'The new map is shown' ]] );

				decal.map = null;
				await check( renderer, assert, [[ - 1, [ 255, 255, 255 ], 'Without a map the color is shown' ]] );

				green.dispose();
				blue.dispose();

			} );

			decalTest( 'Each wall sharing a material shows its own decals', async ( assert, renderer, { addWall, check } ) => {

				const left = addWall( - 1 );
				const right = addWall( 1 );
				left.add( createDecal( 0 ) );

				await check( renderer, assert, [
					[ - 1, GREEN, 'The left wall has a decal' ],
					[ 1, RED, 'The right wall has none' ]
				] );

				right.add( createDecal( 0.5 ) );

				await check( renderer, assert, [
					[ - 1, GREEN, 'Left decal in the center' ],
					[ - 0.5, RED, 'Nothing right of the left center' ],
					[ 1, RED, 'Nothing in the right center' ],
					[ 1.5, GREEN, 'Right decal off center' ]
				] );

			} );

			decalTest( 'Later decals paint over earlier ones', async ( assert, renderer, { addWall, check } ) => {

				const wall = addWall( - 1 );
				wall.add( createDecal( 0 ), createDecal( 0.25, { color: 0x0000ff } ) );

				await check( renderer, assert, [
					[ - 1.15, GREEN, 'Only the first' ],
					[ - 0.9, BLUE, 'Overlap' ],
					[ - 0.6, BLUE, 'Only the second' ]
				] );

			} );

			decalTest( 'Does not tint transmitted shadows', async ( assert, renderer, { scene, addWall, check } ) => {

				const casterMaterial = new MeshBasicMaterial( { color: 0xff0000, shadowSide: FrontSide } );
				const receiverMaterial = new MeshLambertMaterial();

				const caster = addWall( 0.5, casterMaterial );
				caster.position.z = 1;
				caster.scale.set( 0.35, 0.35, 1 );
				caster.castShadow = true;
				caster.add( createDecal( 0 ) );

				const receiver = addWall( 0, receiverMaterial );
				receiver.scale.set( 3, 3, 1 );
				receiver.receiveShadow = true;

				const light = new DirectionalLight( 0xffffff, 3 );
				light.position.set( 5, 0, 5 );
				light.castShadow = true;
				scene.add( light );

				const { enabled, transmitted } = renderer.shadowMap;
				renderer.shadowMap.enabled = true;
				renderer.shadowMap.transmitted = true;

				try {

					await check( renderer, assert, [[ - 0.5, [ 0, 0, 0 ], 'The shadow stays black' ]] );

				} finally {

					renderer.shadowMap.enabled = enabled;
					renderer.shadowMap.transmitted = transmitted;
					light.dispose();
					casterMaterial.dispose();
					receiverMaterial.dispose();

				}

			} );

			decalTest( 'Follows moving, hiding and removing after the first render', async ( assert, renderer, { addWall, check } ) => {

				const wall = addWall( - 1 );
				const decal = createDecal( 0 );
				wall.add( decal );

				await check( renderer, assert, [[ - 1, GREEN, 'Before moving' ]] );

				decal.position.x = 0.5;
				await check( renderer, assert, [[ - 1, RED, 'Old place' ], [ - 0.5, GREEN, 'New place' ]] );

				decal.visible = false;
				await check( renderer, assert, [[ - 0.5, RED, 'Hidden' ]] );

				decal.visible = true;
				await check( renderer, assert, [[ - 0.5, GREEN, 'Visible again' ]] );

				wall.remove( decal );
				await check( renderer, assert, [[ - 0.5, RED, 'Removed' ]] );

			} );

			decalTest( 'Does not paint faces it looks away from', async ( assert, renderer, { addWall, check } ) => {

				const decal = createDecal( 0 );
				decal.rotation.y = Math.PI;
				addWall( - 1 ).add( decal );

				await check( renderer, assert, [[ - 1, RED, 'The wall is unpainted' ]] );

			} );

			decalTest( 'Refuses hosts that could not draw it', async ( assert, renderer, { addWall, check } ) => {

				assert.throws( () => new Group().add( new Decal() ), /Add the Decal to the mesh/ );

				const material = new MeshBasicNodeMaterial();
				material.fragmentNode = vec4( 1, 0, 0, 1 );
				addWall( - 1, material ).add( createDecal( 0 ) );

				// the renderer reports build errors instead of throwing them
				const previousConsole = getConsoleFunction();
				const errors = [];
				setConsoleFunction( ( type, message ) => errors.push( message ) );

				try {

					await check( renderer, assert, [] );

				} finally {

					setConsoleFunction( previousConsole );
					material.dispose();

				}

				assert.true( errors.some( ( message ) => /fragmentNode.*Use "colorNode" instead/.test( message ) ), errors.join() );

			} );

		}

	} );

} );
