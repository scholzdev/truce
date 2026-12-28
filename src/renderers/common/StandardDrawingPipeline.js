import { Frustum } from '../../math/Frustum.js';
import { FrustumArray } from '../../math/FrustumArray.js';
import { Matrix4 } from '../../math/Matrix4.js';
import { Vector4 } from '../../math/Vector4.js';
import { getZLayer } from '../../core/Object3D.js';
import RenderError, { describeObject } from './RenderError.js';
import { VSMShadowMap } from '../../constants.js';

const _vector4 = /*@__PURE__*/ new Vector4();

/**
 * Describes an object without a layer, or the root of several.
 *
 * @private
 * @param {Object3D} object - The 3D object.
 * @return {string} The description.
 */
function describe( object ) {

	const zLayer = getZLayer( object );

	let text = describeObject( object );

	if ( zLayer !== null ) text += `: its zLayer ${ typeof zLayer === 'string' ? `"${ zLayer }"` : String( zLayer ) } is not a finite number`;

	return text;

}

/**
 * Decides which objects of a scene are rendered and how they are submitted to the render list.
 * The default implementation performs frustum culling and pushes every renderable object as a
 * separate render item. Subclasses can override the hooks {@link StandardDrawingPipeline#isCulled} and
 * {@link StandardDrawingPipeline#pushRenderItem} to implement other strategies like GPU-driven rendering.
 *
 * This class is experimental and its interface might change.
 */
class StandardDrawingPipeline {

	/**
	 * Constructs a new standard drawing pipeline.
	 */
	constructor() {

		/**
		 * The renderer this pipeline is assigned to. It is set when
		 * the pipeline is assigned via {@link Renderer#drawingPipeline}.
		 *
		 * @type {?Renderer}
		 * @default null
		 */
		this.renderer = null;

		/**
		 * The frustum of the current camera.
		 *
		 * @protected
		 * @type {Frustum}
		 */
		this._frustum = new Frustum();

		/**
		 * The frustum array of the current array camera, kept by the render context.
		 *
		 * @protected
		 * @type {?FrustumArray}
		 * @default null
		 */
		this._frustumArray = null;

		/**
		 * The view projection matrix of the current camera.
		 *
		 * @protected
		 * @type {Matrix4}
		 */
		this._projScreenMatrix = new Matrix4();

		/**
		 * The type of the shadow map that is drawn, `null` if the current render call draws no shadow map.
		 *
		 * @private
		 * @type {?number}
		 * @default null
		 */
		this._shadowType = null;

		/**
		 * The number of render bundles being recorded in the current projection.
		 *
		 * @protected
		 * @type {number}
		 * @default 0
		 */
		this._bundleDepth = 0;

		/**
		 * The objects without an effective {@link Object3D#zLayer} that the current render call and
		 * its nested ones came across. The outermost render call throws an error that lists them.
		 *
		 * @type {Set<Object3D>}
		 * @readonly
		 */
		this.objectsWithoutZLayer = new Set();

		/**
		 * Whether the last projection came across an object without an effective {@link Object3D#zLayer}.
		 * Its render call draws no objects. Others nested in it or around it still do, because
		 * their results can be cached, like environment maps.
		 *
		 * @type {boolean}
		 * @readonly
		 * @default false
		 */
		this.missesZLayer = false;

	}

	/**
	 * Prepares resources needed to precompile the given scene. Subclasses can use this
	 * hook to process geometry before the synchronous projection in `Renderer.compileAsync()`.
	 *
	 * @param {Object3D} scene - The scene or object to precompile.
	 * @param {Camera} camera - The camera.
	 * @return {Promise|undefined} Resolves when the resources are ready.
	 */
	prepareAsync( /* scene, camera */ ) {}

	/**
	 * Frees the resources of the pipeline. Called by {@link Renderer#dispose}, subclasses holding GPU
	 * resources release them here.
	 */
	dispose() {}

	/**
	 * Prepares the pipeline for projecting a scene with the given camera.
	 *
	 * @param {Camera} camera - The camera.
	 * @param {RenderContext} renderContext - The render context.
	 */
	begin( camera, renderContext ) {

		this.missesZLayer = false;

		const renderObjectFunction = this.renderer.getRenderObjectFunction();

		this._shadowType = renderObjectFunction !== null && renderObjectFunction.shadowType !== undefined ? renderObjectFunction.shadowType : null;

		this._projScreenMatrix.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );

