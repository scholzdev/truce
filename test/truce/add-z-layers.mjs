// Gives everything that is added to a scene its zLayer. Run it again after every merge from three.js.
// Usage: node test/truce/add-z-layers.mjs [files...]
//        node test/truce/add-z-layers.mjs --self-test
/* global console, process */
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import * as acorn from 'acorn';

const root = resolve( import.meta.dirname, '../..' );

// these run with WebGLRenderer only
// Pass.js stays, because libraries draw its full screen quad with WebGPURenderer too
const webGLOnly = /^examples\/jsm\/(libs|offscreen|postprocessing\/(?!Pass\.js))|WebGL|\/ShadowMapViewer\.js$/;

const drawn = /^(Mesh|InstancedMesh|BatchedMesh|SkinnedMesh|Line|LineSegments|LineLoop|Points|Sprite|Group)$|Helper$/;
const neverDrawn = /(Light|Camera|LightProbe|LightProbeGrid|Audio|AudioListener)$/;
const sceneName = /scene\d*$/i;

function walk( node, parent, visit ) {

	node.parent = parent;
	visit( node );

	for ( const key in node ) {

		if ( key === 'parent' ) continue;

		for ( const child of [ node[ key ] ].flat() ) {

			if ( child && typeof child.type === 'string' ) walk( child, node, visit );

		}

	}

}

const calleeName = ( node ) => node.callee.type === 'MemberExpression' ? node.callee.property.name : node.callee.name;
const lowerFirst = ( name ) => name.replace( /^[A-Z]+(?![a-z])|^[A-Z]/, ( start ) => start.toLowerCase() );

// The constructor behind `new X()` and `new X().translateX()`.
function construction( node ) {

	while ( node.type === 'CallExpression' && node.callee.type === 'MemberExpression' ) node = node.callee.object;
	return node.type === 'NewExpression' ? calleeName( node ) : null;

}

function isRepeatable( node ) {

	if ( node.type === 'Identifier' || node.type === 'ThisExpression' || node.type === 'Literal' ) return true;
	return node.type === 'MemberExpression' && isRepeatable( node.object ) && ( ! node.computed || isRepeatable( node.property ) );

}

const isStatementList = ( node ) => [ 'Program', 'BlockStatement', 'StaticBlock', 'SwitchCase' ].includes( node.type );
const statementsOf = ( node ) => node.type === 'SwitchCase' ? node.consequent : node.body;

