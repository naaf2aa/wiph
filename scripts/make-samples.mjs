// 예시 사진(가짜) 만들기: SVG 그림을 sharp로 JPEG로 바꿔 web/src/samples/에 저장한다.
// 실행: node scripts/make-samples.mjs  (web/node_modules의 sharp 사용)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(path.join(root, "web", "package.json"));
const sharp = require("sharp");
const out = path.join(root, "web", "src", "samples");
mkdirSync(out, { recursive: true });

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const grad = (id, stops, vertical = true) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
function ridgePath(W, H, base, amp, r) {
  let d = `M0 ${H} L0 ${base}`, y = base;
  for (let x = 0; x <= W; x += 12) { y += (r() - 0.5) * amp; y = Math.max(base - amp * 3, Math.min(base + amp * 3, y)); d += ` L${x} ${y.toFixed(1)}`; }
  return d + ` L${W} ${H} Z`;
}

const kinds = {
  dawn(W, H, r) {
    let s = `<defs>${grad("a", ["#26304a", "#7a6f86", "#e7a982"])}${grad("b", ["#c99178", "#3a3f52", "#1b1f2b"])}</defs>`;
    s += `<rect width="${W}" height="${H * 0.62}" fill="url(#a)"/><rect y="${H * 0.62}" width="${W}" height="${H * 0.38}" fill="url(#b)"/>`;
    for (let x = 0; x < W; x += 8 + r() * 16) { const h = 8 + r() * 48; s += `<rect x="${x}" y="${H * 0.62 - h}" width="${6 + r() * 14}" height="${h}" fill="#1d2130"/>`; }
    for (let i = 0; i < 40; i++) s += `<rect x="${r() * W}" y="${H * 0.64 + r() * H * 0.3}" width="${30 + r() * 140}" height="2" fill="#f2c9a0" opacity=".25"/>`;
    return s;
  },
  night(W, H, r) {
    let s = `<defs>${grad("a", ["#0a0c14", "#1a1f30", "#2a2333"])}</defs><rect width="${W}" height="${H}" fill="url(#a)"/>`;
    for (let i = 0; i < 9; i++) {
      const x = r() * W, w = 70 + r() * 180, top = H * (0.15 + r() * 0.4);
      s += `<rect x="${x}" y="${top}" width="${w}" height="${H}" fill="#0c0e15"/>`;
      for (let wy = top + 12; wy < H; wy += 20) for (let wx = x + 10; wx < x + w - 10; wx += 18) if (r() > 0.62) s += `<rect x="${wx}" y="${wy}" width="8" height="10" fill="${r() > 0.3 ? "#e8b866" : "#9fc3e0"}" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`;
    }
    return s;
  },
  sea(W, H, r) {
    let s = `<defs>${grad("a", ["#9fb8c6", "#dfe7ea"])}${grad("b", ["#3c6a78", "#173039"])}</defs><rect width="${W}" height="${H * 0.5}" fill="url(#a)"/><rect y="${H * 0.5}" width="${W}" height="${H * 0.5}" fill="url(#b)"/>`;
    for (let i = 0; i < 60; i++) { const y = H * 0.52 + Math.pow(r(), 1.6) * H * 0.48; s += `<rect x="${r() * W}" y="${y}" width="${40 + r() * 200}" height="1.5" fill="#fff" opacity=".3"/>`; }
    return s + `<path d="${ridgePath(W, H, H * 0.5, 4, r)}" fill="#56707a"/>`;
  },
  ginkgo(W, H, r) {
    let s = `<defs>${grad("a", ["#efd06a", "#c9952e", "#5e4618"])}</defs><rect width="${W}" height="${H}" fill="url(#a)"/>`;
    for (let i = 0; i < 70; i++) s += `<circle cx="${r() * W}" cy="${r() * H * 0.7}" r="${12 + r() * 70}" fill="${r() > 0.5 ? "#fff1b0" : "#f0b83a"}" opacity="${(0.12 + r() * 0.3).toFixed(2)}"/>`;
    return s + `<path d="M${W * 0.44} ${H * 0.55} L${W * 0.56} ${H * 0.55} L${W * 0.9} ${H} L${W * 0.1} ${H} Z" fill="#3b2c12"/>`;
  },
  ridge(W, H, r) {
    let s = `<defs>${grad("a", ["#c9d0d6", "#e9ecee"])}</defs><rect width="${W}" height="${H}" fill="url(#a)"/>`;
    ["#aab4bc", "#8b97a1", "#6a7782", "#4b5761", "#2f3940"].forEach((c, i) => { s += `<path d="${ridgePath(W, H, H * (0.35 + i * 0.13), 12 + i * 4, r)}" fill="${c}"/>`; });
    return s;
  },
  bench(W, H, r) {
    let s = `<rect width="${W}" height="${H}" fill="#1a1e24"/>`;
    for (let x = 0; x < W; x += 28) s += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#262c34"/>`;
    for (let y = 0; y < H; y += 28) s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#262c34"/>`;
    const bx = W * 0.18, by = H * 0.2, bw = W * 0.5, bh = H * 0.55;
    s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#2a5b45"/>`;
    for (let i = 0; i < 14; i++) { let x = bx + r() * bw, y = by + r() * bh; const x2 = x + (r() - 0.5) * 240, y2 = y + (r() - 0.5) * 140; s += `<polyline points="${x},${y} ${x2},${y} ${x2},${y2}" fill="none" stroke="#d9a441" stroke-width="2.5"/>`; }
    for (let i = 0; i < 6; i++) s += `<rect x="${bx + 24 + r() * (bw - 100)}" y="${by + 24 + r() * (bh - 70)}" width="${48 + r() * 48}" height="${28 + r() * 24}" fill="#111418"/>`;
    return s + `<path d="M${bx + bw} ${by + bh * 0.5} C${W * 0.8} ${H * 0.6} ${W * 0.7} ${H * 0.2} ${W * 0.8} ${H * 0.35}" fill="none" stroke="#9aa4b0" stroke-width="4"/><circle cx="${W * 0.8}" cy="${H * 0.35}" r="30" fill="#e07a2e"/>`;
  },
};

// [파일 이름, 종류, 씨앗, 가로 비율, 세로 비율]
const list = [
  ["plant-1", "bench", 11, 3, 2], ["plant-1-yt", "bench", 12, 16, 9], ["plant-0", "bench", 91, 3, 2],
  ["hangang", "dawn", 21, 3, 2], ["hangang-2", "dawn", 22, 3, 2], ["eulji", "night", 31, 4, 5],
  ["a1181", "bench", 41, 1, 1], ["jeju", "sea", 51, 3, 2], ["mouse", "bench", 61, 4, 3],
  ["ginkgo", "ginkgo", 71, 2, 3], ["ridge", "ridge", 81, 16, 9],
  ["clock-3", "bench", 101, 3, 2], ["summer-ridge", "ridge", 121, 3, 2], ["yeongdo", "night", 131, 4, 5],
];
for (const [name, kind, seed, rw, rh] of list) {
  const W = 1600, H = Math.round((W * rh) / rw);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${kinds[kind](W, H, rng(seed))}</svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(out, `${name}.jpg`));
  console.log(name, `${W}x${H}`);
}
