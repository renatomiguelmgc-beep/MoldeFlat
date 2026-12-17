// Furos marcados em vermelho: roda o vetorizador + extractRedHoles numa foto JÁ CORRIGIDA (saída do app,
// quadro 980 mm de largura) e lista os círculos vermelhos achados (centro e diâmetro em mm).
//   node dev-tests/extract_block.js
//   node dev-tests/test_red_holes.js caminho\da\foto_corrigida.jpg
const fs = require("fs");
const sharp = require("sharp");
const src = fs.readFileSync(__dirname + "/vector_block.js", "utf8");
const block = src.slice(src.indexOf("/* VECTOR-BEGIN */"), src.indexOf("/* VECTOR-END */"));
const api = new Function("markerRealXY", block + "; return { vectorizePiece, extractRedHoles };")((m) => ({ x: m.x_mm, y: m.y_mm }));

(async () => {
  const file = process.argv[2];
  if (!file) { console.log("uso: node dev-tests/test_red_holes.js foto.jpg"); process.exit(1); }
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, pxPerMm = w / 980;
  const sy = 1.0028; // print_scale do quadro principal (mat-profiles.json)
  const profile = { marker_size_mm: 100 * 1, width_mm: 980, height_mm: 1480 * sy, markers: [[80, 80], [900, 80], [900, 1400 * sy], [80, 1400 * sy]].map(([x, y], id) => ({ id, x_mm: x, y_mm: y })) };
  const t0 = Date.now();
  const v = api.vectorizePiece(data, w, h, pxPerMm, profile, { keepInternals: true });
  if (v.error) { console.log("erro:", v.error); return; }
  const t1 = Date.now();
  const red = api.extractRedHoles(data, w, h, pxPerMm, v.internals, { todos: true });
  console.log("foto " + w + "x" + h + " px, " + pxPerMm.toFixed(3) + " px/mm | vetorizar " + (t1 - t0) + " ms, vermelho " + (Date.now() - t1) + " ms");
  console.log("peça: " + v.bbox.w.toFixed(1) + " x " + v.bbox.h.toFixed(1) + " mm (caixa)");
  red.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  for (const c of red) console.log("  furo vermelho  centro (" + c.cx.toFixed(1) + ", " + c.cy.toFixed(1) + ")  Ø " + (2 * c.r).toFixed(2) + " mm  fechamento " + Math.round(c.cover * 100) + "%  erro " + c.rms.toFixed(2) + " mm  vermelho " + c.tint.toFixed(1) + (c.rejeitado ? "  [REJEITADO]" : ""));
  console.log(red.length + " círculo(s) vermelho(s)");
})();
