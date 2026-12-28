// node colors.mjs <case> <regex>: the first match of the values per draw, old and new, run-length encoded
import { readFileSync } from 'node:fs'; const [ a, b ] = [ 'va.json', 'vb.json' ].map( ( f ) => JSON.parse( readFileSync( f ) )[ process.argv[ 2 ] ] ); const re = new RegExp( process.argv[ 3 ] );
const enc = ( p ) => { const out = []; for ( const l of p.slice( 1 ) ) { const v = ( l.match( re ) ?? [ '-' ] )[ 0 ]; if ( out.at( - 1 )?.[ 0 ] === v ) out.at( - 1 )[ 1 ] ++; else out.push( [ v, 1 ] ); } return out.map( ( [ v, n ] ) => v + ' x' + n ).join( ', ' ); };
a.frames.forEach( ( f, i ) => f.passes.forEach( ( p, j ) => { const x = enc( p ), y = enc( b.frames[ i ].passes[ j ] ?? [] ); console.log( `f${ i } p${ j }`, x === y ? 'same ' + x : 'OLD ' + x + '\n      NEW ' + y ); } ) );
