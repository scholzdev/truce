// node sortbench.mjs <worktree>: ms for pushing and sorting 10,000 opaque items with random z, fastest and median of the rounds
const [ , , root, rounds = 150 ] = process.argv;
const T = await import( root + '/src/Three.WebGPU.js' ); const RenderList = ( await import( root + '/src/renderers/common/RenderList.js' ) ).default; const { createScene } = await import( './scenes.mjs' );
const camera = new T.PerspectiveCamera(), clip = { unionPlanes: [], intersectionPlanes: [] }; let line = '';
for ( const [ name, scale ] of [ [ 'equal', 1 ], [ 'kinds', 1 ], [ 'different', 10 / 3 ] ] ) {
	const { meshes, scene, geometry, material } = createScene( T, name, scale ); scene.updateMatrixWorld();
	if ( name === 'different' ) meshes.forEach( ( m, i ) => { m.geometry = geometry[ i % geometry.length ]; m.material = material[ i % material.length ]; } );
	for ( const m of meshes ) m._effectiveZLayer = 0;
	const list = new RenderList( { getNode: () => ( { setLights() {} } ), enabled: true }, scene, camera ); const push = [], sort = [];
	for ( let r = 0; r < Number( rounds ); r ++ ) {
		const z = meshes.map( () => Math.random() );
		const t0 = performance.now(); list.begin(); for ( let i = 0; i < meshes.length; i ++ ) list.push( meshes[ i ], meshes[ i ].geometry, meshes[ i ].material, 0, z[ i ], null, clip );
		const t1 = performance.now(); list.sort( null, null ); const t2 = performance.now(); if ( r >= 30 ) { push.push( t1 - t0 ); sort.push( t2 - t1 ); }
	}
	const s = ( l ) => { l.sort( ( a, b ) => a - b ); return l[ 0 ].toFixed( 2 ) + '/' + l[ l.length >> 1 ].toFixed( 2 ); };
	line += `${ name } n ${ meshes.length } push ${ s( push ) } sort ${ s( sort ) } | `;
}
console.log( line );
