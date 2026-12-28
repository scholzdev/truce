import { FloatType, RGBAFormat } from '../../constants.js';
import { Matrix4 } from '../../math/Matrix4.js';
import { MATRICES_PER_LINE } from '../../nodes/accessors/ObjectTable.js';
import { getMotionMatrix, getShadowMotionVersion } from '../../nodes/lighting/ShadowMotion.js';
import { DataTexture } from '../../textures/DataTexture.js';

const TEXELS_PER_MATRIX = 4;
const FLOATS_PER_MATRIX = TEXELS_PER_MATRIX * 4;

const _identity = /*@__PURE__*/ new Matrix4();
const _matrix = /*@__PURE__*/ new Matrix4();

/**
 * Holds how the objects of an {@link ObjectTable} have moved since the shadow maps were drawn that are not
 * drawn every frame, see {@link ShadowMotion}. Each shadow with moved objects has a block with a matrix for
 * each row of the object table. The other shadows have no block, so their shaders do not read the texture.
 *
 * @private
 */
class ShadowMotionTable {

	/**
	 * Constructs a new shadow motion table.
	 */
	constructor() {

		/**
		 * The texture with the matrices, `null` as long as nothing has moved.
		 *
		 * @type {?DataTexture}
		 * @default null
		 */
		this.texture = null;

		/**
		 * Whether the current render call uses the table or not. The passes of the shadow maps receive no shadows.
		 *
		 * @type {boolean}
		 * @default false
		 */
		this.enabled = false;

		/**
		 * The number of rows of a block.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.count = 0;

		/**
		 * The IDs of the objects in the rows, `-1` if a row has to be checked again in any case.
		 *
		 * @type {Int32Array}
		 */
		this.ids = new Int32Array( 0 );

		/**
		 * Whether the object of a row has moved for one of the shadows or not.
		 *
		 * @type {Uint8Array}
		 */
		this.moved = new Uint8Array( 0 );

		/**
		 * Whether a row was checked in this render call because something could have changed or not.
		 *
		 * @type {Uint8Array}
		 */
		this.checked = new Uint8Array( 0 );

		/**
		 * The version of all shadow maps when the rows were checked.
		 *
		 * @type {number}
		 * @default -1
		 */
		this.version = - 1;

		/**
		 * The shadows with a block, and the version of their shadow map the block belongs to.
		 *
		 * @type {Map<ShadowMotion, {index: number, version: number}>}
		 */
		this.blocks = new Map();

		/**
		 * The blocks of the previous render call.
		 *
		 * @type {Map<ShadowMotion, {index: number, version: number}>}
		 */
		this.previousBlocks = this.blocks;

		/**
		 * The number of rows of a block in the previous render call.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.previousCount = 0;

		/**
		 * The versions of the shadow maps when the shaders of this render call got their block.
		 *
		 * @type {Map<ShadowMotion, number>}
		 */
		this.usedVersions = new Map();

		/**
		 * The first line that changed with the last write.
		 *
		 * @type {number}
		 * @default 0
		 */
		this.firstChangedLine = 0;

		/**
		 * The last line that changed with the last write, smaller than the first one if nothing changed.
		 *
		 * @type {number}
		 * @default -1
		 */
		this.lastChangedLine = - 1;

	}

	/**
	 * Begins a render call. After that, {@link ShadowMotionTable#check} has to be called for each row.
	 *
	 * @param {number} count - The number of objects.
	 * @param {boolean} isShadowPass - Whether the objects are drawn into a shadow map.
	 */
	begin( count, isShadowPass ) {

		const version = getShadowMotionVersion();

		this.enabled = isShadowPass === false && version > 0;
		this.previousBlocks = this.blocks;
		this.previousCount = this.count;
		this.blocks = new Map();
		this.count = count;
		this.usedVersions.clear();

		if ( this.enabled === false ) {

			this.version = - 1;
			return;

		}

		if ( count > this.ids.length ) {

			this.ids = new Int32Array( count * 2 );
			this.moved = new Uint8Array( count * 2 );
			this.checked = new Uint8Array( count * 2 );
			this.version = - 1;

		}

		if ( this.version !== version ) this.ids.fill( - 1 );

		this.version = version;

	}

