import { brush, glsl } from './gl';
import { dabLimit, layout } from './layout';

const job = `
uniform vec4 jobCorner, jobBoard, jobColour, jobTool, jobMotion, jobSpan;
uniform vec4 dabLines[${dabLimit}], dabTouches[${dabLimit}];
uniform sampler2D before, ground, ink;
`;

const noises = `float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
    float sum = 0.0, share = 0.5;
    for (int i = 0; i < 4; i++) { sum += share * noise(p); p = p * 2.03 + 17.1; share *= 0.5; }
    return sum / 0.9375;
}

vec2 worldOf(uvec2 texel) {
    return vec2(jobBoard.x + (float(texel.x) + 0.5) / jobBoard.z, jobBoard.y - (float(texel.y) + 0.5) / jobBoard.z);
}

vec2 pixelOf(vec2 world) {
    return vec2(world.x - jobBoard.x, jobBoard.y - world.y) * jobBoard.z;
}

vec4 soilAt(uvec2 texel) {
    return texelFetch(ground, ivec2(int(texel.x), int(texel.y) % textureSize(ground, 0).y), 0);
}

float armArc(vec2 p, float station) {
    vec2 off = p - vec2(station * 4.4 - 12.0 + 1.6 * (hash(vec2(station, 3.0)) - 0.5), -4.6);
    float reach = length(off), turn = atan(off.x, off.y);
    return fbm(vec2(reach * 1.1 + station * 9.0, turn * 3.1)) * 0.80 + fbm(vec2(reach * 5.0 + station * 5.0, turn * 4.6 + 4.0)) * 0.20;
}
`;

const prepareGround = `
vec2 p = worldOf(at);
vec2 bent = p + 0.004 * vec2(noise(p * 31.0), noise(p * 31.0 + 9.0));
float grain = 0.42 * noise(bent * 118.0) + 0.24 * noise(bent * 58.0 + 3.0) + 0.34 * hash(vec2(at));
grain = smoothstep(0.22, 0.80, grain);
float cloud = fbm(p * 0.55 + 4.0);
float station = (p.x + 12.0) / 4.4;
float first = floor(station), between = smoothstep(0.25, 0.75, fract(station));
float swipe = mix(armArc(p, first), armArc(p, first + 1.0), between);
vec2 cell = floor(p * 5.0);
vec2 inside = fract(p * 5.0) - 0.5;
float turn = 6.283 * hash(cell + 5.0);
vec2 along = vec2(cos(turn), sin(turn));
float scratch = step(0.90, hash(cell + 41.0)) * smoothstep(0.012, 0.003, abs(dot(inside, vec2(-along.y, along.x)))) * smoothstep(0.34, 0.1, abs(dot(inside, along)));
painted = vec4(grain, cloud, swipe, scratch);
`;

const layLesson = `
vec2 uv = (vec2(at) + 0.5) / (jobSpan.zw);
float grain = soilAt(at).r;
vec2 p = worldOf(at);
vec3 written = texture(ink, uv).rgb;
float smudged = 0.0;
for (int i = -3; i <= 3; i++) {
    float along = float(i) * 0.012 + 0.010 * (hash(vec2(at) * 0.7 + float(i)) - 0.5);
    smudged += texture(ink, uv + vec2(along, 0.25 * along) / vec2(22.0, ${glsl(layout.loop)})).g;
}
smudged /= 7.0;
float fibre = noise(p * vec2(70.0, 96.0)) * 0.5 + noise(p * 34.0) * 0.5;
float pit = mix(grain, fibre, 0.45);
float fresh = smoothstep(pit - 0.20, pit + 0.22, written.r * 1.12) * smoothstep(0.0, 0.15, written.r) * 0.92;
float ghost = smudged * (0.24 + 0.34 * noise(p * 3.1 + 8.0)) * (1.15 - 0.55 * grain);
float cover = max(fresh, ghost);
vec3 tint = mix(jobColour.rgb, vec3(0.90, 0.70, 0.22), written.b * 0.85);
painted = vec4(tint * cover, cover);
`;

