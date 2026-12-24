import { layout } from './layout';
import { brush, glsl } from './gl';
import { mostErasers, mostSticks } from './tray';

export const mostHeld = 4;
const shadowTop = layout.ledgeTop + 0.62, shadowReach = 1.7;

const scene = `
uniform vec4 day, feltPlace, feltHalves;
uniform vec4 stickEnds[${2 * mostHeld}], lyingEnds[${2 * mostSticks}], lyingFelts[${mostErasers}], lyingHalves;
uniform vec2 lyingCount;
uniform vec3 eyePlace;
uniform float silk, felt, load, roll, evenly;
uniform vec4 outlineBox;
uniform sampler2D outline, live, ground, planks, shadows;
in vec3 worldPlace, worldNormal, viewPlace;
in vec2 skinPlace;
in vec4 tint;
`;

export const sun = scene + `const vec2 ck_shift = vec2(2.4, -0.2);
const vec3 ck_toSun = vec3(-0.9213, 0.0768, 0.3839);
const vec3 ck_sunlight = vec3(2.10, 1.25, 0.52);
const vec3 ck_shade = vec3(0.184, 0.200, 0.206);
float ck_hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ck_noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(ck_hash(i), ck_hash(i + vec2(1, 0)), f.x), mix(ck_hash(i + vec2(0, 1)), ck_hash(i + vec2(1, 1)), f.x), f.y);
}
float ck_band(float v, float low, float high, float soft) { return smoothstep(low - soft, low + soft, v) * (1.0 - smoothstep(high - soft, high + soft, v)); }
float ck_pane(float u, float v, vec2 sides, vec3 rows, float soft) {
    return ck_band(u, sides.x, sides.y, soft) * (1.0 - smoothstep(rows.z - 0.30, rows.z + 0.30, v)) * (1.0 - ck_band(v, rows.x, rows.y, 0.045 + soft)) * smoothstep(-9.1, -8.9, v);
}
float ck_window(vec2 q, float time) {
    q.x += 0.05 * sin(time * 0.05);
    q.y += 0.03 * sin(time * 0.037 + 1.0);
    float soft = 0.040 + 0.010 * clamp(q.x - 6.0, 0.0, 14.0);
    float v = q.y + clamp(q.x, -9.0, 14.0) * 0.17 + 0.05 * (ck_noise(q * 0.7) - 0.5) + 0.02 * (ck_noise(q * 5.0) - 0.5);
    float u = q.x - 0.03 * q.y;
    u -= 22.0 * floor((u + 11.0) / 22.0);
    float light = ck_pane(u, v, vec2(-9.25, -7.15), vec3(0.10, 0.42, 2.45), soft) + ck_pane(u, v, vec2(-6.75, -4.10), vec3(0.10, 0.42, 2.45), soft);
    light += ck_pane(u, v, vec2(-1.72, 0.18), vec3(0.62, 0.96, 2.72), soft) + ck_pane(u, v, vec2(0.56, 2.30), vec3(0.62, 0.96, 2.72), soft);
    light += ck_pane(u, v, vec2(3.75, 5.55), vec3(0.88, 1.12, 2.30), soft);
    float spill = ck_band(u, -9.2, -4.2, 1.1) + ck_band(u, -1.7, 2.3, 1.1) + ck_band(u, 3.8, 5.5, 1.1);
    spill *= 0.055 * (1.0 - smoothstep(1.4, 4.4, v));
    return (light * 0.96 + spill) * (1.06 - 0.055 * clamp(q.x, -2.5, 5.0) - 0.035 * clamp(q.y, -5.0, 5.0));
}
float ck_atBoard(vec3 p) {
    return smoothstep(11.7, 11.2, abs(p.x)) * smoothstep(${glsl(layout.ledgeTop - 0.5)}, ${glsl(layout.ledgeTop - 0.3)}, p.y) * smoothstep(5.7, 5.2, p.y) * smoothstep(2.6, 1.2, p.z);
}
float ck_evenness(vec3 p) { return evenly > 0.0 ? evenly * ck_atBoard(p) : 0.0; }
float ck_daylight(vec3 p) { return 0.40 * (1.0 - 0.45 * smoothstep(2.0, 11.0, length((p.xy - vec2(-1.5, 1.6)) * vec2(0.85, 1.25)))); }
vec3 ck_glow(vec3 p) { return mix(ck_sunlight, vec3(1.62, 1.36, 0.98), ck_evenness(p)); }
float ck_sun(vec3 p, float time) {
    float swell = 1.0 + 0.05 * sin(time * 0.21) + 0.03 * sin(time * 0.47 + 2.0), calm = ck_evenness(p);
    float window = calm < 1.0 ? ck_window(p.xy + p.z * ck_shift, time) : 0.0;
    return mix(window * swell, ck_daylight(p), calm);
}
float ck_stickShade(vec3 p, vec4 tip, vec4 butt) {
    if (tip.w <= 0.0) return 1.0;
    vec3 u = butt.xyz - tip.xyz, w = p - tip.xyz;
    float b = dot(u, ck_toSun), e = dot(ck_toSun, w), f = dot(u, w);
    float reach = (f - e * b) / max(dot(u, u) - b * b, 0.0001);
    float s = clamp(reach, 0.0, 1.0);
    float t = max(s * b - e, 0.0);
    float d = length(w + ck_toSun * t - u * s);
    float soft = 0.010 + 0.008 * t;
    vec2 foot = tip.xy - ck_toSun.xy / ck_toSun.z * (tip.z - p.z), end = butt.xy - ck_toSun.xy / ck_toSun.z * (butt.z - p.z);
    if (p.z < 0.02) reach = dot(p.xy - foot, end - foot) / max(dot(end - foot, end - foot), 0.0001);
    float cut = 0.012 + 0.02 * t;
    float flatness = 1.0 - smoothstep(1.0 - cut, 1.0 + cut, reach);
    return 1.0 - (1.0 - smoothstep(tip.w - soft, tip.w + soft, d)) * smoothstep(0.0, 0.03, t) * flatness;
}
float ck_blockShade(vec3 p, vec4 centre, vec4 halves) {
    if (halves.x <= 0.0) return 1.0;
    float c = cos(centre.w), n = sin(centre.w);
    vec3 o = p - vec3(centre.xy, 0.0);
    o = vec3(c * o.x + n * o.y, c * o.y - n * o.x, o.z - 0.5 * (halves.z + halves.w));
    vec3 d = vec3(c * ck_toSun.x + n * ck_toSun.y, c * ck_toSun.y - n * ck_toSun.x, ck_toSun.z);
    vec3 reach = vec3(halves.xy, 0.5 * (halves.w - halves.z));
    vec3 near = (-sign(d) * reach - o) / d, far = (sign(d) * reach - o) / d;
    float enter = max(max(max(near.x, near.y), near.z), 0.0), leave = min(min(far.x, far.y), far.z);
    vec3 slant = abs(d.yzx * d.zxy) / sqrt(d.yzx * d.yzx + d.zxy * d.zxy);
    vec3 within = min(far.yzx - near.zxy, far.zxy - near.yzx) * slant;
    float deep = min(min(within.x, within.y), within.z), soft = 0.012 + 0.03 * enter;
    return 1.0 - smoothstep(-soft, soft, deep) * smoothstep(0.0, 0.06, leave);
}
vec3 ck_paint(vec2 p) {
    return vec3(0.112, 0.162, 0.082) * (0.86 + 0.20 * ck_noise(p * 1.3) + 0.08 * ck_noise(p * 38.0) + 0.05 * ck_noise(p * 90.0));
}
float ck_lying(vec3 p) {
    float light = 1.0;
    if (p.y > ${glsl(shadowTop)}) return light;
    for (int i = 0; i < int(lyingCount.x); i++) {
        float past = p.x - lyingEnds[2 * i].x;
        if (past > -0.2 && past < ${glsl(shadowReach)}) light *= ck_stickShade(p, lyingEnds[2 * i], lyingEnds[2 * i + 1]);
    }
    for (int i = 0; i < int(lyingCount.y); i++) if (abs(p.x - lyingFelts[i].x) < ${glsl(shadowReach + 0.5)}) light *= ck_blockShade(p, lyingFelts[i], lyingHalves);
    return light;
}
float ck_casters(vec3 p) {
    float light = ck_lying(p) * ck_blockShade(p, feltPlace, feltHalves);
    for (int i = 0; i < ${mostHeld}; i++) light *= ck_stickShade(p, stickEnds[2 * i], stickEnds[2 * i + 1]);
    return light;
}
vec2 ck_lens(vec3 eye, float open) { return eye.xy / max(-eye.z, 0.01) * 14.0 * open; }
vec3 ck_finish(vec3 lit, vec2 at) {
    float edge = dot(at * vec2(0.16, 0.115), at * vec2(0.16, 0.115));
    lit *= 1.0 - 0.30 * smoothstep(0.12, 0.62, edge);
    lit = lit / (1.0 + 0.18 * max(lit.r, max(lit.g, lit.b)));
    return max(lit, vec3(0.0));
}
`;

