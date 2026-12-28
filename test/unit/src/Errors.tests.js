import {
	AnimationClip, AnimationLoader, AnimationMixer, AnimationObjectGroup, Audio, BoxGeometry, BufferAttribute, BufferGeometry, BufferGeometryLoader, Camera, Color, CompressedTextureLoader, Curve, DataTexture, DataTextureLoader, Euler, FileLoader, Fog,
	GLBufferAttribute, Group, ImageBitmapLoader, ImageLoader, ImageUtils, InterpolateSmooth, LOD, Line, LineSegments, Material, MaterialLoader, Mesh, MeshBasicMaterial, MeshStandardMaterial, NumberKeyframeTrack, Object3D, ObjectLoader,
	OrthographicCamera, Quaternion, QuaternionKeyframeTrack, Raycaster, Scene, ShaderMaterial, ShapePath, Skeleton, SkinnedMesh, Sphere, Sprite, Texture, TextureLoader, Vector2, Vector3, VectorKeyframeTrack
} from '../../../src/Truce.Core.js';
import { NodeLoader, NodeMaterialLoader, NodeObjectLoader } from 'truce/webgpu';

// Everything that is wrong has to throw an error that says what it is, see "Mistakes throw" in the README.
// The mistakes in TSL, materials and scenes are in renderers/common/Errors.tests.js.

function testMistakes( assert, mistakes ) {

	for ( const [ name, [ run, message ]] of Object.entries( mistakes ) ) assert.throws( run, message, name );

}

const named = ( object, name ) => Object.assign( object, { name } );
const setPositions = ( geometry, ...values ) => geometry.setAttribute( 'position', new BufferAttribute( new Float32Array( values ), 3 ) );