// Returns the edits for one script as [ start, end, text ] and the places it could not handle.
function transformScript( code ) {

	const ast = acorn.parse( code, { ecmaVersion: 'latest', sourceType: 'module', locations: true } );
	const text = ( node ) => code.slice( node.start, node.end );

	const nodes = [];
	const names = new Set();
	walk( ast, null, ( node ) => {

		nodes.push( node );
		if ( node.type === 'Identifier' ) names.add( node.name );

	} );

	// every expression that is assigned to a name, keyed by the source text of the name
	const values = new Map();
	const sceneProperties = new Set();
	const bind = ( key, value ) => values.set( key, [ ...( values.get( key ) ?? [] ), value ] );

	for ( const node of nodes ) {

		if ( node.type === 'VariableDeclarator' && node.init ) bind( text( node.id ), node.init );
		if ( node.type === 'AssignmentExpression' ) bind( text( node.left ), node.right );
		if ( node.type === 'PropertyDefinition' && node.value ) bind( 'this.' + text( node.key ), node.value );
		if ( node.type === 'Property' && node.value.type === 'NewExpression' && calleeName( node.value ) === 'Scene' ) sceneProperties.add( text( node.key ) );

	}

	const scenes = new Set();

	for ( const [ key, list ] of values ) {

		if ( ! list.some( ( value ) => construction( value ) === 'Scene' ) ) continue;
		scenes.add( key );
		if ( key.includes( '.' ) ) sceneProperties.add( key.split( '.' ).pop() );

	}

	for ( const node of nodes ) {

		if ( node.params ) {

			for ( const param of node.params ) {

				const id = param.type === 'AssignmentPattern' ? param.left : param;
				if ( id.type === 'Identifier' && sceneName.test( id.name ) ) scenes.add( id.name );

			}

		}

		// scenes that come out of a loader or another module
		if ( node.type === 'CallExpression' && node.arguments.length > 1 && /^(render|pass|compileAsync)$/.test( calleeName( node ) ) ) {

			const first = node.arguments[ calleeName( node ) === 'compileAsync' ? 2 : 0 ];
			if ( first && sceneName.test( text( first ).split( '.' ).pop() ) && ! ( values.get( text( first ) ) ?? [] ).some( ( value ) => drawn.test( construction( value ) ) ) ) scenes.add( text( first ) );

		}

	}

	for ( let size = 0; size !== scenes.size; ) {

		size = scenes.size;

		for ( const [ key, list ] of values ) {

			if ( list.some( ( value ) => scenes.has( text( value ) ) ) ) scenes.add( key );

		}

	}

	const isScene = ( node ) => {

		if ( node.type === 'ThisExpression' ) {

			for ( let p = node.parent; p; p = p.parent ) {

				if ( p.type === 'ClassDeclaration' || p.type === 'ClassExpression' ) return p.superClass !== null && /Scene$/.test( text( p.superClass ) );

			}

			return false;

		}

		return scenes.has( text( node ) ) || ( node.type === 'MemberExpression' && sceneProperties.has( node.property.name ) );

	};

	// lights and cameras need a layer only if something that is drawn hangs below them
	const children = new Map();

	for ( const node of nodes ) {

		if ( node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && /^(add|attach)$/.test( node.callee.property.name ) ) {

			const key = text( node.callee.object );
			children.set( key, [ ...( children.get( key ) ?? [] ), ...node.arguments ] );

		}

	}

	// The block or function that declares the variable `name` for the code at `node`.
	function scopeOf( name, node ) {

		const declares = ( statement ) => statement.type === 'VariableDeclaration' && statement.declarations.some( ( { id } ) => text( id ) === name );

		for ( let p = node.parent; p; p = p.parent ) {

			if ( ( isStatementList( p ) && statementsOf( p ).some( declares ) ) || p.params?.some( ( param ) => text( param ) === name ) ) return p;

		}

		return null;

	}

	function isSkipped( node, seen = new Set() ) {

		if ( node.type === 'Literal' || ( node.type === 'Identifier' && node.name === 'undefined' ) ) return true;
		if ( node.type === 'MemberExpression' && node.property.name === 'target' ) return true;

		const key = text( node );
		if ( seen.has( key ) ) return true;
		seen.add( key );

		// two functions can use the same name for different objects
		const name = key.match( /^[\w$]+/ )?.[ 0 ];
		const scope = scopeOf( name, node );
		const isSame = ( other ) => scopeOf( name, other ) === scope;

		// a copy or another name of a light is a light
		const isNeverDrawn = ( value ) => {

			const origin = value.type === 'CallExpression' && calleeName( value ) === 'clone' ? value.callee.object : value;
			return isRepeatable( origin ) ? isSkipped( origin, seen ) : neverDrawn.test( construction( origin ) );

		};

		// what comes out of a cache was put into it by another assignment
		const sources = isRepeatable( node ) ? ( values.get( key ) ?? [] ).filter( ( value ) => value.type !== 'Literal' && isSame( value ) && ! ( value.type === 'CallExpression' && calleeName( value ) === 'get' ) ) : [ node ];
		const object3D = /target/i.test( key ) && sources.every( ( value ) => construction( value ) === 'Object3D' );

		return sources.length > 0 &&
			( object3D || sources.every( isNeverDrawn ) ) &&
			( children.get( key ) ?? [] ).filter( isSame ).every( ( child ) => isSkipped( child, seen ) );

	}

	// whether `name.zLayer = ...` already stands, or is about to, between the declaration of the name and `statement`
	function isAssigned( key, statement ) {

		const name = key.match( /^[\w$]+/ )?.[ 0 ];
		const assigns = ( node ) =>
			( node.type === 'ExpressionStatement' && node.expression.type === 'AssignmentExpression' && text( node.expression.left ) === key + '.zLayer' ) ||
			( statements.get( node )?.lines.some( ( line ) => line.startsWith( key + '.zLayer ' ) ) ?? false );
		const redefines = ( node ) =>
			( node.type === 'VariableDeclaration' && node.declarations.some( ( d ) => text( d.id ) === name ) ) ||
			( node.type === 'ExpressionStatement' && node.expression.type === 'AssignmentExpression' && text( node.expression.left ) === key );

		for ( let node = statement; node.parent; node = node.parent ) {

			if ( ! isStatementList( node.parent ) ) continue;

			const list = statementsOf( node.parent );

			for ( let i = list.indexOf( node ) - 1; i >= 0; i -- ) {

				if ( assigns( list[ i ] ) ) return true;
				if ( redefines( list[ i ] ) ) return false;

			}

		}

		return false;

	}

	function freshName( node ) {

		let base = construction( node );

		if ( base === null && node.type === 'CallExpression' ) {

			const callee = calleeName( node ) ?? '';
			if ( callee === 'clone' ) base = ( node.callee.object.property ?? node.callee.object ).name + 'Clone';
			else base = callee.match( /^(?:get|create|make|build)([A-Z]\w*)$/ )?.[ 1 ] ?? null;

		}

		base = lowerFirst( base ?? 'object' );

		let name = base;
		for ( let i = 2; names.has( name ); i ++ ) name = base + i;
		names.add( name );

		return name;

	}

	const statements = new Map(); // statement -> { lines, replacements }
	const unhandled = [];

	for ( const call of nodes ) {

		if ( call.type !== 'CallExpression' || call.callee.type !== 'MemberExpression' ) continue;

		const method = call.callee.property.name;
		const receiver = call.callee.object;
		let targets = [];
		let operator = '=';

		if ( method === 'add' || method === 'attach' ) {

			if ( ! isScene( receiver ) ) {

				const last = text( receiver ).split( '.' ).pop();
				if ( sceneName.test( last ) && ! /gltf|collada|fbx|model|asset/i.test( text( receiver ) ) && ! ( values.get( text( receiver ) ) ?? [] ).length ) unhandled.push( call );
				continue;

			}

			targets = call.arguments;
			// attach() moves an object that may already have its own layer
			if ( method === 'attach' ) operator = '??=';

		} else if ( /^(render|compileAsync)$/.test( method ) && /renderer$/i.test( text( receiver ) ) && call.arguments.length > 1 ) {

			// an object that is drawn or compiled without being in a scene yet
			const object = call.arguments[ 0 ];
			const constructed = ( values.get( text( object ) ) ?? [] ).some( ( value ) => drawn.test( construction( value ) ) );
			const detached = method === 'compileAsync' && call.arguments.length === 3 && text( object ) !== text( call.arguments[ 2 ] );

			if ( isScene( object ) || ! ( constructed || detached || object.type === 'ThisExpression' ) ) continue;

			targets = [ object ];

		} else {

			continue;

		}

		targets = targets.filter( ( node ) => ! isScene( node ) && ! isSkipped( node.type === 'SpreadElement' ? node.argument : node ) );
		if ( targets.length === 0 ) continue;

		let statement = call;
		while ( ! /Statement$|Declaration$/.test( statement.type ) && ! ( statement.parent.type === 'ArrowFunctionExpression' && statement.parent.body === statement ) ) statement = statement.parent;

		const simple = statement.type === 'ExpressionStatement' ? statement.expression === call || statement.expression.argument === call : statement === call;

		if ( ! simple && ! ( isStatementList( statement.parent ) && targets.every( isRepeatable ) ) ) {

			unhandled.push( call );
			continue;

		}

		const edit = statements.get( statement ) ?? { lines: [], replacements: [] };

		for ( let node of targets ) {

			if ( node.type === 'SpreadElement' ) {

				const line = `for ( const object of ${ text( node.argument ) } ) object.zLayer ${ operator } 0;`;
				const before = isStatementList( statement.parent ) ? statementsOf( statement.parent )[ statementsOf( statement.parent ).indexOf( statement ) - 1 ] : null;
				if ( ! before || text( before ) !== line ) edit.lines.push( line );
				continue;

			}

			let key;

			if ( isRepeatable( node ) ) {

				key = text( node );
				if ( isStatementList( statement.parent ) && isAssigned( key, statement ) ) continue;

			} else if ( node.type === 'AssignmentExpression' && isRepeatable( node.left ) ) {

				key = text( node.left );
				edit.lines.push( text( node ) + ';' );
				edit.replacements.push( [ node.start, node.end, key ] );

			} else {

				key = freshName( node );
				edit.lines.push( `const ${ key } = ${ text( node ) };` );
				edit.replacements.push( [ node.start, node.end, key ] );

			}

			const line = `${ key }.zLayer ${ operator } 0;`;
			if ( ! edit.lines.includes( line ) ) edit.lines.push( line );

		}

		if ( edit.lines.length > 0 ) statements.set( statement, edit );

	}

	const edits = [];

	for ( const [ statement, { lines, replacements } ] of statements ) {

		const lineStart = code.lastIndexOf( '\n', statement.start ) + 1;
		const indent = code.slice( lineStart ).match( /^[ \t]*/ )[ 0 ];
		const startsLine = lineStart + indent.length === statement.start;

		if ( isStatementList( statement.parent ) ) {

			const separator = startsLine ? '\n' + indent : ' ';
			edits.push( [ statement.start, statement.start, lines.join( separator ) + separator ], ...replacements );

		} else {

			// a body without braces: they are needed to keep the new lines under the same condition
			let body = text( statement );
			for ( const [ start, end, name ] of replacements.toSorted( ( a, b ) => b[ 0 ] - a[ 0 ] ) ) body = body.slice( 0, start - statement.start ) + name + body.slice( end - statement.start );
			if ( statement.type !== 'ExpressionStatement' ) body += ';';

			const inner = '\n' + indent + '\t';
			// `else` belongs on the line of the closing brace
			const gap = statement.parent.consequent === statement && code.slice( statement.end ).match( /^\s+(?=else\b)/ );
			const end = statement.end + ( gap ? gap[ 0 ].length : 0 );
			edits.push( [ statement.start, end, `{\n${ inner }${ [ ...lines, body ].join( inner ) }\n\n${ indent }}${ gap ? ' ' : '' }` ] );

		}

	}

	return { edits, unhandled };

}

