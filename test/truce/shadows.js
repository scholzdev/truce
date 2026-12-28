// Usage: node test/truce/shadows.js [folder of another version of three.js or Truce] [part of a row name]
// Shadow maps that are not drawn every frame, against the same pictures with a map that is. The other folder needs
// build and examples/jsm.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer';

const here = import.meta.dirname;
const [ , , other, filter = '' ] = process.argv;

const roots = { truce: resolve( here, '../..' ) };
if ( other ) roots.other = resolve( other );

const server = http.createServer( async ( request, response ) => {

	const [ , root, file ] = request.url.match( /^\/(truce|other)\/((?:build|examples\/jsm)\/[\w./-]+)$/ ) ?? [];
	const read = ( name ) => readFile( root && ! file.includes( '..' ) ? join( roots[ root ], name ) : join( here, 'shadows.html' ) );
	const body = await read( file ).catch( () => read( file.replace( 'build/truce.', 'build/three.' ) ) ).catch( () => null ); // the files of three.js have other names
	response.writeHead( body ? 200 : 404, { 'content-type': root ? 'text/javascript' : 'text/html' } ).end( body );

} );

await new Promise( ( done ) => server.listen( 0, '127.0.0.1', done ) );

const browser = await puppeteer.launch( { headless: true, args: [ '--enable-unsafe-webgpu', '--use-angle=metal' ] } );

async function measure( build, name, input ) {

	const page = await browser.newPage();
	const messages = new Set();
	page.on( 'pageerror', ( error ) => messages.add( error.message ) );
	page.on( 'console', ( message ) => [ 'error', 'warn' ].includes( message.type() ) && messages.add( message.text() ) );
	await page.goto( `http://127.0.0.1:${ server.address().port }/?build=${ build }` );

	try {

		await page.waitForFunction( 'window.ready', { timeout: 15000 } );
		return { ...await page.evaluate( ( name, input ) => window[ name ]( input ), name, input ), messages: [ ...messages ].join( ' | ' ).slice( 0, 300 ) };

	} catch ( error ) {

		return { failed: [ error.message.split( '\n' )[ 0 ], ...messages ].join( ' | ' ).slice( 0, 400 ) };

	} finally {

		await page.close();

	}

}

const percent = ( value ) => ( value * 100 ).toFixed( 2 ) + ' %';

async function table( title, name, cases, print ) {

	const rows = {};

	for ( const [ label, input ] of cases ) {

		if ( label.includes( filter ) === false ) continue;

		for ( const [ backend, forceWebGL ] of [[ 'webgpu', false ], [ 'webgl2', true ]] ) {

			const row = rows[ `${ label } (${ backend })` ] = {};

			for ( const build of Object.keys( roots ).reverse() ) {

				const result = await measure( build, name, { ...input, forceWebGL } );
				row[ build ] = result.failed ?? print( result ) + ( result.messages && ' ! ' + result.messages );

			}

		}

	}

	console.log( `\n${ title }` );
	console.table( rows );

}

try {

	await table( 'A moving object, its shadow map drawn every 5th frame: wrong pixels', 'measureHeld', [
		[ 'box', { scene: 'moving' } ],
		[ 'box, normalBias', { scene: 'moving', params: { normalBias: 0.05 } } ],
		[ 'box, 5 km from the origin, high precision', { scene: 'moving', params: { far: 5000 }, highPrecision: true } ],
		[ 'box, VSMShadowMap', { scene: 'moving', shadowType: 'VSMShadowMap' } ],
		[ 'box without a shadow of its own, under a roof', { scene: 'moving', params: { roof: true } } ],
		[ 'box that stops', { scene: 'moving', params: { stop: 3 } } ],
		[ 'instances', { scene: 'moving', params: { what: 'instanced' } } ],
		[ 'instances, high precision', { scene: 'moving', params: { what: 'instanced' }, highPrecision: true } ],
		[ 'batch', { scene: 'moving', params: { what: 'batched' } } ],
		[ 'skinned mesh', { scene: 'moving', params: { what: 'skinned' } } ],
		[ 'spot light', { scene: 'moving', params: { light: 'spot' } } ],
		[ 'point light', { scene: 'moving', params: { light: 'point' } } ],
		[ 'TileShadowNode', { scene: 'moving', params: { light: 'tiles' } } ],
		[ 'CSMShadowNode', { scene: 'moving', params: { light: 'cascades' } } ],
		[ 'SunLight', { scene: 'moving', params: { light: 'sun' } } ],
		[ 'boat with shadows on its deck', { scene: 'boat' } ],
		[ 'boat, map drawn every frame, exact colors', { scene: 'boat', hold: 1, tolerance: 0 } ],
		[ 'boat stands, camera turns', { scene: 'boat', params: { still: true }, frames: 30, tolerance: 0 } ]
	], ( { worst, mean } ) => `${ percent( mean ) }, worst ${ percent( worst ) }` );

	await table( 'A shadow on the ground, a map requested every 5th frame: most wrong pixels in a picture', 'measureLate', [
		[ 'aircraft at 200 km/h', { scene: 'flight' } ],
		[ 'aircraft, spot light', { scene: 'flight', params: { light: 'spot' } } ],
		[ 'aircraft, point light', { scene: 'flight', params: { light: 'point' } } ],
		[ 'aircraft, TileShadowNode', { scene: 'flight', params: { light: 'tiles' } } ],
		[ 'aircraft, CSMShadowNode', { scene: 'flight', params: { light: 'cascades' } } ],
		[ 'aircraft, SunLight', { scene: 'flight', params: { light: 'sun' } } ],
		[ 'instances', { scene: 'flight', params: { what: 'instanced', height: 40, altitude: 5, speed: 0.4 } } ],
		[ 'batch', { scene: 'flight', params: { what: 'batched', height: 40, altitude: 5, speed: 0.4 } } ],
		[ 'skinned mesh', { scene: 'flight', params: { what: 'skinned', height: 40, altitude: 2, speed: 0.4 } } ],
		[ 'aircraft appears and vanishes', { scene: 'flight', params: { speed: 0, appears: 7, vanishes: 13 } } ],
		[ 'the sun moves', { scene: 'flight', params: { speed: 0, sunSpeed: 1 } } ],
		[ 'a spot light turns', { scene: 'flight', params: { light: 'spot', speed: 0, lightTurn: 4 } } ],
		[ 'aircraft flies through a shadow', { scene: 'flight', params: { roof: true } } ],
		[ 'aircraft at 20 km/h', { scene: 'flight', params: { speed: 0.093 } } ],
		[ 'aircraft at 1 km/h', { scene: 'flight', params: { speed: 0.005 } } ],
		[ 'aircraft out of view', { scene: 'flight', params: { away: 300 } } ],
		[ 'everything stands, camera turns', { scene: 'flight', params: { speed: 0, turn: 0.1 } } ]
	], ( { worst, maps, frames } ) => `${ worst }, ${ maps } maps in ${ frames } frames` );

} finally {

	await browser.close();
	server.close();

}
