// Usage: node test/truce/speed.js <folder of an unmodified three.js build> [rounds] [comma separated parts of scene names without a comma, like equal,vertices]
// Milliseconds per frame, median. "render" is the time the main thread spends in render(), "frame" the time
// from one frame to the next without a frame rate limit, "done" the time per frame until the GPU has finished 30
// frames. The scenes with 50,000 vertices per mesh and with walls are limited by the GPU, so only their "done" counts.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const here = import.meta.dirname;
const [ , , base, rounds = 1, filter = '' ] = process.argv;
if ( ! base ) throw new Error( 'Pass the folder of an unmodified three.js build to compare against' );

const roots = { truce: resolve( here, '../../build' ), three: resolve( base ) };
const server = http.createServer( async ( request, response ) => {

	const [ , root, file ] = request.url.match( /^\/(truce|three)\/([\w.]+)$/ ) ?? [];
	const body = await readFile( root ? join( roots[ root ], file ) : join( here, 'speed.html' ) ).catch( () => null );
	response.writeHead( body ? 200 : 404, { 'content-type': root ? 'text/javascript' : 'text/html' } ).end( body );

} );
await new Promise( ( done ) => server.listen( 0, '127.0.0.1', done ) );

const variants = { 'three old': 'three,old', 'three webgl2': 'three,webgl2', 'three webgpu': 'three,webgpu', 'truce webgl2': 'truce,webgl2', 'truce webgpu': 'truce,webgpu' };

async function open( variant, run ) {

	const browser = await puppeteer.launch( { headless: true, args: [ '--enable-unsafe-webgpu', '--use-angle=metal', '--disable-frame-rate-limit', '--disable-gpu-vsync' ] } );

	try {

		const [ page ] = await browser.pages();
		page.on( 'pageerror', ( error ) => console.error( variant, error.message ) );
		await page.goto( `http://127.0.0.1:${ server.address().port }/?${ variant }` );
		await page.waitForFunction( 'window.ready' );
		return await run( page );

	} finally {

		await browser.close();

	}

}

const names = ( await open( 'three,old', ( page ) => page.evaluate( () => window.names ) ) ).filter( ( name ) => filter.split( ',' ).some( ( part ) => name.includes( part ) ) );

for ( const name of names ) {

	const results = {};

	for ( let round = 0; round < rounds; round ++ ) {

		// every second round runs backwards, so that a drift of the machine does not favour one variant
		const order = Object.keys( variants );
		if ( round % 2 ) order.reverse();

		for ( const label of order ) ( results[ label ] ??= [] ).push( await open( variants[ label ], ( page ) => page.evaluate( ( name ) => window.measure( name, 20, 40 ), name ) ) );

	}

	const best = ( list, key ) => Math.min( ...list.map( ( result ) => result[ key ] ) );
	const old = best( results[ 'three old' ], 'cpu' );

	console.log( `\n${ name } (load ${ loadavg()[ 0 ].toFixed( 1 ) })` );
	console.table( Object.fromEntries( Object.keys( variants ).map( ( label ) => [ label, {
		render: best( results[ label ], 'cpu' ).toFixed( 1 ),
		'x old': ( best( results[ label ], 'cpu' ) / old ).toFixed( 2 ),
		frame: best( results[ label ], 'interval' ).toFixed( 1 ),
		done: best( results[ label ], 'done' ).toFixed( 1 ),
		draws: results[ label ][ 0 ].draws,
		triangles: results[ label ][ 0 ].triangles,
		covered: ( results[ label ][ 0 ].covered * 100 ).toFixed( 2 ) + ' %',
		brightness: results[ label ][ 0 ].brightness.toFixed( 1 )
	} ] ) ) );

}

server.close();
