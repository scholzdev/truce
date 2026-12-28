// node [--expose-gc] run.mjs <old|new> <gpu|gl> <scenario> [frames]
const [ , , which, kind, name, frames = 12 ] = process.argv;
const root = process.env.ROOT ?? ( '/tmp/truce/' + ( { old: 'wt-zlayer', new: 'wt-peak', v0: 'peakfix/v0', v1: 'peakfix/v1', v2: 'peakfix/v2' }[ which ] ) );
globalThis.ProgressEvent = class {};
( await import( './hook.mjs' ) ).mapThree( root );
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const { createGL, createCanvas, resetCounts } = await import( './gl.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const TSL = await import( root + '/src/Three.TSL.js' );
const createScene = ( ...a ) => { const s = scenesModule.createScene( ...a ); s.camera.position.set( 0, 0, 105 ); return s; }; const scenesModule = await import( './scenes.mjs' );
let renderer, counts;
if ( kind === 'gl' ) { const c = createGL( {} ); renderer = new T.WebGPURenderer( { canvas: createCanvas( c ), context: c, forceWebGL: true } ); await renderer.init(); renderer.setSize( 1280, 720, false ); counts = c.counts; }
else { const r = await createGPURenderer( T, { record: false } ); renderer = r.renderer; counts = r.device.counts; }
const { scenarios } = await import( './scenarios.mjs' );
const s = await scenarios[ name ]( { T, TSL, createScene, renderer, root } );
const times = []; let before = {}; const totals = [];
for ( let f = 0; f < Number( frames ); f ++ ) {
	nextFrame(); s.update?.( f ); before = { ...counts }; if ( s.setupCount ) s.setupCount();
	const t = performance.now(); if ( s.render ) await s.render( f ); else renderer.render( s.scene, s.camera ); times.push( performance.now() - t );
	totals.push( Object.fromEntries( Object.entries( counts ).map( ( [ k, v ] ) => [ k, Math.round( v - ( before[ k ] ?? 0 ) ) ] ).filter( ( [ , v ] ) => v ) ) );
}
const keep = /^(writeBuffer|writeTexture|bytes|setBindGroup|draw$|createBindGroup|createBuffer|createTexture|createShaderModule|createRenderPipeline|submit|bufferSubData|bufferData|texSubImage2D|texels|drawElementsInstanced|drawElements|bindBufferBase|linkProgram|uniform1ui|createProgram|bindVertexArray|createVertexArray)$/;
const show = ( o ) => JSON.stringify( Object.fromEntries( Object.entries( o ).filter( ( [ k ] ) => keep.test( k ) ) ) );
if ( ! process.env.QUIET ) {
	console.log( which, kind, name );
	console.log( '  first', show( totals[ 0 ] ) );
	console.log( '  last ', show( totals.at( - 1 ) ) );
	const sorted = times.slice( times.length >> 1 ).sort( ( a, b ) => a - b );
	console.log( '  first', times[ 0 ].toFixed( 0 ), 'ms, min', sorted[ 0 ].toFixed( 2 ), 'ms; render objects', renderer._objects._renderObjects.size, 'chain maps', Object.keys( renderer._objects._chainMaps ).length, 'tables', ( renderer._objectTables ?? [] ).map( ( t ) => t.kinds.length ).join(), 'info', JSON.stringify( renderer.info.memory ), renderer.info.render.drawCalls );
	s.report?.();
}
process.exit();
