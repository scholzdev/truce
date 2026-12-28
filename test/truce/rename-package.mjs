// Imports the library as `truce` instead of `three`. Run it again after every merge from three.js.
// Usage: node test/truce/rename-package.mjs
//        node test/truce/rename-package.mjs --self-test
//
// A plain merge has conflicts wherever three.js changed something next to an import. There are none if you run this on the old
// and the new version of three.js, commit both, and pick the difference: merge -s ours --no-commit, then cherry-pick --no-commit.
/* global console, process */
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve( import.meta.dirname, '../..' );

// build and docs are generated, and README.md explains both names
const folders = [ 'editor', 'examples', 'manual', 'src', 'test', 'tsl', 'utils' ];

// these tests compare with an unmodified three.js
const skipped = /^test\/truce\//;

// `three` as a whole word in quotes, or in front of a path that the package exports
const packageName = /(?<=(\\?['"`]))three(?=\1)|(?<![\w@./-])three(?=\\?\/(addons|src|tsl|webgpu)\b)/g;

// modules from a CDN that do not import three
const standalone = /\/npm\/(@mediapipe\/tasks-vision|lottie-web|three-html-render|web-ifc)@/;

// The import map as three.js has it, no matter whether this script already changed it.
function restoreNames( importMap ) {

	return importMap
		.replace( /"truce(\/[^"]*)?"/g, ( key, path = '' ) => importMap.includes( `"three${ path }"` ) ? key : `"three${ path }"` )
		.replace( /(^[ \t]*"truce["/].*\n)+\n?/gm, '' );

}

// Both names have to lead to the same files, or the page loads the library twice.
function addSecondName( importMap ) {

	// only the modules from a CDN use three/examples/
	const entries = importMap.match( /^[ \t]*"three(?!\/examples\/)["/].*$/gm ).map( ( line ) => line.replace( '"three', '"truce' ).replace( /,?\s*$/, ',\n' ) );

	return importMap.replace( /^[ \t]*"three["/]/m, ( line ) => entries.join( '' ) + '\n' + line );

}

export function transform( source ) {

	const rename = ( text ) => text.replace( packageName, 'truce' );

	const start = source.indexOf( '<script type="importmap">' );
	const end = source.indexOf( '</script>', start );
	if ( start === - 1 ) return rename( source );

	const importMap = restoreNames( source.slice( start, end ) );
	const urls = [ ...importMap.matchAll( /": *"(https:[^"]+)/g ), ...source.matchAll( /(?:from|import\() *'(https:[^']+)/g ) ];
	const needsThree = urls.some( ( [ , url ] ) => ! standalone.test( url ) );

	return rename( source.slice( 0, start ) ) + ( needsThree ? addSecondName : rename )( importMap ) + rename( source.slice( end ) );

}

async function allFiles() {

	const files = [];

	for ( const folder of folders ) {

		for ( const file of await readdir( join( root, folder ), { recursive: true } ) ) files.push( join( folder, file ) );

	}

	return files.filter( ( file ) => /\.(html|m?js|md)$/.test( file ) && ! skipped.test( file ) );

}

function selfTest() {

	const run = ( input, expected ) => {

		assert.equal( transform( input ), expected );
		assert.equal( transform( expected ), expected, 'not idempotent' );

	};

	const page = ( ...lines ) => `<script type="importmap">\n{\n${ lines.join( '\n' ) }\n}\n</script>\n`;

	run( 'import \'three\';\nimport { vec3 } from "three/tsl";', 'import \'truce\';\nimport { vec3 } from "truce/tsl";' );
	run( ' * @three_import import { A } from \'three/addons/A.js\';', ' * @three_import import { A } from \'truce/addons/A.js\';' );
	run( 'text += \'} from \\\'three\\\';\'; // see three/webgpu', 'text += \'} from \\\'truce\\\';\'; // see truce/webgpu' );
	run( '/[\'"](?:three\\/tsl)[\'"]/', '/[\'"](?:truce\\/tsl)[\'"]/' );
	run( '`three` and three.js, \'./three.module.js\', \'three-mesh-bvh\', \'@typegpu/three\', \'a/three/addons\'', '`truce` and three.js, \'./three.module.js\', \'three-mesh-bvh\', \'@typegpu/three\', \'a/three/addons\'' );

	const twoNames = page( '\t"truce": "a.js",', '\t"truce/addons/": "b/",', '', '\t"three": "a.js",', '\t"three/addons/": "b/",', '\t"three/examples/": "c/",', '\t"x": "https://cdn/npm/x@1/x.js"' );
	run( page( '\t"three": "a.js",', '\t"web-ifc": "https://cdn/npm/web-ifc@1/x.js"' ), page( '\t"truce": "a.js",', '\t"web-ifc": "https://cdn/npm/web-ifc@1/x.js"' ) );
	run( page( '\t"three": "a.js",', '\t"three/addons/": "b/",', '\t"three/examples/": "c/",', '\t"x": "https://cdn/npm/x@1/x.js"' ), twoNames );
	run( page( '\t"three": "a.js"' ) + 'import x from \'https://cdn/npm/x@1/x.js\';', page( '\t"truce": "a.js",', '', '\t"three": "a.js"' ) + 'import x from \'https://cdn/npm/x@1/x.js\';' );
	// after a merge
	run( twoNames.replace( '"three": "a.js"', '"three": "new.js"' ), twoNames.replaceAll( '"a.js"', '"new.js"' ) );
	run( page( '\t"truce": "a.js",', '\t"truce/addons/": "b/",', '\t"three/examples/": "c/",', '\t"x": "https://cdn/npm/x@1/x.js"' ), twoNames );
	run( twoNames.replace( ',\n\t"x": "https://cdn/npm/x@1/x.js"', '' ).replace( ',\n\t"three/examples/": "c/"', '' ), page( '\t"truce": "a.js",', '\t"truce/addons/": "b/"' ) );

	console.log( 'self-test passed' );

}

if ( process.argv[ 2 ] === '--self-test' ) {

	selfTest();

} else {

	const files = await allFiles();
	let changed = 0;

	for ( const file of files ) {

		const path = resolve( root, file );
		const before = await readFile( path, 'utf8' );
		const source = transform( before );

		if ( source !== before ) {

			await writeFile( path, source );
			changed ++;

		}

	}

	console.log( `${ changed } of ${ files.length } files changed` );

}
