// brings two shaders with the same math to the same text: constants are inlined, the flip flags of one texture count as one, names follow the order of use
const names = /\b(?:nodeUniform\d+(?:_sampler)?|nodeVar\d+|nodeConst\d+|nodeVarying\d+|v_\w+)\b/g;
export function canon( c ) {
	for ( let m; m = c.match( /[ \t]*(?:let|const \w+|vec[234]|float|int|uint|bool|mat[34]) (nodeConst\d+) = ([^;]*);\n?/ ); ) { const at = m.index, tail = c.slice( at + m[ 0 ].length ); const next = tail.search( new RegExp( `\\b${ m[ 1 ] } = ` ) ); const end = next < 0 ? tail.length : next; /* another block can declare the name again */ const rest = tail.slice( 0, end ).replace( new RegExp( `\\b${ m[ 1 ] }\\b`, 'g' ), () => m[ 2 ] ) + tail.slice( end ); c = c.slice( 0, at ) + rest; }
	// nodeVarN = bool( nodeUniformM ); ... if ( nodeVarN ) { flip } else { } ... texture( nodeUniformT, ... ) 
	const flags = new Map(); for ( const m of c.matchAll( /(nodeVar\d+) = bool\( (nodeUniform\d+) \);/g ) ) flags.set( m[ 1 ], m[ 2 ] ); const uniforms = new Map(); // flag uniform -> texture
	for ( const m of c.matchAll( /if \( (nodeVar\d+) \) \{[^}]*\} else \{[^}]*\}[^;]*?\btexture\w*\( (nodeUniform\d+)/g ) ) if ( flags.has( m[ 1 ] ) ) { uniforms.set( flags.get( m[ 1 ] ), m[ 2 ] ); c = c.replace( new RegExp( `\\b${ m[ 1 ] } = bool\\( nodeUniform\\d+ \\);\\s*`, 'g' ), '' ).replace( new RegExp( `\\b${ m[ 1 ] }\\b`, 'g' ), 'flip_' + m[ 2 ] ); }
	const used = new Map(); const text = c.replace( /flip_(nodeUniform\d+)/g, ( _, n ) => 'flip ' + n ).replace( names, ( n ) => ( used.has( n ) || used.set( n, 'v' + used.size ), used.get( n ) ) ).replace( /\s+/g, ' ' );
	return { text, uniforms };
}