const drawChalk = `
vec2 p = worldOf(at);
float grain = soilAt(at).r;
float cover = 0.0, film = 0.0, strand = 0.5, heavy = 0.0, ridge = 0.0;
float buried = soilAt(at).a, silk = jobMotion.x, soft = jobMotion.y;
int count = int(jobTool.x);
for (int i = 0; i < count; i++) {
    vec2 a = dabLines[i].xy, b = dabLines[i].zw;
    float press = dabTouches[i].x, run = dabTouches[i].y, radius = dabTouches[i].z;
    vec2 ab = b - a;
    float len = length(ab);
    vec2 way = len > 0.00001 ? ab / len : vec2(1.0, 0.0);
    float h = clamp(dot(p - a, way), 0.0, len);
    vec2 off = p - a - way * h;
    float d = length(off);
    float crush = dabTouches[i].w;
    if (d > radius * (1.7 + 1.4 * crush)) continue;
    float side = dot(p - a, vec2(-way.y, way.x)) / radius;
    float along = run + dot(p - a, way);
    float flatness = smoothstep(mix(1.35, 2.3, silk), mix(2.6, 4.0, silk), radius / 0.088) * (1.0 - smoothstep(0.0, 0.15, crush));
    float edge = side > 0.0 ? 3.0 : 9.0;
    float slant = along + abs(side) * 0.034 * (noise(vec2(along * 9.0, edge + 40.0)) * 2.0 - 0.6) + 0.010 * (noise(p * 60.0) - 0.5);
    float whisker = noise(vec2(slant * 118.0, edge)) * 0.55 + noise(vec2(slant * 67.0, edge + 4.0)) * 0.45;
    float lumps = noise(vec2(along * 21.0, edge + 9.0)) - 0.5;
    float outward = d / (radius * mix(1.0 + 0.22 * lumps, 0.94 + 0.12 * whisker, flatness));
    float body = 1.0 - smoothstep(mix(0.44, 0.84, flatness), mix(0.98, 1.10, flatness), outward);
    float fibre = noise(vec2(side * 13.0 + 30.0, slant * 9.0)) * 0.62 + noise(vec2(side * 23.0, slant * 31.0)) * 0.38;
    if (outward < 1.0) strand = fibre;
    float streak = noise(vec2(side * 7.0 + 7.0, along * 1.3));
    float tooth = 0.62 * grain + 0.38 * noise(p * 47.0) + 0.40 * buried;
    float pit = mix(mix(grain, fibre, 0.66) * 1.24, tooth, flatness);
    float load = body * press * mix(0.74 + 0.44 * streak, 0.42 + 0.40 * streak, flatness);
    float blur = mix(0.28, 0.19, flatness);
    float dense = smoothstep(pit - blur, pit + blur, load) * smoothstep(0.0, 0.14, load) * mix(0.97, 0.66, flatness);
    float hair = smoothstep(0.42, 0.74, whisker + 0.34 * lumps + 0.34 * (0.98 - outward)) * smoothstep(1.13, 0.72, outward + 0.62 * (grain - 0.42)) * (1.0 - flatness) * smoothstep(0.045, 0.10, radius) * (1.0 - 0.7 * crush) * (1.0 - silk) * (1.0 - soft);
    if (soft > 0.0) {
        float rim = d / (radius * (1.0 + 0.07 * lumps)) + 0.13 * (grain - 0.5) + 0.08 * (noise(p * 40.0) - 0.5);
        float within = 1.0 - smoothstep(0.86, 1.0, rim);
        float drag = noise(vec2(side * 9.0 + 3.0, along * 0.9)) * 0.55 + noise(vec2(side * 21.0, along * 2.6 + 7.0)) * 0.45;
        float bed = 0.36 * grain + 0.14 * noise(p * 34.0) + 0.50 * drag;
        dense = within * mix(0.24, 0.90, smoothstep(bed - 0.26, bed + 0.26, press * 0.66 - 0.12 * smoothstep(0.55, 1.0, rim)));
        strand = drag;
    }
    if (silk > 0.0) {
        float rim = d / (radius * (1.0 + 0.05 * lumps)) + 0.26 * (grain - 0.5) + 0.12 * (noise(p * 85.0) - 0.5);
        float pores = smoothstep(0.46, 0.74, mix(mix(grain, noise(p * vec2(70.0, 74.0)), 0.35), fibre, 0.40) + 0.16 * smoothstep(0.3, 0.9, rim)) * smoothstep(1.35, 0.55, press);
        float cream = (1.0 - smoothstep(0.84, 1.0, rim)) * (0.98 - 0.72 * pores);
        dense = mix(dense, max(dense, cream), 1.0 - flatness);
        ridge = max(ridge, smoothstep(0.45, 0.82, rim) * (1.0 - smoothstep(0.88, 1.0, rim)) * (1.0 - flatness));
    }
    if (crush > 0.0) {
        float crumbly = noise(p * 26.0) * 0.55 + noise(p * 61.0 + 5.0) * 0.45;
        float edgeward = outward + 0.62 * (crumbly - 0.5) + 0.20 * (grain - 0.5);
        float filled = (1.0 - smoothstep(0.66, 0.98, edgeward)) * (0.80 + 0.20 * smoothstep(0.20, 0.50, crumbly + 0.35 * (fibre - 0.5)));
        dense = max(dense * mix(1.0, 0.82, crush), crush * filled);
        float spread = smoothstep(2.9, 0.95, d / radius);
        float cluster = smoothstep(0.38, 0.72, noise(p * 7.0 + 11.0));
        for (int scale = 0; scale < 2; scale++) {
            float pitch = scale == 0 ? 21.0 : 52.0;
            vec2 cell = floor(p * pitch), inside = fract(p * pitch) - 0.5;
            float size = 0.08 + 0.36 * hash(cell + 61.0) * hash(cell + 67.0);
            vec2 nudge = 0.6 * (vec2(hash(cell + 11.0), hash(cell + 23.0)) - 0.5);
            float shape = length((inside - nudge) * vec2(1.0, 0.7 + 0.7 * hash(cell + 37.0))) + 0.30 * (noise(p * pitch * 3.0) - 0.5);
            float clod = step(hash(cell + 3.0), crush * spread * spread * (0.10 + 0.75 * cluster)) * (1.0 - smoothstep(size * 0.55, size, shape));
            dense = max(dense, clod * 0.94);
        }
        film = max(film, crush * 1.5 * spread * cluster);
        heavy = max(heavy, crush);
    }
    cover = max(cover, max(dense, hair * press * (0.26 + 0.40 * (1.0 - grain))));
    film = max(film, press * (1.0 - 0.8 * silk) * (1.0 - 0.75 * soft) * exp(-d * d / (radius * radius * 1.3)));
}
if (film < 0.004) discard;
vec4 old = texelFetch(before, ivec2(slot), 0);
float wanted = max(cover, film * 0.13 * smoothstep(0.75, 0.25, grain) * smoothstep(0.10, 0.45, film));
float filled = saturate((wanted - old.a) / max(1.0 - old.a, 0.02));
float share = max(filled, cover * jobTool.y);
float shade = 0.80 + 0.10 * noise(p * 62.0) + mix(0.24, 0.20, soft) * strand;
shade = mix(shade, 0.80 + 0.09 * noise(p * 24.0) + 0.09 * noise(p * 90.0) + 0.05 * strand + 0.08 * ridge, silk);
if (heavy > 0.0) {
    vec2 toward = vec2(-0.011, 0.003);
    float raised = noise(p * 26.0) - noise((p + toward) * 26.0) + 0.7 * (noise(p * 61.0 + 5.0) - noise((p + toward * 0.5) * 61.0 + 5.0));
    shade = mix(shade, clamp(0.90 + 1.05 * raised, 0.46, 1.14), heavy);
}
painted = mix(old, vec4(jobColour.rgb * shade, 1.0), share);
`;

