import { brush, glsl } from './gl';
import type { Place } from './layout';
import { bake, chair, desk, type RoomBar, type RoomBlock } from './room-props';
import { place, sun } from './scene-shaders';

const four = (value: Place, last: number) => `vec4(${[...value, last].map(glsl).join(', ')})`;
const table = (name: string, rows: string[]) => `const int ${name}Count = ${rows.length};\nconst vec4 ${name}[${rows.length}] = vec4[${rows.length}](${rows.join(', ')});`;
const block = (name: string, { centre, halves, yaw }: RoomBlock) =>
  `const vec3 ${name}Centre = ${four(centre, 0)}.xyz;\nconst vec3 ${name}Halves = ${four(halves, 0)}.xyz;\nconst float ${name}Yaw = ${glsl(yaw)};`;

function capsules(bars: readonly RoomBar[], world: (local: Place) => Place, pieces: number) {
  return bars.flatMap(bar => {
    const last = bar.path.length - 1, parts = Math.min(pieces, last);
    return Array.from({ length: parts }, (_, part) => [part, part + 1].map(end => {
      const index = Math.floor(end * last / parts), [x, y] = bar.halvesAt(index / last);
      return four(world(bar.path[index]), (x + y) / 2);
    })).flat();
  });
}

const casters = [
  table('ckr_chairBars', capsules(chair.bars, chair.world, 3)),
  table('ckr_deskBars', capsules(desk.bars, desk.world, 5)),
  table('ckr_chairFeet', chair.feet.map(foot => four(foot, 0))),
  table('ckr_deskFeet', desk.feet.map(foot => four(foot, 0))),
  block('ckr_seat', chair.seat), block('ckr_tray', desk.tray),
].join('\n');

