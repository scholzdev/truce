Research only, nothing changed, no browser started, no timing run. Files I fetched are in /tmp/truce/research (ProgramExecutableMtl.mm, ContextMtl.mm, BufferMtl.mm, VertexArrayMtl.mm, mtl_common.h, ProgramExecutableMtl.h, StateManager11.cpp, Buffer11.cpp, Renderer11.cpp, VertexDataManager.cpp, RenderList.r188.js, WebGLRenderLists.r188.js, and a blobless clone at research/three.js). ANGLE line numbers refer to google/angle main as fetched via gh api (commit b96aa213020821979fe859d8ac7f5e76e4ab674d). Chrome ships its own ANGLE snapshot, so line numbers may differ slightly.

Measured vs read vs guessed: the only measurements are the object-table numbers you gave me. Everything in part 1 is read from code. The attribution of the 42 us to a specific cause is an inference from the code, not profiled.

## 1. ANGLE Metal (Chrome on macOS), what each pattern costs per draw

Mechanics that matter:
- Any change to a uniform buffer binding sets DIRTY_BIT_UNIFORM_BUFFERS_BINDING, which re-runs updateUniformBuffers for all blocks (ContextMtl.mm ~2609; ProgramExecutableMtl.mm:1196-1245, legalize call at :1213).
- legalizeUniformBufferOffsets (ProgramExecutableMtl.mm:1248-1325). It copies only when needsConversion() or the range does not fit (:1285-1286). Otherwise it is a subslice of the live buffer, which is free.
- needsConversion (ProgramExecutableMtl.h:48-70) is true for: a different member count, a row-major matrix, a bool member, or any member offset that differs between std140 and Metal.
- On conversion, ConvertUniformBufferData (ProgramExecutableMtl.mm:142-160) converts the whole rest of the buffer, from the initial offset to the end, member by member, into a freshly allocated pool slice. The comment says it converts all data "at once". The result is cached per (program, block, srcOffset) in BufferMtl::getUniformConversionBuffer (BufferMtl.mm:439-463, a linear scan over at most 32 entries).
- Every setSubData or map on the buffer calls markConversionBuffersDirty (BufferMtl.mm:815, :276, :193, :357; body at :500-525), which marks all conversions dirty. The next draw then reconverts the whole buffer.
- The shadow copy that would make this cheaper is enabled only on Intel (DisplayMtl.mm:1327, useShadowBuffersWhenAppropriate isIntel()). On Apple Silicon bufferSubData goes to the blit or new-buffer path (BufferMtl.mm:821-847, allocation at :616-638).
- So the 42 us case is most likely: a std140 block with a bool or row-major matrix (or an offset mismatch), so conversion is needed, plus a bufferSubData into the same 64 KB buffer on every draw. Each draw then reconverts about 64 KB and allocates a new pool slice. A small buffer is cheap because the conversion covers little data. An equal material is cheap because nothing is written. The 6,001 draws in 18 ms are consistent with no conversion and no writes. Whether the Truce block really contains a bool or row-major matrix is not checked. That is a guess until someone looks at the GLSL block.

Per-draw costs, cheapest first (my ordering from the code):

1. Plain uniforms, including gl.uniform1ui. A setter marks the stage dirty (ProgramExecutableMtl.mm:1518, :1554, :1695). commitUniforms (:1063-1107) then calls setBytes with the whole default block of that stage when it is at most kInlineConstDataMaxSize = 4 KB (mtl_common.h:117). setBytes copies into the encoder command stream (mtl_command_buffer.mm:2020-2040). No buffer, no argument buffer, no conversion. Above 4 KB it goes through a pool buffer per commit (:1079-1101). Cost is about one memcpy of the stage's whole default block, and only on the draws where something changed. Changing one uniform resends the whole block, so keep the default block small.
2. Constant vertex attributes (vertexAttribI4ui). invalidateDefaultAttributes sets a dirty mask (ContextMtl.mm:1677-1682). handleDirtyDefaultAttribs (ContextMtl.mm:2739-2750) copies changed entries and calls setVertexData with the whole array, at most kMaxVertexAttribs × 16 = 256 bytes (mtl_common.h:89, :112). No pipeline change. Cheap.
3. bindBufferBase or bindBufferRange with no conversion. Per draw: updateUniformBuffers, legalize with a subslice, then either the argument buffer (pool allocate, MTLArgumentEncoder setBuffer per block, unmapAndFlushSubset, ProgramExecutableMtl.mm:1364-1420, used when translatedSrcInfo->hasUBOArgumentBuffer, :1226) or setBuffer per slot (:1328-1362). Plus useResource per block (:1230-1260). This is moderate, with no copy. The offset must be 256-aligned on macOS (mtl_common.h:140). A different small buffer per draw is the same path, with one more cache entry per buffer.
4. bindBufferRange into one large buffer, with conversion and a bufferSubData per draw. This is the expensive one from case 3, plus whole-buffer reconversion each draw (see above).
5. Vertex array change per draw (VAO bind). updateVertexArray (ContextMtl.mm:2373-2378) calls invalidateDefaultAttributes and invalidateRenderPipeline. checkIfPipelineChanged (:2885-2890) then rebuilds the vertex descriptor (VertexArrayMtl.mm:301-360). The pipeline cache lookup follows. When pipelineDescChanged is set, ProgramExecutableMtl.mm:917-918 marks all default blocks and all sampler bindings dirty, and updateUniformBuffers re-runs (:938-939). So a VAO change re-sends uniforms, rebinds textures and re-encodes UBOs, which is more than case 3. The same full path runs on any blend state change (ContextMtl.mm invalidateRenderPipeline calls in the blend/color-mask cases around :1186-1196, and the blend function ending at :2117). A depth or depth-func change does not take this path (it sets only DIRTY_BIT_DEPTH_STENCIL_DESC, :1207-1215).
6. Integer texture fetches. I found no integer-specific code in the Metal backend (grep for integer and texelFetch in ProgramExecutableMtl.mm and ContextMtl.mm found nothing relevant). Textures cost per draw only when texture or sampler bindings change: updateTextures loops over the stage's samplers when mSamplerBindingsDirty is set (ProgramExecutableMtl.mm:1109-1135, handleDirtyActiveTextures ContextMtl.mm:2700). Nothing else was checked.

