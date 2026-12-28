import { DataTexture } from '../../textures/DataTexture.js';
import { FloatType, RGBAFormat, VSMShadowMap } from '../../constants.js';
import { Layers } from '../../core/Layers.js';
import { Matrix4 } from '../../math/Matrix4.js';
import { Vector3 } from '../../math/Vector3.js';
import { attribute } from '../core/AttributeNode.js';
import { renderGroup } from '../core/UniformGroupNode.js';
import { instanceIndex } from '../core/IndexNode.js';
import { updateSkeleton } from '../core/NodeUtils.js';
import { uniform } from '../core/UniformNode.js';
import { batchIndirectIndex } from '../accessors/Batch.js';
import { objectTableMotionMatrix } from '../accessors/ObjectTable.js';
import { modelWorldMatrix } from '../accessors/ModelNode.js';
import { positionGeometry } from '../accessors/Position.js';
import { reference } from '../accessors/ReferenceNode.js';
import { textureLoad } from '../accessors/TextureNode.js';
import { textureSize } from '../accessors/TextureSizeNode.js';
import { Fn, If, int, ivec2, mat4, property, vec3, vec4 } from '../tsl/TSLBase.js';

const _inverse = /*@__PURE__*/ new Matrix4();

let _version = 0;
let _noMatrices = null;

/**
 * Returns a number that changes whenever a shadow map that is not drawn every frame is drawn.
 * It is `0` as long as there is no such shadow map.
 *
 * @private
 * @return {number} The version.
 */
export function getShadowMotionVersion() {

	return _version;

}

/**
 * Returns `true` if the given object has moved since one of the shadow maps was drawn.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @return {boolean} Whether the object has moved or not.
 */
export function hasShadowMotion( object ) {

	const records = object._shadowRecords;

	if ( records !== null ) {

		for ( let i = 0; i < records.length; i ++ ) {

			const record = records[ i ];

			if ( record.version !== record.motion.version ) continue;
			if ( record.matrixWorld.equals( object.matrixWorld ) === false ) return true;
			if ( record.source !== null && record.sourceVersion !== record.source.version ) return true;

		}

	}

	return false;

}

/**
 * Computes the matrix that moves a point in world space from where the given object is to where it was. It is
 * exactly the identity matrix if the object has not moved, or if it is or was scaled to nothing, because then
 * it has no place to go back to.
 *
 * @private
 * @param {?Object} record - A record of the object.
 * @param {Object3D} object - The 3D object.
 * @param {Matrix4} target - The matrix the result is written to.
 * @return {Matrix4} The matrix.
 */
export function getMotionMatrix( record, object, target ) {

	if ( record === null || record.isFlat === true || record.matrixWorld.equals( object.matrixWorld ) ) return target.identity();

	_inverse.copy( object.matrixWorld ).invert();

	return _inverse.elements[ 15 ] !== 0 ? target.multiplyMatrices( record.matrixWorld, _inverse ) : target.identity();

}

/**
 * Returns the attribute or texture that holds the matrices of the instances or bones of the given object.
 *
 * @param {Object3D} object - The 3D object.
 * @return {?(InstancedBufferAttribute|DataTexture)} The attribute or texture, `null` if the object moves as a whole.
 */
function getSource( object ) {

	if ( object.isSkinnedMesh === true ) return object.skeleton.boneTexture;
	if ( object.isBatchedMesh === true ) return object._matricesTexture;

	// the CPU does not know the matrices of storage buffers

	if ( object.isInstancedMesh === true && object.instanceMatrix.isStorageInstancedBufferAttribute !== true ) return object.instanceMatrix;

	return null;

}

/**
 * Returns the number of instances of the given instanced or batched mesh.
 *
 * @private
 * @param {InstancedMesh|BatchedMesh} object - The mesh.
 * @return {number} The number of instances.
 */
export function getInstanceCount( object ) {

	return object.isBatchedMesh === true ? object._instanceInfo.length : object.count;

}

/**
 * Returns what the given instance of a batched mesh shows.
 *
 * @private
 * @param {BatchedMesh} object - The mesh.
 * @param {number} index - The index of the instance.
 * @return {number} The ID of the geometry, `- 1` if the instance is hidden or deleted.
 */
export function getInstance( object, index ) {

	const { active, visible, geometryIndex } = object._instanceInfo[ index ];

	return active && visible ? geometryIndex : - 1;

}