const windows = `float ckr_square(float value) { return value * value; }
const vec2 ckr_climb = vec2(0.42, 0.42);
const vec3 ckr_toSun = vec3(-0.8597, 0.3611, 0.3611);
const vec3 ckr_shade = vec3(0.235, 0.205, 0.140);
const vec3 ckr_sunlight = vec3(1.12, 0.90, 0.58);
float ckr_windows(vec2 at, float soft) {
    float bay = at.y - 9.6 * clamp(round((at.y - 15.6) / 9.6), 0.0, 2.0) - 15.6;
    float sash = ck_band(bay, -3.35, -0.13, soft) + ck_band(bay, 0.13, 3.35, soft);
    float rows = ck_band(at.x, -4.6, 2.7, soft) + ck_band(at.x, 3.0, 8.3, soft);
    return sash * rows;
}
float ckr_panes(vec3 p, float time) {
    float far = p.x + 16.0;
    vec2 at = vec2(p.y, p.z) + ckr_climb * far;
    at += vec2(0.03 * sin(time * 0.037 + 1.0), 0.05 * sin(time * 0.05));
    return ckr_windows(at, 0.05 + 0.011 * far) * (1.0 + 0.05 * sin(time * 0.21) + 0.03 * sin(time * 0.47 + 2.0));
}
float ckr_barShade(vec3 p, vec4 low, vec4 high) {
    vec3 u = high.xyz - low.xyz, w = p - low.xyz;
    float b = dot(u, ckr_toSun), e = dot(ckr_toSun, w), f = dot(u, w);
    float s = clamp((f - e * b) / max(dot(u, u) - b * b, 0.0001), 0.0, 1.0);
    float t = max(s * b - e, 0.0);
    float d = length(w + ckr_toSun * t - u * s);
    float wide = mix(low.w, high.w, s), soft = 0.02 + 0.020 * t;
    float dim = min(1.0, wide / soft * 0.9);
    return 1.0 - dim * (1.0 - smoothstep(wide - soft, wide + soft, d));
}
vec3 ckr_turned(vec3 v, float yaw) { return vec3(cos(yaw) * v.x - sin(yaw) * v.z, v.y, cos(yaw) * v.z + sin(yaw) * v.x); }
float ckr_boxShade(vec3 p, vec3 centre, vec3 halves, float yaw) {
    vec3 o = ckr_turned(p - centre, yaw), d = ckr_turned(ckr_toSun, yaw);
    vec3 near = (-sign(d) * halves - o) / d, far = (sign(d) * halves - o) / d;
    float enter = max(max(max(near.x, near.y), near.z), 0.0), leave = min(min(far.x, far.y), far.z);
    return 1.0 - smoothstep(-0.03 * enter, 0.12 + 0.05 * enter, leave - enter);
}
float ckr_reach(vec3 p, vec3 centre) {
    vec2 o = p.xz - centre.xz;
    float along = dot(o, vec2(0.922, -0.387)), aside = abs(dot(o, vec2(0.387, 0.922)));
    return step(-4.0, along) * step(along, 18.0) * step(aside, 4.0);
}
float ckr_contact(vec3 p, vec3 centre, vec2 halves, float yaw) {
    vec3 o = ckr_turned(p - centre, yaw);
    vec2 beyond = max(abs(o.xz) - halves * 0.6, 0.0) / (halves * 0.75);
    return exp(-dot(beyond, beyond) * 1.6);
}
vec2 ckr_chair(vec3 p) {
    if (ckr_reach(p, ckr_seatCentre) < 0.5) return vec2(1.0);
    float sun = ckr_boxShade(p, ckr_seatCentre, ckr_seatHalves, ckr_seatYaw);
    for (int i = 0; i < ckr_chairBarsCount; i += 2) sun *= ckr_barShade(p, ckr_chairBars[i], ckr_chairBars[i + 1]);
    float room = 1.0 - 0.42 * ckr_contact(p, ckr_seatCentre, ckr_seatHalves.xz, ckr_seatYaw);
    for (int i = 0; i < ckr_chairFeetCount; i++) { vec2 o = p.xz - ckr_chairFeet[i].xz; room *= 1.0 - 0.6 * exp(-dot(o, o) * 14.0); }
    return vec2(sun, room);
}
vec2 ckr_desk(vec3 p) {
    if (ckr_reach(p, ckr_trayCentre) < 0.5) return vec2(1.0);
    float sun = ckr_boxShade(p, ckr_trayCentre, ckr_trayHalves, ckr_trayYaw);
    for (int i = 0; i < ckr_deskBarsCount; i += 2) sun *= ckr_barShade(p, ckr_deskBars[i], ckr_deskBars[i + 1]);
    float room = 1.0 - 0.45 * ckr_contact(p, ckr_trayCentre, ckr_trayHalves.xz, ckr_trayYaw);
    for (int i = 0; i < ckr_deskFeetCount; i++) { vec2 o = p.xz - ckr_deskFeet[i].xz; room *= 1.0 - 0.6 * exp(-dot(o, o) * 12.0); }
    return vec2(sun, room);
}
vec3 ckr_bounce(vec3 p) {
    vec3 o = (p - vec3(3.0, -9.0, 15.0)) / vec3(11.0, 14.0, 13.0);
    return vec3(0.150, 0.096, 0.046) * exp(-dot(o, o) * 0.8);
}
float ckr_wallSun(vec3 p, float time) {
    float sill = smoothstep(-6.5, -6.2, p.y + p.x * 0.17);
    return ck_sun(p, time) * sill;
}
`;

const opening = `vec3 eye = eyePlace;
vec3 v = normalize(eye - p);
`;

