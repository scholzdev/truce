// node verifygl.mjs <worktree> <out.json> [case,case]
import { writeFileSync } from 'node:fs';
const [ , , root, file, only ] = process.argv; ( await import( './hook.mjs' ) ).mapThree( root ); const { hookOrder, report } = await import( './order.mjs' ); await hookOrder( root );
const { SunLight } = await import( root + '/examples/jsm/lights/SunLight.js' ); const { SunLightNode } = await import( root + '/examples/jsm/lights/SunLightNode.js' );
const { nextFrame } = await import( './gpu.mjs' ); const { createGL, createCanvas } = await import( './gl.mjs' ); const { decodeDraw, stats } = await import( './decodegl.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' ); const { makeCases } = await import( './cases.mjs' ); const cases = makeCases( { ...T, SunLight, SunLightNode } ); const result = {}; const start = performance.now();
for ( const name of only ? only.split( ',' ) : Object.keys( cases ) ) {
	let lines = []; stats.tableDraws = stats.plainDraws = 0;
	try {
		const s = cases[ name ](); let last = null; const targets = new Map(); const gl = createGL( { onDraw: ( d ) => { if ( last !== d.state.framebuffer ) lines.push( 'PASS ' + ( d.state.framebuffer === null ? 'canvas' : ( targets.has( d.state.framebuffer ) || targets.set( d.state.framebuffer, targets.size ), targets.get( d.state.framebuffer ) ) ) ); last = d.state.framebuffer; lines.push( ...decodeDraw( d ) ); } } );
		const renderer = new T.WebGPURenderer( { canvas: createCanvas( gl ), context: gl, forceWebGL: true, ...s.parameters } ); renderer.setSize( 1280, 720, false ); await renderer.init(); renderer.shadowMap.enabled = s.shadows === true; await s.setup?.( renderer ); lines = []; const frames = [];
		for ( let f = 0; f < s.frames; f ++ ) { lines = []; last = null; nextFrame(); s.update( f ); if ( s.render ) s.render( renderer, f ); else renderer.render( s.scene, s.camera ); frames.push( { passes: [ lines ], triangles: renderer.info.render.triangles } ); }
		result[ name ] = { frames, errors: [] }; renderer.dispose();
	} catch ( e ) { result[ name ] = { failed: e.stack }; console.log( name, 'FAILED', e.stack.split( '\n' ).slice( 0, 5 ).join( '\n' ) ); }
	console.log( name.padEnd( 20 ), 'table', stats.tableDraws, 'plain', stats.plainDraws );
}
console.log( ( ( performance.now() - start ) / 1000 ).toFixed( 1 ) + ' s' ); console.log( 'sorted lists', report.lists, 'places where renderOrder, groupOrder or layer change', report.mixed, 'BROKEN', report.broken.length, [ ...new Set( report.broken ) ].join() ); writeFileSync( file, JSON.stringify( result ) ); process.exit();