/**
 * Creates the node that reads a matrix from the given texture.
 *
 * @param {TextureNode} matrices - The texture node.
 * @param {Node<int>} index - The index of the matrix.
 * @return {Node<mat4>} The matrix node.
 */
function getMatrixNode( matrices, index ) {

	const size = int( textureSize( matrices, 0 ).x ).toConst();
	const j = int( index ).mul( 4 ).toConst();
	const x = j.mod( size ).toConst();
	const y = j.div( size ).toConst();

	return mat4(
		textureLoad( matrices, ivec2( x, y ) ),
		textureLoad( matrices, ivec2( x.add( 1 ), y ) ),
		textureLoad( matrices, ivec2( x.add( 2 ), y ) ),
		textureLoad( matrices, ivec2( x.add( 3 ), y ) )
	);

}

/**
 * Computes from where, or in which direction, the given light shines.
 *
 * @private
 * @param {Light} light - The light.
 * @param {LightShadow} shadow - The light shadow.
 * @param {{isPerspective: boolean, position: Vector3, direction: Vector3, angle: number}} target - The result.
 */
export function getLightRays( light, shadow, target ) {

	target.isPerspective = shadow.camera.isPerspectiveCamera === true;
	target.position.setFromMatrixPosition( light.matrixWorld );
	target.angle = light.isSpotLight === true ? light.angle : 0;

	// lights without a target shine to the origin

	if ( light.target !== undefined ) target.direction.setFromMatrixPosition( light.target.matrixWorld );
	else target.direction.set( 0, 0, 0 );

	target.direction.sub( target.position ).normalize();

}

/**
 * Remembers where the objects of a scene were when a shadow map was drawn. An object that moves
 * while the shadow map stays the same looks it up at that place, so it keeps its shade instead
 * of moving through its own old shadow. Objects that are not in the shadow map have no old shadow,
 * so they look it up where they are.
 *
 * Only used by shadows with {@link LightShadow#autoUpdate} set to `false`.
 *
 * @private
 */
class ShadowMotion {

	/**
	 * Constructs a new shadow motion.
	 */
	constructor() {

		/**
		 * Changes whenever the shadow map is drawn. Records with another version are outdated.
		 *
		 * @type {number}
		 */
		this.version = 0;

		/**
		 * The frame in which the shadow map was drawn.
		 *
		 * @type {number}
		 */
		this.frameId = - 1;

		/**
		 * Whether the shadow motion was disposed or not.
		 *
		 * @type {boolean}
		 */
		this.disposed = false;

		/**
		 * The records of all objects in the shadow map, in the order of the scene graph. Only used
		 * to find out how late the shadows are.
		 *
		 * @type {Array<Object>}
		 */
		this.records = [];

		/**
		 * The layers of the objects in the shadow map.
		 *
		 * @type {Layers}
		 */
		this.layers = new Layers();

		/**
		 * Whether objects that only receive shadows are in the shadow map as well.
		 *
		 * @type {boolean}
		 */
		this.isVSM = false;

		/**
		 * From where, or in which direction, the light was shining.
		 *
		 * @type {{isPerspective: boolean, position: Vector3, direction: Vector3, angle: number}}
		 */
		this.light = { isPerspective: false, position: new Vector3(), direction: new Vector3(), angle: 0 };

		/**
		 * The number of times the casters were compared with the shadow map.
		 *
		 * @type {number}
		 */
		this.checkId = 0;

		/**
		 * The textures with the remembered matrices of instances and bones.
		 *
		 * @type {Set<DataTexture>}
		 */
		this.textures = new Set();

		/**
		 * Moves a point in world space from where the object is to where it was. It is exactly the
		 * identity matrix if the object has not moved.
		 *
		 * @type {UniformNode<mat4>}
		 */
		this.matrixNode = uniform( new Matrix4() ).onObjectUpdate( ( { object }, self ) => {

			getMotionMatrix( this.getRecord( object ), object, self.value );

		} );

		/**
		 * The index of the first matrix of this shadow in the {@link ShadowMotionTable}.
		 *
		 * @type {UniformNode<int>}
		 */
		this.firstMatrixNode = uniform( - 1, 'int' ).setGroup( renderGroup ).onRenderUpdate( ( { renderer } ) => {

			const objectTable = renderer._objectTables[ renderer._callDepth ];

			return objectTable !== undefined && objectTable.enabled === true ? objectTable.motions.getFirstMatrix( this ) : - 1;

		} );

	}

