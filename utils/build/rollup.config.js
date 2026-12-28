const GLSL_COMMENT = '/* glsl */';

function glsl() {

	return {

		name: 'glsl',

		async transform( code, id ) {

			if ( /\.glsl\.js$/.test( id ) === false ) return null;

			const { codeEditor } = await this.parseAndWalk(
				code,
				{
					TemplateLiteral( node, api ) {

						const commentStart = node.start - GLSL_COMMENT.length;

						if ( code.slice( commentStart, node.start ) !== GLSL_COMMENT ) return;

						api.codeEditor.overwrite(
							commentStart,
							node.end,
							JSON.stringify(
								code
									.slice( node.start + 1, node.end - 1 )
									.trim()
									.replace( /\r/g, '' )
									.replace( /[ \t]*\/\/.*\n/g, '' ) // remove //
									.replace( /[ \t]*\/\*[\s\S]*?\*\//g, '' ) // remove /* */
									.replace( /\n{2,}/g, '\n' ) // # \n+ to \n
							)
						);

						api.skipChildren();

					}
				},
				{ codeEditor: true }
			);

			if ( codeEditor.hasChanged() === false ) return null;

			return {
				code: codeEditor.toString(),
				map: codeEditor.generateMap()
			};

		}

	};

}

/**
 * @type {Array<import('rollup').RollupOptions>}
 */
const builds = [
	{
		input: {
			'truce.core.js': 'src/Truce.Core.js',
			'truce.module.js': 'src/Truce.js',
			'truce.nodes.js': 'src/Truce.Nodes.js',
			'truce.webgpu.js': 'src/Truce.WebGPU.js',
			'truce.tsl.js': 'src/Truce.TSL.js',
		},
		plugins: [
			glsl()
		],
		preserveEntrySignatures: 'allow-extension',
		output: [
			{
				format: 'esm',
				dir: 'build',
				minifyInternalExports: false,
				entryFileNames: '[name]',
				banner: '/**\n * @license\n * Copyright 2010-2026 Three.js Authors\n * SPDX-License-Identifier: MIT\n */'
			}
		]
	}
];

export default builds;
