// node glcounts.mjs <worktree> <old|new> <scene> [frames]: GL calls and time per frame, old = WebGLRenderer, new = WebGPURenderer with WebGL 2
const [ , , root, kind, name, frames = 40 ] = process.argv;
const { nextFrame } = await import( './gpu.mjs' ); const { createGL, createCanvas, resetCounts } = await import( './gl.mjs' );
const T = await import( root + '/src/' + ( kind === 'old' ? 'Three.js' : 'Three.WebGPU.js' ) ); const { createScene } = await import( './scenes.mjs' );
const gl = createGL(); const canvas = createCanvas( gl ); let renderer;
if ( kind === 'old' ) renderer = new T.WebGLRenderer( { canvas, context: gl, reversedDepthBuffer: true } ); else { renderer = new T.WebGPURenderer( { canvas, forceWebGL: true, context: gl } ); await renderer.init(); }
renderer.setSize( 1280, 720, false ); const s = createScene( T, name, 1 ); renderer.shadowMap.enabled = s.shadows; const times = []; let first;
function measured() { renderer.render( s.scene, s.camera ); }
for ( let i = 0; i < Number( frames ) + 10; i ++ ) { nextFrame(); s.update( i ); resetCounts( gl ); const t = performance.now(); measured(); const d = performance.now() - t; if ( i === 0 ) first = d; if ( i >= 10 ) times.push( d ); }
times.sort( ( a, b ) => a - b ); console.log( kind, name.padEnd( 10 ), 'first', first.toFixed( 0 ), 'median', times[ times.length >> 1 ].toFixed( 1 ), 'min', times[ 0 ].toFixed( 1 ), JSON.stringify( Object.fromEntries( Object.entries( gl.counts ).filter( ( [ , v ] ) => v > 1 ) ) ) ); process.exit();