export function transform( source, isHTML ) {

	const scripts = isHTML ?
		[ ...source.matchAll( /(<script type="module">)([\s\S]*?)<\/script>/g ) ].map( ( match ) => [ match.index + match[ 1 ].length, match[ 2 ] ] ) :
		[[ 0, source ]];

	const edits = [];
	const unhandled = [];

	for ( const [ offset, code ] of scripts ) {

		const result = transformScript( code );
		const line = source.slice( 0, offset ).split( '\n' ).length - 1;
		edits.push( ...result.edits.map( ( [ start, end, text ] ) => [ start + offset, end + offset, text ] ) );
		unhandled.push( ...result.unhandled.map( ( node ) => `${ node.loc.start.line + line }: ${ code.slice( node.start, node.end ).split( '\n' )[ 0 ] }` ) );

	}

	// from the end, and at equal starts the replacement before the insertion
	for ( const [ start, end, text ] of edits.sort( ( a, b ) => b[ 0 ] - a[ 0 ] || b[ 1 ] - a[ 1 ] ) ) {

		source = source.slice( 0, start ) + text + source.slice( end );

	}

	return { source, unhandled };

}

async function allFiles() {

	const list = async ( folder, extension ) => ( await readdir( join( root, folder ), { recursive: true } ) )
		.filter( ( file ) => file.endsWith( extension ) )
		.map( ( file ) => join( folder, file ) )
		.sort();

	const examples = [];

	for ( const file of await list( 'examples', '.html' ) ) {

		if ( ! file.includes( 'jsm' ) && ( await readFile( join( root, file ), 'utf8' ) ).includes( 'truce.webgpu' ) ) examples.push( file );

	}

	const modules = ( await list( 'examples/jsm', '.js' ) ).filter( ( file ) => ! webGLOnly.test( file ) );

	return [ ...examples, ...modules, ...await list( 'tsl/js', '.js' ) ];

}