export const place = `vec3 p = worldPlace;
vec3 n = normalize(worldNormal);
float time = day.x;
vec2 lens = ck_lens(viewPlace, day.w);
`;

const board = `vec3 glow = ck_glow(p);
float light = ck_sun(p, time) * ck_casters(p);
float over = clamp((p.y - ${glsl(layout.boardTop - layout.roller)}) / ${glsl(layout.roller)}, 0.0, 1.0), lean = asin(over);
float along = p.y + roll + ${glsl(layout.roller)} * (lean - over);
vec2 size = vec2(22.0, ${glsl(layout.loop)}), half1 = vec2(1.0, 2.0);
vec2 uv = vec2(p.x + 11.0, 5.0 - along) / size;
float wide = max(fwidth(p.x), fwidth(p.y));
vec2 spread = max(wide - 0.0025, 0.0) / size;
vec2 one = spread * vec2(0.375, 0.125), two = spread * vec2(-0.125, 0.375);
vec4 dirt = (texture(ground, half1 * (uv + one)) + texture(ground, half1 * (uv - one)) + texture(ground, half1 * (uv + two))) / 3.0;
vec4 chalk = (texture(live, uv + one) + texture(live, uv - one) + texture(live, uv + two) + texture(live, uv - two)) * 0.25;
float lined = 0.0;
if (outlineBox.z > 0.0) {
    float down = 5.0 - along;
    down -= size.y * floor(down / size.y);
    vec2 on = (vec2(p.x, down) - outlineBox.xy) / outlineBox.zw, reach = size / outlineBox.zw;
    vec4 drawn = (texture(outline, on + one * reach) + texture(outline, on - one * reach) + texture(outline, on + two * reach) + texture(outline, on - two * reach)) * 0.25;
    chalk = drawn + chalk * (1.0 - drawn.a);
    lined = drawn.a;
}
vec2 toward = vec2(ck_toSun.x, -ck_toSun.y) / size;
float step1 = max(0.0055, wide * 0.8);
float ahead = texture(live, uv + toward * step1).a, behind = texture(live, uv - toward * step1).a;
float bump = texture(ground, half1 * (uv - toward * step1)).r - texture(ground, half1 * (uv + toward * step1)).r;
float near = smoothstep(0.0046, 0.0014, wide);
float fine = 0.5;
if (near > 0.0) fine = mix(0.5, ck_noise(vec2(p.x, along) * 330.0) * 0.6 + ck_noise(vec2(p.x, along) * 170.0 + 9.0) * 0.4, near);
vec3 slate = vec3(0.0465, 0.0530, 0.0460) * (0.78 + 0.34 * dirt.g) * (0.95 + 0.10 * dirt.r) * (0.88 + 0.24 * fine);
float film = smoothstep(0.30, 0.74, dirt.b);
float greyest = smoothstep(-5.5, -9.5, p.x) * 0.030 + 0.016 * smoothstep(3.2, 0.5, abs(p.x));
slate = mix(slate, vec3(0.50, 0.47, 0.39), 0.003 + 0.6 * greyest + 0.060 * film + 0.055 * dirt.a);
vec3 slateLit = slate * (ck_shade * 0.92 + glow * light * (1.0 - 0.45 * ck_evenness(p)) * (1.0 + 0.06 * bump) * (1.0 - 0.35 * saturate(ahead - chalk.a)));
float cover = saturate(chalk.a);
cover = saturate(cover + (fine - 0.5) * 3.2 * cover * (1.0 - cover));
vec3 powder = chalk.rgb / max(chalk.a, 0.0001) * (0.90 + 0.20 * fine);
float brightest = max(powder.r, max(powder.g, powder.b)), vivid = 1.0 - min(powder.r, min(powder.g, powder.b)) / max(brightest, 0.001);
float tilt = (behind - ahead) * (1.0 - lined);
vec3 powderLit = powder * (ck_shade * (mix(1.35, 3.1, smoothstep(0.25, 0.75, cover)) + 0.7 * vivid) + glow * light * clamp(0.80 + 0.55 * tilt, 0.42, 1.15));
vec3 lit = mix(slateLit, powderLit, cover);
float joint = along - 5.0 - ${glsl(layout.section)} * round((along - 5.0) / ${glsl(layout.section)}) + 0.006 * (ck_noise(vec2(p.x * 2.6, 5.0)) - 0.5);
float fold = smoothstep(0.075 + wide, 0.070, abs(joint));
float lip = smoothstep(0.009 + wide, 0.003, abs(joint - 0.066)), foot = smoothstep(-0.125 - wide, -0.075, joint) * step(joint, 0.0);
vec3 band = vec3(0.030, 0.029, 0.024) * (0.8 + 0.5 * fine) * (ck_shade * 1.3 + glow * light);
band *= 1.0 + 0.35 * smoothstep(-0.07, 0.07, joint) + 1.1 * lip;
band = mix(band, powderLit * 0.85, min(1.0, 0.75 * cover + 0.16 * lip * smoothstep(0.45, 0.8, ck_noise(vec2(p.x * 9.0, 2.0)))));
lit *= 1.0 - 0.45 * foot * (1.0 - fold);
lit = mix(lit, band, fold);
lit *= (1.0 - 0.72 * over * over) * mix(1.0, 0.62 + 0.38 * cos(lean), over);
float side = max(abs(p.x) - 11.0, p.y - 5.0);
if (side > 0.0) {
    vec2 with = abs(p.x) > 11.0 ? p.xy : p.yx;
    float grain = ck_noise(vec2(with.x * 30.0, with.y * 1.4)) * 0.6 + ck_noise(vec2(with.x * 90.0, with.y * 4.0)) * 0.4;
    vec3 wood = mix(vec3(0.098, 0.047, 0.021), vec3(0.190, 0.100, 0.046), grain);
    lit = wood * (0.75 + 0.5 * smoothstep(0.0, 0.05, side) * smoothstep(0.3, 0.25, side)) * (ck_shade * 0.8 + glow * light);
}
float hollow = 1.0 - 0.45 * exp(-max(p.y + 2.95, 0.0) * 7.0) * smoothstep(11.3, 11.2, abs(p.x));
painted = vec4(ck_finish(lit * hollow, lens), 1.0);
`;