	/**
	 * Checks whether the object of a row has moved. Most objects stand still, so only their ID is compared.
	 *
	 * @param {number} row - The row.
	 * @param {Object3D} object - The 3D object.
	 * @param {boolean} isPlain - Whether the object is drawn with the table or not.
	 * @param {boolean} changed - Whether the world matrix in the row is a new one or not.
	 */
	check( row, object, isPlain, changed ) {

		const { ids, moved, checked } = this;
		const id = isPlain === true ? object.id : - 1;

		if ( id !== - 1 && ids[ row ] === id && changed === false ) {

			checked[ row ] = 0;
			if ( moved[ row ] === 1 ) this._addBlocks( object );

		} else {

			ids[ row ] = id;
			checked[ row ] = 1;
			moved[ row ] = id !== - 1 && this._addBlocks( object ) === true ? 1 : 0;

		}

	}

	/**
	 * Writes the matrices of all objects of the render call after they were checked.
	 *
	 * @param {Array<Array<Object>>} lists - The render lists.
	 * @return {boolean} Whether the texture has to be uploaded or not.
	 */
	write( lists ) {

		const { blocks, previousBlocks, checked, count } = this;

		if ( blocks.size === 0 ) return false;

		const isNew = this._ensureSize( blocks.size * count );

		let hasSameBlocks = isNew === false && previousBlocks.size === blocks.size && this.previousCount === count;

		for ( const [ motion, { index, version } ] of blocks ) {

			const previousBlock = previousBlocks.get( motion );

			if ( previousBlock === undefined || previousBlock.index !== index || previousBlock.version !== version ) hasSameBlocks = false;

		}

		this._resetChanges();

		let row = 0;

		for ( const list of lists ) {

			for ( let i = 0, l = list.length; i < l; i ++, row ++ ) {

				if ( hasSameBlocks === false || checked[ row ] === 1 ) this._writeRow( row, this.moved[ row ] === 1 ? list[ i ].object : null );

			}

		}

		return this.lastChangedLine >= this.firstChangedLine;

	}

	/**
	 * Writes the matrices of some objects again after custom code could change them.
	 *
	 * @param {Array<Object>} list - The render list.
	 * @param {number} start - The index of the first object.
	 * @param {number} count - The number of objects.
	 * @param {number} row - The row of the first object.
	 * @return {{changed: boolean, valid: boolean}} Whether a matrix changed, and whether the table can hold the motion of all objects.
	 */
	updateRows( list, start, count, row ) {

		this._resetChanges();

		let valid = true;

		if ( this.enabled === false ) return { changed: false, valid };

		for ( let i = 0; i < count; i ++ ) {

			const { object } = list[ start + i ];
			const records = object._shadowRecords;

			this.ids[ row + i ] = - 1;

			if ( records === null ) continue;

			for ( const { motion, version, matrixWorld } of records ) {

				const usedVersion = this.usedVersions.get( motion );

				// the shaders already read another block, or none

				if ( usedVersion !== undefined && usedVersion !== motion.version ) valid = false;
				else if ( this._getBlock( motion ) === null && version === motion.version && matrixWorld.equals( object.matrixWorld ) === false ) valid = false;

			}

			this._writeRow( row + i, object );

		}

		return { changed: this.lastChangedLine >= this.firstChangedLine, valid };

	}

	/**
	 * Returns the index of the first matrix of a shadow. The shaders get it once per render call.
	 *
	 * @param {ShadowMotion} motion - The shadow motion.
	 * @return {number} The index, `-1` if no object has moved.
	 */
	getFirstMatrix( motion ) {

		this.usedVersions.set( motion, motion.version );

		const block = this._getBlock( motion );

		return block !== null ? block.index * this.count : - 1;

	}

