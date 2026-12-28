// a WebGL 2 context that records and counts every call but draws nothing
import { readFileSync } from 'node:fs';
const { c: C, m: METHODS } = JSON.parse( readFileSync( new URL( 'glnames.json', import.meta.url ) ) );
const TYPES = { float: 'FLOAT', vec2: 'FLOAT_VEC2', vec3: 'FLOAT_VEC3', vec4: 'FLOAT_VEC4', int: 'INT', uint: 'UNSIGNED_INT', bool: 'BOOL', ivec2: 'INT_VEC2', ivec3: 'INT_VEC3', ivec4: 'INT_VEC4', uvec2: 'UNSIGNED_INT_VEC2', uvec3: 'UNSIGNED_INT_VEC3', uvec4: 'UNSIGNED_INT_VEC4', mat2: 'FLOAT_MAT2', mat3: 'FLOAT_MAT3', mat4: 'FLOAT_MAT4', sampler2D: 'SAMPLER_2D', samplerCube: 'SAMPLER_CUBE', sampler3D: 'SAMPLER_3D', sampler2DArray: 'SAMPLER_2D_ARRAY', sampler2DShadow: 'SAMPLER_2D_SHADOW', samplerCubeShadow: 'SAMPLER_CUBE_SHADOW', sampler2DArrayShadow: 'SAMPLER_2D_ARRAY_SHADOW', isampler2D: 'INT_SAMPLER_2D', usampler2D: 'UNSIGNED_INT_SAMPLER_2D' };
const SIZES = { float: [ 4, 4 ], int: [ 4, 4 ], uint: [ 4, 4 ], bool: [ 4, 4 ], vec2: [ 8, 8 ], ivec2: [ 8, 8 ], uvec2: [ 8, 8 ], vec3: [ 12, 16 ], ivec3: [ 12, 16 ], uvec3: [ 12, 16 ], vec4: [ 16, 16 ], ivec4: [ 16, 16 ], uvec4: [ 16, 16 ], mat3: [ 48, 16 ], mat4: [ 64, 16 ] };
export function preprocess( source ) {
	const defines = new Map(), out = [], stack = []; let on = true;
	const test = ( e ) => { e = e.replace( /\/\/.*$/, '' ).replace( /defined\s*\(?\s*(\w+)\s*\)?/g, ( _, n ) => defines.has( n ) ? '1' : '0' ).replace( /\b[A-Za-z_]\w*\b/g, ( n ) => defines.get( n ) || '0' ); return !! ( 0, eval )( e ); };
	for ( const line of source.replace( /\/\*[^]*?\*\//g, '' ).split( '\n' ) ) {
		const m = line.match( /^\s*#\s*(\w+)\s*(.*)$/ );
		if ( ! m ) { if ( on ) out.push( line.replace( /\/\/.*$/, '' ) ); continue; }
		const [ , d, rest ] = m;
		if ( d === 'ifdef' || d === 'ifndef' || d === 'if' ) { stack.push( { parent: on, done: false } ); const v = d === 'if' ? on && test( rest ) : defines.has( rest.trim().split( /\s/ )[ 0 ] ) === ( d === 'ifdef' ); on = on && v; stack.at( - 1 ).done = v; }
		else if ( d === 'elif' ) { const s = stack.at( - 1 ); const v = s.parent && ! s.done && test( rest ); on = v; s.done = s.done || v; }
		else if ( d === 'else' ) { const s = stack.at( - 1 ); on = s.parent && ! s.done; s.done = true; }
		else if ( d === 'endif' ) on = stack.pop().parent;
		else if ( d === 'define' && on ) { const [ , n, v ] = rest.match( /^(\w+)\s*(.*)$/ ); defines.set( n, v.trim() ); out.push( line ); }
		else if ( d === 'undef' && on ) defines.delete( rest.trim() );
	}
	let code = out.join( '\n' ); for ( const [ n, v ] of defines ) if ( /^\d+$/.test( v ) ) code = code.replace( new RegExp( `\\b${ n }\\b(?!\\s+\\d+$)`, 'gm' ), v );
	return code;
}
const uses = ( code, name ) => ( code.match( new RegExp( `\\b${ name }\\b`, 'g' ) ) || [] ).length > 1;
function reflect( program ) {
	const uniforms = new Map(), blocks = new Map(), attributes = [];
	for ( const shader of program.shaders ) {
		const code = shader.code = preprocess( shader.source ), structs = {};
		for ( const [ , n, b ] of code.matchAll( /struct (\w+)\s*\{([^}]*)\}/g ) ) structs[ n ] = [ ...b.matchAll( /(\w+)\s+(\w+)\s*;/g ) ].map( ( m ) => [ m[ 1 ], m[ 2 ] ] );
		for ( const [ , n, body, instance ] of code.matchAll( /uniform\s+(\w+)\s*\{([^}]*)\}\s*(\w*)\s*;/g ) ) {
			let offset = 0; const fields = [];
			for ( const [ , type, name, , count ] of body.matchAll( /(?:highp|mediump|lowp)?\s*(\w+)\s+(\w+)\s*(\[\s*(\d+)\s*\])?\s*;/g ) ) { const [ size, align ] = SIZES[ type ]; const stride = count ? Math.ceil( size / 16 ) * 16 : size; offset = Math.ceil( offset / ( count ? 16 : align ) ) * ( count ? 16 : align ); fields.push( { type, name, offset, size: count ? stride * count : size } ); offset += count ? stride * count : size; }
			blocks.set( n, { name: n, fields, size: Math.ceil( offset / 16 ) * 16, index: blocks.has( n ) ? blocks.get( n ).index : blocks.size, binding: 0 } );
		}
		for ( const [ , type, name, , count ] of code.replace( /\{[^{}]*\}/g, ( m ) => m ).matchAll( /^\s*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*(\[\s*(\d+)\s*\])?\s*;/gm ) ) {
			if ( ! uses( code, name ) ) continue;
			const n = count ? Number( count ) : 1; if ( n === 0 ) continue;
			if ( structs[ type ] ) for ( let i = 0; i < n; i ++ ) for ( const [ t, f ] of structs[ type ] ) uniforms.set( `${ name }${ count ? `[${ i }]` : '' }.${ f }`, { type: t, size: 1 } );
			else uniforms.set( count ? name + '[0]' : name, { type, size: n } );
		}
		if ( shader.type === C.VERTEX_SHADER ) for ( const [ , loc, type, name ] of code.matchAll( /^\s*(?:layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*)?(?:in|attribute)\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*;/gm ) ) if ( uses( code, name ) ) attributes.push( { name, type, size: 1, location: loc !== undefined ? Number( loc ) : - 1 } );
	}
	let next = 0; for ( const a of attributes ) if ( a.location < 0 ) { while ( attributes.some( ( b ) => b.location === next ) ) next ++; a.location = next; next += a.type === 'mat4' ? 4 : 1; }
	Object.assign( program, { uniforms: [ ...uniforms ].map( ( [ name, u ] ) => ( { name, ...u, location: { name, type: u.type, program, value: undefined } } ) ), blocks: [ ...blocks.values() ], attributes } );
	program.byName = new Map( program.uniforms.map( ( u ) => [ u.name, u ] ) ); for ( const u of program.uniforms ) if ( u.name.endsWith( '[0]' ) ) program.byName.set( u.name.slice( 0, - 3 ), u );
}
export function createGL( { onDraw = null } = {} ) {
	const counts = {}; const proto = {}; Object.assign( proto, C );
	const state = { program: null, buffers: new Map(), ubo: [], units: [], unit: C.TEXTURE0, vao: null, defaultVAO: { attributes: [], index: null }, framebuffer: null };
	state.vao = state.defaultVAO;
	for ( const name of METHODS ) proto[ name ] = () => {};
	const kinds = [ 'Buffer', 'Framebuffer', 'Program', 'Renderbuffer', 'Shader', 'Texture', 'Query', 'Sampler', 'TransformFeedback', 'VertexArray' ];
	for ( const k of kinds ) { proto[ 'create' + k ] = ( type ) => ( { kind: k, type, shaders: [], attributes: [], index: null } ); proto[ 'is' + k ] = ( o ) => o?.kind === k; proto[ 'delete' + k ] = ( o ) => { if ( o ) o.deleted = true; }; }
	const parameters = { VERSION: 'WebGL 2.0', SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00', VENDOR: 'mock', RENDERER: 'mock', MAX_TEXTURE_IMAGE_UNITS: 16, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_SIZE: 16384, MAX_CUBE_MAP_TEXTURE_SIZE: 16384, MAX_ARRAY_TEXTURE_LAYERS: 2048, MAX_VERTEX_ATTRIBS: 16, MAX_VERTEX_UNIFORM_VECTORS: 1024, MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_VARYING_VECTORS: 30, MAX_SAMPLES: 4, SAMPLES: 0, MAX_UNIFORM_BUFFER_BINDINGS: 72, MAX_UNIFORM_BLOCK_SIZE: 65536, UNIFORM_BUFFER_OFFSET_ALIGNMENT: 256, MAX_COLOR_ATTACHMENTS: 8, MAX_DRAW_BUFFERS: 8, IMPLEMENTATION_COLOR_READ_FORMAT: C.RGBA, IMPLEMENTATION_COLOR_READ_TYPE: C.UNSIGNED_BYTE };
	const parameterMap = new Map( Object.entries( parameters ).map( ( [ k, v ] ) => [ C[ k ], v ] ) );
	Object.assign( proto, {
		getParameter: ( p ) => p === C.VIEWPORT || p === C.SCISSOR_BOX ? new Int32Array( [ 0, 0, 1280, 720 ] ) : parameterMap.get( p ) ?? 0,
		getExtension: ( n ) => /^(EXT_color_buffer_float|EXT_color_buffer_half_float|OES_texture_float_linear|EXT_texture_filter_anisotropic|EXT_clip_control|EXT_float_blend)$/.test( n ) ? { LOWER_LEFT_EXT: 0x8CA1, ZERO_TO_ONE_EXT: 0x935F, NEGATIVE_ONE_TO_ONE_EXT: 0x935E, clipControlEXT() {}, TEXTURE_MAX_ANISOTROPY_EXT: 0x84FE, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84FF } : null,
		getSupportedExtensions: () => process.env.NOCLIP ? [] : [ 'EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'EXT_texture_filter_anisotropic', 'EXT_clip_control', 'EXT_float_blend' ], getContextAttributes: () => ( { alpha: true, depth: true, stencil: false, antialias: false } ), isContextLost: () => false, getError: () => 0,
		getShaderPrecisionFormat: () => ( { precision: 23, rangeMin: 127, rangeMax: 127 } ), checkFramebufferStatus: () => C.FRAMEBUFFER_COMPLETE, getInternalformatParameter: () => new Int32Array( [ 4 ] ),
		shaderSource: ( s, source ) => { s.source = source; }, getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', attachShader: ( p, s ) => { p.shaders.push( s ); }, bindAttribLocation: ( p, i, n ) => { ( p.bound ??= {} )[ n ] = i; },
		linkProgram: ( p ) => { reflect( p ); for ( const a of p.attributes ) if ( p.bound?.[ a.name ] !== undefined ) a.location = p.bound[ a.name ]; },
		getProgramParameter: ( p, n ) => n === C.ACTIVE_UNIFORMS ? p.uniforms.length : n === C.ACTIVE_ATTRIBUTES ? p.attributes.length : n === C.ACTIVE_UNIFORM_BLOCKS ? p.blocks.length : true,
		getActiveUniform: ( p, i ) => ( { name: p.uniforms[ i ].name, size: p.uniforms[ i ].size, type: C[ TYPES[ p.uniforms[ i ].type ] ] } ), getActiveAttrib: ( p, i ) => ( { name: p.attributes[ i ].name, size: 1, type: C[ TYPES[ p.attributes[ i ].type ] ] } ),
		getAttribLocation: ( p, n ) => p.attributes.find( ( a ) => a.name === n )?.location ?? - 1, getUniformLocation: ( p, n ) => p.byName.get( n )?.location ?? null,
		getUniformBlockIndex: ( p, n ) => p.blocks.find( ( b ) => b.name === n )?.index ?? 0xffffffff, uniformBlockBinding: ( p, i, b ) => { p.blocks.find( ( x ) => x.index === i ).binding = b; }, getActiveUniformBlockParameter: ( p, i ) => p.blocks.find( ( x ) => x.index === i ).size,
		useProgram: ( p ) => { state.program = p; }, bindFramebuffer: ( t, f ) => { if ( t !== C.READ_FRAMEBUFFER ) state.framebuffer = f; },
		bindBuffer: ( t, b ) => { if ( t === C.ELEMENT_ARRAY_BUFFER ) state.vao.index = b; else state.buffers.set( t, b ); }, bindVertexArray: ( v ) => { state.vao = v || state.defaultVAO; },
		bindBufferBase: ( t, i, b ) => { state.buffers.set( t, b ); state.ubo[ i ] = { buffer: b, offset: 0 }; }, bindBufferRange: ( t, i, b, offset ) => { state.buffers.set( t, b ); state.ubo[ i ] = { buffer: b, offset }; },
		bufferData: ( t, d ) => { const b = t === C.ELEMENT_ARRAY_BUFFER ? state.vao.index : state.buffers.get( t ); b.bytes = typeof d === 'number' ? new Uint8Array( d ) : d.buffer ? new Uint8Array( d.buffer, d.byteOffset, d.byteLength ).slice() : new Uint8Array( d ).slice(); },
		bufferSubData: ( t, offset, d, srcOffset = 0, length = 0 ) => { const b = t === C.ELEMENT_ARRAY_BUFFER ? state.vao.index : state.buffers.get( t ); const s = d.BYTES_PER_ELEMENT ?? 1; b.bytes.set( new Uint8Array( d.buffer ?? d, ( d.byteOffset ?? 0 ) + srcOffset * s, length ? length * s : d.byteLength - srcOffset * s ), offset ); },
		activeTexture: ( u ) => { state.unit = u; }, bindTexture: ( t, x ) => { ( state.units[ state.unit - C.TEXTURE0 ] ??= {} )[ t ] = x; if ( x ) x.target = t; },
		texImage2D: ( t, l, f, w, h, b, fmt, type, d ) => { const x = state.units[ state.unit - C.TEXTURE0 ][ C.TEXTURE_2D ]; if ( x && l === 0 ) { x.width = w; x.height = h; if ( d?.length ) x.data = d.slice(); } }, texStorage2D: ( t, l, f, w, h ) => { const x = state.units[ state.unit - C.TEXTURE0 ][ t ]; if ( x ) { x.width = w; x.height = h; } },
		texSubImage2D: ( t, l, px, py, w, h, fmt, type, d ) => { counts.texels = ( counts.texels || 0 ) + w * h; const x = state.units[ state.unit - C.TEXTURE0 ][ t ]; if ( x && l === 0 && d?.length && type === C.FLOAT ) { x.data ??= new Float32Array( x.width * x.height * 4 ); for ( let y = 0; y < h; y ++ ) x.data.set( d.subarray( y * w * 4, ( y + 1 ) * w * 4 ), ( ( y + py ) * x.width + px ) * 4 ); } },
		enableVertexAttribArray: ( i ) => { ( state.vao.attributes[ i ] ??= {} ).enabled = true; }, disableVertexAttribArray: ( i ) => { if ( state.vao.attributes[ i ] ) state.vao.attributes[ i ].enabled = false; },
		vertexAttribPointer: ( i, size, type, n, stride, offset ) => { Object.assign( state.vao.attributes[ i ] ??= {}, { buffer: state.buffers.get( C.ARRAY_BUFFER ), size, type, stride, offset } ); }, vertexAttribDivisor: ( i, d ) => { ( state.vao.attributes[ i ] ??= {} ).divisor = d; },
	} );
	for ( const n of METHODS ) if ( /^uniform(Matrix)?\d/.test( n ) ) proto[ n ] = ( l, ...v ) => { if ( l ) l.value = v.at( - 1 )?.length !== undefined ? Array.from( v.at( - 1 ) ) : v; };
	state.fixed = {}; for ( const n of [ 'depthFunc', 'depthMask', 'cullFace', 'frontFace', 'blendFuncSeparate', 'blendFunc', 'blendEquation', 'blendEquationSeparate', 'colorMask', 'polygonOffset', 'stencilFunc', 'stencilOp', 'stencilMask', 'viewport' ] ) proto[ n ] = ( ...a ) => { state.fixed[ n ] = a.filter( ( x ) => x !== undefined ).join(); };
	proto.enable = ( c ) => { state.fixed[ c ] = 1; }; proto.disable = ( c ) => { delete state.fixed[ c ]; };
	const draw = ( mode, count, first, instances ) => { counts.instances = ( counts.instances || 0 ) + instances; onDraw?.( { mode, count, first, instances, state, C } ); };
	proto.drawArrays = ( m, f, c ) => draw( m, c, f, 1 ); proto.drawElements = ( m, c, t, o ) => draw( m, c, o, 1 ); proto.drawArraysInstanced = ( m, f, c, n ) => draw( m, c, f, n ); proto.drawElementsInstanced = ( m, c, t, o, n ) => draw( m, c, o, n );
	class WebGL2RenderingContext {} globalThis.WebGL2RenderingContext = WebGL2RenderingContext;
	const gl = new WebGL2RenderingContext(); for ( const k in proto ) if ( typeof proto[ k ] === 'function' ) { const f = proto[ k ]; const key = k; counts[ key ] = 0; gl[ k ] = function ( a, b, c, d, e, f2, g, h, i, j, l ) { counts[ key ] ++; return f( a, b, c, d, e, f2, g, h, i, j, l ); }; } else gl[ k ] = proto[ k ];
	gl.drawingBufferWidth = 1280; gl.drawingBufferHeight = 720; gl.counts = counts; gl.state = state; return gl;
}
 
export function resetCounts( gl ) { for ( const k in gl.counts ) gl.counts[ k ] = 0; }
export function createCanvas( gl ) { return gl.canvas = { width: 1280, height: 720, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: ( n ) => n === 'webgl2' ? gl : null, getRootNode() { return {}; } }; }