const ledge = `vec3 glow = ck_glow(p);
float light = ck_sun(p, time) * ck_casters(p + n * 0.004);
float grain = ck_noise(vec2(p.x * 1.6, (p.y + p.z) * 34.0)) * 0.55 + ck_noise(vec2(p.x * 5.0, (p.y + p.z) * 110.0)) * 0.45;
vec3 wood = mix(vec3(0.108, 0.051, 0.022), vec3(0.225, 0.120, 0.055), grain);
wood *= 0.86 + 0.22 * ck_noise(p.xz * 2.3);
float top = smoothstep(0.6, 0.9, n.y);
float settled = day.z;
float spread = ck_noise(p.xz * vec2(3.0, 9.0)) * 0.55 + ck_noise(p.xz * vec2(38.0, 46.0)) * 0.45;
float inner = smoothstep(0.26, 0.0, p.z);
float dust = top * smoothstep(0.66 - 0.26 * settled - 0.30 * inner, 1.08 - 0.20 * settled - 0.22 * inner, spread) * 0.80;
vec2 cell = floor(p.xz * 34.0), inside = fract(p.xz * 34.0) - 0.5;
float pick = ck_hash(cell);
vec2 off = inside - 0.6 * (vec2(ck_hash(cell + 7.0), ck_hash(cell + 19.0)) - 0.5);
float speck = top * step(0.955 - 0.05 * settled - 0.06 * inner, pick) * smoothstep(0.20, 0.09, length(off) * (0.8 + 0.9 * ck_hash(cell + 31.0))) * 0.75;
wood = mix(wood, vec3(0.80, 0.78, 0.70), saturate(dust + speck));
float facing = max(dot(n, ck_toSun), 0.0);
float raking = mix(facing * 1.5, 0.62, top);
float rim = smoothstep(0.35, 0.8, n.y) * (1.0 - top) + smoothstep(0.35, 0.8, n.y) * smoothstep(0.52, 0.60, p.z);
vec3 lit = wood * (ck_shade * (0.75 + 0.6 * top) + glow * light * (raking + 0.35 * rim));
float corner = mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.22, p.z), top);
painted = vec4(ck_finish(lit * corner, lens), 1.0);
`;