	/**
	 * Remembers the objects in the shadow map. Must be called right before it is drawn.
	 *
	 * @param {NodeFrame} frame - The current node frame.
	 * @param {LightShadow} shadow - The light shadow.
	 * @param {Light} light - The light.
	 */
	capture( frame, shadow, light ) {

		const { mask } = shadow.camera.layers;

		this.invalidate();
		this.frameId = frame.frameId;
		this.layers.mask = ( mask & 0xFFFFFFFE ) === 0 ? frame.camera.layers.mask : mask;
		this.isVSM = frame.renderer.shadowMap.type === VSMShadowMap;

		getLightRays( light, shadow, this.light );

		this._captureObject( frame.scene, frame.frameId, shadow.maxLag !== Infinity );

	}

	/**
	 * Forgets where the objects were.
	 */
	invalidate() {

		this.version ++;
		this.frameId = - 1;
		this.records.length = 0;
		_version ++;

	}

	/**
	 * Returns the world matrix the given object had when the shadow map was drawn.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @return {Matrix4} The world matrix. The current one if the object is not in the shadow map or was
	 * scaled to nothing.
	 */
	getMatrixWorld( object ) {

		const record = this.getRecord( object );

		return record !== null && record.isFlat === false ? record.matrixWorld : object.matrixWorld;

	}

	/**
	 * Returns the node that moves a point in world space from where the object is to where it was. Objects that
	 * share a draw call have their matrices in a texture.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @return {Node<mat4>} The node.
	 */
	getMatrixNode( builder ) {

		return builder.useObjectTable === true ? objectTableMotionMatrix( this.firstMatrixNode ) : this.matrixNode;

	}

	/**
	 * Returns `true` if the given object belongs into the shadow map, provided that it is visible.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @return {boolean} Whether the object belongs into the shadow map or not.
	 */
	isCaster( object ) {

		return ( object.castShadow === true || ( this.isVSM && object.receiveShadow === true ) ) && object.geometry !== undefined && object.layers.test( this.layers );

	}

	/**
	 * Returns `true` if the given object, its instances or its bones are not where they were.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {Object} record - The record of the object.
	 * @return {boolean} Whether something has moved or not.
	 */
	hasMoved( object, record ) {

		if ( record.matrixWorld.equals( object.matrixWorld ) === false ) return true;

		if ( object.isSkinnedMesh === true ) {

			const { bones } = object.skeleton;

			for ( let i = 0; i < bones.length; i ++ ) {

				const e = bones[ i ].matrixWorld.elements;

				if ( record.bones[ i * 3 ] !== e[ 12 ] || record.bones[ i * 3 + 1 ] !== e[ 13 ] || record.bones[ i * 3 + 2 ] !== e[ 14 ] ) return true;

			}

			return false;

		}

		if ( record.source === null ) return false;
		if ( record.source !== getSource( object ) || record.sourceVersion !== record.source.version ) return true;

		const count = getInstanceCount( object );

		if ( record.count !== count ) return true;

		if ( record.instances !== null ) {

			for ( let i = 0; i < count; i ++ ) if ( record.instances[ i ] !== getInstance( object, i ) ) return true;

		}

		return false;

	}

