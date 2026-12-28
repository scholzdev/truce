// one list per scene over many frames against the reference: objects enter, leave, change materials, depths, layers, groups, sorts
const root = '/tmp/truce/wt-measure'; const T = await import( root + '/src/Three.WebGPU.js' ); const RenderList = ( await import( process.argv[ 2 ] || root + '/src/renderers/common/RenderList.js' ) ).default; const { reference } = await import( './order.mjs' );
let s = 5; const rnd = () => ( s = s * 16807 % 2147483647 ) / 2147483647, pick = ( l ) => l[ Math.floor( rnd() * l.length ) ];
const M = T.MeshBasicMaterial, materials = [ ...Array.from( { length: 5 }, () => new M() ), new M( { depthTest: false } ), new M( { depthWrite: false } ), new M( { blending: T.AdditiveBlending } ), new M( { transparent: true } ), new M( { transparent: true } ) ];
const geometries = Array.from( { length: 3 }, () => { const g = new T.BoxGeometry(); g.groups[ 3 ].materialIndex = 2; return g; } );
const make = () => { const m = new T.Mesh( pick( geometries ), rnd() < 0.1 ? Array.from( { length: 6 }, () => pick( materials ) ) : pick( materials ) ); m._effectiveZLayer = 0; if ( rnd() < 0.2 ) m.scale.x = - 1; m.updateMatrixWorld(); return m; };
const cam = new T.PerspectiveCamera(), depth = ( a, b ) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.object._effectiveZLayer - b.object._effectiveZLayer || a.id - b.id;
const scenes = [ 3, 30, 300 ].map( ( n ) => ( { n, list: new RenderList( { getNode: () => ( { setLights() {} } ) }, new T.Scene(), cam ), objects: Array.from( { length: n }, make ), z: new Map() } ) ); let bad = 0, checks = 0, warm = 0, seen;
for ( let f = 0; f < 20000; f ++ ) {
	const S = pick( scenes ), { list, objects, z, n } = S; const r = rnd();
	if ( r < 0.1 ) objects[ Math.floor( rnd() * objects.length ) ] = make(); else if ( r < 0.2 && objects.length > 2 ) objects.splice( Math.floor( rnd() * objects.length ), 1 ); else if ( r < 0.3 && objects.length < n + 5 ) objects.push( make() ); else if ( r < 0.35 ) { const i = pick( objects ), j = pick( objects );[ i.material, j.material ] = [ j.material, i.material ]; } else if ( r < 0.4 ) pick( objects )._effectiveZLayer = pick( [ 0, 1, null ] ); else if ( r < 0.42 ) pick( objects ).renderOrder = pick( [ 0, 1 ] ); else if ( r < 0.44 ) list.clear();
	const hidden = rnd() < 0.1 ? pick( objects ) : null, occ = rnd() < 0.05, custom = rnd() < 0.05 ? pick( [ () => 0, ( a, b ) => b.id - a.id ] ) : null; if ( occ ) pick( objects ).occlusionTest = true;
	list.begin(); for ( const o of objects ) { if ( o === hidden ) continue; if ( ! z.has( o ) || rnd() < 0.3 ) z.set( o, Math.floor( rnd() * 8 ) / 4 ); if ( Array.isArray( o.material ) ) o.geometry.groups.forEach( ( g ) => list.push( o, o.geometry, o.material[ g.materialIndex ], 0, z.get( o ), g, null ) ); else list.push( o, o.geometry, o.material, 0, z.get( o ), null, null ); }
	list.finish(); if ( occ ) objects.forEach( ( o ) => { o.occlusionTest = false; } ); const pushed = list.opaque.slice(), before = list._sortedItems; seen = [];
	list.sort( custom && ( ( a, b ) => ( seen.push( a, b ), custom( a, b ) ) ), null ); if ( before === list._sortedItems && pushed.length > 1 && ! occ && ! custom ) warm ++;
	const want = custom ? pushed.slice().sort( custom ) : list.occlusionQueryCount > 0 ? pushed.slice().sort( depth ) : reference( pushed ); checks ++; let ok = want.length === list.opaque.length && want.every( ( x, i ) => x === list.opaque[ i ] );
	if ( custom ) { const again = []; pushed.slice().sort( ( a, b ) => ( again.push( a, b ), custom( a, b ) ) ); if ( again.length !== seen.length || again.some( ( x, i ) => x !== seen[ i ] ) ) ok = false; }
	if ( ! ok ) bad ++; if ( rnd() < 0.3 ) list.opaque.unshift( list.renderItems[ 0 ] ); // like the background
}
console.log( 'frames', checks, 'from the last frame', warm, 'wrong', bad );