export default QUnit.module( 'Mistakes throw', () => {

	QUnit.test( 'Objects', ( assert ) => {

		const parent = named( new Group(), 'room' );

		testMistakes( assert, {
			'add( undefined )': [ () => parent.add( undefined ), /Only an Object3D can be added to Group "room", but this is undefined/ ],
			'add( material )': [ () => parent.add( new MeshBasicMaterial() ), /but this is a MeshBasicMaterial/ ],
			'add( object, null )': [ () => parent.add( new Mesh(), null ), /but this is null/ ],
			'add( itself )': [ () => parent.add( parent ), /can't be its own child/ ],
			'setFromCamera()': [ () => new Raycaster().setFromCamera( new Vector2(), new Camera() ), /but this is a Camera/ ],
			'sprite without a camera': [ () => new Raycaster().intersectObject( new Sprite() ), /raycaster\.camera is needed/ ],
			'skeleton': [ () => new Skeleton( [ new Object3D() ], [ null, null ] ), /1 bones, but 2 inverse matrices/ ],
			'bindMode': [ () => Object.assign( named( new SkinnedMesh(), 'body' ), { bindMode: 'loose' } ).updateMatrixWorld(), /bindMode of "body": loose/ ],
			'line with an index': [ () => new Line( new BoxGeometry() ).computeLineDistances(), /without an index/ ],
			'line segments with an index': [ () => new LineSegments( new BoxGeometry() ).computeLineDistances(), /without an index/ ]
		} );

		assert.strictEqual( parent.children.length, 1, 'Only the mesh was added' );
		assert.strictEqual( parent.add( ...[] ), parent, 'An empty list is no mistake' );

	} );

	QUnit.test( 'Geometries', ( assert ) => {

		const broken = named( setPositions( new BufferGeometry(), 0, 0, 0, 1, NaN, 0 ), 'terrain' );
		const native = new BufferGeometry().setAttribute( 'position', new GLBufferAttribute( null, 0, 3, 4, 1 ) );

		testMistakes( assert, {
			'NaN, box': [ () => broken.computeBoundingBox(), /The vertex 1 of the BufferGeometry "terrain" has a position with NaN/ ],
			'NaN, sphere': [ () => broken.computeBoundingSphere(), /The vertex 1 of the BufferGeometry "terrain" has a position with NaN/ ],
			'NaN, the second time': [ () => broken.computeBoundingSphere(), /NaN/ ],
			'native buffer, box': [ () => native.computeBoundingBox(), /Set geometry\.boundingBox/ ],
			'native buffer, sphere': [ () => native.computeBoundingSphere(), /Set geometry\.boundingSphere/ ],
			'tangents': [ () => new BoxGeometry().toNonIndexed().computeTangents(), /needs an index/ ],
			'too many points': [ () => new BufferGeometry().setFromPoints( [ new Vector3() ] ).setFromPoints( [ new Vector3(), new Vector3() ] ), /got 2 points, but the geometry only has room for 1/ ],
			'curve': [ () => new Curve().getPoint( 0 ), /does not implement getPoint/ ],
			'fill rule': [ () => Object.assign( new ShapePath(), { userData: { style: { fillRule: 'odd' } } } ).moveTo( 0, 0 ).lineTo( 1, 0 ).toShapes(), /fill rule "odd"/ ]
		} );

		assert.strictEqual( broken.boundingSphere, null, 'There is no wrong result' );

		setPositions( broken, 0, 0, 0, 2, 0, 0 );
		broken.computeBoundingSphere();
		assert.strictEqual( broken.boundingSphere.radius, 1, 'Fixed' );

		native.boundingSphere = new Sphere( new Vector3(), Infinity );
		assert.ok( new Mesh( native ).geometry.boundingSphere.radius, 'Set by hand' );

	} );

	QUnit.test( 'Colors and rotations', ( assert ) => {

		const color = new Color( 0x123456 );

		for ( const value of [ 'rouge', '#12345', '#', '', 'rgb( 1 2 3 )', 'rgb( a, b, c )', 'cmyk( 1, 2, 3, 4 )', 'hsl( 1, 2, 3 )', null, undefined, {}, true ] ) {

			assert.throws( () => color.set( value ), /TRUCE\.Color/, String( value ) );

		}

		assert.strictEqual( color.getHex(), 0x123456, 'The color stays the same' );
		assert.strictEqual( new Color().getHex(), 0xffffff, 'No color is white' );

		const euler = new Euler( 0, 0, 0 );
		euler._order = 'ABC';

		testMistakes( assert, {
			'Euler': [ () => new Euler().setFromQuaternion( new Quaternion(), 'ABC' ), /order "ABC"/ ],
			'Quaternion': [ () => new Quaternion().setFromEuler( euler ), /order "ABC"/ ],
			'sRGBToLinear()': [ () => ImageUtils.sRGBToLinear( {} ), /sRGBToLinear\(\)/ ]
		} );

	} );

	QUnit.test( 'Properties of materials and textures', ( assert ) => {

		testMistakes( assert, {
			'unknown': [ () => new MeshBasicMaterial( { metalness: 1 } ), /A MeshBasicMaterial has no property "metalness"/ ],
			'undefined': [ () => new MeshStandardMaterial( { map: undefined } ), /The value of "map" for a MeshStandardMaterial is undefined/ ],
			'no color': [ () => new MeshStandardMaterial( { color: null } ), /null is not a color/ ],
			'setValues()': [ () => new MeshStandardMaterial().setValues( { colour: 1 } ), /no property "colour"/ ],
			'unknown property of a texture': [ () => new Texture().setValues( { filter: 1 } ), /no property "filter"/ ],
			'undefined property of a texture': [ () => new Texture().setValues( { wrapS: undefined } ), /"wrapS" is undefined/ ],
			'an image that can not be saved': [ () => new Texture( { width: 1, height: 1 } ).toJSON(), /can't be saved/ ]
		} );

	} );

	QUnit.test( 'Audio', ( assert ) => {

		const gain = { gain: { value: 1 }, connect() {} };
		const listener = { context: { createGain: () => gain, currentTime: 0 }, getInput: () => gain };
		const audio = new Audio( listener ).setNodeSource( { connect() {} } );

		for ( const method of [ 'play', 'pause', 'stop', 'setPlaybackRate', 'getLoop', 'setLoop' ] ) {

			assert.throws( () => audio[ method ](), /can't be controlled, because the source is a "audioNode"/, method );

		}

		assert.throws( () => new Audio( listener ).copy( audio ), /Only an Audio with a buffer can be copied/ );
		assert.throws( () => new Audio( listener ).play(), /There is nothing to play/ );

	} );

	QUnit.test( 'Animations', ( assert ) => {

		const root = named( new Group(), 'player' );
		root.add( named( new Mesh( new BoxGeometry(), new MeshBasicMaterial() ), 'body' ) );
		const mixer = new AnimationMixer( root );

		const play = ( name, ...values ) => () => mixer.clipAction( new AnimationClip( 'walk', - 1, [ new NumberKeyframeTrack( name, [ 0, 1 ], values.length > 0 ? values : [ 0, 1 ] ) ] ) ).play();

		testMistakes( assert, {
			'no node': [ play( 'arm.visible' ), /The track "arm\.visible" can't be played, because there is no node "arm" in the Group "player"/ ],
			'no property': [ play( 'body.speed' ), /the Mesh "body" has no property "speed"/ ],
			'no material': [ play( '.material.opacity' ), /the Group "player" has no "material"/ ],
			'no property of the material': [ play( 'body.material.speed' ), /"material" of the Mesh "body" has no property "speed"/ ],
			'no map': [ play( 'body.map.rotation' ), /the material of the Mesh "body" has no map/ ],
			'no skeleton': [ play( 'body.bones[ hand ].scale' ), /the Mesh "body" has no skeleton/ ],
			'no element': [ play( 'body.scale[w]' ), /"scale" of the Mesh "body" has no element "w"/ ],
			'unsafe': [ play( 'body.__proto__' ), /not safe/ ],
			'NaN': [ play( 'body.visible', 0, NaN ), /The value 1 of the track "body\.visible" is not a number/ ],
			'a missing value': [ play( 'body.visible', 0, 1, 2 ), /3 values for 2 times/ ],
			'keys that are not in order': [ () => mixer.clipAction( new AnimationClip( 'run', 1, [ new NumberKeyframeTrack( 'body.visible', [ 1, 0 ], [ 0, 1 ] ) ] ) ), /not in order: 1 comes before 0/ ],
			'interpolation': [ () => new QuaternionKeyframeTrack( 'body.quaternion', [ 0 ], [ 0, 0, 0, 1 ], InterpolateSmooth ), /can't be interpolated/ ],
			'an object with the same UUID': [ () => new AnimationObjectGroup( root, Object.assign( new Group(), { uuid: root.uuid } ) ), /already is another object/ ],
			'add an object with the same UUID': [ () => new AnimationObjectGroup( root ).add( root, Object.assign( new Group(), { uuid: root.uuid } ) ), /already is another object/ ]
		} );

		// all tracks are listed, and nothing is active

		const clip = new AnimationClip( 'wave', - 1, [ 'body', 'arm', 'hand' ].map( ( name ) => new VectorKeyframeTrack( `${ name }.position`, [ 0, 1 ], [ 1, 0, 0, 2, 0, 0 ] ) ) );
		const action = mixer.clipAction( clip );

		for ( let i = 0; i < 2; i ++ ) assert.throws( () => action.play(), /"arm\.position".*\n.*"hand\.position".*\n.*the clip "wave"/, `Attempt ${ i }` );

		assert.strictEqual( action.isRunning(), false );
		mixer.update( 0.5 );
		assert.strictEqual( root.children[ 0 ].position.x, 0, 'The other track does not run' );

		// after they were added, it works

		root.add( named( new Group(), 'arm' ), named( new Group(), 'hand' ) );
		action.play();
		mixer.update( 0.5 );
		assert.deepEqual( root.children.map( ( { position } ) => position.x ), [ 1.5, 1.5, 1.5 ] );

		action.stop();
		assert.deepEqual( root.children.map( ( { position } ) => position.x ), [ 0, 0, 0 ], 'The original state' );

	} );

	QUnit.test( 'Saved scenes', ( assert ) => {

		// Changes a valid file and loads it.

		const parse = ( change ) => () => {

			const mesh = named( new Mesh( new BoxGeometry(), new MeshBasicMaterial( { map: new DataTexture( new Uint8Array( 4 ), 1, 1 ) } ) ), 'wall' );
			mesh.animations.push( new AnimationClip( 'open', 1, [ new NumberKeyframeTrack( '.visible', [ 0 ], [ 1 ] ) ] ) );
			const lod = named( new LOD().addLevel( new Group() ), 'tree' );
			const scene = new Scene().add( mesh, lod );
			scene.fog = new Fog( 0xffffff );

			const json = JSON.parse( JSON.stringify( scene.toJSON() ) );
			change( json );
			return new ObjectLoader().parse( json );

		};

		assert.ok( parse( () => {} )().children[ 0 ].material.map, 'The valid file' );

		testMistakes( assert, {
			'geometry type': [ parse( ( { geometries } ) => geometries[ 0 ].type = 'Blob' ), /Unknown geometry type "Blob"/ ],
			'material type': [ parse( ( { materials } ) => materials[ 0 ].type = 'Blob' ), /Unknown material type "Blob"/ ],
			'object type': [ parse( ( { object } ) => object.children[ 0 ].type = 'Blob' ), /Unknown object type "Blob"/ ],
			'fog type': [ parse( ( { object } ) => object.fog.type = 'Blob' ), /Unknown fog type "Blob"/ ],
			'geometry': [ parse( ( json ) => json.geometries = [] ), /The Mesh "wall" needs the geometry .* does not exist/ ],
			'material': [ parse( ( json ) => json.materials = [] ), /The Mesh "wall" needs the material .* does not exist/ ],
			'texture': [ parse( ( json ) => json.textures = [] ), /uses the texture .* does not exist/ ],
			'image': [ parse( ( json ) => json.images = [] ), /needs the image .* does not exist/ ],
			'animation': [ parse( ( json ) => json.animations = [] ), /The Mesh "wall" needs the animation .* does not exist/ ],
			'level': [ parse( ( { object } ) => object.children[ 1 ].children = [] ), /A level of the LOD "tree" is the object/ ],
			'bone': [ () => new Skeleton().fromJSON( { bones: [ 'a' ], boneInverses: [[]] }, {} ), /The bone a does not exist/ ],
			'texture of a material': [ () => new MaterialLoader().parse( { type: 'MeshBasicMaterial', name: 'wood', map: 'a' } ), /The material "wood" uses the texture a/ ],
			'texture of a uniform': [ () => new ShaderMaterial().fromJSON( { uniforms: { map: { type: 't', value: 'a' } } }, {} ), /The uniform "map" uses the texture a/ ],
			'node type': [ () => new NodeLoader().parse( { type: 'BlobNode' } ), /Unknown node type "BlobNode"/ ],
			'node of a material': [ () => new NodeMaterialLoader().parse( { type: 'Material', inputNodes: { colorNode: 'a' } } ), /"colorNode" of the material is the node a/ ],
			'nodes of an object': [ () => new NodeObjectLoader().parse( { nodes: [ { uuid: 'a', type: 'BlobNode' } ], materials: [], object: { type: 'Scene' } } ), /Unknown node type "BlobNode"/ ]
		} );

	} );

	QUnit.test( 'Files', async ( assert ) => {

		const missing = './missing-file.json';
		const invalid = 'data:application/json,{';

		const parse = () => {

			throw new Error( 'Expected' );

		};

		const loaders = {
			'FileLoader': [ new FileLoader(), missing, /404/ ],
			'ImageLoader': [ new ImageLoader(), './missing-file.png', /missing-file\.png/ ],
			'TextureLoader': [ new TextureLoader(), './missing-file-2.png', /missing-file-2\.png/ ],
			'ImageBitmapLoader': [ new ImageBitmapLoader(), './missing-file.png', /./ ],
			'ObjectLoader, no file': [ new ObjectLoader(), missing, /404/ ],
			'ObjectLoader, invalid file': [ new ObjectLoader(), invalid, /Can't parse/ ],
			'ObjectLoader, no object': [ new ObjectLoader(), 'data:application/json,{}', /does not contain an object/ ],
			'MaterialLoader': [ new MaterialLoader(), 'data:application/json,{"type":"Blob"}', /Unknown material type "Blob"/ ],
			'BufferGeometryLoader': [ new BufferGeometryLoader(), invalid, /JSON/ ],
			'AnimationLoader': [ new AnimationLoader(), invalid, /JSON/ ],
			'NodeLoader': [ new NodeLoader(), 'data:application/json,{"type":"Blob"}', /Unknown node type "Blob"/ ],
			'DataTextureLoader': [ Object.assign( new DataTextureLoader(), { parse } ), 'data:application/octet-stream,a', /Expected/ ],
			'CompressedTextureLoader': [ Object.assign( new CompressedTextureLoader(), { parse } ), 'data:application/octet-stream,b', /Expected/ ],
			'CompressedTextureLoader, cube': [ Object.assign( new CompressedTextureLoader(), { parse } ), [ 'data:application/octet-stream,c' ], /Expected/ ]
		};

		const { onUncaughtException } = QUnit;

		for ( const [ name, [ loader, url, message ]] of Object.entries( loaders ) ) {

			// with a callback

			const error = await new Promise( ( resolve ) => loader.load( url, () => {}, undefined, resolve ) );
			assert.ok( error, `${ name }: onError() is called` );

			// a promise

			await assert.rejects( loader.loadAsync( url ).catch( ( e ) => {

				throw e instanceof Error ? e : new Error( `${ e.type } missing-file.png missing-file-2.png` ); // images reject with an event

			} ), message, `${ name }: loadAsync() rejects` );

			// without a callback

			const uncaught = await new Promise( ( resolve ) => {

				QUnit.onUncaughtException = resolve;
				loader.load( url, () => {} );

			} );

			QUnit.onUncaughtException = onUncaughtException;

			assert.ok( message.test( uncaught.message ), `${ name }: an uncaught error: ${ uncaught.message }` );

		}

		// a request that the app has aborted is no mistake

		let errors = 0;
		QUnit.onUncaughtException = () => errors ++;
		const loader = new FileLoader();
		loader.load( './missing-file-3.json', () => {} );
		loader.abort();
		await new Promise( ( resolve ) => setTimeout( resolve, 50 ) );
		QUnit.onUncaughtException = onUncaughtException;
		assert.strictEqual( errors, 0, 'Aborted' );

	} );

	QUnit.test( 'What is no mistake', ( assert ) => {

		assert.ok( new Material().isMaterial );
		assert.strictEqual( new MaterialLoader().parse( { type: 'MeshBasicMaterial', map: null } ).map, null, 'A file can say that there is no texture' );
		assert.ok( new Raycaster().setFromCamera( new Vector2(), new OrthographicCamera() ) === undefined );

	} );

} );
