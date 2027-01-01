import {WEBGPU_SINGLE_PASS_VERTEX} from './webgpu-single-pass-runtime.js';

export const LINEAR_GRADIENT_WEBGPU_SHADER = /* wgsl */ `
${WEBGPU_SINGLE_PASS_VERTEX}
struct Params { start: vec2f, end: vec2f, startColor: vec4f, endColor: vec4f, repeating: f32, padding: f32, outputScale: vec2f }
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var<uniform> params: Params;

fn gradientProgress(input: VertexOutput) -> f32 {
  let repeating = params.repeating != 0.0;
  var gradient: vec2f;
  var projection: vec2f;
  var offset: vec2f;
  if (repeating) {
    let rect = effectGeometry.contentRect;
    let pixel = input.position.xy - rect.xy;
    let startPixel = params.start * rect.zw;
    gradient = params.end * rect.zw - startPixel;
    projection = gradient * params.outputScale * params.outputScale;
    offset = pixel - startPixel;
  } else {
    gradient = params.end - params.start;
    projection = gradient;
    offset = textureUvToElementUv(input.uv, effectGeometry.textureSize) - params.start;
  }
  let gradientLengthSq = dot(gradient, projection);
  if (gradientLengthSq <= 0.0000001) { return 0.0; }
  let progress = dot(offset, projection) / gradientLengthSq;
  if (repeating) {
    // Measure from the nearest stop in texture pixels so division cannot wrap an exact seam to the end color.
    let fromNearestStop = offset - round(progress) * gradient;
    return fract(dot(fromNearestStop, projection) / gradientLengthSq);
  }
  return clamp(progress, 0.0, 1.0);
}

@fragment fn fragment(input: VertexOutput) -> @location(0) vec4f {
  let color = mix(params.startColor, params.endColor, gradientProgress(input));
  return vec4f(color.rgb * color.a, color.a);
}
`;
