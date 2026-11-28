// Fotos sintéticas do quadro PRINCIPAL (perfil tapete_1000x1500_fita, arte 980 x 1480 mm)
// com várias peças de medida conhecida, em perspectiva, com luz irregular, ruído, desfoque e JPEG.
// Serve para testar o fluxo completo no navegador (foto -> vetor -> ordem -> DXF por peça).
//
//   node dev-tests/make_synthetic_ordem.js
//   -> dev-tests/synt_ordem_<cenario>.jpg  e  synt_ordem_<cenario>_gt.json (verdade em mm)
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.join(__dirname, "..");
const profile = JSON.parse(fs.readFileSync(path.join(ROOT, "web/mat-profiles.json"), "utf8")).profiles.find((p) => p.id === "tapete_1000x1500_fita");
const MW = profile.width_mm, MH = profile.height_mm;
const PPM = 4; // px por mm do quadro "plano" de referência

function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let k = c + 1; k <= n; k++) M[c][k] /= M[c][c];
    for (let r = 0; r < n; r++) if (r !== c) for (let k = c + 1; k <= n; k++) M[r][k] -= M[r][c] * M[c][k];
  }
  return M.map((r) => r[n]);
}
// homografia que leva src -> dst (4 pontos)
function homography(src, dst) {
  const A = [], b = [];
  src.forEach(({ x, y }, i) => {
    const { x: X, y: Y } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
  });
  const h = solve(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}
const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };

// pseudo-aleatório reprodutível
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

const CENARIOS = {
  // 3 peças: porta assimétrica com furo, retângulo, triângulo; perspectiva leve
  A: {
    seed: 11, foto: [3000, 4000],
    cantos: [[260, 300], [2760, 380], [2900, 3800], [120, 3700]],
    pecas: [
      { nome: "porta_assimetrica", pts: [[200, 250], [520, 250], [560, 330], [560, 620], [200, 620]], furos: [{ cx: 300, cy: 400, r: 12 }] },
      { nome: "retangulo", pts: [[600, 800], [850, 800], [850, 950], [600, 950]] },
      { nome: "triangulo", pts: [[200, 900], [500, 900], [200, 1250]] },
    ],
  },
  // 2 peças grandes, perspectiva forte e foto de lado (paisagem rodada)
  B: {
    seed: 23, foto: [3200, 4200],
    cantos: [[420, 520], [2650, 260], [3050, 4000], [180, 3600]],
    pecas: [
      { nome: "coluna_L", pts: [[180, 200], [420, 200], [420, 700], [700, 700], [700, 900], [180, 900]] },
      { nome: "vidro_trapezio", pts: [[250, 1000], [750, 1000], [680, 1300], [320, 1300]] },
    ],
  },
  // 4 peças pequenas e médias, perspectiva leve, sombra forte num lado
  C: {
    seed: 37, foto: [3000, 4000],
    cantos: [[200, 220], [2820, 240], [2780, 3820], [230, 3780]],
    pecas: [
      { nome: "quadrado_100", pts: [[200, 200], [300, 200], [300, 300], [200, 300]] },
      { nome: "retangulo_fino", pts: [[400, 200], [800, 200], [800, 260], [400, 260]] },
      { nome: "hexagono", pts: [[300, 500], [500, 500], [600, 673.2], [500, 846.4], [300, 846.4], [200, 673.2]] },
      { nome: "pentagono_furos", pts: [[300, 1000], [700, 1000], [700, 1250], [500, 1350], [300, 1250]], furos: [{ cx: 400, cy: 1100, r: 10 }, { cx: 600, cy: 1100, r: 10 }] },
    ],
  },
  // peça grande cobrindo o logo inteiro + peça pequena longe dele; foto quase de frente
  D: {
    seed: 51, foto: [3000, 4000],
    cantos: [[150, 160], [2850, 170], [2860, 3860], [140, 3850]],
    pecas: [
      { nome: "painel_sobre_logo", pts: [[300, 550], [700, 550], [700, 950], [300, 950]], furos: [{ cx: 500, cy: 900, r: 15 }] },
      { nome: "aleta", pts: [[200, 1100], [380, 1100], [380, 1180], [290, 1300], [200, 1180]] },
    ],
  },
};

