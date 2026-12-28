// SET=peak (79 cases and the x cases of the review), more (cases of the other review, moving and still), fuzz (SEEDS)
export async function load() {
	const [ a, b, c ] = await Promise.all( [ import( './cases-peak.mjs' ), import( './cases2.mjs' ), import( './cases3.mjs' ) ] );
	return ( T ) => ( { peak: () => a.makeCases( T ), more: () => b.makeCases( T ), fuzz: () => c.makeCases( T ) } )[ process.env.SET ?? 'peak' ]();
}
export const makeCases = await load();