		if ( camera.isArrayCamera ) {

			// the frustums of the sub-cameras are kept per render context, the backends cull the draws of each sub-camera with them

			if ( renderContext.frustumArray === null ) renderContext.frustumArray = new FrustumArray();

			renderContext.frustumArray.setFromArrayCamera( camera );

			this._frustumArray = renderContext.frustumArray;

		} else {

			this._frustum.setFromProjectionMatrix( this._projScreenMatrix, camera.coordinateSystem, camera.reversedDepth );

		}

	}

	/**
	 * Begins the projection into the given render list.
	 *
	 * @param {RenderList} renderList - The render list.
	 */
	beginRenderList( renderList ) {

		renderList.begin();

	}

	/**
	 * Finishes the projection into the given render list.
	 *
	 * @param {RenderList} renderList - The render list.
	 */
	finishRenderList( renderList ) {

		renderList.finish();

	}

	/**
	 * Forgets the objects without a layer and throws an error that lists them, if there are any.
	 *
	 * @throws {Error} If an object has no layer.
	 */
	throwZLayerError() {

		const count = this.objectsWithoutZLayer.size;

		if ( count === 0 ) return;

		// a loaded model takes one line, because one layer on its root is enough

		const trees = new Map();

		for ( const object of this.objectsWithoutZLayer ) {

			let root = object;

			while ( root.zLayer === null && root.parent !== null && root.parent.isScene !== true ) root = root.parent;

			if ( trees.has( root ) === false ) trees.set( root, [] );

			trees.get( root ).push( object );

		}

		this.objectsWithoutZLayer.clear();

		const lines = Array.from( trees ).slice( 0, 20 ).map( ( [ root, objects ] ) => {

			if ( objects.length === 1 ) return '- ' + describe( objects[ 0 ] );

			const names = objects.slice( 0, 5 ).map( ( { name, type } ) => name ? `${ type } "${ name }"` : type );

			if ( objects.length > 5 ) names.push( '...' );

			return `- ${ objects.length } objects in the tree of ${ describe( root ) }: ${ names.join( ', ' ) }`;

		} );

		if ( trees.size > 20 ) lines.push( `- and ${ trees.size - 20 } more` );

		throw new Error( `TRUCE.WebGPURenderer: ${ count === 1 ? '1 object has' : count + ' objects have' } no zLayer, so nothing was drawn:\n${ lines.join( '\n' ) }\nSet object.zLayer = 0, once on the root of a group or loaded model (gltf.scene.zLayer = 0): children take it over, but not from the Scene. A surface that lies on another one needs a higher number, also as its child: wall.zLayer = 0, poster.zLayer = 1. This is not object.layers, which decides what a camera sees.` );

	}

	/**
	 * Returns `true` if the given object is culled by the camera and should not be rendered.
	 * Objects of render bundles are not culled, a bundle is recorded once and drawn with
	 * any camera.
	 *
	 * @param {Object3D} object - The 3D object.
	 * @param {Camera} camera - The camera.
	 * @return {boolean} Whether the object is culled or not.
	 */
	isCulled( object, camera ) {

		if ( ! object.frustumCulled || this._bundleDepth > 0 ) return false;

		const frustum = camera.isArrayCamera ? this._frustumArray : this._frustum;

		return ! object.intersectsFrustum( frustum );

	}

	/**
	 * Whether the current render call can draw the given object. A shadow map holds only the objects that cast a shadow.
	 *
	 * @private
	 * @param {Object3D} object - The 3D object.
	 * @return {boolean} Whether the object can be drawn or not.
	 */
	_isInPass( object ) {

		return this._shadowType === null || object.castShadow === true || ( this._shadowType === VSMShadowMap && object.receiveShadow );

	}

	/**
	 * Pushes a render item to the render list.
	 *
	 * @param {RenderList} renderList - The current render list.
	 * @param {Object3D} object - The 3D object.
	 * @param {BufferGeometry} geometry - The 3D object's geometry.
	 * @param {Material} material - The 3D object's material.
	 * @param {number} groupOrder - The current group order.
	 * @param {number} z - The 3D object's depth value (z value in clip space).
	 * @param {?Object} group - Only relevant for objects using multiple materials. This represents a group entry from the respective `BufferGeometry`.
	 * @param {ClippingContext} clippingContext - The current clipping context.
	 */
	pushRenderItem( renderList, object, geometry, material, groupOrder, z, group, clippingContext ) {

		if ( clippingContext.shadowPass === true ) material = this.renderer.getCasterMaterial( object, material );

		renderList.push( object, geometry, material, groupOrder, z, group, clippingContext );

	}

	/**
	 * Collects everything that is visible in a scene or 3D object, see `project()`.
	 *
	 * @param {Object3D} scene - The scene or 3D object.
	 * @param {Camera} camera - The camera the scene is rendered with.
	 * @param {RenderList} renderList - The render list.
	 * @param {ClippingContext} clippingContext - The clipping context.
	 * @throws {RenderError} If an object can't be drawn, for example because its positions are not numbers.
	 */
	projectScene( scene, camera, renderList, clippingContext ) {

		try {

			this.project( scene, camera, 0, renderList, clippingContext );

		} catch ( error ) {

			throw RenderError.fromScene( error, scene );

		}

	}

	/**
	 * This method is used to traverse the scene graph and collect all renderable objects
	 * and lights into the given render list. Call {@link StandardDrawingPipeline#begin} before.
	 *
	 * @param {Object3D} object - The 3D object to process (usually a scene).
	 * @param {Camera} camera - The camera the object should be rendered with.
	 * @param {number} groupOrder - The group order is derived from the `renderOrder` of groups and is used to group 3D objects within groups.
	 * @param {RenderList} renderList - The current render list.
	 * @param {ClippingContext} clippingContext - The current clipping context.
	 * @param {?number} [inheritedZLayer] - The layer that the object takes over if it has none, see {@link Object3D#zLayer}. Computed from its ancestors by default.
	 */
	project( object, camera, groupOrder, renderList, clippingContext, inheritedZLayer = getZLayer( object.parent ) ) {

		if ( object.visible === false ) return;

		const renderer = this.renderer;
		const zLayer = object.zLayer === null || object.isScene === true ? inheritedZLayer : object.zLayer;
		const visible = object.layers.test( camera.layers );

		if ( visible ) {

			if ( object.isGroup ) {

				groupOrder = object.renderOrder;

				if ( object.isClippingGroup && object.enabled ) clippingContext = clippingContext.getGroupContext( object );

			} else if ( object.isLOD ) {

				if ( object.autoUpdate === true && clippingContext.shadowPass !== true ) object.update( camera );

				// the camera decides which levels are hidden, so they are not projected but checked

				for ( const { object: level } of object.levels ) {

					if ( level.visible === false ) this._checkHiddenLevel( level, camera, zLayer );

				}

			} else if ( object.isLight ) {

				renderList.pushLight( object );

			} else if ( object.isSprite ) {

				this._checkZLayer( object, zLayer );

				if ( this._isInPass( object ) && this.isCulled( object, camera ) === false ) {

					if ( renderer.sortObjects === true ) {

						_vector4.setFromMatrixPosition( object.matrixWorld ).applyMatrix4( this._projScreenMatrix );

					}

					const { geometry, material } = object;

					if ( material.visible ) {

						this.pushRenderItem( renderList, object, geometry, material, groupOrder, _vector4.z, null, clippingContext );

					}

				}

			} else if ( object.isLineLoop ) {

				throw new Error( `TRUCE.WebGPURenderer: A LineLoop can't be drawn: ${ describeObject( object ) }. Use a Line whose last point is the first one again, or LineSegments.` );

			} else if ( object.isMesh || object.isLine || object.isPoints ) {

				this._checkZLayer( object, zLayer );

				if ( this._isInPass( object ) && this.isCulled( object, camera ) === false ) {

					const { geometry, material } = object;

					if ( renderer.sortObjects === true ) {

						if ( geometry.boundingSphere === null ) geometry.computeBoundingSphere();

						_vector4
							.copy( geometry.boundingSphere.center )
							.applyMatrix4( object.matrixWorld )
							.applyMatrix4( this._projScreenMatrix );

					}

					if ( Array.isArray( material ) ) {

						const groups = geometry.groups;

						for ( let i = 0, l = groups.length; i < l; i ++ ) {

							const group = groups[ i ];
							const groupMaterial = material[ group.materialIndex ];

							if ( groupMaterial ) {

								if ( groupMaterial.visible ) this.pushRenderItem( renderList, object, geometry, groupMaterial, groupOrder, _vector4.z, group, clippingContext );

							} else if ( groupMaterial === undefined ) {

								throw new RenderError( `TRUCE.WebGPURenderer: A group of the geometry needs the material ${ group.materialIndex }, but the object only has ${ material.length }. Use null if it must not be drawn.`, `\nObject: ${ describeObject( object ) }` );

							}

						}

						if ( groups.length === 0 ) {

							throw new RenderError( 'TRUCE.WebGPURenderer: An object with several materials needs a geometry with groups, see geometry.addGroup().', `\nObject: ${ describeObject( object ) }` );

						}

					} else if ( material.visible ) {

						this.pushRenderItem( renderList, object, geometry, material, groupOrder, _vector4.z, null, clippingContext );

					}

				}

			}

		}

		if ( object.isBundleGroup === true && renderer.backend.beginBundle !== undefined ) {

			const baseRenderList = renderList;

			// replace render list

			renderList = renderer._renderLists.get( object, camera, renderer.lighting );

			const renderBundle = renderer._bundles.get( object, camera, renderer._currentRenderContext );
			const renderBundleData = renderer.backend.get( renderBundle );
			const renderBundleNeedsUpdate = renderer._bundleNeedsUpdate( object, renderBundleData );

			if ( renderBundleNeedsUpdate ) {

				// update render list if necessary

				this.beginRenderList( renderList );

				if ( renderBundleData.renderObjects === undefined ) {

					renderBundleData.renderObjects = [];

				} else {

					renderBundleData.renderObjects.length = 0;

				}

				const children = object.children;

				this._bundleDepth ++;

				for ( let i = 0, l = children.length; i < l; i ++ ) {

					this.project( children[ i ], camera, groupOrder, renderList, clippingContext, zLayer );

				}

				this._bundleDepth --;

				this.finishRenderList( renderList );

			}

			baseRenderList.pushBundle( {
				bundleGroup: object,
				camera,
				renderList,
			} );

			return;

		}

		//

		const children = object.children;

		for ( let i = 0, l = children.length; i < l; i ++ ) {

			this.project( children[ i ], camera, groupOrder, renderList, clippingContext, zLayer );

		}

	}

	/**
	 * Returns the effective layer of the given object, see {@link Object3D#zLayer}. It walks to the
	 * ancestors, so do not call it more often than necessary.
	 *
	 * @protected
	 * @param {Object3D} object - The 3D object.
	 * @return {?number} The layer, or `null` if there is none.
	 */
	getZLayer( object ) {

		return getZLayer( object );

	}

	/**
	 * Remembers the objects without a layer in a hidden level of a LOD.
	 *
	 * @private
	 * @param {Object3D} object - The level or one of its descendants.
	 * @param {Camera} camera - The camera.
	 * @param {?number} inheritedZLayer - The layer that the object takes over if it has none.
	 */
	_checkHiddenLevel( object, camera, inheritedZLayer ) {

		const zLayer = object.zLayer === null ? inheritedZLayer : object.zLayer;

		// the descendants take over the layer

		if ( Number.isFinite( zLayer ) ) return;

		if ( object.layers.test( camera.layers ) && ( object.isMesh || object.isLine || object.isPoints || object.isSprite ) ) this._checkZLayer( object, zLayer );

		for ( const child of object.children ) {

			if ( child.visible === true ) this._checkHiddenLevel( child, camera, zLayer );

		}

	}

	/**
	 * Stores the effective layer of the given object, and remembers the object if there is none. Must be
	 * called before culling, otherwise the error would depend on where the camera looks.
	 *
	 * @private
	 * @param {Object3D} object - The 3D object.
	 * @param {?number} zLayer - The effective layer.
	 */
	_checkZLayer( object, zLayer ) {

		object._effectiveZLayer = zLayer;

		if ( Number.isFinite( zLayer ) === false ) {

			this.objectsWithoutZLayer.add( object );
			this.missesZLayer = true;

		}

	}

}

export default StandardDrawingPipeline;
