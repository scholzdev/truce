// hooks RenderList.sort(): REFERENCE=1 sorts with a comparator written from the task text, not from the source, every run checks the rules of the order
export const report = { lists: 0, broken: [], mixed: 0 };
const mirrored = ( o ) => o.matrixWorld.determinant() < 0 ? 1 : 0, lay = ( i ) => i.object._effectiveZLayer ?? 0;
const free = ( m ) => m.depthTest && m.depthWrite && ! m.stencilWrite && m.blending <= 1; // the order of these is not visible
const keys = ( i ) => [ i.groupOrder, i.renderOrder, lay( i ), i.material.id, ...( free( i.material ) ? [ i.geometry.id, i.group ? i.group.materialIndex : 0, mirrored( i.object ), i.object.castShadow ? 1 : 0, i.object.receiveShadow ? 1 : 0 ] : [ 0, 0, 0, 0, 0 ] ), i.z, i.id ];
const by = ( f ) => ( a, b ) => { const x = f( a ), y = f( b ); for ( let k = 0; k < x.length; k ++ ) if ( x[ k ] !== y[ k ] ) return x[ k ] < y[ k ] ? - 1 : 1; return 0; };
const reference = by( keys ), depth = by( ( i ) => [ i.groupOrder, i.renderOrder, i.z, lay( i ), i.id ] ), back = by( ( i ) => [ i.groupOrder, i.renderOrder, - i.z, lay( i ), i.id ] ), rules = by( ( i ) => [ i.groupOrder, i.renderOrder, lay( i ) ] );
const same = ( a, b ) => a.length === b.length && a.every( ( x, i ) => x === b[ i ] );
export async function hookOrder( root ) {
	const { default: RenderList } = await import( root + '/src/renderers/common/RenderList.js' ); const { sort } = RenderList.prototype;
	RenderList.prototype.sort = function ( o, t ) {
		const wantO = this.opaque.slice().sort( this.occlusionQueryCount > 0 ? depth : reference ), wantT = this.transparent.slice().sort( back ), wantD = this.transparentDoublePass.slice().sort( back );
		sort.call( this, process.env.REFERENCE && this.occlusionQueryCount === 0 ? reference : o, t ); report.lists ++;
		if ( ! same( this.transparent, wantT ) || ! same( this.transparentDoublePass, wantD ) ) report.broken.push( 'transparent' );
		if ( process.env.OLDORDER ) return;
		if ( ! same( this.opaque, wantO ) ) report.broken.push( 'opaque' );
		if ( this.occlusionQueryCount === 0 ) for ( let i = 1; i < this.opaque.length; i ++ ) { const c = rules( this.opaque[ i - 1 ], this.opaque[ i ] ); if ( c > 0 ) report.broken.push( 'rules' ); if ( c !== 0 ) report.mixed ++; }
	};
}
