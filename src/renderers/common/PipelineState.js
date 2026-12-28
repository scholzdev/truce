/**
 * Copies the properties of a material that are part of its render pipelines. `side` is not one of them,
 * because the renderer changes it while a double-sided material is drawn.
 *
 * @private
 * @param {Object} data - The object with the copies.
 * @param {Material} material - The material.
 * @return {boolean} Whether a property was different or not.
 */
export function updatePipelineState( data, material ) {

	if ( data.transparent === material.transparent && data.blending === material.blending && data.premultipliedAlpha === material.premultipliedAlpha &&
		data.blendSrc === material.blendSrc && data.blendDst === material.blendDst && data.blendEquation === material.blendEquation &&
		data.blendSrcAlpha === material.blendSrcAlpha && data.blendDstAlpha === material.blendDstAlpha && data.blendEquationAlpha === material.blendEquationAlpha &&
		data.colorWrite === material.colorWrite && data.depthWrite === material.depthWrite && data.depthTest === material.depthTest && data.depthFunc === material.depthFunc &&
		data.stencilWrite === material.stencilWrite && data.stencilFunc === material.stencilFunc &&
		data.stencilFail === material.stencilFail && data.stencilZFail === material.stencilZFail && data.stencilZPass === material.stencilZPass &&
		data.stencilFuncMask === material.stencilFuncMask && data.stencilWriteMask === material.stencilWriteMask &&
		data.polygonOffset === material.polygonOffset && data.polygonOffsetFactor === material.polygonOffsetFactor && data.polygonOffsetUnits === material.polygonOffsetUnits &&
		data.alphaToCoverage === material.alphaToCoverage ) return false;

	data.transparent = material.transparent; data.blending = material.blending; data.premultipliedAlpha = material.premultipliedAlpha;
	data.blendSrc = material.blendSrc; data.blendDst = material.blendDst; data.blendEquation = material.blendEquation;
	data.blendSrcAlpha = material.blendSrcAlpha; data.blendDstAlpha = material.blendDstAlpha; data.blendEquationAlpha = material.blendEquationAlpha;
	data.colorWrite = material.colorWrite; data.depthWrite = material.depthWrite; data.depthTest = material.depthTest; data.depthFunc = material.depthFunc;
	data.stencilWrite = material.stencilWrite; data.stencilFunc = material.stencilFunc;
	data.stencilFail = material.stencilFail; data.stencilZFail = material.stencilZFail; data.stencilZPass = material.stencilZPass;
	data.stencilFuncMask = material.stencilFuncMask; data.stencilWriteMask = material.stencilWriteMask;
	data.polygonOffset = material.polygonOffset; data.polygonOffsetFactor = material.polygonOffsetFactor; data.polygonOffsetUnits = material.polygonOffsetUnits;
	data.alphaToCoverage = material.alphaToCoverage;

	return true;

}
