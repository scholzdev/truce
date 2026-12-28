export const scenes = {
	equal: { count: 10000, geometries: 1, materials: 1, moving: true },
	kinds: { count: 10000, geometries: 100, materials: 20, moving: true },
	different: { count: 3000, geometries: 3000, materials: 3000, moving: true },
	still: { count: 10000, geometries: 100, materials: 20 },
	shadows: { count: 3000, geometries: 1, materials: 1, moving: true, shadows: true }
};
export function createScene( THREE, name, scale = 1 ) {
	const random = ( () => { let s = 1; return () => ( s = s * 16807 % 2147483647 ) / 2147483647; } )();
	let { count, geometries, materials, moving = false, shadows = false } = scenes[ name ];
	count = Math.round( count * scale ); geometries = Math.min( geometries, count ); materials = Math.min( materials, count );
	const scene = new THREE.Scene();
	scene.background = new THREE.Color( 0x000000 );
	const camera = new THREE.PerspectiveCamera( 50, 1280 / 720, 1, 1000 );
	const light = new THREE.DirectionalLight( 0xffffff, 3 );
	light.position.set( 40, 80, 100 );
	light.castShadow = shadows;
	Object.assign( light.shadow.camera, { left: - 80, right: 80, top: 80, bottom: - 80, far: 400 } );
	scene.add( light, new THREE.AmbientLight( 0xffffff, 0.5 ) );
	const geometry = Array.from( { length: geometries }, () => new THREE.BoxGeometry( 0.5 + random(), 0.5 + random(), 0.5 + random() ) );
	const material = Array.from( { length: materials }, () => new THREE.MeshStandardMaterial( { color: new THREE.Color( 0.3 + random() * 0.7, 0.3 + random() * 0.7, 0.3 + random() * 0.7 ), roughness: 0.3 + random() * 0.7 } ) );
	const side = Math.ceil( Math.sqrt( count ) );
	const meshes = Array.from( { length: count }, ( _, i ) => {
		const mesh = new THREE.Mesh( geometry[ i % geometries ], material[ Math.floor( i / 7 ) % materials ] );
		mesh.position.set( ( i % side / side - 0.5 ) * 150, ( Math.floor( i / side ) / side - 0.5 ) * 85, random() * 10 );
		mesh.rotation.set( random() * 6, random() * 6, 0 );
		mesh.castShadow = mesh.receiveShadow = shadows;
		mesh.zLayer = 0;
		scene.add( mesh );
		return mesh;
	} );
	const update = ( frame ) => { if ( moving ) for ( const mesh of meshes ) mesh.rotation.x += 0.01; camera.position.set( Math.sin( frame * 0.01 ), 0, 105 ); };
	return { scene, camera, meshes, update, shadows, light, geometry, material };
}
