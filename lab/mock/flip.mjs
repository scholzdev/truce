// node flip.mjs <old shaders> <new shaders>: equal main functions if a flag that is read from a second uniform for the same texture counts as the first one?
import { readFileSync } from 'node:fs';
const mains = ( f ) => readFileSync( f, 'utf8' ).split( /^(?:====.*|----)$/m ).filter( ( x ) => x.includes( 'void main()' ) ).map( ( x ) => x.slice( x.indexOf( 'void main()' ) ) );
const lookup = /if \( (nodeVar\d+) \) \{\s+nodeVar\d+ = nodeVar\d+;\s+nodeVar\d+ = vec2\([^;]*;\s+\} else \{[^}]*\}\s+\w+ = textureLod\( (nodeUniform\d+), /g;
const norm = ( c ) => { const first = new Map(); for ( const m of c.matchAll( lookup ) ) { if ( ! first.has( m[ 2 ] ) ) first.set( m[ 2 ], m[ 1 ] ); else if ( first.get( m[ 2 ] ) !== m[ 1 ] ) { c = c.replace( new RegExp( `\\s*${ m[ 1 ] } = bool\\( nodeUniform\\d+ \\);` ), '' ).replaceAll( new RegExp( `\\b${ m[ 1 ] }\\b`, 'g' ), first.get( m[ 2 ] ) ); norm.merged = ( norm.merged ?? 0 ) + 1; } }
	const used = new Map(); return c.replace( /\b(?:nodeUniform\d+|nodeVar\d+|nodeConst\d+|nodeVarying\d+|v_\w+)\b/g, ( n ) => ( used.has( n ) || used.set( n, 'v' + used.size ), used.get( n ) ) ).replace( /\n\s*\n/g, '\n' ); };
const a = mains( process.argv[ 2 ] ).map( norm ), merged = norm.merged ?? 0; norm.merged = 0; const b = mains( process.argv[ 3 ] ).map( norm );
console.log( a.length, b.length, 'mains, equal', a.filter( ( x, i ) => x === b[ i ] ).length, 'merged flags old', merged, 'new', norm.merged );
