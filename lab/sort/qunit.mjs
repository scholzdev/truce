import assert from 'node:assert/strict'; const tests = []; globalThis.QUnit = { module: ( n, f ) => f(), test: ( n, f ) => tests.push( [ n, f ] ) }; let bad = 0, checks = 0;
const check = ( f ) => ( ...a ) => { checks ++; try { f( ...a ); } catch ( e ) { bad ++; console.log( 'FAIL', a.at( - 1 ), e.message.split( '\n' ).slice( 0, 8 ).join( ' ' ) ); } };
const api = { true: check( ( v ) => assert.equal( v, true ) ), false: check( ( v ) => assert.equal( v, false ) ), strictEqual: check( ( a, b ) => assert.equal( a, b ) ), deepEqual: check( ( a, b ) => assert.deepEqual( a, b ) ) };
await import( process.argv[ 2 ] ); for ( const [ , f ] of tests ) await f( api ); console.log( tests.length, 'tests', checks, 'checks', bad, 'failed' );