	/**
	 * Creates the node that holds how far a vertex of an instance, or of a skinned mesh, has to be
	 * moved in world space in addition to {@link ShadowMotion#matrixNode}.
	 *
	 * @param {NodeBuilder} builder - The current node builder.
	 * @return {?Node<vec3>} The offset, `null` if the object moves as a whole.
	 */
	getOffsetNode( builder ) {

		const { object, instanceMatrixNode, boneMatricesNode } = builder;

		if ( getSource( object ) === null ) return null;

		// uniforms

		if ( _noMatrices === null ) {

			_noMatrices = new DataTexture( new Float32Array( 16 ), 4, 1, RGBAFormat, FloatType );
			_noMatrices.needsUpdate = true;

		}

		const matrices = textureLoad( _noMatrices ).onObjectUpdate( ( { object, frameId } ) => {

			const record = this._getMovedRecord( object, frameId );

			return record !== null ? this._getTexture( record ) : _noMatrices;

		} );

		const count = uniform( 0, 'int' ).onObjectUpdate( ( { object, frameId } ) => {

			const record = this._getMovedRecord( object, frameId );

			return record !== null ? record.count : 0;

		} );

		// the vertex without the changes that are the same then and now

		let getOffset, index;

		if ( object.isSkinnedMesh === true && boneMatricesNode !== null ) {

			index = int( 0 );

			const bindMatrixInverse = uniform( new Matrix4() ).onObjectUpdate( ( { object }, self ) => {

				const record = this.getRecord( object );

				self.value.copy( record !== null ? record.bindMatrixInverse : object.bindMatrixInverse );

			} );

			getOffset = () => {

				const skinIndex = attribute( 'skinIndex', 'uvec4' );
				const skinWeight = attribute( 'skinWeight', 'vec4' );
				const vertex = reference( 'bindMatrix', 'mat4' ).mul( vec4( positionGeometry, 1 ) ).toVar();

				const then = vec4( 0 ).toVar();
				const now = vec4( 0 ).toVar();

				for ( const component of [ 'x', 'y', 'z', 'w' ] ) {

					const bone = skinIndex[ component ];
					const weight = skinWeight[ component ];

					then.addAssign( getMatrixNode( matrices, bone ).mul( weight ).mul( vertex ) );
					now.addAssign( boneMatricesNode.element( bone ).mul( weight ).mul( vertex ) );

				}

				return bindMatrixInverse.mul( then ).xyz.sub( reference( 'bindMatrixInverse', 'mat4' ).mul( now ).xyz );

			};

		} else if ( instanceMatrixNode !== null ) {

			index = int( object.isBatchedMesh === true ? batchIndirectIndex : instanceIndex );

			getOffset = () => {

				const vertex = vec4( positionGeometry, 1 );

				return getMatrixNode( matrices, index ).mul( vertex ).xyz.sub( instanceMatrixNode.mul( vertex ).xyz );

			};

		} else {

			return null;

		}

		return Fn( () => {

			const offset = vec3( 0 ).toVar();

			If( index.lessThan( count ), () => {

				offset.assign( this.matrixNode.mul( modelWorldMatrix.mul( vec4( getOffset(), 0 ) ) ).xyz );

			} );

			return offset;

		} )().toVarying();

	}

	/**
	 * Frees the internal resources.
	 */
	dispose() {

		this.invalidate();
		this.disposed = true;

		for ( const texture of this.textures ) texture.dispose();

		this.textures.clear();

	}

	/**
	 * Remembers the given object and its descendants.
	 *
	 * @private
	 * @param {Object3D} object - The 3D object.
	 * @param {number} frameId - The ID of the current frame.
	 * @param {boolean} hasLag - Whether the records are needed to find out how late the shadows are.
	 */
	_captureObject( object, frameId, hasLag ) {

		if ( object.visible === false ) return;

		if ( ( hasLag || object.receiveShadow === true ) && this.isCaster( object ) ) {

			if ( object._shadowRecords === null ) object._shadowRecords = [];

			const records = object._shadowRecords;

			let record = null;

			for ( let i = 0; i < records.length; i ++ ) {

				if ( records[ i ].motion === this ) record = records[ i ];

			}

			if ( record === null ) {

				record = {
					motion: this,
					object,
					index: 0,
					checkId: 0,
					movedId: 0,
					bones: null,
					instances: null,
					version: 0,
					matrixWorld: new Matrix4(),
					isFlat: false,
					bindMatrixInverse: object.isSkinnedMesh === true ? new Matrix4() : null,
					source: null,
					sourceVersion: - 1,
					count: 0,
					matrices: null,
					texture: null,
					textureVersion: - 1
				};

				// drop the records of disposed shadows

				for ( let i = records.length - 1; i >= 0; i -- ) {

					if ( records[ i ].motion.disposed === true ) records.splice( i, 1 );

				}

				records.push( record );

			}

			record.version = this.version;
			record.matrixWorld.copy( object.matrixWorld );
			record.isFlat = object.matrixWorld.determinant() === 0;

			if ( hasLag ) {

				record.index = this.records.length;
				this.records.push( record );

			}

			if ( object.isSkinnedMesh === true ) {

				// the skeleton is updated when the mesh is drawn, which is after this

				if ( object.skeleton.boneTexture === null ) object.skeleton.computeBoneTexture();

				updateSkeleton( object.skeleton, frameId );

				record.bindMatrixInverse.copy( object.bindMatrixInverse );

				// the joints, in world space

				const { bones } = object.skeleton;

				if ( record.bones === null || record.bones.length !== bones.length * 3 ) record.bones = new Float64Array( bones.length * 3 );

				for ( let i = 0; i < bones.length; i ++ ) {

					const e = bones[ i ].matrixWorld.elements;

					record.bones[ i * 3 ] = e[ 12 ];
					record.bones[ i * 3 + 1 ] = e[ 13 ];
					record.bones[ i * 3 + 2 ] = e[ 14 ];

				}

			}

			if ( object.isBatchedMesh === true ) {

				const count = getInstanceCount( object );

				if ( record.instances === null || record.instances.length !== count ) record.instances = new Int32Array( count );

				for ( let i = 0; i < count; i ++ ) record.instances[ i ] = getInstance( object, i );

			}

			const source = getSource( object );

			if ( source !== null ) captureMatrices( record, object, source );

		}

		const children = object.children;

		for ( let i = 0, l = children.length; i < l; i ++ ) {

			this._captureObject( children[ i ], frameId, hasLag );

		}

	}

