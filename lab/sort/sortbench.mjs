// node sortbench.mjs <list.js,list.js> [rounds]: ms for pushing and sorting opaque items, "random": z of every item new in every frame, "slow": z drifts, "still"
import { createScene } from './scenes.mjs';
const [ , , files, rounds = 120 ] = process.argv, root = '/tmp/truce/wt-measure';
const T = await import( root + '/src/Three.WebGPU.js' ), Lists = {}; for ( const f of files.split( ',' ) ) Lists[ f ] = ( await import( './lists/' + f + '.js' ) ).default;
const camera = new T.PerspectiveCamera(), clip = { unionPlanes: [], intersectionPlanes: [] }, med = ( l ) => l.sort( ( a, b ) => a - b )[ l.length >> 1 ].toFixed( 2 );
for ( const [ name, scale ] of [ [ 'equal', 1 ], [ 'kinds', 1 ], [ 'different', 1 ], [ 'pairs', 1 ] ] ) for ( const mode of [ 'random', 'slow' ] ) {
	const { meshes, scene, geometry, material } = createScene( T, name === 'pairs' ? 'equal' : name, scale ); scene.updateMatrixWorld();
	if ( name === 'different' ) meshes.forEach( ( m, i ) => { m.geometry = geometry[ i % geometry.length ]; m.material = material[ i % material.length ]; } );
	if ( name === 'pairs' ) { const many = Array.from( { length: 5000 }, () => new T.MeshStandardMaterial() ); meshes.forEach( ( m, i ) => { m.material = many[ i % 5000 ]; } ); }
	for ( const m of meshes ) m._effectiveZLayer = 0;
	const lists = Object.entries( Lists ).map( ( [ f, L ] ) => ( { f, list: new L( { getNode: () => ( { setLights() {} } ), enabled: true }, scene, camera ), push: [], sort: [] } ) );
	const z = meshes.map( () => Math.random() ), v = meshes.map( () => ( Math.random() - 0.5 ) / 5000 );
	for ( let r = 0; r < Number( rounds ); r ++ ) {
		for ( let i = 0; i < z.length; i ++ ) z[ i ] = mode === 'random' ? Math.random() : z[ i ] + v[ i ];
		for ( const { list, push, sort } of r % 2 ? lists : lists.toReversed() ) {
			const t0 = performance.now(); list.begin(); for ( let i = 0; i < meshes.length; i ++ ) list.push( meshes[ i ], meshes[ i ].geometry, meshes[ i ].material, 0, z[ i ], null, clip );
			const t1 = performance.now(); list.sort( null, null ); const t2 = performance.now(); if ( r >= 30 ) { push.push( t1 - t0 ); sort.push( t2 - t1 ); }
		}
	}
	console.log( name.padEnd( 10 ), mode.padEnd( 7 ), lists.map( ( { f, push, sort } ) => `${ f }: push ${ med( push ) } sort ${ med( sort ) }` ).join( ' | ' ) );
}