const wall = `vec3 lit;
if (abs(n.x) > 0.5) {
    vec3 paint = mix(vec3(0.42, 0.37, 0.28), vec3(0.125, 0.145, 0.099), 1.0 - smoothstep(2.74, 2.80, p.y));
    paint *= 0.88 + 0.20 * ck_noise(p.zy * vec2(0.4, 0.5));
    float corner = 1.0 - 0.45 * exp(-p.z * 0.45);
    float sun = n.x < 0.0 ? ckr_panes(p, time) * mix(0.95, 0.75, smoothstep(0.0, 6.0, p.z)) : 0.0;
    lit = paint * (ckr_shade * corner * (n.x < 0.0 ? 0.95 : 0.55) + ckr_bounce(p) + mix(ck_sunlight, ckr_sunlight, smoothstep(0.0, 6.0, p.z)) * sun);
} else if (n.y < -0.5) {
    float stain = ck_noise(p.xz * vec2(0.22, 0.16) + 4.0) * 0.6 + ck_noise(p.xz * 0.9) * 0.4;
    vec3 plaster = vec3(0.43, 0.385, 0.295) * (0.86 + 0.22 * stain);
    float corner = 1.0 - 0.42 * exp(-p.z * 0.55);
    float px = fwidth(p.x), slot = abs(fract(p.x / 0.74) - 0.5) * 0.74;
    float groove = (1.0 - smoothstep(0.018, 0.030 + px, 0.37 - slot)) * min(1.0, 0.045 / max(px, 0.001));
    plaster *= (1.0 - 0.20 * groove) * (0.95 + 0.10 * ck_hash(vec2(floor(p.x / 0.74), 4.0)));
    float skyward = 0.92 - 0.022 * p.x;
    lit = plaster * (ckr_shade * 0.62 * corner * skyward + ckr_bounce(p + vec3(0.0, 0.0, 2.0)) * 3.0);
} else {
    float broad = ck_noise(p.xy * vec2(0.33, 0.45) + 9.0);
    float mottled = ck_noise(p.xy * vec2(2.1, 1.7));
    float fine = ck_noise(p.xy * vec2(9.0, 5.0)) * 0.6 + ck_noise(p.xy * vec2(23.0, 14.0)) * 0.4;
    float gloss = 1.0 - smoothstep(2.72, 2.76, p.y);
    float line = ck_band(p.y, 2.74, 2.90, 0.012);
    vec3 green = vec3(0.168, 0.178, 0.112) * 0.50 * (0.84 + 0.20 * broad + 0.14 * mottled + 0.09 * fine);
    vec3 cream = vec3(0.42, 0.37, 0.28) * (0.84 + 0.18 * broad + 0.07 * mottled + 0.05 * fine);
    float hand = exp(-ckr_square(p.y + 5.9));
    float scuff = smoothstep(0.62, 0.95, ck_noise(vec2(p.x * 1.3 + p.y * 0.5, p.y * 6.0 - p.x * 0.9) + 31.0)) * hand;
    green = mix(green, vec3(0.055, 0.052, 0.036), 0.30 * scuff);
    float below = -3.15 - p.y;
    float span = smoothstep(10.4, 7.0, abs(p.x));
    float run = ck_noise(vec2(p.x * 11.0, 3.0 + p.y * 0.15));
    float drip = smoothstep(0.70, 0.96, run) * exp(-max(below, 0.0) * (0.9 - 0.5 * run)) * step(0.0, below) * span;
    float powder = exp(-max(below, 0.0) * 1.7) * step(0.0, below) * span * (0.15 + 1.5 * mottled * fine);
    green = mix(green, vec3(0.52, 0.50, 0.42), 0.17 * drip + 0.10 * powder);
    vec3 paint = mix(cream, green, gloss);
    paint = mix(paint, vec3(0.085, 0.066, 0.040), line * 0.85);
    float under = 1.0 - 0.58 * exp(-max(below, 0.0) * 1.9) * step(0.0, below) * smoothstep(11.9, 11.0, abs(p.x));
    float beside = max(abs(p.x) - 11.3, max(p.y - 5.3, -3.15 - p.y));
    float hug = 1.0 - 0.40 * exp(-max(beside, 0.0) * 3.2);
    float corner = (1.0 - 0.45 * exp(-(11.0 - p.y) * 0.75)) * (1.0 - 0.35 * exp(-(p.y + 9.0) * 0.8)) * (1.0 - 0.5 * exp(-max(16.0 - abs(p.x), 0.0) * 0.35));
    vec2 off = p.xy - vec2(0.16, 7.86);
    float clock = 1.0 - 0.55 * smoothstep(1.42, 0.86, length(off));
    float ledge = 1.0 - smoothstep(-3.34, -3.26, p.y) * smoothstep(11.6, 11.4, abs(p.x));
    float sun = ckr_wallSun(p, time) * ledge;
    lit = paint * (ckr_shade * under * hug * corner * clock + ckr_bounce(p) * 2.1 * mix(0.6, 1.0, gloss) + ck_sunlight * sun * 0.98);
    float sheen = pow(1.0 - saturate(v.z), 2.0) * gloss;
    lit += ckr_shade * sheen * 0.05;
}
painted = vec4(ck_finish(lit, lens), 1.0);
`;

