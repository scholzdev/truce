const [ , , root, name, frames ] = process.argv; const { nextFrame } = await import( './gpu.mjs' ); const T = await import( root + '/src/Three.WebGPU.js' ); const { createScene } = await import( './scenes.mjs' ); const s = createScene( T, name, 1 );
for ( let i = 0; i < 20 + Number( frames ); i ++ ) { nextFrame(); s.update( i ); } process.exit();