	/**
	 * Returns the part of the texture that has to be uploaded after a write.
	 *
	 * @return {{image: Object, width: number, height: number, y: number}} The options for the texture update.
	 */
	getUpdate() {

		const { data, width } = this.texture.image;
		const y = this.firstChangedLine;
		const height = this.lastChangedLine - y + 1;

		return { image: { data: data.subarray( y * width * 4 ), width, height }, width, height, y };

	}

	/**
	 * Frees internal resources.
	 */
	dispose() {

		if ( this.texture !== null ) this.texture.dispose();

	}

	/**
	 * Returns the block of a shadow. A shadow map that was drawn since then holds the objects where they are.
	 *
	 * @private
	 * @param {ShadowMotion} motion - The shadow motion.
	 * @return {?{index: number, version: number}} The block, `null` if there is none.
	 */
	_getBlock( motion ) {

		const block = this.blocks.get( motion );

		return block !== undefined && block.version === motion.version ? block : null;

	}

	/**
	 * Adds a block for each shadow for which the given object has moved.
	 *
	 * @private
	 * @param {Object3D} object - The 3D object.
	 * @return {boolean} Whether the object has moved for one of the shadows or not.
	 */
	_addBlocks( object ) {

		const { blocks } = this;
		const records = object._shadowRecords;

		let moved = false;

		if ( records !== null ) {

			for ( let i = 0; i < records.length; i ++ ) {

				const record = records[ i ];
				const { motion } = record;

				if ( record.version === motion.version && record.matrixWorld.equals( object.matrixWorld ) === false ) {

					moved = true;
					if ( blocks.has( motion ) === false ) blocks.set( motion, { index: blocks.size, version: motion.version } );

				}

			}

		}

		return moved;

	}

	/**
	 * Forgets which lines changed.
	 *
	 * @private
	 */
	_resetChanges() {

		this.firstChangedLine = Infinity;
		this.lastChangedLine = - 1;

	}

	/**
	 * Makes room for the given number of matrices.
	 *
	 * @private
	 * @param {number} count - The number of matrices.
	 * @return {boolean} Whether the texture is a new one or not.
	 */
	_ensureSize( count ) {

		if ( this.texture !== null && count <= this.texture.image.height * MATRICES_PER_LINE ) return false;

		let lines = 1;
		while ( lines * MATRICES_PER_LINE < count ) lines *= 2;

		this.dispose();

		this.texture = new DataTexture( new Float32Array( lines * MATRICES_PER_LINE * FLOATS_PER_MATRIX ), MATRICES_PER_LINE * TEXELS_PER_MATRIX, lines, RGBAFormat, FloatType );
		this.texture.name = 'ShadowMotionTable';
		this.texture.needsUpdate = true;

		return true;

	}

	/**
	 * Writes the matrices of an object, one for each block.
	 *
	 * @private
	 * @param {number} row - The row of the object.
	 * @param {?Object3D} object - The 3D object, `null` if it has not moved.
	 */
	_writeRow( row, object ) {

		for ( const [ motion, { index } ] of this.blocks ) {

			const { data } = this.texture.image;
			const { elements } = object !== null ? getMotionMatrix( motion._getRecord( object ), object, _matrix ) : _identity;
			const i = index * this.count + row;
			const offset = i * FLOATS_PER_MATRIX;

			let changed = false;

			for ( let j = 0; j < 16; j ++ ) {

				const value = Math.fround( elements[ j ] );

				if ( data[ offset + j ] !== value ) {

					data[ offset + j ] = value;
					changed = true;

				}

			}

			if ( changed === true ) {

				const line = Math.floor( i / MATRICES_PER_LINE );

				this.firstChangedLine = Math.min( this.firstChangedLine, line );
				this.lastChangedLine = Math.max( this.lastChangedLine, line );

			}

		}

	}

}

export default ShadowMotionTable;