(async () => {
  const matSvgRaw = fs.readFileSync(path.join(ROOT, "web/mats/tapete_1000x1500_fita.svg"), "utf8");
  for (const [nome, cen] of Object.entries(CENARIOS)) {
    seed = cen.seed;
    // peças em cima da arte (papelão claro), coordenadas em mm do quadro
    let pecasSvg = "";
    for (const p of cen.pecas) {
      pecasSvg += `<polygon points="${p.pts.map((q) => q.join(",")).join(" ")}" fill="#e9e3d6"/>`;
      for (const f of p.furos || []) pecasSvg += `<circle cx="${f.cx}" cy="${f.cy}" r="${f.r}" fill="#0a0a0a"/>`;
    }
    const svg = matSvgRaw
      .replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${MW * PPM}" height="${MH * PPM}"`)
      .replace(/<\/svg>\s*$/, pecasSvg + "</svg>");
    const flat = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const FW = flat.info.width, FH = flat.info.height, F = flat.data;

    const [PW, PH] = cen.foto;
    const matCorners = [{ x: 0, y: 0 }, { x: MW, y: 0 }, { x: MW, y: MH }, { x: 0, y: MH }];
    const photoCorners = cen.cantos.map(([x, y]) => ({ x, y }));
    const Hinv = homography(photoCorners, matCorners); // foto px -> mm
    const out = Buffer.alloc(PW * PH * 3);
    for (let y = 0; y < PH; y++) {
      for (let x = 0; x < PW; x++) {
        const [mx, my] = apply(Hinv, x + 0.5, y + 0.5);
        // luz irregular: mais claro no canto de cima à esquerda, sombra à direita
        const light = 0.78 + 0.3 * (1 - x / PW) * 0.7 + 0.15 * (1 - y / PH) - (nome === "C" && x > PW * 0.7 ? 0.18 : 0);
        let r, g, b;
        const fx = mx * PPM - 0.5, fy = my * PPM - 0.5;
        if (fx < 0 || fy < 0 || fx >= FW - 1 || fy >= FH - 1) {
          // chão de madeira
          const t = 0.5 + 0.5 * Math.sin(x * 0.01 + Math.sin(y * 0.003) * 3);
          r = 120 + 30 * t; g = 92 + 22 * t; b = 64 + 14 * t;
        } else {
          const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
          const px = (xx, yy, k) => F[(yy * FW + xx) * 4 + k];
          const s = (k) => (px(x0, y0, k) * (1 - ax) + px(x0 + 1, y0, k) * ax) * (1 - ay) + (px(x0, y0 + 1, k) * (1 - ax) + px(x0 + 1, y0 + 1, k) * ax) * ay;
          r = s(0); g = s(1); b = s(2);
        }
        const n = gauss() * 6;
        const i = (y * PW + x) * 3;
        out[i] = Math.max(0, Math.min(255, r * light + n));
        out[i + 1] = Math.max(0, Math.min(255, g * light + n));
        out[i + 2] = Math.max(0, Math.min(255, b * light + n));
      }
    }
    const file = path.join(__dirname, `synt_ordem_${nome}.jpg`);
    await sharp(out, { raw: { width: PW, height: PH, channels: 3 } }).blur(1.1).jpeg({ quality: 85 }).toFile(file);
    const gt = cen.pecas.map((p) => {
      const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
      let a = 0;
      p.pts.forEach((q, i) => { const r2 = p.pts[(i + 1) % p.pts.length]; a += q[0] * r2[1] - r2[0] * q[1]; });
      const furosA = (p.furos || []).reduce((s, f) => s + Math.PI * f.r * f.r, 0);
      return { nome: p.nome, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), area: Math.abs(a) / 2, furos: (p.furos || []).length, furosArea: furosA, pts: p.pts };
    });
    fs.writeFileSync(path.join(__dirname, `synt_ordem_${nome}_gt.json`), JSON.stringify(gt, null, 1));
    console.log("gerado", path.basename(file), PW + "x" + PH, cen.pecas.length, "peças");
  }
})();
