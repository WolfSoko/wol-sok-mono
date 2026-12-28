import type { Rect } from '@wolsok/feat-shared-bacteria-engine';
import { createProgram, type Program } from '../../../gl/gl-utils';
import { CHEVRON_SPREAD, type MarkLayer } from '../../marks';
import type { PassKit } from '../pass-kit';
import { pushMarks, SHAPE_STRIDE, ShapeBatch } from '../shape-batch';
import { HASH, HEX, NOISE } from './glsl-chunks';

/** One instance per shape, its rect in arena cells - see `SHAPE`. */
const SHAPE_VERTEX = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aRect;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aColor2;
layout(location = 4) in vec4 aExtra;
uniform vec4 uView;
out vec2 vWorld;
flat out vec4 vRect;
flat out vec4 vColor;
flat out vec4 vColor2;
flat out vec4 vExtra;
void main() {
  vec2 world = aRect.xy + aCorner * aRect.zw;
  vWorld = world;
  vRect = aRect;
  vColor = aColor;
  vColor2 = aColor2;
  vExtra = aExtra;
  vec2 inView = (world - uView.xy) / uView.zw;
  gl_Position = vec4(inView.x * 2.0 - 1.0, 1.0 - inView.y * 2.0, 0.0, 1.0);
}`;

const SHAPE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 vWorld;
flat in vec4 vRect;
flat in vec4 vColor;
flat in vec4 vColor2;
flat in vec4 vExtra;
out vec4 outColor;

vec3 unpackRgb(float packed) {
  float r = floor(packed / 65536.0);
  float g = floor((packed - r * 65536.0) / 256.0);
  float b = packed - r * 65536.0 - g * 256.0;
  return vec3(r, g, b) / 255.0;
}

/** How much of an ellipse inscribed in the rect covers the fragment. */
float ellipseCoverage(vec2 q, vec2 radii, out vec2 unit) {
  unit = q / radii;
  float r = length(unit);
  float aa = fwidth(r);
  return 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
}

/**
 * How far a point is from a chevron's arms, its tip at the origin pointing
 * along +x, each arm armLength long - and in along how far along its arm
 * towards the tip, 0 at the arm's end and 1 at the tip.
 */
float chevronDistance(vec2 q, float armLength, out float along) {
  vec2 arm = vec2(-cos(${CHEVRON_SPREAD.toFixed(4)}), sin(${CHEVRON_SPREAD.toFixed(4)})) * armLength;
  // Both arms mirror each other across the x axis.
  vec2 p = vec2(q.x, abs(q.y));
  float t = clamp(dot(p, arm) / dot(arm, arm), 0.0, 1.0);
  along = 1.0 - t;
  return length(p - arm * t);
}

vec2 turn(vec2 q, float angle) {
  float s = sin(-angle);
  float c = cos(-angle);
  return vec2(c * q.x - s * q.y, s * q.x + c * q.y);
}

${HASH}
${NOISE}
${HEX}

// 1 on the borders of jittered cells, like the facets of ice.
float facets(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int k = -1; k <= 1; k++) {
      vec2 g = vec2(float(k), float(y));
      vec2 o = vec2(hash21(i + g), hash21(i + g + 31.0));
      float d = length(g + o - f);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return 1.0 - smoothstep(0.0, 0.08, d2 - d1);
}

// A weapon's effect over its circle - q from -1 to 1 across it, grow how
// far it has spread. Returns the colour and its opacity.
vec4 weaponField(vec2 q, float weapon, float t, float grow) {
  float r = length(q);
  float angle = atan(q.y, q.x);
  vec3 rgb;
  float a;
  if (weapon < 0.5) {
    // Toxin: a cloud folding over itself, lighter where it is thick.
    vec2 uv = q * 2.6;
    vec2 warp = vec2(
      fbm(uv + vec2(t * 0.31, -t * 0.22)),
      fbm(uv + vec2(-t * 0.27, t * 0.35) + 5.2)
    );
    float n = fbm(uv * 1.3 + warp * 1.8 + vec2(0.0, t * 0.45));
    float body = 1.0 - smoothstep(0.55, 1.0, r + (n - 0.5) * 0.45);
    rgb = mix(vColor2.rgb, vColor.rgb, smoothstep(0.25, 0.7, n));
    rgb += vec3(0.5, 0.8, 0.25) * pow(max(n - 0.5, 0.0) * 2.0, 2.0) * 0.8;
    a = body * (0.45 + 0.5 * smoothstep(0.2, 0.75, n));
  } else if (weapon < 1.5) {
    // Ice: facets, cracks running out from the centre, a frosted rim.
    float facet = facets(q * 4.5);
    float crack = (1.0 - smoothstep(0.0, 0.05,
      abs(sin(angle * 4.5 + fbm(q * 3.5) * 3.0)) * r)) * smoothstep(0.1, 0.5, r);
    float rim = smoothstep(0.75, 0.95, r);
    float frost = max(facet * 0.6, crack);
    rgb = mix(vColor.rgb, vColor2.rgb, clamp(frost + rim * 0.8, 0.0, 1.0));
    a = 0.32 + 0.45 * frost + 0.45 * rim;
    a *= 1.0 - smoothstep(grow - 0.05, grow, r);
  } else if (weapon < 2.5) {
    // Phage: a wave of hexagons running out, white hot at the start.
    vec4 h = hexCell(q * 6.0);
    float edge = 1.0 - smoothstep(0.0, 0.09, 0.5 - hexEdge(h.xy));
    float wave = 1.0 - smoothstep(0.0, 0.22, abs(r - grow));
    float core = pow(max(1.0 - r, 0.0), 2.0) * (1.0 - grow);
    rgb = mix(vColor2.rgb, vColor.rgb, clamp(wave * 0.5 + core, 0.0, 1.0));
    a = edge * wave * 0.9 + core * 0.8 + wave * 0.12;
  } else if (weapon < 3.5) {
    // Agar: a flower of eight lobes unfurling, rippling with warmth.
    float lobes = abs(cos(angle * 4.0 + sin(t * 0.7) * 0.3));
    float reach = grow * (0.55 + 0.45 * pow(lobes, 0.6));
    float inside = 1.0 - smoothstep(reach - 0.07, reach, r);
    float ripple = 0.5 + 0.5 * sin(r * 22.0 - t * 3.0 + fbm(q * 3.0) * 4.0);
    float grain = fbm(q * 9.0);
    rgb = mix(vColor.rgb, vColor2.rgb,
      clamp((1.0 - r / max(reach, 0.01)) * 0.8 + ripple * 0.2, 0.0, 1.0));
    rgb *= 0.85 + 0.3 * grain;
    a = inside * (0.3 + 0.25 * ripple) + (1.0 - smoothstep(0.0, 0.25, r)) * 0.3 * grow;
  } else {
    // Shield: a membrane of hexagons, a pulse running out through it.
    vec4 h = hexCell(q * 5.5);
    float edge = 1.0 - smoothstep(0.0, 0.07, 0.5 - hexEdge(h.xy));
    float wave = 1.0 - smoothstep(0.0, 0.18, abs(r - fract(t * 0.6)));
    float pulse = 0.5 + 0.5 * sin(t * 4.0 - length(h.zw) * 0.9);
    float rim = smoothstep(0.82, 0.98, r);
    rgb = mix(vColor.rgb, vColor2.rgb, clamp(edge * 0.5 + wave * 0.5 + rim * 0.5, 0.0, 1.0));
    a = edge * (0.25 + 0.3 * pulse + 0.4 * wave) + rim * 0.45 + 0.05;
    a *= 1.0 - smoothstep(grow - 0.08, grow, r);
  }
  a *= 1.0 - smoothstep(0.94, 1.0, r);
  return vec4(rgb, clamp(a, 0.0, 1.0));
}

void main() {
  int kind = int(vExtra.x + 0.5);
  vec4 color = vColor;
  vec2 center = vRect.xy + vRect.zw * 0.5;

  if (kind == 1) {
    // Hazard stripes, laid in arena space - a sliding wall moves under them.
    vec2 cell = floor(vWorld);
    float tile = vExtra.y;
    if (mod(cell.x + cell.y, tile) < tile * 0.5) {
      color.rgb = mix(vColor.rgb, vColor2.rgb, vColor2.a);
    }
  } else if (kind == 2) {
    vec2 fromEdge = min(vWorld - vRect.xy, vRect.xy + vRect.zw - vWorld);
    if (min(fromEdge.x, fromEdge.y) >= 1.0) {
      discard;
    }
  } else if (kind == 3) {
    float dist = length(vWorld - center);
    float aa = fwidth(dist);
    float halfWidth = vExtra.z * 0.5;
    color.a *= 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(dist - vExtra.y));
  } else if (kind == 4 || kind == 5) {
    vec2 q = vWorld - center;
    if (kind == 4) {
      float s = sin(-vExtra.y);
      float c = cos(-vExtra.y);
      q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    }
    vec2 unit;
    color.a *= ellipseCoverage(q, vRect.zw * 0.5, unit);
    if (kind == 5) {
      // A radial gradient from a light spot at the top left to a dark rim.
      vec2 focal = vec2(-0.35, -0.4);
      float t = clamp(length(unit - focal) / 1.25, 0.0, 1.0);
      vec3 dark = unpackRgb(vExtra.y);
      color.rgb = t < 0.55
        ? mix(vColor2.rgb, vColor.rgb, t / 0.55)
        : mix(vColor.rgb, dark, (t - 0.55) / 0.45);
    }
  } else if (kind == 6) {
    // A soft glow, brightest in the middle and gone at the rim.
    float r = length(vWorld - center) / (vRect.z * 0.5);
    float f = max(1.0 - r * r, 0.0);
    color.a *= f * f;
  } else if (kind == 7) {
    // A hexagon, its corners p2 out - an outline p1 wide, or filled for 0.
    vec2 q = turn(vWorld - center, vExtra.y);
    float s = hexEdge(q.yx) / 0.8660254;
    float aa = fwidth(s);
    color.a *= vExtra.z > 0.0
      ? 1.0 - smoothstep(vExtra.z * 0.5 - aa, vExtra.z * 0.5 + aa, abs(s - vExtra.w))
      : 1.0 - smoothstep(vExtra.w - aa, vExtra.w + aa, s);
  } else if (kind == 8) {
    vec2 q = (vWorld - center) / (vRect.z * 0.5);
    if (dot(q, q) >= 1.0) {
      discard;
    }
    vec4 field = weaponField(q, vExtra.y, vExtra.z, vExtra.w);
    color = vec4(field.rgb, vColor.a * field.a);
  } else if (kind == 9) {
    // An ellipse turned by p0, its radii p1 and p2, shading from the first
    // colour at its base to the second at its tip.
    vec2 q = turn(vWorld - center, vExtra.y);
    vec2 unit;
    color.a *= ellipseCoverage(q, vExtra.zw, unit);
    color.rgb = mix(vColor.rgb, vColor2.rgb, clamp(unit.x * 0.5 + 0.5, 0.0, 1.0));
  } else if (kind == 11) {
    // A front surging forward, +x the way it pushes: flowing tongues of
    // the winner, crests bowed like a bow wave rolling into the loser and
    // breaking into sparks at their edge - brightest ahead, where it bites.
    vec2 q = turn(vWorld - center, vExtra.y) / (vRect.z * 0.5);
    float r = length(q);
    if (r >= 1.0) {
      discard;
    }
    float t = vExtra.z;
    // One noise for the tongues, its flow carried forward with the crests.
    float n = fbm(q * 2.4 - vec2(t * 1.6, 0.0));
    // The crests' middle leads and their flanks trail, as a bow wave's do;
    // they roll forward with t.
    float crest = fract(q.x * 1.6 + q.y * q.y * 0.9 - t * 1.4 + n * 0.35);
    // A steep face ahead, a long tail behind it.
    float front = 1.0 - crest;
    float wave = smoothstep(0.0, 0.1, front) * (1.0 - smoothstep(0.1, 0.45, front));
    float ahead = smoothstep(-0.8, 0.7, q.x);
    float spark = step(0.965, hash21(vWorld * 1.5 + floor(t * 18.0) * 17.0))
      * wave * ahead;
    float body = 1.0 - smoothstep(0.45, 1.0, r);
    color.rgb = mix(vColor.rgb, vColor2.rgb, clamp(wave * 0.75 + spark, 0.0, 1.0));
    color.a *= clamp(
      body * (0.15 + 0.7 * wave * ahead + 0.15 * n * ahead + spark),
      0.0,
      1.0
    );
  } else if (kind == 10) {
    // A chevron, its tip at the centre, turned by p0, arms p1 long and p2
    // wide on each side - from the first colour at their ends to the
    // second at the tip.
    vec2 q = turn(vWorld - center, vExtra.y);
    float along;
    float dist = chevronDistance(q, vExtra.z, along);
    float aa = fwidth(dist);
    color.a *= 1.0 - smoothstep(vExtra.w - aa, vExtra.w + aa, dist);
    color.rgb = mix(vColor.rgb, vColor2.rgb, along);
  }

  if (color.a <= 0.0) {
    discard;
  }
  outColor = color;
}`;

