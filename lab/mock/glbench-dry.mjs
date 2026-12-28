// runs the page of glbench with a recording stand-in for WebGL: finds script errors and checks what every draw call would read
import { readFileSync } from 'node:fs';
const code = readFileSync( '/tmp/truce/glbench/glbench.html', 'utf8' ).match( /<script type="module">([\s\S]*)<\/script>/ )[ 1 ];
let S; const fresh = () => ( { attribute: [], uniforms: {}, ubo: null, vao: null, units: {}, unit: 0, bound: {}, draws: [], calls: {}, shaders: [], next: 1 } );
const special = {
	getParameter: ( p ) => ( { MAX_UNIFORM_BLOCK_SIZE: 65536, UNIFORM_BUFFER_OFFSET_ALIGNMENT: 256 } )[ p ] ?? 'stand-in', getExtension: () => ( {} ), getError: () => 0, getShaderParameter: () => true, getProgramParameter: () => true,
	shaderSource: ( s, c ) => S.shaders.push( c ), createBuffer: () => ( { data: null } ), bindBuffer: ( t, b ) => { S.bound[ t ] = b; }, bufferData: ( t, d ) => { S.bound[ t ].data = d; }, createVertexArray: () => ( { id: S.next ++ } ), bindVertexArray: ( v ) => { S.vao = v; },
	createTexture: () => ( {} ), activeTexture: ( u ) => { S.unit = u - 1000; }, bindTexture: ( t, x ) => { S.units[ S.unit ] = x; }, texStorage2D: ( t, l, f, w, h ) => { Object.assign( S.units[ S.unit ], { w, h } ); }, texSubImage2D: ( t, l, x, y, w, h, f, ty, d ) => { if ( d.length !== w * h * 4 ) throw new Error( 'texture size ' + d.length + ' ' + w + 'x' + h ); S.units[ S.unit ].data = d; },
	getUniformLocation: ( p, n ) => S.shaders.some( ( c ) => new RegExp( `uniform \\w+ ${ n };` ).test( c ) ) ? n : null, getUniformBlockIndex: () => 0,
	uniform1i: ( l, v ) => { if ( l === null ) throw new Error( 'no sampler' ); S.uniforms[ l ] = v; }, uniform1ui: ( l, v ) => { if ( l === null ) throw new Error( 'no index' ); S.uniforms[ l ] = v; }, uniform4fv: ( l, v ) => { if ( l === null ) throw new Error( 'no value' ); S.uniforms[ l ] = v; }, uniformMatrix4fv: () => {},
	vertexAttribI4ui: ( l, v ) => { S.attribute[ l ] = v; }, bindBufferBase: ( t, i, b ) => { S.ubo = [ b, 0, b.data.byteLength ]; }, bindBufferRange: ( t, i, b, o, s ) => { if ( o + s > b.data.byteLength || o % 256 ) throw new Error( 'range' ); S.ubo = [ b, o, s ]; },
	readPixels: ( x, y, w, h, f, t, p ) => p.fill( 100 ),
	drawElements: () => { const fs = S.shaders[ 1 ], index = /in uint drawIndex/.test( S.shaders[ 0 ] ) ? S.attribute[ 2 ] : S.uniforms.drawIndex; let m;
		if ( /values\[ 4 \]/.test( fs ) ) m = new Float32Array( S.ubo[ 0 ].data.buffer, S.ubo[ 0 ].data.byteOffset + S.ubo[ 1 ], 16 ); else if ( /values\[ 4096 \]/.test( fs ) ) m = new Float32Array( S.ubo[ 0 ].data.buffer, ( index & 255 ) * 256, 16 ); else if ( /materials/.test( fs ) ) m = S.units[ S.uniforms.materials ].data.subarray( index * 16, index * 16 + 16 ); else if ( /value0/.test( fs ) ) m = [ 0, 1, 2, 3 ].flatMap( ( k ) => [ ...S.uniforms[ 'value' + k ] ] ); else m = [];
		S.draws.push( index + ' ' + S.vao.id + ' ' + Array.from( m ).join() ); }
};
const gl = new Proxy( {}, { get: ( _, name ) => name === 'TEXTURE0' ? 1000 : /^[A-Z]/.test( name ) ? name : ( ...a ) => { S.calls[ name ] = ( S.calls[ name ] ?? 0 ) + 1; return special[ name ]?.( ...a ) ?? {}; } } );
globalThis.window = {}; globalThis.document = { createElement: () => ( { getContext: () => gl } ), body: { append() {} } }; globalThis.requestAnimationFrame = ( f ) => setTimeout( f, 0 );
await import( 'data:text/javascript,' + encodeURIComponent( code ) );
const first = {};
for ( const shared of [ false, true ] ) for ( const key of Object.keys( window.titles ) ) {
	S = fresh(); const r = await window.measure( key, shared, 1, 2 ); const frame = S.draws.slice( - 3000 ); first[ shared ] ??= frame; const want = key === 'h' ? first[ shared ].map( ( l ) => l.split( ' ' ).slice( 0, 2 ).join( ' ' ) + ' ' ) : first[ shared ];
	const four = Object.fromEntries( Object.entries( S.calls ).filter( ( [ k ] ) => /^(uniform1ui|uniform4fv|bindBuffer(Base|Range)|vertexAttribI4ui|drawElements|bindVertexArray)$/.test( k ) ).map( ( [ k, v ] ) => [ k, + ( v / 4 ).toFixed( 1 ) ] ) );
	console.log( key, shared ? 'shared' : 'own   ', 'draws', S.draws.length / 4, 'materials', new Set( frame.map( ( l ) => l.split( ' ' )[ 2 ] ) ).size, frame.every( ( l, i ) => l === want[ i ] ) ? 'same values as (a)' : 'DIFFERENT', JSON.stringify( four ), r.covered );
	if ( ! shared && process.argv[ 2 ]?.includes( key ) ) console.log( S.shaders.join( '\n------\n' ) );
}
