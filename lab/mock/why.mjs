const [ , , root, name = 'shadows', layer = 0 ] = process.argv;
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const { createScene } = await import( './scenes.mjs' );
const { renderer, device } = await createGPURenderer( T, { record: false } );
const s = createScene( T, name, 0.001 ); for ( const m of s.meshes ) m.zLayer = Number( layer );
renderer.shadowMap.enabled = s.shadows;
nextFrame(); s.update( 0 ); renderer.render( s.scene, s.camera );
for ( const [ i, t ] of renderer._objectTables.entries() ) console.log( 'depth', i, 'enabled', t.enabled, 'count', t.count, 'kinds', t.kinds.slice( 0, 4 ) );
for ( const ro of renderer._objects._renderObjects ) { const st = ro._nodeBuilderState; console.log( ro.material.type, 'kind', ro.kind, 'readsObject', st?.readsObject, 'observed', st?.isObserved, st?.observer.hasNode ); 
	if ( ro.kind !== null ) { const frame = renderer._nodes.getNodeFrameForRender( ro ); for ( const n of st.updateNodes ) { const r = n.updateReference( frame ); if ( r !== ro.material && ! n.isUniformGroup && ( n.object ?? null ) === null && n.getUpdateType( frame ) === 'object' ) console.log( '   denies', n.constructor.type, n.value?.constructor.name, n.value, n.update.toString().slice( 0, 200 ), n.id, renderer._objectTableNode._flipYUniform?.id ); if ( n.getUpdateType( frame ) !== 'object' && r !== n ) console.log( '  other', n.constructor.type ); }
		for ( const g of ro.getBindings() ) console.log( '  group', g.name, g.bindings.map( ( b ) => b.constructor.name + ' ' + b.name + ( b.uniforms ? b.uniforms.length : '' ) ).join( ', ' ) ); } }
process.exit();