const stick = `vec3 v = normalize(eyePlace - p);
vec2 skin = skinPlace;
float cap = step(5.0, skin.x);
skin = mix(skin, (skin - vec2(10.0, 0.0)) * vec2(1.8, 5.0), cap);
vec2 around = vec2(cos(skin.x * 6.2832), sin(skin.x * 6.2832));
float pit = ck_noise(vec2(skin.x * 52.0, skin.y * 17.0)) * 0.5 + ck_noise(vec2(skin.x * 130.0, skin.y * 52.0)) * 0.5;
float hole = smoothstep(0.70, 0.84, ck_noise(vec2(skin.x * 34.0 + 9.0, skin.y * 21.0)));
float scuff = smoothstep(0.52, 0.86, ck_noise(vec2(around.x * 1.6 + 5.0, around.y * 1.6 + skin.y * 6.0)));
vec3 chalk = tint.rgb * (0.84 + 0.22 * pit) * (1.0 - 0.13 * hole) * (1.0 - 0.18 * scuff);
float worn = smoothstep(0.10, 0.0, skin.y) * (1.0 - cap);
chalk = mix(chalk, chalk * 1.08 + 0.02, worn) * (1.0 - 0.10 * cap);
float bare = max(smoothstep(0.075, 0.060, skin.y + 0.012 * ck_noise(around * 5.0)) * (1.0 - cap), cap);
float coat = silk * (1.0 - bare);
chalk = mix(chalk, tint.rgb * (0.95 + 0.05 * pit) * (1.0 - 0.16 * bare * (1.0 - cap)), silk);
vec3 glow = ck_glow(p);
float light = ck_sun(p, time) * ck_blockShade(p + n * 0.02, feltPlace, feltHalves);
for (int i = 0; i < int(lyingCount.y); i++) if (abs(p.x - lyingFelts[i].x) < ${glsl(shadowReach + 0.5)}) light *= ck_blockShade(p + n * 0.02, lyingFelts[i], lyingHalves);
float facing = dot(n, ck_toSun);
float wrap = smoothstep(-0.30, 0.80, facing) * 1.06;
vec3 bounce = vec3(0.13, 0.125, 0.075) * saturate(-n.z * 0.8 + 0.25) * light;
float above = 0.72 + 0.38 * n.y + 0.25 * n.z;
float edge = pow(1.0 - saturate(dot(n, v)), 3.0);
float near = smoothstep(0.0, 0.14, p.z);
vec3 lit = chalk * (ck_shade * 1.55 * above * (0.55 + 0.45 * near) + glow * light * max(wrap, 0.30 * cap) + bounce) + glow * light * edge * 0.05;
vec3 halfway = normalize(ck_toSun + v);
float shine = pow(saturate(dot(n, halfway)), 70.0) * 1.9 + pow(saturate(dot(n, halfway)), 14.0) * 0.20;
float sky = smoothstep(0.80, 0.90, n.y) * 0.34 + edge * 0.30;
lit += coat * (glow * light * shine + ck_shade * sky * 2.2);
painted = vec4(ck_finish(lit, lens), 1.0);
`;

