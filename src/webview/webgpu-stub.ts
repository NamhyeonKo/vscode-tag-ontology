/** Stands in for three/webgpu, which three-render-objects imports but 3D graph (WebGL) never uses. */
export function WebGPURenderer(): never {
  throw new Error('The WebGPU renderer is not bundled with Tag Ontology.');
}
