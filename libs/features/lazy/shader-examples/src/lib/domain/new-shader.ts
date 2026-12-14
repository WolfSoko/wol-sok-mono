/** The code a new shader starts with: one colour, the uniforms ready. */
export const NEW_SHADER_CODE = `# version 300 es
#ifdef GL_ES
  precision highp float;
#endif

uniform highp vec2 uResolution;
uniform mediump vec2 uMouse;
uniform highp float uTime;

out highp vec4 fragColor;

void main() {
    vec2 st = gl_FragCoord.xy / uResolution;
    fragColor = vec4(st, 0.5 + 0.5 * sin(uTime), 1.0);
}
`;
