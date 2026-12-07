// GLSL chunks shared by all materials.

export const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

export const COMMON = /* glsl */ `
uniform float uTime;
uniform float uInfl;
uniform float uFire;
uniform float uBursts[8];
uniform vec3 uRimCol;
uniform vec3 uHaze;
uniform vec3 uAmb;
uniform float uHazeDen;

// Wet, translucent tissue lighting. Returns diffuse+transmission in diff, highlights in spec.
void shadeParts(vec3 alb, vec3 N, vec3 V, float wrap, float specK, float gloss,
                vec3 sssCol, float sssK, out vec3 diff, out vec3 spec){
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.62));
  vec3 L2 = normalize(vec3(0.45, -0.35, -0.8));
  vec3 L3 = normalize(vec3(0.85, 0.05, 0.45));
  vec3 C1 = vec3(1.0, 0.93, 0.86) * 2.1;
  vec3 C3 = vec3(1.0, 0.72, 0.66) * 0.55;
  float d1 = max((dot(N, L1) + wrap) / (1.0 + wrap), 0.0);
  float d3 = max((dot(N, L3) + wrap) / (1.0 + wrap), 0.0);
  diff = alb * (C1 * d1 + C3 * d3 + uAmb);
  // transmitted light from behind (cheap subsurface)
  vec3 Lt = normalize(L2 + N * 0.45);
  float tr = pow(max(dot(V, -Lt), 0.0), 3.0) * 1.4 + max(dot(N, L2), 0.0) * 0.35;
  diff += sssCol * uRimCol * tr * sssK;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  diff += uRimCol * fr * 0.3 * sssK;
  vec3 H1 = normalize(L1 + V);
  vec3 H3 = normalize(L3 + V);
  float nh1 = max(dot(N, H1), 0.0);
  float nh3 = max(dot(N, H3), 0.0);
  float s = pow(nh1, gloss) * 1.0 + pow(nh1, gloss * 0.12) * 0.10 + pow(nh3, gloss) * 0.45;
  // soft environment reflection of the bright surroundings
  vec3 R = reflect(-V, N);
  vec3 env = mix(vec3(0.25, 0.05, 0.04), vec3(1.0, 0.82, 0.76), smoothstep(-0.3, 0.9, R.y * 0.7 - R.x * 0.3));
  spec = vec3(1.0, 0.95, 0.9) * s * specK + env * (0.04 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0)) * specK;
}

vec3 applyHaze(vec3 c, float d){
  float f = 1.0 - exp(-max(d - 2.4, 0.0) * uHazeDen);
  return mix(c, uHaze, f);
}

vec3 perturb(vec3 surf_pos, vec3 surf_norm, float h){
  vec3 sx = dFdx(surf_pos);
  vec3 sy = dFdy(surf_pos);
  vec3 R1 = cross(sy, surf_norm);
  vec3 R2 = cross(surf_norm, sx);
  float det = dot(sx, R1);
  vec2 dH = vec2(dFdx(h), dFdy(h));
  vec3 grad = sign(det) * (dH.x * R1 + dH.y * R2);
  return normalize(abs(det) * surf_norm - grad);
}
`;

// ---------------------------------------------------------------- tubes
export const TUBE_VS = /* glsl */ `
attribute vec3 aDir;
attribute vec3 aTan;
attribute vec2 aUv;
attribute float aRadius;
attribute vec4 aTime;   // start, duration, seed, length
uniform float uTime;
uniform float uTipLen;
uniform float uRadiusScale;
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
varying float vDepth;
varying float vTip;
varying float vS;
varying float vLen;
varying float vSeed;
varying float vFront;
varying float vGrow;
void main(){
  float x = clamp((uTime - aTime.x) / aTime.y, 0.0, 1.0);
  float g = 1.0 - (1.0 - x) * (1.0 - x);
  float tipU = uTipLen / aTime.w;
  float front = g;
  float k = clamp((front - aUv.x) / tipU, 0.0, 1.0);
  float taper = sqrt(max(1.0 - (1.0 - k) * (1.0 - k), 0.0));
  float r = aRadius * taper * uRadiusScale;
  vec3 p = position + aDir * r;
  vec3 n = normalize(aDir * max(taper, 0.08) + aTan * (1.0 - k) * 1.3);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  vUv = aUv;
  vS = aUv.x * aTime.w;
  vLen = aTime.w;
  vSeed = aTime.z;
  vFront = front;
  vGrow = g;
  float tc = front - tipU * 0.55;
  vTip = exp(-pow((aUv.x - tc) / (tipU * 0.75), 2.0)) * (1.0 - smoothstep(0.82, 1.0, g)) * step(0.0001, x);
}
`;

