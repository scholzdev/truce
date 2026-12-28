// what the shaders of one submitted pass would read, one entry per drawn instance
import { createHash } from 'node:crypto'; import { canon } from './canon.mjs';
const hash = ( data ) => createHash( 'md5' ).update( data ).digest( 'hex' ).slice( 0, 10 );
const layoutOf = { f32: [ 4, 4 ], i32: [ 4, 4 ], u32: [ 4, 4 ], 'vec2<f32>': [ 8, 8 ], 'vec2<i32>': [ 8, 8 ], 'vec2<u32>': [ 8, 8 ], 'vec3<f32>': [ 12, 16 ], 'vec4<f32>': [ 16, 16 ], 'vec4<u32>': [ 16, 16 ], 'mat3x3<f32>': [ 48, 16 ], 'mat4x4<f32>': [ 64, 16 ] };
const sizeOf = ( type ) => { const a = type.match( /^array< (.*), (\d+) >$/ ); if ( a ) { const [ size, align ] = layoutOf[ a[ 1 ] ]; return [ Math.max( 16, Math.ceil( size / align ) * align ) * a[ 2 ], 16 ]; } return layoutOf[ type ]; };
const parsed = new Map();
function parse( code ) {
	let p = parsed.get( code ); if ( p ) return p;
	p = { bindings: [], code };
	for ( const [ , body, binding, group, name ] of code.matchAll( /struct \w+Struct \{([^}]*)\};\s*@binding\( (\d+) \) @group\( (\d+) \)\s*var<uniform> (\w+) :/g ) ) {
		let offset = 0; const fields = [];
		for ( const line of body.split( ',\n' ) ) { const m = line.match( /(\w+) : (.*)$/m ); if ( ! m ) continue; const l = sizeOf( m[ 2 ].trim() ); if ( ! l ) throw new Error( 'layout ' + m[ 2 ] ); offset = Math.ceil( offset / l[ 1 ] ) * l[ 1 ]; fields.push( { name: m[ 1 ], type: m[ 2 ].trim(), offset, size: l[ 0 ] } ); offset += l[ 0 ]; }
		p.bindings.push( { kind: 'struct', name, binding: + binding, group: + group, fields } );
	}
	for ( const [ , binding, group, name, type ] of code.matchAll( /@binding\( (\d+) \) @group\( (\d+) \)\s*var (\w+) : (texture_\w+(?:<[^>]*>)?)/g ) ) p.bindings.push( { kind: 'texture', name, binding: + binding, group: + group, type } );
	const main = code.slice( code.search( /@(vertex|fragment)/ ) );
	const used = new Map(); const used2 = new Map();
	p.body = canon( main.replace( /\b(object|render)\.(\w+)/g, ( _, g, n ) => 'uniforms.' + ( n.startsWith( 'nodeUniform' ) ? ( used.has( n ) || used.set( n, 'u' + used.size ), used.get( n ) ) : n ) ) ).text;
	p.shift = /cameraProjectionMatrix\[ 3u \]\[ 2u \] \* /.test( main );
	p.shiftName = main.match( /cameraProjectionMatrix\[ 3u \]\[ 2u \] \* object\.(\w+)/ )?.[ 1 ];
	p.table = p.bindings.find( ( b ) => b.kind === 'texture' && b.name === 'objectTable' );
	parsed.set( code, p ); return p;
}
const floats = ( bytes, offset, size ) => new Float32Array( bytes.buffer.slice( bytes.byteOffset + offset, bytes.byteOffset + offset + size ) );
const bits = ( a ) => Buffer.from( a.buffer, a.byteOffset, a.byteLength ).toString( 'hex' );
const show = ( a ) => Array.from( a, ( v ) => + v.toPrecision( 6 ) ).join( ' ' );
export const stats = { tableDraws: 0, plainDraws: 0, instancesInTable: 0 };
export function decode( pass, { names = null } = {} ) {
	const out = []; const d = pass.descriptor;
	const target = [ ...( d.colorAttachments ?? [] ).map( ( a ) => a.view?.texture?.label + ':' + ( a.view?.d?.baseArrayLayer ?? 0 ) + a.loadOp ), 'depth ' + ( d.depthStencilAttachment?.view?.texture?.label ?? '-' ) ].join( ',' );
	out.push( 'PASS ' + target );
	for ( const draw of pass.draws ) {
		if ( ! draw.pipeline.d.layout?.bindGroupLayouts ) { out.push( 'INTERNAL ' + draw.n ); continue; }
		const vs = parse( draw.pipeline.d.vertex.module.code ); const fs = draw.pipeline.d.fragment ? parse( draw.pipeline.d.fragment.module.code ) : null;
		const get = ( b ) => draw.groups[ b.group ].entries[ b.binding ].resource;
		for ( const [ i, g ] of draw.groups.entries() ) if ( g && draw.pipeline.d.layout.bindGroupLayouts[ i ] && g.layout !== draw.pipeline.d.layout.bindGroupLayouts[ i ] && JSON.stringify( g.layout ) !== JSON.stringify( draw.pipeline.d.layout.bindGroupLayouts[ i ] ) ) out.push( 'LAYOUT MISMATCH ' + g.label );
		const { primitive, depthStencil, fragment, multisample } = draw.pipeline.d;
		const state = hash( JSON.stringify( [ primitive, depthStencil, fragment?.targets, multisample ] ) );
		const geometry = hash( Buffer.concat( [ ...draw.vertex.map( ( b ) => b.destroyed ? Buffer.from( 'DESTROYED' ) : Buffer.from( b.bytes.buffer ) ), draw.index ? Buffer.from( draw.index.bytes.buffer ) : Buffer.alloc( 0 ) ] ) );
		const values = []; let world = null, normal = null, shift = null;
		const seen = new Set();
		for ( const p of [ vs, fs ] ) if ( p ) for ( const b of p.bindings ) {
			const key = b.group + ':' + b.binding; if ( seen.has( key ) ) continue; seen.add( key );
			if ( b.kind === 'struct' ) {
				const { buffer } = get( b ); if ( buffer.destroyed ) out.push( 'DESTROYED BUFFER ' + b.name );
				for ( const f of b.fields ) {
					const v = floats( buffer.bytes, f.offset, f.size );
					if ( b.name === 'object' && f.name === vs.shiftName ) shift = v;
					else if ( b.name === 'object' && f.type === 'mat4x4<f32>' && new RegExp( `cameraViewMatrix \\* object\\.${ f.name }\\b` ).test( vs.code ) ) world = v;
					else if ( b.name === 'object' && f.type === 'mat3x3<f32>' && new RegExp( `object\\.${ f.name } \\* normalLocal` ).test( vs.code ) ) normal = v;
					else values.push( show( f.type.startsWith( 'mat3' ) ? v.filter( ( _, i ) => i % 4 !== 3 ) : v ) );
				}
			} else if ( b !== p.table && ! ( b.name === 'objectTable' ) ) {
				const { texture } = get( b ); if ( texture.destroyed ) out.push( 'DESTROYED TEXTURE ' + texture.label );
				values.push( 'texture ' + texture.label + ' ' + texture.width + 'x' + texture.height + ( texture._bytes && texture.width < 64 ? ' ' + hash( texture._bytes ) : '' ) );
			}
		}
		values.sort();
		const common = [ draw.n, draw.first, geometry, state, hash( ( fs?.body ?? '' ) ), hash( values.join( '|' ) ) ].join( ' ' );
		if ( process.env.SHOW ) out.push( 'VALUES ' + values.join( ' | ' ) + '\n' + fs?.body );
		const inTable = vs.table !== undefined;
		if ( inTable ) { stats.tableDraws ++; stats.instancesInTable += draw.instances; } else stats.plainDraws ++;
		if ( ! inTable && draw.firstInstance !== 0 ) out.push( 'FIRST INSTANCE WITHOUT TABLE' );
		for ( let i = 0; i < draw.instances; i ++ ) {
			if ( inTable ) {
				const { texture } = get( vs.table ); if ( texture.destroyed ) out.push( 'DESTROYED TABLE' );
				const row = draw.firstInstance + i, per = 7 * 16, width = texture.width * 16;
				const at = Math.floor( row / 128 ) * width + ( row % 128 ) * per;
				const r = floats( texture.bytes, at, per );
				world = r.slice( 0, 16 ); normal = /tableNormal|mat3x3/.test( vs.body ) ? Float32Array.from( { length: 12 }, ( _, k ) => k % 4 === 3 ? 0 : r[ 16 + k ] ) : null; shift = vs.shift ? r.slice( 19, 20 ) : null;
			}
			const m = [ world, normal, shift ].map( ( a ) => a ? bits( a ) : '-' );
			out.push( ( names?.( world ) ?? '' ) + common + ' w ' + ( world ? hash( m[ 0 ] ) + '(' + show( world.slice( 12, 15 ) ) + ')' : '-' ) + ' n ' + ( normal ? hash( bits( Float32Array.from( normal, ( v, k ) => k % 4 === 3 ? 0 : v ) ) ) : '-' ) + ' s ' + m[ 2 ] + ( process.env.VALUES ? ' ' + values.join( '|' ) : '' ) );
		}
	}
	return out;
}
