// node two.mjs <worktree>: two renderers share a scene, a pipeline state changes between their render calls. Exit code 1 if the second one draws the old state
const [ , , root ] = process.argv; ( await import( './hook.mjs' ) ).mapThree( root ); const { createGPURenderer, nextFrame } = await import( './gpu.mjs' ); const T = await import( root + '/src/Three.WebGPU.js' );
let bad = 0; for ( const moving of [ false, true ] ) {
	const scene = new T.Scene(), camera = new T.PerspectiveCamera(); camera.position.z = 20; const g = new T.BoxGeometry(), mats = [ 0, 1, 2 ].map( ( i ) => new T.MeshBasicMaterial( { color: i * 99 } ) ); const meshes = [ 0, 1, 2, 3, 4, 5 ].map( ( i ) => { const m = new T.Mesh( g, mats[ i % 3 ] ); m.zLayer = 0; m.position.x = i; scene.add( m ); return m; } );
	const seen = [], R = []; for ( const k of [ 0, 1 ] ) R.push( ( await createGPURenderer( T, { onSubmit: ( p ) => ( seen[ k ] ??= p ) } ) ).renderer );
	for ( let f = 0; f < 4; f ++ ) { nextFrame(); if ( moving ) for ( const m of meshes ) m.position.y += 0.1; seen.length = 0; R[ 0 ].render( scene, camera ); if ( f === 2 ) mats[ 2 ].depthTest = false; R[ 1 ].render( scene, camera ); const off = seen.map( ( p ) => p.draws.some( ( d ) => d.pipeline.d.depthStencil.depthCompare === 'always' ) ); const ok = off[ 0 ] === f > 2 && off[ 1 ] === f > 1; if ( ! ok ) { bad ++; console.log( 'FAIL moving', moving, 'frame', f, off.join() ); } }
}
console.log( bad ? 'two renderers: ' + bad + ' failed' : 'two renderers: ok' ); process.exit( bad ? 1 : 0 );
