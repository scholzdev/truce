// A GPUDevice that draws nothing. Buffers and textures hold real bytes, writes apply at once (queue order), draws are
// decoded when their command buffer is submitted, so a buffer that is overwritten too early shows up as a wrong value.
const flags = ( names, start = 0 ) => Object.fromEntries( names.map( ( name, i ) => [ name, 1 << ( i + start ) ] ) );
globalThis.GPUBufferUsage = flags( [ 'MAP_READ', 'MAP_WRITE', 'COPY_SRC', 'COPY_DST', 'INDEX', 'VERTEX', 'UNIFORM', 'STORAGE', 'INDIRECT', 'QUERY_RESOLVE' ] );
globalThis.GPUTextureUsage = flags( [ 'COPY_SRC', 'COPY_DST', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'RENDER_ATTACHMENT' ] );
globalThis.GPUShaderStage = flags( [ 'VERTEX', 'FRAGMENT', 'COMPUTE' ] );
globalThis.GPUMapMode = { READ: 1, WRITE: 2 };
globalThis.GPURenderBundleEncoder ??= class {};

let id = 0;
class Buffer { constructor( d ) { this.id = id ++; this.label = d.label; this.bytes = new Uint8Array( d.size ); this.usage = d.usage; } destroy() { this.destroyed = true; } getMappedRange() { return this.bytes.buffer; } unmap() {} async mapAsync() {} }
const texel = { rgba32float: 16, rgba16float: 8, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, r8unorm: 1, rg8unorm: 2, r32float: 4, rg16float: 4, rg32float: 8, r16float: 2, r32uint: 4 };
class Texture {
	constructor( d ) { const s = d.size; this.id = id ++; this.label = d.label; this.width = s.width; this.height = s.height ?? 1; this.depthOrArrayLayers = s.depthOrArrayLayers ?? 1; this.format = d.format; this.mipLevelCount = d.mipLevelCount ?? 1; this.sampleCount = d.sampleCount ?? 1; this.usage = d.usage; this.writes = 0; }
	get bytes() { return this._bytes ??= new Uint8Array( this.width * this.height * this.depthOrArrayLayers * ( texel[ this.format ] ?? 4 ) ); }
	createView( d ) { return { isView: true, texture: this, d: { ...d } }; } destroy() { this.destroyed = true; }
}

