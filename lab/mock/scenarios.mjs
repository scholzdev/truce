const batch = ( T ) => { const b = new T.BatchedMesh( 4, 100, 100, new T.MeshStandardMaterial() ); const g = b.addGeometry( new T.BoxGeometry() ); for ( let i = 0; i < 4; i ++ ) b.addInstance( g ); b.zLayer = 0; b.position.z = 50; b.frustumCulled = false; return b; };
export const scenarios = {
	// 16 programs from real features: maps and flat shading
	features: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const t = new T.DataTexture( new Uint8Array( 16 ).fill( 200 ), 2, 2 ); t.needsUpdate = true; s.material.forEach( ( m, i ) => { if ( i & 1 ) m.map = t; if ( i & 2 ) m.roughnessMap = t; if ( i & 4 ) m.emissiveMap = t; if ( i & 8 ) m.flatShading = true; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	programs30Shadows: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; const s = createScene( T, 'different', 1 ); s.light.castShadow = true; s.meshes.forEach( ( m, i ) => { const k = i % 30; m.castShadow = m.receiveShadow = true; m.material.customProgramCacheKey = () => 'p' + k; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	programs30Point: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; const s = createScene( T, 'different', 1 ); s.light.castShadow = false; const p = new T.PointLight( 0xffffff, 1000 ); p.castShadow = true; p.position.set( 0, 0, 30 ); s.scene.add( p ); s.meshes.forEach( ( m, i ) => { const k = i % 30; m.castShadow = m.receiveShadow = true; m.material.customProgramCacheKey = () => 'p' + k; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	programs30Env: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const env = new T.DataTexture( new Float32Array( 32 * 16 * 4 ).fill( 0.5 ), 32, 16, T.RGBAFormat, T.FloatType ); env.mapping = T.EquirectangularReflectionMapping; env.needsUpdate = true; s.scene.environment = env; s.meshes.forEach( ( m, i ) => { const k = i % 30; m.material.customProgramCacheKey = () => 'p' + k; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	programsCamera: ( { T, createScene } ) => { const s = createScene( T, 'different', 0.1 ); s.material.forEach( ( m, i ) => { m.customProgramCacheKey = () => 'p' + i; } ); return s.update ? { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } } : s; },
	// 30 real programs, 3000 static objects with own materials, moving camera
	programs30: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.material.forEach( ( m, i ) => { const k = i % 30; m.customProgramCacheKey = () => 'p' + k; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	programs30Basic: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.meshes.forEach( ( m, i ) => { const k = i % 30; m.material = new T.MeshLambertMaterial(); m.material.customProgramCacheKey = () => 'p' + k; } ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.1 ), 0, 105 ); } }; },
	// every material has its own program
	programs: ( { T, createScene } ) => { const s = createScene( T, 'different', 0.1 ); s.material.forEach( ( m, i ) => { m.customProgramCacheKey = () => 'p' + i; } ); return { ...s, update() {} }; },
	programsMoving: ( { T, createScene } ) => { const s = createScene( T, 'different', 0.1 ); s.material.forEach( ( m, i ) => { m.customProgramCacheKey = () => 'p' + i; } ); return s; },
	// a tiny scene: 1 object
	tiny: ( { T, createScene, renderer } ) => { const s = createScene( T, 'different', 5 / 3000 ); s.meshes.forEach( ( m, i ) => m.position.set( i, 0, 0 ) ); return { ...s, update() {}, render() { for ( let i = 0; i < 100; i ++ ) renderer.render( s.scene, s.camera ); } }; },
	// 200 small scenes per frame, 5 objects each
	manyScenes: ( { T, createScene, renderer } ) => { const list = Array.from( { length: 200 }, () => { const s = createScene( T, 'different', 5 / 3000 ); s.meshes.forEach( ( m, i ) => m.position.set( i, 0, 0 ) ); return s; } ); return { ...list[ 0 ], update() { for ( const s of list ) for ( const m of s.meshes ) m.rotation.x += 0.01; }, render() { for ( const s of list ) renderer.render( s.scene, s.camera ); } }; },
	manyScenesStill: ( { T, createScene, renderer } ) => { const list = Array.from( { length: 200 }, () => { const s = createScene( T, 'different', 5 / 3000 ); s.meshes.forEach( ( m, i ) => m.position.set( i, 0, 0 ) ); return s; } ); return { ...list[ 0 ], update() {}, render() { for ( const s of list ) renderer.render( s.scene, s.camera ); } }; },
	// 10 quads after a scene with 5 objects
	quads: ( { T, TSL, createScene, renderer } ) => { const s = createScene( T, 'different', 5 / 3000 ); const quads = Array.from( { length: 10 }, () => { const m = new T.NodeMaterial(); m.fragmentNode = TSL.vec4( 1 ); return new T.QuadMesh( m ); } ); const rt = new T.RenderTarget( 64, 64 ); return { ...s, render() { renderer.render( s.scene, s.camera ); renderer.setRenderTarget( rt ); for ( const q of quads ) q.render( renderer ); renderer.setRenderTarget( null ); } }; },
	// two cameras of an ArrayCamera, as in WebXR
	arrayCamera: ( { T, createScene, renderer } ) => { const s = createScene( T, 'different', 1 ); const cams = [ 0, 1 ].map( ( i ) => { const c = new T.PerspectiveCamera( 50, 1, 1, 1000 ); c.viewport = new T.Vector4( i * 100, 0, 100, 100 ); c.position.set( i, 0, 105 ); c.updateMatrixWorld(); return c; } ); const a = new T.ArrayCamera( cams ); a.position.z = 105; a.updateMatrixWorld(); a.projectionMatrix.copy( cams[ 0 ].projectionMatrix ); return { ...s, camera: a, update() { for ( const m of s.meshes ) m.rotation.x += 0.01; } }; },
	shadowsDifferent: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; const s = createScene( T, 'different', 1 ); s.light.castShadow = true; for ( const m of s.meshes ) m.castShadow = m.receiveShadow = true; return s; },
	shadowsKinds: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; const s = createScene( T, 'kinds', 1 ); s.light.castShadow = true; for ( const m of s.meshes ) m.castShadow = m.receiveShadow = true; return s; },
	instancedKinds: ( { T, createScene } ) => { const s = createScene( T, 'kinds', 1 ); const b = new T.InstancedMesh( new T.BoxGeometry(), new T.MeshStandardMaterial(), 4 ); b.zLayer = 0; b.renderOrder = - 1; b.frustumCulled = false; s.scene.add( b ); return s; },
	batched: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const b = batch( T ); b.renderOrder = - 1; s.scene.add( b ); return { ...s, update() {} }; },
	batchedMoving: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const b = batch( T ); b.renderOrder = - 1; s.scene.add( b ); return s; },
	batchedKindsMoving: ( { T, createScene } ) => { const s = createScene( T, 'kinds', 1 ); const b = batch( T ); b.renderOrder = - 1; s.scene.add( b ); return s; },
	kinds: ( { T, createScene } ) => createScene( T, 'kinds', 1 ),
	line: async ( { T, createScene, root } ) => { const { Line2 } = await import( root + '/examples/jsm/lines/webgpu/Line2.js' ); const { LineGeometry } = await import( root + '/examples/jsm/lines/LineGeometry.js' ); const s = createScene( T, 'different', 1 ); const g = new LineGeometry(); g.setPositions( [ 0, 0, 0, 1, 1, 1 ] ); const l = new Line2( g, new T.Line2NodeMaterial( { color: 0xffffff, linewidth: 2 } ) ); l.zLayer = 0; l.renderOrder = - 1; l.frustumCulled = false; s.scene.add( l ); return { ...s, update() {} }; },
	instanced: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const b = new T.InstancedMesh( new T.BoxGeometry(), new T.MeshStandardMaterial(), 4 ); b.zLayer = 0; b.renderOrder = - 1; b.frustumCulled = false; s.scene.add( b ); return { ...s, update() {} }; },
	still: ( { T, createScene } ) => createScene( T, 'still', 1 ),
	equal: ( { T, createScene } ) => createScene( T, 'equal', 1 ),
	different: ( { T, createScene } ) => createScene( T, 'different', 1 ),
	shadows: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; return createScene( T, 'shadows', 1 ); },
	// static objects, fixed camera
	fixed: ( { T, createScene } ) => { const s = createScene( T, 'still', 1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update() {} }; },
	// static objects, camera orbits quickly, so the depth order changes
	orbit: ( { T, createScene } ) => { const s = createScene( T, 'still', 1 ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.05 ) * 105, 0, Math.cos( f * 0.05 ) * 105 ); s.camera.lookAt( 0, 0, 0 ); } }; },
	orbitDifferent: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); return { ...s, update( f ) { s.camera.position.set( Math.sin( f * 0.05 ) * 105, 0, Math.cos( f * 0.05 ) * 105 ); s.camera.lookAt( 0, 0, 0 ); } }; },
	// 1 of 10,000 moves
	oneMoves: ( { T, createScene } ) => { const s = createScene( T, 'still', 1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update( f ) { s.meshes[ 5000 ].rotation.x = f; } }; },
	// static, four cameras per frame (split screen)
	cameras: ( { T, createScene, renderer } ) => { const s = createScene( T, 'different', 1 ); const cams = [ 0, 1, 2, 3 ].map( ( i ) => { const c = s.camera.clone(); c.position.set( Math.sin( i ) * 105, 0, Math.cos( i ) * 105 ); c.lookAt( 0, 0, 0 ); return c; } ); return { ...s, update() {}, render() { for ( const c of cams ) renderer.render( s.scene, c ); } }; },
	// static objects, one moving point light with shadows (6 faces)
	pointShadow: ( { T, createScene, renderer } ) => { renderer.shadowMap.enabled = true; const s = createScene( T, 'different', 1 ); s.light.castShadow = false; const p = new T.PointLight( 0xffffff, 1000 ); p.castShadow = true; p.position.set( 0, 0, 30 ); s.scene.add( p ); for ( const m of s.meshes ) m.castShadow = m.receiveShadow = true; s.camera.position.set( 0, 0, 105 ); return { ...s, update( f ) { p.position.x = f; } }; },
	// every material has a color node
	nodeMaterials: ( { T, TSL, createScene } ) => { const s = createScene( T, 'equal', 1 ); for ( const m of s.meshes ) { } const mat = new T.MeshStandardNodeMaterial(); mat.colorNode = TSL.vec3( 1, 0, 0 ); for ( const m of s.meshes ) m.material = mat; return s; },
	nodeMaterialsStill: ( { T, TSL, createScene } ) => { const s = createScene( T, 'still', 1 ); const mat = new T.MeshStandardNodeMaterial(); mat.colorNode = TSL.vec3( 1, 0, 0 ); for ( const m of s.meshes ) m.material = mat; return s; },
	// object space normal map: denied by the shader analysis
	denied: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); const t = new T.DataTexture( new Uint8Array( 16 ).fill( 200 ), 2, 2 ); t.needsUpdate = true; for ( const m of s.material ) { m.normalMap = t; m.normalMapType = T.ObjectSpaceNormalMap; } return s; },
	// one object with an empty callback is drawn first
	callback: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.camera.position.set( 0, 0, 105 ); s.meshes[ 0 ].onBeforeRender = () => {}; s.meshes[ 0 ].renderOrder = - 1; return { ...s, update() {} }; },
	noCallback: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update() {} }; },
	callbackKinds: ( { T, createScene } ) => { const s = createScene( T, 'still', 1 ); s.camera.position.set( 0, 0, 105 ); s.meshes[ 0 ].onBeforeRender = () => {}; s.meshes[ 0 ].renderOrder = - 1; return { ...s, update() {} }; },
	// 100 callbacks spread through the depth order
	callbacks: ( { T, createScene } ) => { const s = createScene( T, 'still', 1 ); s.camera.position.set( 0, 0, 105 ); for ( let i = 0; i < 10000; i += 100 ) s.meshes[ i ].onBeforeRender = () => {}; return { ...s, update() {} }; },
	// one of 3000 static geometries is replaced per frame
	streamGeometry: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update( f ) { const m = s.meshes[ 5 ]; m.geometry.dispose(); m.geometry = new T.BoxGeometry( 1, 1, 1 + f ); } }; },
	// one material, one mesh, new geometry every frame (text, trails, charts)
	replaceGeometry: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 / 3000 ); s.meshes[ 0 ].position.set( 0, 0, 0 ); return { ...s, update( f ) { const m = s.meshes[ 0 ]; m.geometry.dispose(); m.geometry = new T.BoxGeometry( 1, 1, 1 + f ); } }; },
	replaceGeometry20: ( { T, createScene } ) => { const s = createScene( T, 'different', 20 / 3000 ); return { ...s, update( f ) { for ( const m of s.meshes ) { m.geometry.dispose(); m.geometry = new T.BoxGeometry( 1, 1, 1 + f ); } } }; },
	// the same without dispose()
	leakGeometry: ( { T, createScene, renderer } ) => { const s = createScene( T, 'different', 1 / 3000 ); s.meshes[ 0 ].position.set( 0, 0, 0 ); const refs = []; return { ...s, update( f ) { const m = s.meshes[ 0 ]; refs.push( new WeakRef( m.geometry ) ); m.geometry = new T.BoxGeometry( 1, 1, 1 + f ); }, report() { gc(); console.log( '  geometries alive', refs.filter( ( r ) => r.deref() ).length, 'of', refs.length ); } }; },
	// one material changes its color each frame
	colorChange: ( { T, createScene } ) => { const s = createScene( T, 'different', 1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update( f ) { for ( const m of s.material ) m.color.setRGB( f % 10 / 10, 0, 0 ); } }; },
	versionBump: ( { T, createScene } ) => { const s = createScene( T, 'different', 0.1 ); s.camera.position.set( 0, 0, 105 ); return { ...s, update( f ) { for ( const m of s.material ) m.needsUpdate = true; } }; },
};
