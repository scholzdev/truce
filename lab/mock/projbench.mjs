// node projbench.mjs <worktree> [rounds]: the real project() and sort() of 10,000 meshes with random positions, fastest/median ms
const [ , , root, rounds = 130 ] = process.argv;
const { createGPURenderer } = await import( './gpu.mjs' ); const T = await import( root + '/src/Three.WebGPU.js' ); const { createScene } = await import( './scenes.mjs' );
const { renderer } = await createGPURenderer( T, { record: false } ); let line = '';
for ( const [ name, scale, shuffle ] of [ [ 'equal', 1 ], [ 'kinds', 1 ], [ 'different', 10 / 3, true ] ] ) {
	const { meshes, scene, camera, geometry, material } = createScene( T, name, scale ); camera.updateMatrixWorld(); camera.position.z = 105; camera.updateMatrixWorld();
	if ( shuffle ) { for ( let i = meshes.length - 1; i > 0; i -- ) { const j = Math.floor( Math.random() * ( i + 1 ) ), m = meshes[ i ].material; meshes[ i ].material = meshes[ j ].material; meshes[ j ].material = m; } }
	const list = renderer._renderLists.get( scene, camera, renderer.lighting ), context = { clippingContext: { unionPlanes: [], intersectionPlanes: [] } }, p = renderer.drawingPipeline; const a = [], b = [], c = []; let n;
	for ( let r = 0; r < Number( rounds ); r ++ ) {
		for ( const m of meshes ) m.position.z = Math.random() * 10; scene.updateMatrixWorld();
		const t0 = performance.now(); p.begin( camera, context ); p.beginRenderList( list ); p.project( scene, camera, 0, list, context.clippingContext ); p.finishRenderList( list ); const t1 = performance.now(); list.sort( null, null ); const t2 = performance.now();
		if ( r >= 30 ) { a.push( t1 - t0 ); b.push( t2 - t1 ); c.push( t2 - t0 ); } n = list.opaque.length;
	}
	const s = ( l ) => { l.sort( ( x, y ) => x - y ); return l[ 0 ].toFixed( 2 ) + '/' + l[ l.length >> 1 ].toFixed( 2 ); }; line += `${ name } ${ n } project ${ s( a ) } sort ${ s( b ) } both ${ s( c ) } | `;
}
console.log( line ); process.exit();
