const root = '../wt-perf-a'; const { createGPURenderer, nextFrame } = await import( './gpu.mjs' ); const T = await import( root + '/src/Three.WebGPU.js' ); const { createScene } = await import( './scenes.mjs' );
const O = T.NodeMaterialObserver.prototype; let t = 0, f = 0, eq = 0; const o = O.isUnchanged; O.isUnchanged = function ( ...a ) { const r = o.apply( this, a ); r ? t ++ : f ++; return r; }; const e = O.equals; O.equals = function ( ...a ) { eq ++; return e.apply( this, a ); };
const { renderer } = await createGPURenderer( T, { record: false } ); const s = createScene( T, 'different', 0.1 );
for ( let i = 0; i < 6; i ++ ) { t = f = eq = 0; nextFrame(); s.update( i ); renderer.render( s.scene, s.camera ); console.log( 'true', t, 'false', f, 'equals', eq ); } process.exit();