const bounds = `const vec2 ckr_corner = vec2(${glsl(bake.corner.x)}, ${glsl(bake.corner.y)});
const vec2 ckr_size = vec2(${glsl(bake.reach.x)}, ${glsl(bake.reach.y)});
`;

const floor = `vec2 uv = (p.xz - ckr_corner) / ckr_size;
vec4 plank = texture(planks, uv);
vec3 wood = plank.rgb * plank.rgb;
vec2 thrown = texture(shadows, uv).rg;
float slot = floor(p.x / 0.64 + 0.31);
float tilt = ck_hash(vec2(slot, 23.0)) - 0.5;
float sun = ckr_panes(p, time) * thrown.x * (1.16 - 0.026 * (p.x + 5.0)) * smoothstep(40.0, 20.0, p.z);
float room = thrown.y * (1.0 - 0.48 * exp(-max(p.z, 0.0) * 1.1));
vec3 lit = wood * (ckr_shade * room * 0.92 + ckr_bounce(p) * 0.6 * room + ckr_sunlight * sun * 2.15 * (0.90 + 0.35 * plank.a));
vec3 r = reflect(-v, normalize(vec3(tilt * 0.030, 1.0, 0.0)));
float travel = p.z / max(-r.z, 0.02);
vec2 seen = p.xy + r.xy * travel;
float blur = 0.25 + 0.11 * travel;
vec3 mirrored = mix(vec3(0.030, 0.034, 0.020), vec3(0.095, 0.080, 0.045), smoothstep(2.8 - blur, 2.8 + blur, seen.y));
float slate = smoothstep(-3.0 - blur, -3.0 + blur, seen.y) * smoothstep(5.2 + blur, 5.2 - blur, seen.y);
mirrored = mix(mirrored, vec3(0.012, 0.014, 0.010), slate);
float gleam = ck_window(vec2(seen.x, min(seen.y, -2.0)), time) * smoothstep(-6.4 - blur, -6.0 + blur, seen.y + seen.x * 0.17);
mirrored += vec3(0.17, 0.160, 0.092) * gleam * smoothstep(13.0, 11.0, abs(seen.x));
float fresnel = 0.04 + 0.85 * pow(1.0 - saturate(v.y), 4.6);
lit += mirrored * fresnel * plank.a * mix(0.5, 1.0, room);
painted = vec4(ck_finish(lit, lens), 1.0);
`;

const dial = `float ckr_hand(vec2 at, float angle, float reach, float tail, float wide, float px) {
    vec2 way = vec2(sin(angle), cos(angle));
    float along = dot(at, way), aside = abs(dot(at, vec2(way.y, -way.x)));
    return smoothstep(wide + px, wide - px, aside) * smoothstep(-tail - px, -tail + px, along) * smoothstep(reach + px, reach - px, along);
}
float ckr_ticks(vec2 at, float px) {
    float r = length(at), turn = atan(at.x, at.y) / 6.2831853;
    float hour = abs(fract(turn * 12.0 + 0.5) - 0.5) / 12.0 * 6.2831853 * r;
    float minute = abs(fract(turn * 60.0 + 0.5) - 0.5) / 60.0 * 6.2831853 * r;
    return max(smoothstep(0.026 + px, 0.026 - px, hour) * ck_band(r, 0.66, 0.84, px), 0.6 * smoothstep(0.008 + px, 0.008 - px, minute) * ck_band(r, 0.78, 0.84, px));
}
vec3 ckr_dial(vec2 at, float time) {
    float px = fwidth(at.x) * 0.8;
    float seconds = time + 14.0, minutes = 10.0 + seconds / 60.0;
    vec3 face = vec3(0.60, 0.565, 0.46) * (1.0 - 0.35 * smoothstep(0.70, 0.96, length(at)));
    vec2 thrown = at + vec2(-0.025, 0.03);
    float shadow = max(ckr_hand(thrown, 2.0944 + minutes * 0.008727, 0.47, 0.10, 0.042, px + 0.02), ckr_hand(thrown, minutes * 0.10472, 0.74, 0.12, 0.030, px + 0.02));
    face *= 1.0 - 0.30 * shadow;
    float ink = max(ckr_ticks(at, px), max(ckr_hand(at, 2.0944 + minutes * 0.008727, 0.47, 0.10, 0.040, px), ckr_hand(at, minutes * 0.10472, 0.74, 0.12, 0.028, px)));
    ink = max(ink, smoothstep(0.065 + px, 0.065 - px, length(at)));
    face = mix(face, vec3(0.018, 0.017, 0.015), ink);
    return mix(face, vec3(0.24, 0.045, 0.025), ckr_hand(at, seconds * 0.10472, 0.78, 0.18, 0.011, px));
}
`;