const strikeChalk = `
vec2 p = worldOf(at);
vec2 off = p - jobTool.xy;
float reach = jobTool.z, power = jobTool.w, seed = jobCorner.w;
float d = length(off) / reach;
if (d > 1.0) discard;
vec2 way = off / max(length(off), 0.0001);
float gust = noise(way * 2.3 + seed) * 0.6 + noise(way * 7.0 + seed * 1.7) * 0.4;
float rays = noise(vec2(gust * 3.0, 0.0) + way * 19.0 + seed);
float lopsided = 1.0 + 0.45 * smoothstep(0.3, -0.9, way.y);
float reached = d / ((0.45 + 0.85 * gust) * lopsided);
float grain = soilAt(at).r;
float cloud = noise(p * 3.2 + seed) * 0.6 + noise(p * 9.0 + seed) * 0.4;
float haze = 0.12 * power * smoothstep(0.35, 0.8, cloud) * smoothstep(0.9, 0.1, reached);
float streak = power * smoothstep(0.50, 0.86, rays) * smoothstep(0.30, 0.02, reached) * (0.35 + 0.65 * noise(vec2(length(off) * 21.0, seed) + way * 6.0));
float crumbly = noise(p * 11.0 + seed) * 0.5 + noise(p * 31.0 + seed) * 0.3 + grain * 0.2;
float struck = 0.115 * (0.5 + 0.55 * power * power);
float splat = min(power, 1.15) * smoothstep(1.05, 0.55, length(off) / (struck * (0.55 + 0.9 * gust)) + 1.5 * (crumbly - 0.45));
vec2 cell = floor(p * 40.0);
float chance = hash(cell + seed);
vec2 spot = fract(p * 40.0) - 0.18 - 0.64 * vec2(hash(cell + seed + 3.0), hash(cell + seed + 7.0));
float drawn = dot(spot, way), across = dot(spot, vec2(-way.y, way.x));
float speck = step(chance, 0.13 * power * power * (1.0 - d) * smoothstep(0.9, 0.1, reached) * smoothstep(0.25, 0.7, gust)) * smoothstep(0.17, 0.07, length(vec2(drawn * 0.7, across)) / (0.45 + 0.75 * hash(cell + seed + 13.0)));
float laid = smoothstep(grain - 0.15, grain + 0.35, max(streak * 0.5, splat));
float share = max(max(haze * (1.25 - 0.8 * grain), laid * 0.6 * smoothstep(0.02, 0.2, max(streak, splat))), speck * 0.6) * smoothstep(1.0, 0.8, d);
painted = mix(texelFetch(before, ivec2(slot), 0), vec4(jobColour.rgb, 1.0), share);
`;