export const TUBE_FS = /* glsl */ `
${COMMON}
${NOISE}
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
varying float vDepth;
varying float vTip;
varying float vS;
varying float vLen;
varying float vSeed;
varying float vFront;
varying float vGrow;
uniform float uFlowPos;
uniform float uTrunkC;

float nervePulses(float s, float Lg, float seed){
  float acc = 0.0;
  for (int i = 0; i < 8; i++){
    float tb = uBursts[i] + fract(seed * 7.31) * 0.16;
    float dt = uTime - tb;
    if (dt < 0.0) continue;
    if (fract(sin((seed + float(i) * 1.37) * 91.7) * 4375.5) > 0.75) continue;
    float sw = Lg - dt * 2.6;
    if (sw < -0.25) continue;
    float d = s - sw;
    float v = d < 0.0 ? exp(-d * d / 0.0005) : exp(-d / 0.16) * 0.8;
    // spark at the free nerve ending right when the burst starts
    v += exp(-dt * 14.0) * exp(-pow((Lg - s) / 0.05, 2.0)) * 1.5;
    acc += v;
  }
  return acc;
}

void main(){
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
#ifdef INNER
  N = -N;
#endif
  vec3 diff, spec, col;
  float alpha = 1.0;

#if defined(NEO)
  float nz = snoise(vW * 16.0 + vSeed * 13.0);
  float nz2 = snoise(vW * 45.0 + vSeed * 3.0);
  N = perturb(vW, N, nz * 0.0035 + nz2 * 0.0012);
  vec3 alb = mix(vec3(0.36, 0.022, 0.03), vec3(0.62, 0.06, 0.055), 0.5 + 0.5 * nz);
  alb = mix(alb, vec3(0.30, 0.03, 0.08), smoothstep(0.3, 0.9, nz2) * 0.4);
  shadeParts(alb, N, V, 0.55, 0.65, 95.0, vec3(1.0, 0.12, 0.07), 0.9, diff, spec);
  col = diff + spec;
  // pulsating blood inside the thin, leaky wall
  float flow = pow(0.5 + 0.5 * sin(vS * 24.0 - uTime * 7.5 + vSeed * 40.0), 5.0);
  col += vec3(0.85, 0.06, 0.03) * flow * 0.35 * smoothstep(0.0, 0.4, vGrow);
  col += vec3(1.0, 0.3, 0.16) * vTip * 1.2;
#elif defined(VENULE)
  float nz = snoise(vW * 9.0 + 3.0);
  N = perturb(vW, N, nz * 0.006);
  vec3 alb = mix(vec3(0.22, 0.02, 0.04), vec3(0.4, 0.04, 0.06), 0.5 + 0.5 * nz);
  shadeParts(alb, N, V, 0.5, 0.5, 70.0, vec3(0.8, 0.08, 0.06), 0.8, diff, spec);
  col = diff + spec;
#elif defined(NERVE)
  float nz = snoise(vW * 38.0 + vSeed * 5.0);
  N = perturb(vW, N, nz * 0.0012);
  vec3 alb = vec3(0.8, 0.66, 0.38) * (0.88 + 0.12 * nz);
  shadeParts(alb, N, V, 0.6, 0.7, 90.0, vec3(1.0, 0.75, 0.4), 0.6, diff, spec);
  col = diff * 0.85 + spec;
  col += vec3(1.0, 0.5, 0.2) * uFire * 0.12;
  col += vec3(1.0, 0.8, 0.5) * vTip * 0.9;
  float Lg = min(vFront, 1.0) * vLen;
  float p = nervePulses(vS, Lg, vSeed) * uFire;
  col += vec3(1.0, 0.55, 0.22) * p * 4.0 + vec3(1.0, 0.9, 0.75) * p * p * 3.0;
#elif defined(TRUNK)
  float th = vUv.y * 6.2831853;
  float nz = snoise(vW * 7.0);
  float stripes = 0.5 + 0.5 * sin(th * 9.0 + nz * 2.2 + vS * 1.3);
  float fine = 0.5 + 0.5 * sin(th * 31.0 + nz * 4.0);
  N = perturb(vW, N, (stripes * 0.003 + fine * 0.0012));
  vec3 alb = mix(vec3(0.6, 0.47, 0.3), vec3(0.74, 0.62, 0.42), stripes * 0.6 + fine * 0.4);
  alb *= 0.9 + 0.1 * nz;
  // tiny vessels on the nerve sheath
  float vasa = 1.0 - smoothstep(0.0, 0.035, abs(snoise(vec3(vS * 1.6, cos(th) * 1.3, sin(th) * 1.3))));
  alb = mix(alb, vec3(0.45, 0.03, 0.03), vasa * 0.75);
  shadeParts(alb, N, V, 0.7, 0.8, 90.0, vec3(1.0, 0.7, 0.45), 0.75, diff, spec);
  col = diff * 0.8 + spec;
  float acc = 0.0;
  for (int i = 0; i < 8; i++){
    float tw = uBursts[i] + 0.55;
    float dt = uTime - tw;
    if (dt < 0.0) continue;
    float sw = uTrunkC + dt * 3.4;
    float d = vS - sw;
    float v = d > 0.0 ? exp(-d * d / 0.004) : exp(d / 0.45) * 0.55;
    v *= smoothstep(uTrunkC - 0.5, uTrunkC + 0.1, vS);
    acc += v;
  }
  col += vec3(1.0, 0.55, 0.22) * acc * 2.2 * uFire;
  col += vec3(1.0, 0.45, 0.2) * uFire * 0.05;
#elif defined(FIBER)
  float th = vUv.y * 6.2831853;
  float nz = snoise(vW * 5.0 + vSeed);
  float crimp = 0.5 + 0.5 * sin(th * 14.0 + sin(vS * 22.0 + vSeed) * 1.4 + nz * 2.0);
  N = perturb(vW, N, crimp * 0.01);
  vec3 alb = mix(vec3(0.62, 0.34, 0.32), vec3(0.9, 0.66, 0.6), crimp);
  alb = mix(alb, alb * vec3(1.0, 0.55, 0.5), uInfl * 0.7);
  shadeParts(alb, N, V, 0.7, 0.35, 40.0, vec3(1.0, 0.35, 0.3), 0.8, diff, spec);
  col = diff + spec;
#elif defined(WALL)
  float nz = snoise(vW * 8.0);
  float nzb = snoise(vW * 3.0 + 4.0);
  N = normalize(N + 0.06 * vec3(nz, nzb, -nz));
  vec3 alb = mix(vec3(0.6, 0.1, 0.09), vec3(0.75, 0.2, 0.17), 0.5 + 0.5 * nzb);
  shadeParts(alb, N, V, 0.4, 1.0, 140.0, vec3(1.0, 0.18, 0.1), 0.6, diff, spec);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  alpha = clamp(0.2 + 0.74 * fres + 0.05 * nz, 0.0, 0.96);
  vec3 c = applyHaze(diff, vDepth) * alpha + spec;
  gl_FragColor = vec4(c, alpha);
  return;
#elif defined(INNER)
  float fl = snoise(vec3(vS * 3.0 - uFlowPos * 3.0, vUv.y * 4.0, 1.0));
  float fl2 = snoise(vec3(vS * 9.0 - uFlowPos * 9.0, vUv.y * 11.0, 4.0));
  vec3 alb = vec3(0.22, 0.012, 0.012) * (0.75 + 0.35 * fl + 0.15 * fl2);
  shadeParts(alb, N, V, 0.9, 0.1, 30.0, vec3(0.6, 0.04, 0.03), 0.5, diff, spec);
  col = diff + spec + vec3(0.25, 0.01, 0.005) * (0.5 + 0.5 * fl);
#endif

  gl_FragColor = vec4(applyHaze(col, vDepth), vDepth);
}
`;