/** The instance attributes after the quad's corner: `aRect` to `aExtra`. */
const INSTANCE_ATTRIBUTES = 4;
const FLOATS_PER_ATTRIBUTE = 4;
const { BYTES_PER_ELEMENT } = Float32Array;

/** Shapes and marks, each batch of them in one instanced call. */
export class ShapePass {
  private readonly program: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly instances: WebGLBuffer;
  /** The marks of a layer, as instances. */
  private readonly markBatch = new ShapeBatch();

  public constructor(private readonly kit: PassKit) {
    const { gl, quad } = kit;
    this.program = createProgram(gl, SHAPE_VERTEX, SHAPE_FRAGMENT, ['uView']);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad.corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.instances = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    for (let attribute = 0; attribute < INSTANCE_ATTRIBUTES; attribute++) {
      const location = attribute + 1;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        FLOATS_PER_ATTRIBUTE,
        gl.FLOAT,
        false,
        SHAPE_STRIDE * BYTES_PER_ELEMENT,
        attribute * FLOATS_PER_ATTRIBUTE * BYTES_PER_ELEMENT
      );
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);
  }

  /** Draws a batch onto a target showing `view`, with the blending set. */
  public draw(batch: ShapeBatch, view: Rect): void {
    if (batch.count === 0) {
      return;
    }
    const { gl } = this.kit;
    gl.useProgram(this.program.program);
    this.kit.setView(this.program, view);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, batch.instances, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
    gl.bindVertexArray(null);
  }

  /** Draws a layer of marks - the weapons' or the fronts'. */
  public drawMarks(layer: MarkLayer, view: Rect): void {
    if (layer.count === 0) {
      return;
    }
    this.markBatch.clear();
    pushMarks(this.markBatch, layer);
    this.draw(this.markBatch, view);
  }

  /** Adds a layer of marks over the frame as light. */
  public drawLight(layer: MarkLayer, view: Rect): void {
    if (layer.count === 0) {
      return;
    }
    const { gl } = this.kit;
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
    this.drawMarks(layer, view);
    this.kit.useAlphaBlend();
  }
}
