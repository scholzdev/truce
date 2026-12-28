// node verify.mjs <worktree> <out.json> [case,case]: what every drawn instance reads, for all cases
import { writeFileSync } from 'node:fs';
const [ , , root, file, only ] = process.argv;
( await import( './hook.mjs' ) ).mapThree( root ); const { hookOrder, report } = await import( './order.mjs' ); await hookOrder( root );
const { SunLight } = await import( root + '/examples/jsm/lights/SunLight.js' );
const { SunLightNode } = await import( root + '/examples/jsm/lights/SunLightNode.js' );
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const { decode, stats } = await import( './decode.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const { makeCases } = await import( './cases.mjs' );
const cases = makeCases( { ...T, SunLight, SunLightNode } ); const result = {}; const start = performance.now();
for ( const name of only ? only.split( ',' ) : Object.keys( cases ) ) {
	let passes = []; Object.assign( stats, { tableDraws: 0, plainDraws: 0, instancesInTable: 0 } );
	try {
		const s = cases[ name ](); 
		const { renderer, device } = await createGPURenderer( T, { onSubmit: ( pass ) => passes.push( decode( pass ) ) }, s.parameters );
		renderer.shadowMap.enabled = s.shadows === true;
		await s.setup?.( renderer );
		const frames = [];
		for ( let f = 0; f < s.frames; f ++ ) { passes = []; nextFrame(); s.update( f ); if ( s.render ) s.render( renderer, f ); else renderer.render( s.scene, s.camera ); frames.push( { passes, triangles: renderer.info.render.triangles } ); }
		result[ name ] = { frames, errors: device.errors, shaders: [ ...new Set( [ ...device.pipelines ].flatMap( ( p ) => [ p.d.vertex.module.code, p.d.fragment?.module.code ] ) ) ], draws: device.counts.draw };
		renderer.dispose();
	} catch ( e ) { result[ name ] = { failed: e.stack }; console.log( name, 'FAILED', e.stack.split( '\n' ).slice( 0, 6 ).join( '\n' ) ); }
	const r = result[ name ];
	if ( ! r.failed ) console.log( name.padEnd( 20 ), 'draws', r.draws, 'instances', r.frames.reduce( ( n, f ) => n + f.passes.reduce( ( m, p ) => m + p.length - 1, 0 ), 0 ), 'table', stats.tableDraws, 'plain', stats.plainDraws, r.errors.length ? 'ERRORS ' + r.errors[ 0 ] : '' );
}
console.log( ( ( performance.now() - start ) / 1000 ).toFixed( 1 ) + ' s' );
console.log( 'sorted lists', report.lists, 'places where renderOrder, groupOrder or layer change', report.mixed, 'BROKEN', report.broken.length, [ ...new Set( report.broken ) ].join() ); writeFileSync( file, JSON.stringify( result ) ); process.exit();