export function createDevice( { record = true, onSubmit = null, limits = {} } = {} ) {

	const counts = {}; const count = ( name, n = 1 ) => { counts[ name ] = ( counts[ name ] ?? 0 ) + n; };
	const device = { counts, passes: [], pipelines: new Set(), errors: [] };
	const fail = ( text ) => { device.errors.push( text ); if ( device.errors.length < 5 ) console.error( 'GPU ERROR', text ); };

	class Pass {
		constructor( descriptor, bundle = false ) { this.descriptor = descriptor; this.groups = []; this.vertex = []; this.index = null; this.pipeline = null; this.draws = []; this.bundle = bundle; this.ended = false; this.viewport = null; this.stencil = 0; }
		setPipeline( p ) { count( 'setPipeline' ); this.pipeline = p; }
		setBindGroup( i, g ) { count( 'setBindGroup' ); if ( ! g ) fail( 'no bind group' ); this.groups[ i ] = g; }
		setVertexBuffer( i, b ) { count( 'setVertexBuffer' ); if ( ! b ) fail( 'no vertex buffer' ); this.vertex[ i ] = b; }
		setIndexBuffer( b, f ) { count( 'setIndexBuffer' ); this.index = b; this.indexFormat = f; }
		setViewport( ...a ) { this.viewport = a; } setScissorRect() {} setStencilReference( r ) { this.stencil = r; } setBlendConstant() {}
		beginOcclusionQuery() { count( 'occlusion' ); } endOcclusionQuery() {}
		_push( indexed, n, instances, first, baseVertex, firstInstance ) {
			if ( this.ended ) fail( 'draw after end' );
			count( 'draw' ); count( 'instances', instances ); count( 'triangles', n / 3 * instances );
			if ( record ) this.draws.push( { indexed, n, instances, first, firstInstance, pipeline: this.pipeline, groups: this.groups.slice(), vertex: this.vertex.slice( 0, this.pipeline.d.vertex.buffers?.length ?? 0 ), index: indexed ? this.index : null, stencil: this.stencil } );
		}
		draw( n, i = 1, first = 0, fi = 0 ) { this._push( false, n, i, first, 0, fi ); }
		drawIndexed( n, i = 1, first = 0, base = 0, fi = 0 ) { this._push( true, n, i, first, base, fi ); }
		drawIndirect() { count( 'draw' ); } drawIndexedIndirect() { count( 'draw' ); }
		executeBundles( list ) { count( 'executeBundles' ); for ( const b of list ) this.draws.push( ...b.draws ); }
		end() { this.ended = true; }
		finish() { return { draws: this.draws }; }
		pushDebugGroup() {} popDebugGroup() {}
	}
	class BundleEncoder extends globalThis.GPURenderBundleEncoder {}
	for ( const name of Object.getOwnPropertyNames( Pass.prototype ) ) if ( name !== 'constructor' ) BundleEncoder.prototype[ name ] = Pass.prototype[ name ];

	const queue = {
		writeBuffer( buffer, offset, data, dataOffset = 0, size ) {
			count( 'writeBuffer' );
			const per = data.BYTES_PER_ELEMENT ?? 1;
			const source = data.buffer ? new Uint8Array( data.buffer, data.byteOffset + dataOffset * per, size !== undefined ? size * per : data.byteLength - dataOffset * per ) : new Uint8Array( data, dataOffset, size );
			if ( offset % 4 || source.length % 4 ) fail( 'writeBuffer alignment' );
			count( 'bytes', source.length );
			if ( offset + source.length > buffer.bytes.length ) return fail( 'writeBuffer range ' + buffer.label );
			if ( record ) buffer.bytes.set( source, offset );
		},
		writeTexture( to, data, layout, size ) {
			count( 'writeTexture' );
			const { texture, origin = {} } = to; const width = size.width, height = size.height ?? 1; const per = texel[ texture.format ];
			count( 'bytes', width * height * per ); texture.writes ++;
			if ( ( origin.x ?? 0 ) + width > texture.width || ( origin.y ?? 0 ) + height > texture.height ) return fail( `writeTexture range ${ width } ${ height } to ${ texture.width } ${ texture.height }` );
			const bytes = new Uint8Array( data.buffer, data.byteOffset, data.byteLength );
			if ( ( layout.offset ?? 0 ) + layout.bytesPerRow * ( height - 1 ) + width * per > bytes.length ) return fail( 'writeTexture data too small' );
			if ( record && per !== undefined && ( to.mipLevel ?? 0 ) === 0 && ! ( origin.z > 0 ) ) for ( let y = 0; y < height; y ++ ) {
				const start = ( layout.offset ?? 0 ) + y * layout.bytesPerRow;
				texture.bytes.set( bytes.subarray( start, start + width * per ), ( ( ( origin.y ?? 0 ) + y ) * texture.width + ( origin.x ?? 0 ) ) * per );
			}
		},
		copyExternalImageToTexture() { count( 'copyExternalImageToTexture' ); },
		submit( list ) { count( 'submit' ); for ( const commands of list ) { if ( ! commands ) fail( 'submit nothing' ); for ( const pass of commands.passes ) { pass.submit = counts.submit; if ( onSubmit ) onSubmit( pass ); } } },
		onSubmittedWorkDone: async () => {}
	};
	const bindGroupLayouts = [];
	Object.assign( device, {
		queue, lost: new Promise( () => {} ),
		features: new Set( [ 'core-features-and-limits' ] ),
		limits: { maxUniformBufferBindingSize: 65536, maxStorageBuffersInVertexStage: 8, minUniformBufferOffsetAlignment: 256, maxTextureDimension2D: 8192, maxSampledTexturesPerShaderStage: 16, maxComputeWorkgroupsPerDimension: 65535, ...limits },
		createBuffer( d ) { count( 'createBuffer' ); return new Buffer( d ); },
		createTexture( d ) { count( 'createTexture' ); return new Texture( { ...d, size: Array.isArray( d.size ) ? { width: d.size[ 0 ], height: d.size[ 1 ] } : { ...d.size } } ); },
		createSampler( d ) { return { sampler: { ...d } }; },
		createBindGroupLayout( d ) { const layout = { layout: structuredClone( d.entries ) }; bindGroupLayouts.push( layout ); return layout; },
		createBindGroup( d ) { count( 'createBindGroup' ); if ( d.layout.layout && d.entries.length !== d.layout.layout.length ) fail( 'bind group entries' ); for ( const e of d.entries ) if ( ! e.resource || e.resource.buffer === null || ( 'buffer' in e.resource && e.resource.buffer === undefined ) ) fail( 'bind group resource ' + d.label ); return { id: id ++, label: d.label, layout: d.layout, entries: d.entries.map( ( e ) => ( { ...e } ) ) }; },
		createPipelineLayout( d ) { if ( d.bindGroupLayouts.length > 4 ) fail( 'more than 4 bind groups' ); return { bindGroupLayouts: d.bindGroupLayouts.slice() }; },
		createShaderModule( d ) { count( 'createShaderModule' ); return { id: id ++, code: d.code, getCompilationInfo: async () => ( { messages: [] } ) }; },
		createRenderPipeline( d ) { count( 'createRenderPipeline' ); const p = { id: id ++, d: { ...d, vertex: { ...d.vertex, buffers: structuredClone( d.vertex.buffers ?? [] ) }, primitive: { ...d.primitive }, depthStencil: d.depthStencil && structuredClone( { ...d.depthStencil } ) }, getBindGroupLayout() { return { layout: null }; } }; device.pipelines.add( p ); return p; },
		async createRenderPipelineAsync( d ) { return this.createRenderPipeline( d ); },
		createComputePipeline( d ) { return { d, getBindGroupLayout() { return {}; } }; }, async createComputePipelineAsync( d ) { return this.createComputePipeline( d ); },
		createQuerySet( d ) { return { ...d, destroy() {} }; },
		createRenderBundleEncoder( d ) { const e = new BundleEncoder(); Object.assign( e, new Pass( d, true ) ); return e; },
		createCommandEncoder() { const passes = []; return { beginRenderPass( d ) { count( 'beginRenderPass' ); const pass = new Pass( { ...d, colorAttachments: d.colorAttachments.map( ( a ) => ( { ...a } ) ), depthStencilAttachment: d.depthStencilAttachment && { ...d.depthStencilAttachment } } ); passes.push( pass ); return pass; }, beginComputePass() { return { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }; }, resolveQuerySet() {}, copyBufferToBuffer() {}, copyTextureToTexture() { count( 'copyTextureToTexture' ); }, copyTextureToBuffer() {}, finish() { return { passes }; } }; },
		pushErrorScope() {}, popErrorScope: async () => null, destroy() {}, importExternalTexture() { return { isView: true, external: true }; }
	} );
	return device;

}

export function setupGlobals() {
	const frames = [];
	globalThis.requestAnimationFrame = ( f ) => { frames.push( f ); return frames.length; };
	globalThis.cancelAnimationFrame = () => {};
	globalThis.self = globalThis;
	for ( const name of [ 'ImageBitmap', 'HTMLCanvasElement', 'HTMLImageElement', 'VideoFrame', 'OffscreenCanvas', 'HTMLVideoElement' ] ) globalThis[ name ] ??= class {};
	Object.defineProperty( globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } } } );
	return () => { for ( const f of frames.splice( 0 ) ) f( performance.now() ); };
}
export const nextFrame = setupGlobals();

export async function createGPURenderer( T, options = {}, parameters = {} ) {
	const device = createDevice( options );
	const texture = device.createTexture( { size: { width: 1280, height: 720 }, format: 'bgra8unorm', label: 'canvas' } );
	const context = { configure() {}, unconfigure() {}, getCurrentTexture: () => texture };
	const canvas = { width: 1280, height: 720, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => context };
	const renderer = new T.WebGPURenderer( { canvas, device, context, ...parameters } );
	renderer.setSize( 1280, 720 );
	await renderer.init();
	return { renderer, device };
}