	/**
	 * Returns the record of the given object.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @return {?Object} The record, `null` if the object is not in the shadow map.
	 */
	getRecord( object ) {

		const records = object._shadowRecords;

		if ( records !== null ) {

			for ( let i = 0; i < records.length; i ++ ) {

				const record = records[ i ];

				if ( record.motion === this ) return record.version === this.version ? record : null;

			}

		}

		return null;

	}

	/**
	 * Returns the record of the given object if its instances or bones might have moved.
	 *
	 * @private
	 * @param {Object3D} object - The 3D object.
	 * @param {number} frameId - The ID of the current frame.
	 * @return {?Object} The record, `null` if nothing has moved.
	 */
	_getMovedRecord( object, frameId ) {

		const record = this.getRecord( object );

		if ( record === null || record.source === null || record.source !== getSource( object ) ) return null;

		// skeletons are updated every frame, maybe after this check

		const moved = object.isSkinnedMesh === true ? this.frameId !== frameId : record.sourceVersion !== record.source.version;

		return moved ? record : null;

	}

	/**
	 * Returns the texture with the remembered matrices. It is only created and uploaded if something moves.
	 *
	 * @private
	 * @param {Object} record - The record.
	 * @return {DataTexture} The texture.
	 */
	_getTexture( record ) {

		if ( record.texture === null ) {

			const size = Math.sqrt( record.matrices.length / 4 );
			const texture = new DataTexture( record.matrices, size, size, RGBAFormat, FloatType );

			record.texture = texture;
			record.textureVersion = - 1;

			this.textures.add( texture );

			// instanced meshes own their matrices, the other sources are textures

			record.source.addEventListener( 'dispose', function onDispose( { target } ) {

				target.removeEventListener( 'dispose', onDispose );

				texture.dispose();
				record.motion.textures.delete( texture );

				if ( record.texture === texture ) record.texture = null;

			} );

		}

		if ( record.textureVersion !== record.sourceVersion ) {

			record.textureVersion = record.sourceVersion;
			record.texture.needsUpdate = true;

		}

		return record.texture;

	}

}

/**
 * Copies the matrices of the instances or bones of the given object.
 *
 * @param {Object} record - The record of the object.
 * @param {Object3D} object - The 3D object.
 * @param {InstancedBufferAttribute|DataTexture} source - The attribute or texture with the matrices.
 */
function captureMatrices( record, object, source ) {

	record.count = object.isSkinnedMesh === true ? object.skeleton.bones.length : getInstanceCount( object );

	if ( record.source === source && record.sourceVersion === source.version ) return;

	const array = source.isTexture === true ? source.image.data : source.array;

	// a square texture with 4 texels for each matrix

	const size = Math.max( Math.ceil( Math.sqrt( array.length / 4 ) / 4 ) * 4, 4 );

	if ( record.matrices === null || record.matrices.length !== size * size * 4 ) {

		if ( record.texture !== null ) {

			record.texture.dispose();
			record.motion.textures.delete( record.texture );
			record.texture = null;

		}

		record.matrices = new Float32Array( size * size * 4 );

	}

	record.matrices.set( array );
	record.source = source;
	record.sourceVersion = source.version;

}

/**
 * The world space normal, turned the way the object was when the shadow map was drawn.
 *
 * @private
 * @type {PropertyNode<vec3>}
 */
export const shadowNormalWorld = /*@__PURE__*/ property( 'vec3', 'shadowNormalWorld' );

/**
 * The value of {@link ShadowMotion#getOffsetNode}, for shadow nodes that do not use `shadowPositionWorld`.
 *
 * @private
 * @type {PropertyNode<vec3>}
 */
export const shadowPositionOffset = /*@__PURE__*/ property( 'vec3', 'shadowPositionOffset' );

export default ShadowMotion;
