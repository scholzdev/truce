// node counts.mjs <worktree> <scene>: GPU calls per frame of one scene of speed.html, and the time in render()
const [ , , root, name, frames = 40, scale = 1 ] = process.argv;
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const { createScene } = await import( './scenes.mjs' );
const { renderer, device } = await createGPURenderer( T, { record: false } );
const s = createScene( T, name, Number( scale ) );
renderer.shadowMap.enabled = s.shadows;
const times = [];
let before;
for ( let f = 0; f < frames; f ++ ) {
	nextFrame(); s.update( f );
	before = { ...device.counts };
	const t = performance.now(); renderer.render( s.scene, s.camera ); times.push( performance.now() - t );
}
const delta = Object.fromEntries( Object.entries( device.counts ).map( ( [ k, v ] ) => [ k, Math.round( v - ( before[ k ] ?? 0 ) ) ] ).filter( ( [ , v ] ) => v ) );
const sorted = times.slice( Math.floor( frames / 3 ) ).sort( ( a, b ) => a - b );
console.log( name.padEnd( 10 ), 'first', times[ 0 ].toFixed( 0 ), 'median', sorted[ sorted.length >> 1 ].toFixed( 1 ), 'min', sorted[ 0 ].toFixed( 1 ), JSON.stringify( delta ), 'info', renderer.info.render.drawCalls, renderer.info.render.triangles, device.errors.length ? 'ERRORS ' + device.errors.length : '' );
process.exit();
