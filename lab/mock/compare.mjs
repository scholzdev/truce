// node compare.mjs old.json new.json: the instance sequences must be equal
import { readFileSync } from 'node:fs';
const [ a, b ] = process.argv.slice( 2 ).map( ( f ) => JSON.parse( readFileSync( f ) ) ); let bad = 0, good = 0;
for ( const name in b ) {
	if ( a[ name ]?.failed || b[ name ].failed ) { console.log( name, a[ name ]?.failed ? 'old failed' : '', b[ name ].failed ? 'NEW FAILED' : '' ); bad ++; continue; }
	const flat = ( r ) => r.frames.flatMap( ( f, i ) => [ 'FRAME ' + i + ' triangles ' + f.triangles, ...f.passes.flat() ] );
	const x = flat( a[ name ] ), y = flat( b[ name ] ); let i = 0; let frame = '';
	while ( i < x.length && x[ i ] === y[ i ] ) { if ( x[ i ].startsWith( 'FRAME' ) || x[ i ].startsWith( 'PASS' ) ) frame += '\n   ' + x[ i ]; i ++; }
	if ( i < x.length || x.length !== y.length || b[ name ].errors.length ) { bad ++; let n = 0; for ( let k = 0; k < Math.max( x.length, y.length ); k ++ ) if ( x[ k ] !== y[ k ] ) n ++; console.log( name, 'DIFFERS at', i, 'of', x.length, y.length, 'lines', n, b[ name ].errors[ 0 ] ?? '', frame.split( '\n' ).slice( - 2 ).join( '\n' ), '\n  old', x[ i ], '\n  new', y[ i ] ); } else good ++;
}
console.log( 'equal', good, 'different', bad );

