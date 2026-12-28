// Usage: node glbench.mjs [rounds = 2] [variants = abcdefgh]
// What does it cost on WebGL 2 to give each of 3,000 draw calls its own material values? "loop" is the time the
// main thread spends in the loop with the draw calls, "frame" the time from one frame to the next without a frame
// rate limit. Medians of 60 frames after 20 others, the best of the rounds.
//
// Every variant tells the vertex shader which object it draws. (a) to (e) and (h) do it with one uniform1ui per
// draw, (f) and (g) with one vertexAttribI4ui instead. So (h) is the floor of (a) to (e): the difference to it is
// the price of the material. (c), (d), (f) and (g) find the material with the same integer.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { join } from 'node:path';

const scratchpad = '/tmp/truce';
const { default: puppeteer } = await import( scratchpad + '/wt-peak/node_modules/puppeteer/lib/puppeteer/puppeteer.js' );

const rounds = Number( process.argv[ 2 ] ?? 2 );
const keys = [ ...( process.argv[ 3 ] ?? 'abcdefgh' ) ];

const server = http.createServer( async ( request, response ) => {

	// isolated pages get a clock with 5 instead of 100 microseconds
	const headers = { 'content-type': 'text/html', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
	response.writeHead( 200, headers ).end( await readFile( join( import.meta.dirname, 'glbench.html' ) ) );

} );
await new Promise( ( done ) => server.listen( 0, '127.0.0.1', done ) );

async function open( run ) {

	const browser = await puppeteer.launch( { headless: true, executablePath: scratchpad + '/chrome-guard.sh', args: [ '--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync' ] } );

	try {

		const [ page ] = await browser.pages();
		page.on( 'pageerror', ( error ) => console.error( error.message ) );
		await page.goto( `http://127.0.0.1:${ server.address().port }/` );
		await page.waitForFunction( 'window.ready' );
		return await run( page );

	} finally {

		await browser.close();

	}

}

const problems = [];
const results = {};

try {

	const { titles, draws } = await open( ( page ) => page.evaluate( () => ( { titles: window.titles, draws: window.draws } ) ) );
	const cases = [ false, true ].flatMap( ( isShared ) => keys.map( ( key ) => ( { key, isShared } ) ) );

	for ( let round = 0; round < rounds; round ++ ) {

		// every second round runs backwards, so that a drift of the machine does not favour one variant

		for ( const { key, isShared } of round % 2 ? cases.toReversed() : cases ) {

			const label = `${ key }, ${ isShared ? 'one vertex array' : draws + ' vertex arrays' }`;

			try {

				const result = await open( ( page ) => page.evaluate( ( key, isShared ) => window.measure( key, isShared, 20, 60 ), key, isShared ) );
				( results[ label ] ??= [] ).push( result );
				if ( /swiftshader|llvmpipe|software/i.test( result.device ) ) problems.push( `${ label }: drawn by the CPU, ${ result.device }` );

			} catch ( error ) {

				problems.push( `${ label }: ${ error.message.split( '\n' ).slice( 0, 3 ).join( ' ' ) }` );

			}

		}

	}

	for ( const isShared of [ false, true ] ) {

		const rows = {};
		const best = ( list, name ) => Math.min( ...list.map( ( result ) => result[ name ] ) );
		const get = ( key ) => results[ `${ key }, ${ isShared ? 'one vertex array' : draws + ' vertex arrays' }` ];
		const floor = get( 'h' );
		const reference = keys.filter( ( key ) => key !== 'h' ).map( get ).find( Boolean );

		for ( const key of keys ) {

			const list = get( key );
			if ( list === undefined ) continue;

			// all variants except (h) must draw the same picture

			const difference = key === 'h' ? 0 : Math.max( ...list.map( ( { picture } ) => picture.reduce( ( most, value, i ) => Math.max( most, Math.abs( value - reference[ 0 ].picture[ i ] ) ), 0 ) ) );
			if ( difference > 1.5 ) problems.push( `${ key }: a different picture, up to ${ difference.toFixed( 1 ) } of 255` );
			if ( best( list, 'covered' ) < 0.1 ) problems.push( `${ key }: covers only ${ ( best( list, 'covered' ) * 100 ).toFixed( 1 ) } %` );

			const loop = best( list, 'loop' );

			rows[ `(${ key }) ${ titles[ key ] }` ] = {
				'loop, us per draw': ( loop * 1000 / draws ).toFixed( 2 ),
				'above (h)': floor ? ( ( loop - best( floor, 'loop' ) ) * 1000 / draws ).toFixed( 2 ) : '-',
				'frame, us per draw': ( best( list, 'frame' ) * 1000 / draws ).toFixed( 2 ),
				'frame, ms': best( list, 'frame' ).toFixed( 2 ),
				covered: ( list[ 0 ].covered * 100 ).toFixed( 2 ) + ' %'
			};

		}

		console.log( `\n${ draws } draws, ${ isShared ? 'the same vertex array for all' : 'a vertex array for each' } (load ${ loadavg()[ 0 ].toFixed( 1 ) })` );
		console.table( rows );

	}

	console.log( Object.values( results )[ 0 ]?.[ 0 ].device );

} finally {

	server.close();

}

if ( problems.length > 0 ) {

	console.error( '\nDo not trust these numbers:\n' + [ ...new Set( problems ) ].join( '\n' ) );
	process.exitCode = 1;

}
