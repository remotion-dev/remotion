import {WEBGPU_SINGLE_PASS_VERTEX} from './webgpu-single-pass-runtime.js';

export const LINEAR_GRADIENT_WEBGPU_SHADER = /* wgsl */ `
${WEBGPU_SINGLE_PASS_VERTEX}
struct Params { start: vec2f, end: vec2f, startColor: vec4f, endColor: vec4f, repeating: f32, padding1: f32, padding2: f32, padding3: f32 }
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var<uniform> params: Params;

fn gradientProgress(uv: vec2f) -> f32 {
  let repeating = params.repeating != 0.0;
  let size = select(vec2f(1.0), effectGeometry.contentRect.zw, repeating);
  let gradient = (params.end - params.start) * size;
  let gradientLengthSq = dot(gradient, gradient);
  if (gradientLengthSq <= 0.0000001) { return 0.0; }
  let progress = dot((uv - params.start) * size, gradient) / gradientLengthSq;
  return select(clamp(progress, 0.0, 1.0), fract(progress), repeating);
}

@fragment fn fragment(input: VertexOutput) -> @location(0) vec4f {
  let color = mix(params.startColor, params.endColor, gradientProgress(textureUvToElementUv(input.uv, effectGeometry.textureSize)));
  return vec4f(color.rgb * color.a, color.a);
}
`;
