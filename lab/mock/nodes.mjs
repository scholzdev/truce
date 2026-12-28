// node nodes.mjs <worktree> case,case: the update nodes and the own bindings of the builds
const [ , , root, only ] = process.argv;
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const T = await import( root + '/src/Three.WebGPU.js' );
const { makeCases } = await import( './cases.mjs' );
const cases = makeCases( T );
for ( const name of only.split( ',' ) ) {
	const s = cases[ name ](); const { renderer } = await createGPURenderer( T, { record: false } ); renderer.shadowMap.enabled = s.shadows === true; await s.setup?.( renderer );
	nextFrame(); s.update( 0 ); if ( s.render ) s.render( renderer, 0 ); else renderer.render( s.scene, s.camera );
	const seen = new Set();
	for ( const ro of renderer._objects._renderObjects ) {
		const st = ro.getNodeBuilderState(); if ( seen.has( st ) ) continue; seen.add( st );
		console.log( '==', name, ro.material.type, ro.object.type, 'hasNode', st.observer.hasNode );
		const frame = renderer._nodes.getNodeFrameForRender( ro );
		const d = ( n, u ) => { const r = n.updateReference( frame ); return `${ n.constructor.type }${ n.property ? '.' + n.property : '' }${ n.name ? '"' + n.name + '"' : '' } ${ u } ref ${ r === n ? 'self' : r === ro.object ? 'OBJECT' : r === ro.material ? 'material' : r === ro._sourceMaterial ? 'source' : r?.type ?? r?.constructor?.name }`; };
		for ( const n of st.updateNodes ) { const u = n.getUpdateType( frame ); console.log( '  update', d( n, u ) ); }
		for ( const n of st.updateBeforeNodes ) console.log( '  before', d( n, n.getUpdateBeforeType( frame ) ) );
		for ( const n of st.updateAfterNodes ) console.log( '  after', d( n, n.getUpdateAfterType( frame ) ) );
		for ( const g of ro.getBindings() ) for ( const b of g.bindings ) { if ( b.groupNode.shared ) continue; if ( b.isNodeUniformsGroup ) for ( const u of b.uniforms ) console.log( '  own', g.name, u.name, u.nodeUniform.node.constructor.type, u.nodeUniform.node.updateType ); else console.log( '  own', g.name, b.constructor.name, b.textureNode?.constructor.type, b.texture?.name, b.visibility ); }
	}
}
process.exit();