const eraser = `vec2 skin = skinPlace;
vec3 glow = ck_glow(p);
float light = ck_sun(p, time);
float facing = dot(n, ck_toSun);
vec3 cloth = vec3(0.060, 0.056, 0.052);
float fuzz = ck_noise(skin * vec2(120.0, 44.0)) * 0.6 + ck_noise(skin * vec2(40.0, 20.0)) * 0.4;
float layers = 0.72 + 0.28 * smoothstep(0.08, 0.22, abs(fract(skin.x * 7.0) - 0.5));
cloth = mix(cloth * layers, vec3(0.62, 0.61, 0.55), 0.04 + (0.22 + 0.60 * load) * smoothstep(0.62 - 0.45 * load, 1.05 - 0.35 * load, fuzz));
float grain = ck_noise(skin * vec2(3.0, 42.0)) * 0.6 + ck_noise(skin * vec2(9.0, 130.0)) * 0.4;
vec3 block = mix(vec3(0.27, 0.135, 0.058), vec3(0.50, 0.29, 0.135), grain);
float smudge = smoothstep(0.50, 0.86, ck_noise(skin * vec2(4.0, 3.0) + 1.0) * 0.7 + ck_noise(skin * vec2(34.0, 22.0)) * 0.3);
block = mix(block, vec3(0.72, 0.70, 0.62), 0.34 * smudge);
vec3 body = mix(block, cloth, felt);
vec3 lit = body * (ck_shade * (0.95 + 0.4 * n.y + 0.3 * n.z) + glow * light * (max(facing, 0.0) * 0.92 + 0.10));
painted = vec4(ck_finish(lit, lens), 1.0);
`;

