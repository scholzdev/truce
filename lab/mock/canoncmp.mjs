import { readFileSync } from 'node:fs'; import { canon } from './canon.mjs';
const mains = ( f ) => readFileSync( f, 'utf8' ).split( /^(?:====.*|----)$/m ).map( ( x ) => x.slice( Math.max( 0, x.search( /void main\(\)|fn main\(/ ) ) ) ).filter( ( x ) => /main\(/.test( x ) ).map( ( x ) => canon( x ).text );
const [ a, b ] = [ mains( process.argv[ 2 ] ), mains( process.argv[ 3 ] ) ]; const bad = a.findIndex( ( x, i ) => x !== b[ i ] ); console.log( process.argv[ 4 ], a.length, b.length, bad < 0 && a.length === b.length ? 'EQUAL' : 'DIFFERENT ' + bad );
if ( bad >= 0 ) { const x = a[ bad ], y = b[ bad ] ?? ''; let i = 0; while ( x[ i ] === y[ i ] ) i ++; console.log( '  old', x.slice( i - 80, i + 160 ), '\n  new', y.slice( i - 80, i + 160 ) ); }