Answer to "which way gives 64 bytes of material per draw is cheapest on Metal": plain default-block uniforms, while the block stays under 4 KB and changes only what is needed (path 1). The second choice is a bindBufferRange with 256-aligned offsets into one buffer that is uploaded once per frame, with a block that needs no conversion (no bool, no row-major matrix). Writing the buffer on every draw is the expensive pattern.

D3D11 (briefly):
- Plain uniforms: applyUniformsForShader (StateManager11.cpp:2945-2957) calls UpdateSubresource on the whole default block of a stage, only when that stage is dirty (UpdateUniformBuffer, :159-163). Cost is one UpdateSubresource per dirty stage.
- UBO ranges: if the device reports ConstantBufferOffsetting (Renderer11.cpp:1103-1104), syncUniformBuffersForShader (StateManager11.cpp:3102-3160) calls VSSetConstantBuffers1 with first and num constants, and skips the call when the serial, offset and size match the cache (:3154-3156). Buffer11::getConstantBufferRange (Buffer11.cpp:732-765) uses the whole buffer in that case. Without the feature, getConstantBufferRangeStorage (Buffer11.cpp:888+) keeps one copy per (offset, size) in an LRU cache, evicts with a min_element scan, and updateBufferStorage copies the range when the data revision is stale. That is expensive with many distinct ranges. Most Windows GPUs report the feature, but I did not check that.
- Constant vertex attributes: invalidateCurrentValueAttrib (StateManager11.cpp:1784-1786) and syncCurrentValueAttribs (:1792-1840) write the value into a D3D11 buffer through storeCurrentValue, then invalidate the input layout and the vertex buffer binding. Costlier than Metal's 256-byte setBytes.
- VAO change: invalidateVertexBuffer (StateManager11.cpp:1330-1336) clears the cached vertex buffers and the input layout, so IASetVertexBuffers and the input layout cache are hit again.
- My guess: on D3D11 plain uniforms are still the cheapest per-draw option. I did not measure this and did not read the whole D3D11 draw path.

## 2. three.js: material id in the WebGPU opaque sort

Read from code:
- Current r188 common/RenderList.js:14-31 painterSortStable sorts by groupOrder, renderOrder, z (ascending, so front to back), then id. No material key. Opaque sort at :400-404. The same holds at d08e0e3f3 (2026-07-06), the newest commit touching the file.
- WebGLRenderer r188 WebGLRenderLists.js:1-17 still sorts by groupOrder, renderOrder, material.id, materialVariant, z, id.
- History of common/RenderList.js: in the earliest version (2c13adcb7, "WebGPURenderer: Build three.webgpu.js", 2024-06-30) painterSortStable has material.id (2 references). It is gone at fec7a6c76 "WebGPURenderer: Fix early-z rejection (#30891)", 2025-04-08, which deletes 4 lines: the `a.material.id !== b.material.id` branch. Transparent sort is unchanged.
- The material id sort on the WebGL side dates from c3eff75eea (2014-02-24, "WebGLRenderer: Sort by material.id first.") and 140dba7529 (2014-07-17).

Maintainer statements (PR #30862 and PR #30891, mrdoob/three.js):
- PR #30891 body (sunag, merged 2025-04-08): "This fix improve the ordering of opaque materials by optimizing early-Z rejection, rendering the opaque materials closest to the camera first. We certainly need a mechanism to improve GPU state switching overhead, it should be based on material type similarity rather than the order in which materials were created."
- sunag, comment 2783887201 on #30862 (2025-04-07): material.id "does not bring any relevant information that the material is the same as the next one ... all the ids are different from each other." He also argues the order depends on creation order and makes the result unstable.
- Mugen87, comment 2783711294 on #30862 (2025-04-07): the material id was introduced in WebGLRenderer to reduce program switches, "I have never seen a performance measurement that has proven the current approach is faster than without using the material ID. I'm also not sure if the current sort is still beneficial for WebGPU."
- sunag, comment 2787058455 (2025-04-08, merge): "I'm merging, I think we've now fixed painterSortStable()."
- Open follow-up: issue #30560 (UBO cost with many objects, 2025-02-19, still open), where sunag said in May 2025 he planned work on it. I found no later maintainer statement about sorting opaque objects by material for WebGPU, and the June 2026 audit (#33797) does not mention sorting.

Not checked: the full PR #30862 thread was read only in part, and I did not look at the 2014 PRs (#5077 and related) for the original performance argument.

Sources:
- https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/RenderList.js
- https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgl/WebGLRenderLists.js
- https://github.com/mrdoob/three.js/commit/fec7a6c76 (in the repo history)
- https://github.com/mrdoob/three.js/pull/30891
- https://github.com/mrdoob/three.js/pull/30862#issuecomment-2783887201
- https://github.com/mrdoob/three.js/pull/30862#issuecomment-2783711294
- https://github.com/mrdoob/three.js/pull/30862#issuecomment-2787058455
- https://github.com/mrdoob/three.js/issues/30560
- https://github.com/mrdoob/three.js/issues/33797
- https://github.com/google/angle (paths as above, commit b96aa213020821979fe859d8ac7f5e76e4ab674d)