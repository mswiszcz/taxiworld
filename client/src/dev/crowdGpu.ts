export interface GpuReport {
  renderer: string;
  gpu: string;
  multiDraw: boolean;
  floatLinear: boolean;
  halfFloatLinear: boolean;
  maxTextureSize: number;
}

export function gpuReport(gl: WebGL2RenderingContext): GpuReport {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const vendor = String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR));
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return {
    renderer: String(gl.getParameter(gl.RENDERER)),
    gpu: `${vendor} ${renderer}`,
    multiDraw: gl.getExtension("WEBGL_multi_draw") !== null,
    floatLinear: gl.getExtension("OES_texture_float_linear") !== null,
    halfFloatLinear: true,
    maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
  };
}
