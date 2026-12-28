// Gives everything that comes from three.js the name Truce: code, files, messages, comments and pages. Run it again after
// every merge from three.js.
// Usage: node test/truce/rename.mjs               changes the files
//        node test/truce/rename.mjs --list        lists the places that still say "three", without changing anything
//        node test/truce/rename.mjs --self-test
//
// These places keep the old name: the copyright of the three.js authors, which the license asks for, packages and websites
// of other people, the import map entries that those packages need, and the number.
//
// A plain merge has conflicts wherever three.js changed something next to a name. There are none if you run this on the old
// and the new version of three.js, commit both, and pick the difference: merge -s ours --no-commit, then cherry-pick --no-commit.
/* global console, process */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve( import.meta.dirname, '../..' );
const repository = 'https://github.com/scholzdev/truce';

// `build` and `docs` are generated, README.md and MIGRATION.md compare both libraries, and the tests in this folder load an unmodified three.js.
// The two pages of the manual are lists of projects by other people
const skippedFiles = /^(build|docs|test\/truce)\/|^(LICENSE|README\.md|MIGRATION\.md|package-lock\.json)$|^examples\/(models|textures|fonts|screenshots)\/|^manual\/pages\/(libraries-and-plugins|useful-links)\.html$/;

// packages, websites, files and titles of other people
const otherProjects = [
	'(D|d)iscover three\\.js', '(T|t)hree\\.js (FBO motion trails|Journey)', 'THREE\\.(IK|MeshLine)',
	'@needle-tools/three-animation-pointer', '@takram/three-[a-z-]+', '@three\\.ez(/[a-z-]+)?', '@typegpu/three', '@types/three',
	'3d-tiles-renderer/three', 'discoverthreejs', 'io_three', 'react-three-fiber', 'three\\.ez', 'three-atmosphere', 'three-bmfont-text',
	'three-bvh-csg', 'three-clouds', 'three-components', 'three-csm', 'three-geospatial(-effects)?', 'three-gltf-extensions',
	'three-good-godrays', 'three-gpu-pathtracer', 'three-html-render', 'three-mesh-bvh', 'three-mesh-ui', 'three-pcd-loader',
	'three-plugins', 'three-raycaster-helper', 'three-subdivide', 'three-vdb-loader', 'threejs-journey', 'threejs-path-flow',
	'threejs-punk', 'toThreejsBuffers', 'troika-three-text', 'threedscans'
];

// the number
const numbers = [
	'(T|t)hree-(dimensional|level|component|section)', '(T|t)hree D Scans', 'Three color values', 'THREE_COMPONENT_TYPES', 'THREE_OVER_SIXTEENPI',
	'ThreeMFLoader', 'threeTone', 'threeDExpected', '\\.ThreeD\\b', '\\bThreeD:', 'AtLeastThree', 'SmallestThree'
];

const license = 'Copyright[^\\n]*Three\\.js Authors';

