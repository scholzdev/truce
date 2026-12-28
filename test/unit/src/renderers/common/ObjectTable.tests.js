import { BoxGeometry, Matrix3, Mesh, MeshBasicMaterial } from '../../../../../src/Truce.Core.js';
import ObjectTable, { PLAIN } from '../../../../../src/renderers/common/ObjectTable.js';

const geometry = new BoxGeometry();
const material = new MeshBasicMaterial();
const clippingContext = { unionPlanes: [], intersectionPlanes: [] };

function createItem( x, properties = {} ) {

	const object = Object.assign( new Mesh( geometry, material ), properties );
	object.position.x = x;
	object.updateMatrixWorld();

	return { object, geometry, material, group: null, clippingContext };

}

const createTable = () => new ObjectTable( { hasNodes: ( { colorNode = null } ) => colorNode !== null } );
const createList = ( ...opaque ) => ( { opaque, transparentDoublePass: [], transparent: [] } );

export default QUnit.module( 'Renderers', () => {

	QUnit.module( 'ObjectTable', () => {

		QUnit.test( 'rows', ( assert ) => {

			const table = createTable();
			const items = [ createItem( 1 ), createItem( 2 ) ];
			const list = { opaque: [ items[ 0 ] ], transparentDoublePass: [], transparent: [ items[ 1 ] ] };

			assert.true( table.begin( list ), 'new rows' );
			assert.false( table.begin( list ), 'unchanged rows' );

			items[ 1 ].object.position.x = 3;
			items[ 1 ].object.rotation.z = 1;
			items[ 1 ].object.scale.y = 2;
			items[ 1 ].object.updateMatrixWorld();
			assert.true( table.begin( list ), 'moved object' );

			const row = table.getFirstRow( list.transparent );
			assert.strictEqual( row, 1, 'the transparent objects follow the opaque ones' );

			const texels = Array.from( table.texture.image.data.slice( row * 28, row * 28 + 28 ) );
			const world = items[ 1 ].object.matrixWorld;
			const normal = new Matrix3().getNormalMatrix( world ).elements;
			assert.deepEqual( texels.slice( 0, 16 ), Array.from( new Float32Array( world.elements ) ), 'world matrix' );
			assert.deepEqual( [ 0, 1, 2 ].flatMap( ( i ) => texels.slice( 16 + i * 4, 19 + i * 4 ) ), Array.from( new Float32Array( normal ) ), 'normal matrix' );

		} );

		QUnit.test( 'version', ( assert ) => {

			const table = createTable();
			const item = createItem( 1 );
			const list = createList( item );

			table.begin( list );
			const { version } = table;

			// the second render call of a frame, for example with another target
			table.begin( list );
			assert.strictEqual( table.version, version, 'unchanged rows' );

			item.object.matrixWorld.elements[ 12 ] = 5;
			table.begin( list );
			table.begin( list );
			assert.strictEqual( table.version, version + 1, 'moved object' );

			table.run = { list: list.opaque, start: 0, count: 1, row: 0, kind: table.kinds[ 0 ] };
			item.object.matrixWorld.elements[ 12 ] = 6;
			table.updateRun();
			assert.strictEqual( table.version, version + 2, 'moved by custom code' );

		} );

		QUnit.test( 'versions of several tables', ( assert ) => {

			// render objects are shared by the tables of several views

			const tables = [ createTable(), createTable() ];
			for ( const table of tables ) table.begin( createList( createItem( 1 ) ) );
			assert.notStrictEqual( tables[ 0 ].version, tables[ 1 ].version, 'no version belongs to two tables' );

		} );

		QUnit.test( 'update of the texture', ( assert ) => {

			const table = createTable();
			const items = Array.from( { length: 400 }, ( _, i ) => createItem( i ) );
			const list = createList( ...items );

			table.begin( list );
			let { width, height, y } = table.getUpdate();
			assert.deepEqual( [ width, height, y ], [ 896, 4, 0 ], 'new rows' );

			items[ 130 ].object.matrixWorld.elements[ 12 ] = - 1;
			items[ 300 ].object.matrixWorld.elements[ 12 ] = - 2;
			table.begin( list );
			let update = table.getUpdate();
			( { width, height, y } = update );
			assert.deepEqual( [ width, height, y ], [ 896, 2, 1 ], 'only the lines with changed rows' );
			assert.strictEqual( update.image.data[ 2 * 28 + 12 ], - 1, 'data of the first line' );

			items[ 300 ].object.matrixWorld.elements[ 12 ] = - 3;
			table.run = { list: list.opaque, start: 299, count: 2, row: 299, kind: table.kinds[ 299 ] };
			table.updateRun();
			update = table.getUpdate();
			( { width, height, y } = update );
			assert.deepEqual( [ width, height, y ], [ 896, 1, 2 ], 'custom code' );
			assert.strictEqual( update.image.data[ 44 * 28 + 12 ], - 3, 'data of custom code' );

			const small = createTable();
			small.begin( createList( createItem( 1 ), createItem( 2 ) ) );
			( { width, height, y } = small.getUpdate() );
			assert.deepEqual( [ width, height, y ], [ 14, 1, 0 ], 'a part of a line' );

		} );

		QUnit.test( 'neighbors of one draw call', ( assert ) => {

			const getLength = ( ...items ) => {

				const table = createTable();
				const list = createList( ...items );
				table.begin( list );
				return table.getRunLength( list.opaque, 0, 0 );

			};

			assert.strictEqual( getLength( createItem( 0 ), createItem( 1 ), createItem( 2 ) ), 3, 'equal objects' );
			assert.strictEqual( getLength( createItem( 0 ), { ...createItem( 1 ), material: new MeshBasicMaterial() } ), 1, 'material' );
			assert.strictEqual( getLength( createItem( 0 ), createItem( 1, { receiveShadow: true } ) ), 1, 'shadow' );
			assert.strictEqual( getLength( createItem( 0 ), createItem( 1, { _effectiveZLayer: 1 } ) ), 1, 'layer' );

			const mirrored = createItem( 1 );
			mirrored.object.scale.x = - 1;
			mirrored.object.updateMatrixWorld();
			assert.strictEqual( getLength( createItem( 0 ), mirrored ), 1, 'mirrored' );

		} );

		QUnit.test( 'objects that are drawn on their own', ( assert ) => {

			const isPlain = ( item ) => {

				const table = createTable();
				table.begin( createList( item ) );
				return ( table.kinds[ 0 ] & PLAIN ) !== 0;

			};

			assert.true( isPlain( createItem( 0 ) ), 'mesh' );
			assert.true( isPlain( createItem( 0, { static: true } ) ), 'static mesh' );
			assert.false( isPlain( createItem( 0, { onBeforeRender() {} } ) ), 'callback' );
			assert.false( isPlain( createItem( 0, { isSkinnedMesh: true } ) ), 'skinning' );
			assert.false( isPlain( createItem( 0, { occlusionTest: true } ) ), 'occlusion test' );
			assert.false( isPlain( { ...createItem( 0 ), clippingContext: { unionPlanes: [ null ], intersectionPlanes: [] } } ), 'clipping' );
			assert.false( isPlain( { ...createItem( 0 ), clippingContext: null } ), 'background' );
			assert.false( isPlain( { ...createItem( 0 ), material: { colorNode: {} } } ), 'node material' );

		} );

		QUnit.test( 'custom code changes the objects of a draw call', ( assert ) => {

			const table = createTable();
			const items = [ createItem( 0 ), createItem( 1 ) ];
			const list = createList( ...items );
			table.begin( list );
			table.run = { list: list.opaque, start: 0, count: 2, row: 0, kind: table.kinds[ 0 ] };
			assert.deepEqual( table.updateRun(), { changed: false, valid: true }, 'nothing changed' );

			items[ 1 ].object.matrixWorld.elements[ 12 ] = 5;
			assert.deepEqual( table.updateRun(), { changed: true, valid: true }, 'moved' );
			assert.strictEqual( table.texture.image.data[ 28 + 12 ], 5, 'new position' );

			items[ 1 ].object.receiveShadow = true;
			assert.deepEqual( table.updateRun(), { changed: false, valid: false }, 'other kind' );

		} );

	} );

} );