const props = `vec2 skin = skinPlace;
float kind = round(skin.x / 100.0);
skin.x -= kind * 100.0;
float height = p.y + 9.0;
float sun = ckr_panes(p, time);
vec3 albedo = vec3(0.0);
float shine = 0.25, tight = 40.0, open = 1.0;
if (kind < 1.5 || kind > 8.5) {
    float ring = ck_noise(vec2(skin.x * 9.0, skin.y * 0.9));
    float fibre = ck_noise(vec2(skin.x * 42.0, skin.y * 2.6));
    float grain = ring * 0.6 + fibre * 0.4;
    if (kind < 0.5) {
        albedo = mix(vec3(0.150, 0.082, 0.038), vec3(0.300, 0.182, 0.092), grain);
        float rub = smoothstep(0.55, 0.9, ck_noise(p.xy * 2.4));
        albedo = mix(albedo, albedo * 1.25 + 0.015, rub * 0.6);
        open = 0.45 + 0.55 * smoothstep(0.0, 2.2, height);
        if (height < 2.76) sun *= ckr_boxShade(p, ckr_seatCentre, ckr_seatHalves, ckr_seatYaw);
        open *= mix(0.72, 1.0, smoothstep(1.6, 2.8, height));
        shine = 0.32;
    } else {
        albedo = mix(vec3(0.185, 0.098, 0.045), vec3(0.36, 0.215, 0.110), grain);
        vec2 tilted = vec2(skin.x * 0.89 + skin.y * 0.45, skin.y * 0.89 - skin.x * 0.45);
        float carved = smoothstep(0.87, 0.93, ck_noise(tilted * vec2(17.0, 0.9))) + smoothstep(0.90, 0.95, ck_noise(vec2(tilted.y * 19.0 + tilted.x * 4.0, tilted.x * 0.8 + 5.0)));
        float rubbed = smoothstep(0.35, 0.8, ck_noise(skin * vec2(0.9, 0.7) + 6.0));
        albedo *= 0.80 + 0.45 * rubbed;
        albedo = mix(albedo, vec3(0.40, 0.29, 0.18), 0.40 * saturate(carved));
        float groove = smoothstep(0.07, 0.05, abs(skin.x + 1.12)) * step(0.5, n.y) * smoothstep(1.75, 1.70, abs(skin.y - 2.18));
        albedo *= 1.0 - 0.62 * groove;
        if (kind > 8.5) { albedo *= 0.55; open = 0.34; sun *= 0.0; }
        shine = 0.30;
    }
} else if (kind < 2.5) {
    albedo = vec3(0.115, 0.125, 0.112) * (0.8 + 0.3 * ck_noise(p.xy * 5.0));
    open = 0.5 + 0.5 * smoothstep(0.0, 2.5, height);
    if (height < 4.1) { sun *= ckr_boxShade(p, ckr_trayCentre, ckr_trayHalves, ckr_trayYaw); }
    shine = 1.6; tight = 46.0;
} else if (kind < 3.5) {
    albedo = ckr_dial(skin, time);
    sun = 0.0; shine = 0.0; open = 0.92;
} else if (kind < 4.5) {
    albedo = vec3(0.022, 0.021, 0.019);
    shine = 0.25;
    if (p.y > 0.0) sun = 0.0;
} else if (kind < 5.5) {
    albedo = vec3(0.105, 0.075, 0.036);
    sun = 0.0;
} else if (kind < 7.5) {
    albedo = vec3(0.060, 0.043, 0.026) * (0.75 + 0.5 * ck_noise(p.xy * vec2(1.4, 9.0)));
    float mopped = smoothstep(0.42, 0.0, height + 0.18 * ck_noise(p.xy * vec2(2.0, 1.0)));
    albedo = mix(albedo, vec3(0.17, 0.140, 0.095), 0.38 * mopped);
    sun = 0.0; open = 0.55 + 0.35 * smoothstep(0.0, 0.8, height);
} else {
    albedo = vec3(0.40, 0.355, 0.27);
    sun = 0.0; open = 0.62;
}
float facing = max(dot(n, ckr_toSun), 0.0);
float fill = 0.52 - 0.42 * n.x + 0.24 * n.y + 0.10 * n.z;
vec3 lit = albedo * (ckr_shade * 1.25 * fill * open + ckr_bounce(p) * (0.9 - 0.7 * n.y) * open + ckr_sunlight * sun * facing * 1.45);
vec3 middle = normalize(ckr_toSun + v);
lit += ckr_sunlight * sun * shine * pow(max(dot(n, middle), 0.0), tight) * 0.8;
vec3 r = reflect(-v, n);
float edge = pow(1.0 - saturate(dot(n, v)), 5.0);
float reach = (-16.0 - p.x) / min(r.x, -0.02);
float glass = r.x < -0.02 ? ckr_windows(p.yz + r.yz * reach, 0.45) : 0.0;
lit += vec3(0.95, 0.86, 0.66) * glass * shine * (0.05 + 0.5 * edge) * open;
if (kind > 5.5 && kind < 6.5) {
    float wrap = 0.50 - 0.40 * n.x + 0.10 * n.y + 0.08 * n.z;
    vec3 milk = vec3(0.60, 0.545, 0.43);
    lit = milk * (ckr_shade * 1.20 * wrap + ckr_bounce(vec3(p.x, -4.0, p.z)) * (0.62 - 0.58 * n.y));
    lit += vec3(0.95, 0.86, 0.66) * glass * (0.13 + 0.6 * edge);
    lit += mix(vec3(0.05, 0.032, 0.016), vec3(0.075, 0.064, 0.042), smoothstep(-0.3, 0.3, r.y)) * (0.10 + 1.2 * edge);
    lit *= 1.0 - 0.35 * smoothstep(0.80, 1.0, n.y);
}
painted = vec4(ck_finish(lit, lens), 1.0);
`;
const dots = `float ckr_dots(vec2 at) {
    vec2 row = vec2(abs(at.x) - 0.17, at.y - 3.1 * round(at.y / 3.1));
    return 1.0 - smoothstep(0.014, 0.034, length(row));
}

`;
const planks = `
vec2 grid = sheetSize;
vec2 p = ckr_corner + (vec2(id) + 0.5) / grid * ckr_size;
float slot = p.x / 0.64 + 0.31;
float board = floor(slot), u = (fract(slot) - 0.5) * 0.64;
float whole = 13.0 + 4.0 * ck_hash(vec2(board, 5.0));
float stretch = (p.y + 17.0 * ck_hash(vec2(board, 3.0))) / whole;
float piece = floor(stretch), z = p.y;
float tone = ck_hash(vec2(board, piece + 7.0)), tone2 = ck_hash(vec2(piece + 3.0, board + 17.0));
vec2 own = vec2(u + tone * 53.0, z + tone2 * 31.0);
float warp = ck_noise(own * vec2(2.2, 0.28)) + 0.4 * ck_noise(own * vec2(5.0, 0.9));
float heart = (u - (tone2 - 0.5) * 0.7) * 1.5;
float rings = 0.5 + 0.5 * sin((24.0 + 26.0 * tone2) * (length(vec2(heart, (fract(own.y * 0.045) - 0.5) * 0.9)) + 0.16 * warp));
float fibre = ck_noise(own * vec2(70.0, 2.2)) * 0.6 + ck_noise(own * vec2(130.0, 5.0)) * 0.4;
float grain = saturate(0.26 * rings * (0.4 + 0.9 * tone) + 0.66 * fibre + 0.42 * (warp - 0.55));
float wear = ck_noise(p * vec2(0.30, 0.15) + 2.0) * 0.65 + ck_noise(p * vec2(1.1, 0.42) + 12.0) * 0.35;
float trodden = exp(-ckr_square((p.y - 4.6) / 3.4)) * 0.50 + exp(-ckr_square((p.x - 2.6 - 0.9 * sin(p.y * 0.21)) / 2.5)) * 0.42;
float worn = smoothstep(0.42, 1.02, wear * 0.72 + trodden * 0.66 + (tone - 0.5) * 0.16 + (fibre - 0.5) * 0.16);
vec3 oiled = mix(vec3(0.060, 0.036, 0.021), vec3(0.150, 0.093, 0.054), grain);
vec3 bare = mix(vec3(0.160, 0.112, 0.071), vec3(0.300, 0.224, 0.150), grain);
vec3 wood = mix(oiled, bare, worn) * (0.80 + 0.36 * tone) * mix(vec3(1.04, 0.97, 0.90), vec3(0.95, 1.0, 1.05), tone2);
float stain = smoothstep(0.70, 0.90, ck_noise(p * vec2(0.62, 0.40) + 41.0) * 0.8 + 0.2 * ck_noise(p * 3.0));
wood *= 1.0 - 0.34 * stain;
vec2 slant = vec2(p.x * 0.83 + p.y * 0.56, p.y * 0.83 - p.x * 0.56), other = vec2(p.x * 0.95 - p.y * 0.31, p.y * 0.95 + p.x * 0.31);
float scratch = smoothstep(0.90, 0.97, ck_noise(slant * vec2(30.0, 0.7) + 3.0)) + smoothstep(0.90, 0.97, ck_noise(other * vec2(0.8, 34.0) + 9.0));
wood = mix(wood, wood * 1.45 + 0.012, 0.55 * saturate(scratch) * worn);
float edge = 0.32 - abs(u);
float gap = 0.006 + 0.009 * ck_noise(vec2(board * 9.0, z * 0.7));
float seam = 1.0 - smoothstep(gap, gap + 0.016, edge);
float cut = min(fract(stretch), 1.0 - fract(stretch)) * whole;
float joint = 1.0 - smoothstep(0.012, 0.030, cut);
float rounded = 1.0 - 0.26 * exp(-edge * 34.0);
float open = max(seam, joint);
wood *= rounded * (1.0 - 0.45 * ckr_dots(vec2(u, z)));
wood = mix(wood, vec3(0.012, 0.008, 0.005), open * 0.84);
float speck = ck_noise(p * vec2(4.6, 3.4) + 8.0) * 0.6 + ck_noise(p * 15.0) * 0.4;
float fallen = exp(-max(p.y - 0.1, 0.0) * 0.85) * smoothstep(9.8, 4.5, abs(p.x + 1.0)) * smoothstep(0.16, 0.80, speck);
fallen += 0.10 * smoothstep(0.55, 0.9, speck) * exp(-max(p.y, 0.0) * 0.22) * smoothstep(10.0, 3.0, abs(p.x));
fallen = saturate(fallen);
wood = mix(wood, vec3(0.52, 0.49, 0.42), 0.90 * fallen * (1.0 - 0.6 * open));
float polish = (1.0 - 0.55 * worn) * (1.0 - open) * (1.0 - 0.85 * fallen) * (0.60 + 0.55 * grain);
painted = vec4(sqrt(wood), polish);

`;
const shadows = `
vec2 grid = sheetSize;
vec2 at = ckr_corner + (vec2(id) + 0.5) / grid * ckr_size;
vec3 p = vec3(at.x, -9.0, at.y);
vec2 both = ckr_chair(p) * ckr_desk(p);
painted = vec4(both, 0.0, 1.0);

`;

const light = `${sun}\n${casters}\n${windows}`;
const baked = (work: string) => brush(`${light}\nuniform vec2 sheetSize;\n${bounds}${dots}`, `uvec2 id = uvec2(gl_FragCoord.xy);${work}`);

export const roomBrushes = {
  wall: brush(light, place + opening + wall),
  floor: brush(light + bounds, place + opening + floor),
  props: brush(light + dial, place + opening + props),
};
export const roomBakes = { planks: baked(planks), shadows: baked(shadows) };
