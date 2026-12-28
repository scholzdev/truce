// comparators on the same items: node sortmicro.mjs
const root = '/tmp/truce/wt-peak';
const T = await import( root + '/src/Three.WebGPU.js' ); const { createScene } = await import( './scenes.mjs' );
const [ , , name = 'equal', shuffle ] = process.argv;
const { meshes, scene } = createScene( T, name, name === 'different' ? 10 / 3 : 1 ); scene.updateMatrixWorld();
const perm = meshes.map( ( _, i ) => i ); for ( let i = perm.length - 1; i > 0; i -- ) { const j = Math.floor( Math.random() * ( i + 1 ) ); [ perm[ i ], perm[ j ] ] = [ perm[ j ], perm[ i ] ]; }
const items = meshes.map( ( m, i ) => ( { id: m.id, object: m, geometry: m.geometry, material: m.material, groupOrder: 0, renderOrder: 0, z: Math.random(), zLayer: 0, materialId: 0, variant: 0, group: null, clippingContext: null, renderObject: null } ) );
if ( shuffle ) items.forEach( ( it, i ) => { it.material = meshes[ perm[ i ] ].material; it.geometry = meshes[ perm[ i ] ].geometry; } );
const variant = ( { object, geometry, material, group } ) => { if ( material.depthTest === false || material.depthWrite === false || material.stencilWrite === true || material.blending > 1 ) return 0; const v = ( geometry.id * 64 + ( group !== null ? group.materialIndex % 64 : 0 ) ) * 8 + ( object.receiveShadow ? 1 : 0 ) + ( object.castShadow === true ? 2 : 0 ); return object.matrixWorld.determinantAffine() < 0 ? v + 4 : v; };
const pre = ( list ) => { let u = true; const f = list[ 0 ]; for ( const it of list ) { it.zLayer = it.object._effectiveZLayer || 0; it.materialId = it.material.id; it.variant = variant( it ); if ( it.groupOrder !== f.groupOrder || it.renderOrder !== f.renderOrder || it.zLayer !== f.zLayer ) u = false; } return u; };
const base = ( a, b ) => { if ( a.groupOrder !== b.groupOrder ) return a.groupOrder - b.groupOrder; else if ( a.renderOrder !== b.renderOrder ) return a.renderOrder - b.renderOrder; else if ( a.z !== b.z ) return a.z - b.z; else return a.object._effectiveZLayer - b.object._effectiveZLayer || a.id - b.id; };
const short = ( a, b ) => { if ( a.materialId !== b.materialId ) return a.materialId - b.materialId; else if ( a.variant !== b.variant ) return a.variant - b.variant; else if ( a.z !== b.z ) return a.z - b.z; else return a.id - b.id; };
const full = ( a, b ) => { if ( a.groupOrder !== b.groupOrder ) return a.groupOrder - b.groupOrder; else if ( a.renderOrder !== b.renderOrder ) return a.renderOrder - b.renderOrder; else if ( a.zLayer !== b.zLayer ) return a.zLayer - b.zLayer; else return short( a, b ); };
const zOnly = ( a, b ) => a.z !== b.z ? a.z - b.z : a.id - b.id;
const packed = ( list ) => { for ( const it of list ) it.variant = it.material.id * 4194304 + variant( it ); };
const two = ( a, b ) => { if ( a.variant !== b.variant ) return a.variant - b.variant; else if ( a.z !== b.z ) return a.z - b.z; else return a.id - b.id; };
const tests = { base: ( l ) => l.sort( base ), pre: ( l ) => pre( l ), full: ( l ) => { pre( l ); l.sort( full ); }, short: ( l ) => { pre( l ); l.sort( short ); }, zOnly: ( l ) => l.sort( zOnly ), packed: ( l ) => { packed( l ); l.sort( two ); } };
const times = Object.fromEntries( Object.keys( tests ).map( ( k ) => [ k, [] ] ) );
for ( let r = 0; r < 200; r ++ ) for ( const k in tests ) { for ( const it of items ) it.z = Math.random(); const l = items.slice(); const t = performance.now(); tests[ k ]( l ); times[ k ].push( performance.now() - t ); }
console.log( name, shuffle ?? '', Object.entries( times ).map( ( [ k, l ] ) => { l = l.slice( 40 ).sort( ( a, b ) => a - b ); return k + ' ' + l[ 0 ].toFixed( 2 ) + '/' + l[ l.length >> 1 ].toFixed( 2 ); } ).join( ' | ' ) );
