// nice node --cpu-prof --cpu-prof-name x.cpuprofile profrun.mjs <worktree> <scene> [frames]
const [ , , root, name, frames = 60 ] = process.argv;
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const { createScene } = await import( './scenes.mjs' );
const { renderer } = await createGPURenderer( T, { record: false } );
const s = createScene( T, name, 1 ); renderer.shadowMap.enabled = s.shadows; const times = [];
function measured() { renderer.render( s.scene, s.camera ); }
for ( let i = 0; i < 20 + Number( frames ); i ++ ) { nextFrame(); s.update( i ); const t = performance.now(); if ( i < 20 ) renderer.render( s.scene, s.camera ); else { measured(); times.push( performance.now() - t ); } }
times.sort( ( a, b ) => a - b ); console.log( name, 'median', times[ times.length >> 1 ].toFixed( 1 ), 'min', times[ 0 ].toFixed( 1 ) ); process.exit();
