// node prof.mjs <file.cpuprofile> [n]: self and total time per function
import { readFileSync } from 'node:fs';
const p = JSON.parse( readFileSync( process.argv[ 2 ] ) ); const n = Number( process.argv[ 3 ] || 30 );
const byId = new Map( p.nodes.map( ( x ) => [ x.id, x ] ) ); const self = new Map(), total = new Map();
const parent = new Map(); for ( const x of p.nodes ) for ( const c of x.children || [] ) parent.set( c, x.id );
const key = ( x ) => x.callFrame.functionName + ' ' + x.callFrame.url.split( '/' ).pop() + ':' + x.callFrame.lineNumber;
let all = 0;
p.samples.forEach( ( id, i ) => { const d = p.timeDeltas[ i ] / 1000; const stack = new Set(); let x = id; while ( x ) { stack.add( key( byId.get( x ) ) ); x = parent.get( x ); } if ( ! [ ...stack ].some( ( s ) => s.startsWith( 'measured ' ) ) ) return; all += d; const k = key( byId.get( id ) ); self.set( k, ( self.get( k ) || 0 ) + d ); for ( const s of stack ) total.set( s, ( total.get( s ) || 0 ) + d ); } );
console.log( 'measured', all.toFixed( 0 ), 'ms' );
const show = ( m ) => [ ...m ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, n ).map( ( [ k, v ] ) => ( v / all * 100 ).toFixed( 1 ).padStart( 6 ) + '% ' + k );
const a = show( self ), b = show( total ); for ( let i = 0; i < n; i ++ ) console.log( ( a[ i ] || '' ).slice( 0, 62 ).padEnd( 64 ), ( b[ i ] || '' ).slice( 0, 66 ) );
