/**
 * @license
 * Copyright 2010-2026 Three.js Authors
 * SPDX-License-Identifier: MIT
 *
 * The CommonJS build of truce is deprecated. truce is ESM-only going forward;
 * this entry now re-exports the ES module via require(esm) and will be removed
 * in a future release.
 * 
 * Replace `require('truce')` with `import * as THREE from 'truce'`.
 */
process.emitWarning(
	'`require("truce")` is deprecated and will be removed.\n' +
	'Replace `const THREE = require("truce")` with `import * as THREE from "truce"`.',
	{ type: 'DeprecationWarning', code: 'THREE_CJS_DEPRECATED' }
);
module.exports = require( './three.module.js' );
