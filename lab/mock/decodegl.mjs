// what every drawn instance reads on WebGL 2
import { createHash } from 'node:crypto'; import { canon } from './canon.mjs';
const hash = ( x ) => createHash( 'md5' ).update( typeof x === 'string' ? x : new Uint8Array( x.buffer ?? x, x.byteOffset ?? 0, x.byteLength ) ).digest( 'hex' ).slice( 0, 10 );
const show = ( v ) => Array.from( v, ( x ) => + x.toPrecision( 6 ) ).join( ' ' ); const cache = new WeakMap();
export const stats = { tableDraws: 0, plainDraws: 0 };
function parse( program ) {
	if ( cache.has( program ) ) return cache.get( program );
	const vs = program.shaders.find( ( x ) => /gl_Position/.test( x.code ) ).code, fs = program.shaders.find( ( x ) => ! /gl_Position/.test( x.code ) ).code; const main = ( c ) => c.slice( c.indexOf( 'void main()' ) ); const used = new Map();
	const norm = ( c ) => main( c ).replace( /\b(?:nodeUniform\d+|nodeVar\d+|nodeConst\d+|nodeVarying\d+|v_\w+)\b/g, ( n ) => ( used.has( n ) || used.set( n, 'v' + used.size ), used.get( n ) ) );
	const c = canon( main( fs ) ); const p = { fs: hash( c.text ), flips: c.uniforms, table: /nodeUniformFirstInstance/.test( vs ), normalUsed: /objectTableNormalMatrix/.test( vs ), shiftUsed: /nodeVar\d+\.w \)|\.w\b/.test( vs ) && /objectTable/.test( vs ) && /\* nodeVar\d+\.w/.test( vs ),
		world: vs.match( /cameraViewMatrix \* (nodeUniform\d+)/ )?.[ 1 ], normal: vs.match( /\( (nodeUniform\d+) \* normalLocal/ )?.[ 1 ], shift: null };
	if ( ! p.table ) { const m = vs.match( /sign\( cameraProjectionMatrix\[ 2u? \]\[ 2u? \] \) \) \* (\w+) \)/ ); if ( m ) p.shift = m[ 1 ]; }
	cache.set( program, p ); return p;
}
export function decodeDraw( { mode, count, first, instances, state, C } ) {
	const { program, vao } = state, p = parse( program ), values = [], flips = new Set(); let world = null, normal = null, shift = null;
	for ( const b of program.blocks ) { const u = state.ubo[ b.binding ]; for ( const f of b.fields ) { const v = new Float32Array( u.buffer.bytes.slice( f.offset, f.offset + f.size ).buffer ); if ( f.name === p.world ) world = v; else if ( f.name === p.normal ) normal = v; else if ( f.name === p.shift ) shift = v; else if ( p.flips.has( f.name ) ) flips.add( p.flips.get( f.name ) + ' ' + new Uint32Array( v.buffer )[ 0 ] ); else values.push( show( f.type === 'mat3' ? v.filter( ( _, i ) => i % 4 !== 3 ) : f.type === 'uint' || f.type === 'bool' ? new Uint32Array( v.buffer ) : v ) ); } }
	let table = null; for ( const u of program.uniforms ) if ( /ampler/.test( u.type ) ) { const unit = state.units[ u.location.value?.[ 0 ] ?? 0 ]; const t = unit?.[ { sampler2D: C.TEXTURE_2D, sampler2DShadow: C.TEXTURE_2D, samplerCube: C.TEXTURE_CUBE_MAP, samplerCubeShadow: C.TEXTURE_CUBE_MAP }[ u.type ] ?? C.TEXTURE_2D_ARRAY ]; if ( u.name === 'objectTable' ) table = t; else values.push( 'texture ' + ( t ? t.width + 'x' + t.height + ( t.deleted ? ' DELETED' : '' ) + ( t.tag ?? '' ) : 'MISSING' ) ); }
	for ( const f of flips ) values.push( 'flip ' + f.split( ' ' )[ 1 ] ); values.sort(); const geometry = hash( program.attributes.map( ( a ) => { const x = vao.attributes[ a.location ]; return a.name + ( x?.buffer ? ( x.buffer.deleted ? 'DELETED' : '' ) + hash( x.buffer.bytes ) + [ x.size, x.type, x.stride, x.offset, x.divisor ?? 0 ] : '-' ); } ).sort().join() + ( vao.index ? ( vao.index.deleted ? 'DELETED' : '' ) + hash( vao.index.bytes ) : '' ) + ( vao.deleted ? 'DELETED' : '' ) );
	const live = process.env.SETS ? effective( state.fixed ) : state.fixed; const fixed = hash( Object.keys( live ).sort().map( ( k ) => k + '=' + live[ k ] ).join() ); const out = []; const common = [ mode, count, first, geometry, fixed, p.fs, hash( values.join( '|' ) ) ].join( ' ' ); p.table ? stats.tableDraws ++ : stats.plainDraws ++;
	for ( let i = 0; i < instances; i ++ ) {
		if ( p.table ) { const row = program.byName.get( 'nodeUniformFirstInstance' ).location.value[ 0 ] + i; const o = ( Math.floor( row / 128 ) * table.width + ( row % 128 ) * 7 ) * 4; const r = table.data.subarray( o, o + 28 ); world = r.slice( 0, 16 ); normal = p.normalUsed ? Float32Array.from( r.slice( 16, 28 ), ( x, k ) => k % 4 === 3 ? 0 : x ) : null; shift = p.shiftUsed ? r.slice( 19, 20 ) : null; }
		else if ( normal ) normal = Float32Array.from( normal, ( x, k ) => k % 4 === 3 ? 0 : x );
		out.push( common + ' w ' + ( world ? hash( world ) + '(' + show( world.slice( 12, 15 ) ) + ')' : '-' ) + ' n ' + ( normal ? hash( normal ) : '-' ) + ' s ' + ( shift ? show( shift ) : '-' ) + ( process.env.SHOW ? '\n' + values.join( ' | ' ) + JSON.stringify( state.fixed ) : '' ) );
	}
	return out;
}

// the state that reaches the pixels: values of disabled tests do not, and a value that was never set is the default
const defaults = { depthFunc: '513', depthMask: 'true', cullFace: '1029', frontFace: '2305', colorMask: 'true,true,true,true', polygonOffset: '0,0', viewport: '0,0,1280,720' };
const dead = { 3042: [ 'blendFuncSeparate', 'blendFunc', 'blendEquation', 'blendEquationSeparate' ], 32823: [ 'polygonOffset' ], 2884: [ 'cullFace' ], 2960: [ 'stencilFunc', 'stencilOp', 'stencilMask' ], 2929: [ 'depthFunc', 'depthMask' ] };
export function effective( fixed ) { const f = { ...defaults, ...fixed }; for ( const c in dead ) if ( ! f[ c ] ) for ( const k of dead[ c ] ) delete f[ k ]; return f; }