const wipeChalk = `
vec2 p = worldOf(at);
vec2 centre = jobTool.xy, facing = jobTool.zw, halves = jobMotion.zw, moved = jobMotion.xy;
float travel = length(moved);
if (travel < 0.00001) discard;
vec2 way = moved / travel;
float h = clamp(dot(p - centre, way), 0.0, travel);
vec2 off = p - centre - way * h;
vec2 local = abs(vec2(dot(off, facing), dot(off, vec2(-facing.y, facing.x)))) - halves;
float outside = max(local.x, local.y);
float across = dot(p - centre, vec2(-way.y, way.x));
float fibre = noise(vec2(across * 9.0 + 41.0, dot(p, way) * 0.6)) * 0.55 + noise(vec2(across * 24.0 + 7.0, dot(p, way) * 1.6)) * 0.45;
float touch = 1.0 - smoothstep(-0.12, 0.0, outside + 0.04 * fibre);
if (touch < 0.004) discard;
vec2 heading = vec2(dot(way, facing), dot(way, vec2(-facing.y, facing.x)));
heading = mix(heading, vec2(0.0001), lessThan(abs(heading), vec2(0.0001)));
vec2 start = vec2(dot(p - centre, facing), dot(p - centre, vec2(-facing.y, facing.x)));
vec2 first = (start - sign(heading) * halves) / heading, last = (start + sign(heading) * halves) / heading;
float under = min(min(last.x, last.y), travel) - max(max(first.x, first.y), 0.0);
if (under <= 0.0) discard;
float share = under / 0.42;
float bite = jobCorner.w;
float keep = exp(-bite * share * touch * (0.75 + 0.5 * fibre));
vec4 old = texelFetch(before, ivec2(slot), 0);
vec4 dragged = vec4(0.0);
float back = 0.0;
for (int i = 1; i <= 6; i++) {
    back += 0.03 + 0.10 * hash(vec2(at) * 0.37 + float(i));
    dragged += texture(before, clamp(pixelOf(p - way * back) - jobCorner.xy, vec2(0.5), jobSpan.xy - 0.5) / vec2(textureSize(before, 0)));
}
dragged /= 6.0;
float grain = soilAt(at).r;
vec4 smear = dragged * (0.16 + 0.40 * fibre * fibre) * (1.0 + 0.55 * jobColour.w) * (1.2 - 0.6 * grain);
float laid = 0.05 * jobColour.w * (0.3 + fibre) * (1.2 - 0.8 * grain) * (1.0 - keep) * touch;
painted = old * keep + smear * (1.0 - keep) * touch + vec4(0.86, 0.85, 0.80, 1.0) * laid;
`;

const printFelt = `
vec2 p = worldOf(at), off = p - jobTool.xy, facing = jobTool.zw;
vec2 local = vec2(dot(off, facing), dot(off, vec2(-facing.y, facing.x)));
float outside = max(abs(local.x) - jobMotion.z, abs(local.y) - jobMotion.w);
float amount = jobCorner.w;
float inside = 1.0 - smoothstep(-0.05, 0.015, outside + 0.03 * noise(p * 30.0));
float layers = 0.45 + 0.55 * smoothstep(0.10, 0.30, abs(fract(local.x * 7.0) - 0.5));
float patchy = 0.35 + 0.9 * noise(p * 7.0 + 3.0) * noise(p * 21.0);
float halo = 0.10 * exp(-max(outside, 0.0) * 9.0) * noise(p * 6.0) * step(0.0, outside) * smoothstep(0.24, 0.0, outside);
float share = amount * (inside * layers * patchy * 0.55 + halo) * (1.15 - 0.7 * soilAt(at).r);
painted = mix(texelFetch(before, ivec2(slot), 0), vec4(jobColour.rgb, 1.0), saturate(share));
`;

const pass = (work: string) => brush(job + noises, `uvec2 at = uvec2(gl_FragCoord.xy), slot = at - uvec2(jobCorner.xy);\n${work}`);

export const boardPasses = {
  prepareGround: pass(prepareGround), layLesson: pass(layLesson), drawChalk: pass(drawChalk),
  strikeChalk: pass(strikeChalk), wipeChalk: pass(wipeChalk), printFelt: pass(printFelt),
};
export type BoardPass = keyof typeof boardPasses;
