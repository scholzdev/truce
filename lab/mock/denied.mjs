// node denied.mjs <worktree> [case,case]: why table builds take the old path, and which own bindings are not observed
const [ , , root, only ] = process.argv;
( await import( './hook.mjs' ) ).mapThree( root );
const { createGPURenderer, nextFrame } = await import( './gpu.mjs' );
const { SunLight } = await import( root + '/examples/jsm/lights/SunLight.js' ); const { SunLightNode } = await import( root + '/examples/jsm/lights/SunLightNode.js' );
const T = await import( root + '/src/Three.WebGPU.js' ); const { makeCases } = await import( './cases.mjs' ); const cases = makeCases( { ...T, SunLight, SunLightNode } );
for ( const name of only ? only.split( ',' ) : Object.keys( cases ) ) {
	const s = cases[ name ](); const { renderer } = await createGPURenderer( T, { record: false }, s.parameters ); renderer.shadowMap.enabled = s.shadows === true; await s.setup?.( renderer );
	for ( let f = 0; f < s.frames; f ++ ) { nextFrame(); s.update( f ); if ( s.render ) s.render( renderer, f ); else renderer.render( s.scene, s.camera ); }
	const seen = new Map();
	for ( const ro of renderer._objects._renderObjects ) { if ( ro.kind === null || ! ro._nodeBuilderState ) continue; const st = ro._nodeBuilderState; const k = ro.material.type + ' ' + ( st.readsObject ? 'DENIED' : st.isObserved ? 'observed' : 'NOT observed' ) + ' hasNode ' + st.observer.hasNode; seen.set( k, ( seen.get( k ) || 0 ) + 1 ); 
		if ( process.env.SHOW && ( st.readsObject || ! st.isObserved ) ) for ( const g of ro.getBindings() ) for ( const b of g.bindings ) if ( ! b.groupNode.shared ) console.log( '   ', b.constructor.name, b.textureNode?.value?.name ?? b.uniforms.map( ( u ) => u.nodeUniform.node.constructor.type + ':' + u.nodeUniform.node.name + ':' + u.nodeUniform.type ).join() ); }
	console.log( name, [ ...seen ].map( ( [ k, v ] ) => k + ' x' + v ).join( ' | ' ) );
}
process.exit();