const grain = `vec3 p = worldPlace;
float time = day.x;
vec2 lens = ck_lens(viewPlace, day.w);
vec2 at = skinPlace;
float seed = round(at.x / 4.0);
at.x -= seed * 4.0;
vec2 odd = vec2(ck_hash(vec2(seed, 1.0)), ck_hash(vec2(seed, 2.0)));
at.x = at.x * (1.0 + 2.4 * odd.x * odd.x) + 0.9 * (odd.y - 0.5) * odd.x;
at.y *= 1.0 + 0.5 * smoothstep(-0.2, -1.0, at.x) + 0.4 * odd.y;
float rough = ck_noise(at * 1.9 + seed * 5.1);
float cover = (1.0 - smoothstep(0.18, 0.66, dot(at, at) + 1.0 * (rough - 0.4))) * tint.a * (0.25 + 0.75 * odd.y);
if (cover < 0.004) discard;
vec3 lit = tint.rgb * (ck_shade * 0.85 + ck_glow(p) * ck_sun(p, time) * 1.20);
painted = vec4(ck_finish(lit, lens) * cover, cover);
`;

const puff = `vec3 p = worldPlace;
float time = day.x;
vec2 lens = ck_lens(viewPlace, day.w);
vec2 at = skinPlace;
float seed = round(at.x / 4.0);
at.x -= seed * 4.0;
vec2 drift = at * 1.25 + seed * 7.3;
vec2 curl = vec2(ck_noise(drift * 1.4), ck_noise(drift * 1.4 + 11.0)) - 0.5;
vec2 bent = drift + 1.0 * curl;
float wisp = ck_noise(bent * vec2(1.3, 2.4)) * 0.6 + ck_noise(bent * vec2(3.1, 5.6) + 4.0) * 0.4;
float r2 = dot(at, at);
float lobed = r2 * (0.8 + 1.6 * ck_noise(at * 1.5 + seed * 3.1));
float cover = smoothstep(1.0, 0.15, lobed) * smoothstep(1.0, 0.7, r2) * smoothstep(0.30, 0.95, wisp) * tint.a * 0.75;
if (cover < 0.002) discard;
vec3 lit = tint.rgb * (ck_shade * 0.80 + ck_glow(p) * ck_sun(p, time) * 1.15);
painted = vec4(ck_finish(lit, lens) * cover, cover);
`;

const solid = (work: string) => brush(sun, `${place}${work}`);

export const sceneBrushes = {
  board: solid(board), ledge: solid(ledge), stick: solid(stick), eraser: solid(eraser),
  grain: brush(sun, grain), puff: brush(sun, puff),
};