function selfTest() {

	const run = ( input, expected ) => {

		const { source } = transform( input, false );
		assert.equal( source, expected );
		assert.equal( transform( source, false ).source, source, 'not idempotent' );

	};

	const scene = 'const scene = new THREE.Scene();\n';

	run( scene + 'scene.add( mesh );', scene + 'mesh.zLayer = 0;\nscene.add( mesh );' );
	run( scene + '\tscene.add( new THREE.GridHelper( 1 ) );', scene + '\tconst gridHelper = new THREE.GridHelper( 1 );\n\tgridHelper.zLayer = 0;\n\tscene.add( gridHelper );' );
	run( scene + 'if ( a ) scene.add( m );', scene + 'if ( a ) {\n\n\tm.zLayer = 0;\n\tscene.add( m );\n\n}' );
	run( scene + 'if ( a ) scene.add( m );\nelse scene.remove( m );', scene + 'if ( a ) {\n\n\tm.zLayer = 0;\n\tscene.add( m );\n\n} else scene.remove( m );' );
	run( scene + 'load( ( g ) => scene.add( g.scene ) );', scene + 'load( ( g ) => {\n\n\tg.scene.zLayer = 0;\n\tscene.add( g.scene );\n\n} );' );
	run( scene + 'const light = new THREE.DirectionalLight();\nscene.add( light, light.target, new THREE.AmbientLight() );', scene + 'const light = new THREE.DirectionalLight();\nscene.add( light, light.target, new THREE.AmbientLight() );' );
	for ( const code of [
		'const light = new THREE.PointLight();\nscene.add( light.clone() );',
		'const light = new THREE.SpotLight();\nconst target = light.target;\nscene.add( target );',
		'this.a = new THREE.PointLight();\nconst light = this.a;\nscene.add( light );',
		'let light = cache.get( a );\nif ( ! light ) light = new THREE.PointLight();\nscene.add( light );',
		'{\n\tconst light = new THREE.PointLight();\n\tscene.add( light );\n}\nfunction f() {\n\tconst light = new THREE.PointLight();\n\tlight.add( new THREE.Mesh() );\n}'
	] ) run( scene + code, scene + code );
	run( scene + 'const mesh = cache.get( a );\nscene.add( mesh, mesh.clone() );', scene + 'const mesh = cache.get( a );\nmesh.zLayer = 0;\nconst meshClone = mesh.clone();\nmeshClone.zLayer = 0;\nscene.add( mesh, meshClone );' );
	run( scene + 'const camera = new THREE.PerspectiveCamera();\ncamera.add( new THREE.Mesh() );\nscene.add( camera );', scene + 'const camera = new THREE.PerspectiveCamera();\ncamera.add( new THREE.Mesh() );\ncamera.zLayer = 0;\nscene.add( camera );' );
	run( scene + 'sceneFolder.add( params, \'x\' );\ngltf.scene.add( m );', scene + 'sceneFolder.add( params, \'x\' );\ngltf.scene.add( m );' );
	run( 'class A extends Scene {\n\tconstructor() {\n\t\tthis.add( m );\n\t}\n}', 'class A extends Scene {\n\tconstructor() {\n\t\tm.zLayer = 0;\n\t\tthis.add( m );\n\t}\n}' );
	run( scene + 'let m = a;\nm.zLayer = 1;\nscene.add( m );\nm = b;\nscene.add( m );', scene + 'let m = a;\nm.zLayer = 1;\nscene.add( m );\nm = b;\nm.zLayer = 0;\nscene.add( m );' );
	run( scene + 'await renderer.compileAsync( model, camera, scene );\nscene.add( model );', scene + 'model.zLayer = 0;\nawait renderer.compileAsync( model, camera, scene );\nscene.add( model );' );

	console.log( 'self-test passed' );

}

if ( process.argv[ 2 ] === '--self-test' ) {

	selfTest();

} else {

	const files = process.argv.length > 2 ? process.argv.slice( 2 ) : await allFiles();
	let changed = 0;

	for ( const file of files ) {

		const path = resolve( root, file );
		const before = await readFile( path, 'utf8' );
		const { source, unhandled } = transform( before, file.endsWith( '.html' ) );

		for ( const place of unhandled ) console.log( `unhandled ${ file }:${ place }` );

		if ( source !== before ) {

			await writeFile( path, source );
			changed ++;

		}

	}

	console.log( `${ changed } of ${ files.length } files changed` );

}