const kept = new RegExp( [ license, ...otherProjects, ...numbers ].join( '|' ), 'g' );
const url = /https?:\/\/[^\s'"`<>()[\]{}|]+/g;

// where the word is the library, although nothing but the sentence says so
const sentences = [
	[ /(is not valid in |back to the |generates a |drawn in |This tells |that helps |used by |calling |over how |lights in )three\b(?!-)/g, '$1Truce' ],
	[ /(built on |WebGL cubemap in |to reflect but |Issue #1: The )[Tt]hree\b/g, '$1Truce' ],
	[ /\bthreee(?=\.min\.js)/g, 'trucee' ],
	[ /^(\s*\/\/ )three(?= tries webgl2)/gm, '$1Truce' ]
];

const rules = [

	// files
	[ /\bThree(\\?\.(?:Core|Legacy|Nodes|TSL|WebGPU)\b)/g, 'Truce$1' ],
	[ /(?<=\/)Three(\\?\.js\b|\(\\\.)/g, 'Truce$1' ],
	[ /\bthree(\\?\.(?:addons|cjs|core|min|module|nodes|source|tsl|webgpu)\b)/g, 'truce$1' ],
	[ /\bui\.three\.js\b/g, 'ui.truce.js' ],

	// the name in a text
	[ /(?<![\w/-])(?:three|Three|THREE)\.js(?![\w-])/g, 'Truce' ],
	[ /(?<![\w/.#@-])(?:threejs|threeJS|ThreeJS|Threejs|THREEJS)(?![\w-])/g, 'Truce' ],
	[ /\b(?:three|Three)\.js\b/g, 'truce' ],

	// the name in code
	[ /(?<![A-Za-z])THREE(?![A-Za-z])/g, 'TRUCE' ],
	[ /(?<=\bto)THREE(?=[A-Z][a-z])/g, 'TRUCE' ],
	[ /(?<![A-Za-z])three(?:js|JS)/g, 'truce' ],
	[ /(?<![A-Za-z])Three(?:js|JS)/g, 'Truce' ],
	[ /(?<![A-Za-z])three(?=[A-Z])/g, 'truce' ],
	[ /(?<=[a-z])Three(?=[A-Z]|\b)/g, 'Truce' ],
	[ /(?<![A-Za-z])Threeify\b|(?<![A-Za-z])threeify\b/g, 'truceify' ],
	[ /(?<![A-Za-z])three(?=-(?:devtools|editor|inspector|loading|namespace)|_(?:default|import)\b|_default_)/g, 'truce' ],
	[ /(?<=\b(?:R_|highlight-|tern-))three\b/g, 'truce' ],

	// the package: a word of its own in quotes, or in front of a path that the package exports
	[ /(?<=(\\?['"`]))three(?=\1)|(?<![\w@./-])three(?=\\?\/(addons|src|tsl|webgpu)\b)/g, 'truce' ]

];

// The website and the repository of three.js. The fork has the same history, so links to a file still work.
function transformUrl( link ) {

	if ( /three/i.test( link ) === false ) return link;

	const [ , trail ] = link.match( /([.,;:!?]*)$/ );
	const address = link.slice( 0, link.length - trail.length );

	const file = address.match( /^https:\/\/github\.com\/mrdoob\/three\.js\/(blob|tree|commit)\/(dev|master)?(.*)$/ );
	if ( file !== null ) return `${ repository }/${ file[ 1 ] }/${ file[ 2 ] ? 'main' : '' }${ file[ 3 ] }` + trail;

	if ( /^https:\/\/raw\.githubusercontent\.com\/mrdoob\/three\.js\/(dev|master)\//.test( address ) ) {

		return address.replace( /mrdoob\/three\.js\/(dev|master)/, 'scholzdev/truce/main' ) + trail;

	}

	if ( /^https:\/\/raw\.githack\.com\/mrdoob\/three\.js\/dev\//.test( address ) ) return address.replace( 'mrdoob/three.js/dev', 'scholzdev/truce/main' ) + trail;
	if ( /^https:\/\/github\.com\/mrdoob\/three\.js\/issues\/new/.test( address ) ) return `${ repository }/issues/new` + trail;
	if ( /^https:\/\/github\.com\/mrdoob\/three\.js\.git/.test( address ) ) return `${ repository }.git` + trail;
	if ( /^https:\/\/github\.com\/mrdoob\/three\.js\/?$/.test( address ) ) return repository + trail;
	if ( /^https:\/\/discourse\.threejs\.org/.test( address ) ) return `${ repository }/issues` + trail;
	if ( /^https:\/\/github\.com\/mrdoob\/three\.js\/wiki\/Three\.js-Shading-Language/.test( address ) ) return `${ repository }/blob/main/tsl/content/Guide.md` + trail;
	if ( /^https:\/\/(www\.)?(threejs\.org|npmjs\.com\/package\/three$)/.test( address ) ) return repository + trail;

	return link;

}

function transformText( text ) {

	const saved = [];
	const save = ( value ) => `\u0001${ saved.push( value ) - 1 }\u0002`;

	text = text
		// previews of the original website and its account
		.replace( /[ \t]*<meta (?:property|name)="[a-z:]+" content="(?:https:\/\/threejs\.org\/[^"]*|@threejs)" ?\/?>\r?\n/g, '' )

		// discussions of the original. they do not exist in the repository of the fork
		.replace( /https:\/\/github\.com\/mrdoob\/three\.js\/(?:issues|pull)\/(\d+)(?:#[\w-]+)?/g, 'upstream #$1' )
		.replace( /\bmrdoob\/three(?:\.js)?#(\d+)/g, 'upstream #$1' )

		.replace( url, ( link ) => save( transformUrl( link ) ) )
		.replace( kept, save );

	for ( const [ pattern, name ] of sentences ) text = text.replace( pattern, name );
	for ( const [ pattern, name ] of rules ) text = text.replace( pattern, name );

	// eslint-disable-next-line no-control-regex
	while ( /\u0001\d+\u0002/.test( text ) ) text = text.replace( /\u0001(\d+)\u0002/g, ( _, i ) => saved[ i ] );

	return text;

}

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

	return importMap
		.replace( /^[ \t]*"three["/]/m, ( line ) => entries.join( '' ) + '\n' + line )
		.replace( /(": *")([^"]*)/g, ( _, start, value ) => start + transformText( value ) );

}

export function transform( source ) {

	const start = source.indexOf( '<script type="importmap">' );
	const end = source.indexOf( '</script>', start );
	if ( start === - 1 ) return transformText( source );

	const importMap = restoreNames( source.slice( start, end ) );
	const urls = [ ...importMap.matchAll( /": *"(https:[^"]+)/g ), ...source.matchAll( /(?:from|import\() *'(https:[^']+)/g ) ];
	const needsThree = urls.some( ( [ , address ] ) => ! standalone.test( address ) );

	return transformText( source.slice( 0, start ) ) + ( needsThree ? addSecondName : transformText )( importMap ) + transformText( source.slice( end ) );

}

const transformPath = ( path ) => path === 'examples/textures/gradientMaps/threeTone.jpg' ? path : path
	.replace( /(?<=^|\/|-|\.)three(js)?(?=[-./a-z]|$)/g, 'truce' )
	.replace( /(?<=\/)Three(?=\.)/g, 'Truce' );

const git = ( ...args ) => execFileSync( 'git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 } );
const allFiles = () => git( 'ls-files', '-z' ).split( '\0' ).filter( ( file ) => file !== '' && ! skippedFiles.test( file ) && existsSync( join( root, file ) ) );

// The text of a file, `null` if it is binary.
function readText( file ) {

	const content = readFileSync( join( root, file ) );
	return content.includes( 0 ) ? null : content.toString( 'utf8' );

}

function selfTest() {

	const run = ( input, expected ) => {

		assert.equal( transform( input ), expected );
		assert.equal( transform( expected ), expected, 'not idempotent' );

	};

	const page = ( ...lines ) => `<script type="importmap">\n{\n${ lines.join( '\n' ) }\n}\n</script>\n`;

	// the package
	run( 'import * as THREE from \'three\';\nimport { vec3 } from "three/tsl";', 'import * as TRUCE from \'truce\';\nimport { vec3 } from "truce/tsl";' );
	run( ' * @three_import import { A } from \'three/addons/A.js\';', ' * @truce_import import { A } from \'truce/addons/A.js\';' );
	run( 'text += \'} from \\\'three\\\';\'; // see three/webgpu', 'text += \'} from \\\'truce\\\';\'; // see truce/webgpu' );
	run( '/[\'"](?:three\\/tsl)[\'"]/', '/[\'"](?:truce\\/tsl)[\'"]/' );

	// code
	run( 'new THREE.Mesh(); window.__THREE__ = 1; `THREE.${ type }`; toTHREEBone(); THREE_TO_WEBGL', 'new TRUCE.Mesh(); window.__TRUCE__ = 1; `TRUCE.${ type }`; toTRUCEBone(); TRUCE_TO_WEBGL' );
	run( 'threeObject0, objThree.position, isThreeObject( a ), toThree', 'truceObject0, objTruce.position, isTruceObject( a ), toTruce' );
	run( 'class="threejs_center" threejsLessonUtils.add() .three-inspector', 'class="truce_center" truceLessonUtils.add() .truce-inspector' );

	// files
	run( '\'./Three.Core.js\' \'../src/Three.js\' ../build/three.module.js /^three\\.webgpu.*\\.js$/', '\'./Truce.Core.js\' \'../src/Truce.js\' ../build/truce.module.js /^truce\\.webgpu.*\\.js$/' );
	assert.equal( transformPath( 'manual/resources/threejs-fog.js' ), 'manual/resources/truce-fog.js' );
	assert.equal( transformPath( 'src/Three.WebGPU.js' ), 'src/Truce.WebGPU.js' );
	assert.equal( transformPath( 'test/unit/three.source.unit.js' ), 'test/unit/truce.source.unit.js' );
	assert.equal( transformPath( 'editor/js/libs/tern-threejs/build-defs.js' ), 'editor/js/libs/tern-truce/build-defs.js' );
	assert.equal( transformPath( 'examples/webgl_math_three_numbers.html' ), 'examples/webgl_math_three_numbers.html' );

	// text
	run( 'With three.js, Three.js or threejs. A three.js scene.', 'With Truce, Truce or Truce. A Truce scene.' );
	run( '<a href="https://threejs.org" target="_blank">three.js</a>', `<a href="${ repository }" target="_blank">Truce</a>` );
	run( 'See https://github.com/mrdoob/three.js/issues/21819.', 'See upstream #21819.' );
	run( 'https://github.com/mrdoob/three.js/blob/dev/src/a.js', `${ repository }/blob/main/src/a.js` );
	run( 'https://github.com/mrdoob/three.js/blob/b8d8a86/src/a.js', `${ repository }/blob/b8d8a86/src/a.js` );
	run( '\t<meta property="og:url" content="https://threejs.org/examples/a.html">\n\t<title>', '\t<title>' );

	// what stays
	const same = ( text ) => run( text, text );
	same( ' * Copyright 2010-2026 Three.js Authors' );
	same( 'three vertices, all three, three-dimensional, THREE_OVER_SIXTEENPI, ThreeMFLoader, threeTone.jpg' );
	same( 'the course Three.js Journey, THREE.MeshLine' );
	same( '\'three-mesh-bvh\', \'@typegpu/three\', https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.10/build/index.module.js' );

	// import maps
	const twoNames = page( '\t"truce": "truce.js",', '\t"truce/addons/": "b/",', '', '\t"three": "truce.js",', '\t"three/addons/": "b/",', '\t"three/examples/": "c/",', '\t"x": "https://cdn/npm/x@1/x.js"' );
	run( page( '\t"three": "a.js",', '\t"web-ifc": "https://cdn/npm/web-ifc@1/x.js"' ), page( '\t"truce": "a.js",', '\t"web-ifc": "https://cdn/npm/web-ifc@1/x.js"' ) );
	run( page( '\t"three": "truce.js",', '\t"three/addons/": "b/",', '\t"three/examples/": "c/",', '\t"x": "https://cdn/npm/x@1/x.js"' ), twoNames );
	run( page( '\t"three": "../build/three.module.js"' ) + 'import x from \'https://cdn/npm/x@1/x.js\';', page( '\t"truce": "../build/truce.module.js",', '', '\t"three": "../build/truce.module.js"' ) + 'import x from \'https://cdn/npm/x@1/x.js\';' );
	run( twoNames.replace( ',\n\t"x": "https://cdn/npm/x@1/x.js"', '' ).replace( ',\n\t"three/examples/": "c/"', '' ), page( '\t"truce": "truce.js",', '\t"truce/addons/": "b/"' ) );

	console.log( 'self-test passed' );

}

function list() {

	for ( const file of allFiles() ) {

		if ( /three/i.test( file ) ) console.log( `${ file }: the name of the file` );

		const text = readText( file );
		if ( text === null ) continue;

		text.split( '\n' ).forEach( ( line, i ) => {

			for ( const [ match ] of line.matchAll( /.{0,60}three.{0,60}/gi ) ) console.log( `${ file }:${ i + 1 }: ${ match.trim() }` );

		} );

	}

}

function run() {

	let changed = 0;
	let renamed = 0;

	for ( const file of allFiles() ) {

		const before = readText( file );

		if ( before !== null ) {

			const source = transform( before );

			if ( source !== before ) {

				writeFileSync( join( root, file ), source );
				changed ++;

			}

		}

		const path = transformPath( file );

		if ( path !== file ) {

			// `git mv` needs the folder
			execFileSync( 'mkdir', [ '-p', join( root, path, '..' ) ] );
			git( 'mv', file, path );
			renamed ++;

		}

	}

	console.log( `${ changed } files changed, ${ renamed } renamed` );

}

if ( process.argv[ 2 ] === '--self-test' ) selfTest();
else if ( process.argv[ 2 ] === '--list' ) list();
else run();