// ---------------------------------------------------------------- red blood cells
export const RBC_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
varying float vR;
void main(){
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vW = wp.xyz;
  vR = length(position.xz);
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const RBC_FS = /* glsl */ `
${COMMON}
varying vec3 vN;
varying vec3 vW;
varying float vDepth;
varying float vR;
void main(){
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 alb = mix(vec3(0.42, 0.015, 0.015), vec3(0.66, 0.04, 0.03), smoothstep(0.2, 0.9, vR / 0.055));
  vec3 diff, spec;
  shadeParts(alb, N, V, 0.6, 0.55, 80.0, vec3(1.0, 0.1, 0.05), 1.0, diff, spec);
  gl_FragColor = vec4(applyHaze(diff + spec, vDepth), vDepth);
}
`;

// ---------------------------------------------------------------- background tissue
export const BAKE_FS = /* glsl */ `
${NOISE}
varying vec2 vUv;
void main(){
  vec2 p = (vUv - 0.5) * vec2(16.0, 26.0);
  float w1 = snoise(vec3(p * 0.3, 1.7));
  float w2 = snoise(vec3(p * 0.3 + 5.2, 3.1));
  vec2 pw = p + vec2(w1, w2) * 0.9;
  float f = 0.0, a = 0.5;
  vec2 pp = pw * 0.7;
  for (int i = 0; i < 5; i++){ f += a * snoise(vec3(pp, 7.0 + float(i))); pp *= 2.03; a *= 0.5; }
  float R = clamp(0.5 + 0.55 * f, 0.0, 1.0);
  vec2 dir = normalize(vec2(-0.55, 1.0));
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 fp = vec2(dot(pw, dir) * 0.5, dot(pw, perp) * 6.0);
  float G = 0.5 + 0.5 * snoise(vec3(fp, 11.0));
  G = G * G;
  float c1 = abs(snoise(vec3(pw * 0.9, 21.0)));
  float c2 = abs(snoise(vec3(pw * 2.1, 23.0)));
  float B = max(1.0 - smoothstep(0.0, 0.06, c1), 0.65 * (1.0 - smoothstep(0.0, 0.05, c2)));
  float A = 0.5 + 0.5 * snoise(vec3(p * 3.0, 31.0));
  gl_FragColor = vec4(R, G, B, A);
}
`;

export const BG_VS = /* glsl */ `
${NOISE}
varying vec2 vUv;
varying vec3 vW;
varying vec3 vN;
varying float vDepth;
float disp(vec2 p){ return 0.55 * snoise(vec3(p * 0.22, 2.0)) + 0.2 * snoise(vec3(p * 0.6, 5.0)); }
void main(){
  vec3 p = position;
  float h = disp(p.xy);
  float e = 0.05;
  float hx = disp(p.xy + vec2(e, 0.0));
  float hy = disp(p.xy + vec2(0.0, e));
  vec3 n = normalize(vec3(-(hx - h) / e, -(hy - h) / e, 1.0));
  p.z += h;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  vUv = uv;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const BG_FS = /* glsl */ `
${COMMON}
uniform sampler2D tBake;
varying vec2 vUv;
varying vec3 vW;
varying vec3 vN;
varying float vDepth;
void main(){
  vec4 f = texture2D(tBake, vUv);
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = perturb(vW, normalize(vN), f.r * 0.12 + f.g * 0.03);
  vec3 healthy = mix(vec3(0.42, 0.16, 0.16), vec3(0.85, 0.5, 0.45), f.r);
  healthy = mix(healthy, vec3(0.95, 0.72, 0.66), f.g * 0.12);
  vec3 inflamed = mix(vec3(0.3, 0.02, 0.02), vec3(0.78, 0.13, 0.09), f.r);
  inflamed = mix(inflamed, vec3(0.85, 0.3, 0.22), f.g * 0.08);
  vec3 alb = mix(healthy, inflamed, uInfl);
  alb = mix(alb, vec3(0.3, 0.008, 0.015), f.b * (0.3 + 0.55 * uInfl));
  vec3 diff, spec;
  shadeParts(alb, N, V, 0.6, 0.25, 30.0, vec3(1.0, 0.2, 0.12), 0.4, diff, spec);
  vec3 col = diff * 0.42 + spec * 0.3;
  col += vec3(0.35, 0.02, 0.01) * uInfl * (0.1 + 0.2 * f.r) * (0.85 + 0.15 * sin(uTime * 7.2));
  gl_FragColor = vec4(applyHaze(col, vDepth), vDepth);
}
`;

// ---------------------------------------------------------------- floating particles
export const MOTE_VS = /* glsl */ `
attribute vec4 aData;   // seed, appear time, world size, kind (0 ambient, 1 leak)
attribute vec3 aColor;
attribute vec3 aVel;
uniform float uTime;
uniform float uInfl;
uniform float uFocus;
uniform float uAperture;
uniform float uPxPerUnit;
varying vec3 vColor;
varying float vAlpha;
varying float vCoc;
varying float vDepth;
varying float vSize;
void main(){
  float seed = aData.x;
  float t = uTime;
  float age = max(t - aData.y, 0.0);
  vec3 p = position + aVel * (aData.w > 0.5 ? age : t)
         + 0.035 * vec3(sin(t * 0.7 + seed * 13.0), sin(t * 0.55 + seed * 7.0), sin(t * 0.62 + seed * 3.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float z = -mv.z;
  float coc = clamp(abs(z - uFocus) / max(z, 0.05) * uAperture, 0.0, 110.0);
  float sz = aData.z * uPxPerUnit / max(z, 0.05);
  float d = max(sz, 1.6) + coc;
  gl_PointSize = min(d, 170.0);
  float energy = (sz * sz + 2.5) / (d * d);
  float appear = smoothstep(aData.y, aData.y + 0.5, t);
  float k = aData.w > 0.5 ? 1.0 : (0.3 + 0.7 * uInfl);
  vAlpha = energy * appear * k * exp(-max(z - 7.0, 0.0) * 0.2) * smoothstep(0.25, 0.7, z);
  vColor = aColor;
  vCoc = coc;
  vDepth = z;
  vSize = d;
  gl_Position = projectionMatrix * mv;
}
`;

export const MOTE_FS = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uRes;
varying vec3 vColor;
varying float vAlpha;
varying float vCoc;
varying float vDepth;
varying float vSize;
void main(){
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r = length(pc);
  if (r > 1.0) discard;
  float edge = 1.0 - smoothstep(1.0 - 2.5 / vSize, 1.0, r);
  float disc = edge * (0.78 + 0.3 * smoothstep(0.5, 0.95, r));
  float blob = exp(-r * r * 3.5);
  float shape = mix(blob, disc, smoothstep(2.0, 9.0, vCoc));
  float sceneZ = texture2D(tDepth, gl_FragCoord.xy / uRes).a;
  float occ = smoothstep(-0.04, 0.12, sceneZ - vDepth);
  gl_FragColor = vec4(vColor * shape * vAlpha * occ, 1.0);
}
`;

// ---------------------------------------------------------------- post
export const QUAD_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const DOF_FS = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
varying vec2 vUv;
float coc(float z){ return clamp(abs(z - uFocus) / max(z, 0.001) * uAperture, 0.0, uMaxCoc); }
void main(){
  vec4 c0 = texture2D(tColor, vUv);
  float z0 = c0.a;
  float s0 = coc(z0);
  vec3 col = c0.rgb;
  float tot = 1.0;
  float maxS = s0;
  float radius = 1.0;
  float ang = 0.0;
  for (int i = 0; i < 200; i++){
    if (radius >= uMaxCoc) break;
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * uTexel * radius;
    vec4 sc = texture2D(tColor, tc);
    float ss = coc(sc.a);
    if (sc.a > z0) ss = clamp(ss, 0.0, s0 * 2.0);
    float m = smoothstep(radius - 1.0, radius + 1.0, ss);
    col += mix(col / tot, sc.rgb, m);
    tot += 1.0;
    maxS = max(maxS, ss * m);
    ang += 2.39996323;
    radius += 2.2 / radius;
  }
  gl_FragColor = vec4(col / tot, maxS);
}
`;

export const COMP_FS = /* glsl */ `
uniform sampler2D tSharp;
uniform sampler2D tBlur;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
varying vec2 vUv;
float coc(float z){ return clamp(abs(z - uFocus) / max(z, 0.001) * uAperture, 0.0, uMaxCoc); }
void main(){
  vec4 s = texture2D(tSharp, vUv);
  vec4 b = texture2D(tBlur, vUv);
  float c = max(coc(s.a), b.a);
  float m = smoothstep(0.8, 3.5, c);
  gl_FragColor = vec4(mix(s.rgb, b.rgb, m), s.a);
}
`;

export const FINAL_FS = /* glsl */ `
uniform sampler2D tColor;
uniform float uTime;
uniform float uFlash;
uniform float uExposure;
uniform vec2 uRes;
varying vec2 vUv;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  vec2 dd = d * vec2(uRes.x / uRes.y, 1.0);
  float r2 = dot(dd, dd);
  float ca = 0.012 * r2;
  vec3 col;
  col.r = texture2D(tColor, uv - d * ca).r;
  col.g = texture2D(tColor, uv).g;
  col.b = texture2D(tColor, uv + d * ca).b;
  col *= uExposure;
  col += uFlash * vec3(0.5, 0.03, 0.012) * (0.05 + 1.6 * r2);
  col = aces(col);
  float vig = smoothstep(0.9, 0.12, length(dd) * 1.1);
  col *= mix(0.3, 1.0, vig);
  col = pow(col, vec3(1.0 / 2.2));
  col = col * vec3(1.02, 0.985, 0.97);
  float g = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 1000.0) - 0.5;
  col += g * 0.04 * (1.0 - col * 0.5);
  gl_FragColor = vec4(col, 1.0);
}
`;
