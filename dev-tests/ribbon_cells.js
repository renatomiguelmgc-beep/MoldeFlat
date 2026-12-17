// Escreve em JSON (stdout) o que o quadro DEVERIA ter, em mm REAIS do quadro impresso (já com o print_scale):
// posição e tamanho dos 4 marcadores e todas as células brancas/pretas da fita.
//   node dev-tests/ribbon_cells.js [id_do_perfil]      (padrão: o perfil principal, o primeiro do mat-profiles.json)
// Usado por dev-tests/medir_quadro.py.
const fs = require("fs");
const path = require("path");
const Ribbon = require("../web/lib/ribbon.js");
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "web", "mat-profiles.json"), "utf8"));
const list = cfg.profiles || cfg;
const id = process.argv[2];
const p = id ? list.find((x) => x.id === id) : list[0];
if (!p) throw new Error("perfil não encontrado: " + id);
const sx = (p.print_scale && p.print_scale.x) || 1, sy = (p.print_scale && p.print_scale.y) || 1;
const bits = Ribbon.deBruijn(2, p.ribbon_bits || Ribbon.RIBBON_WINDOW_BITS);
const cells = Ribbon.buildRibbonCells(p, bits).map((c) => ({ i: c.bitIndex, bit: c.bit, x: c.x * sx, y: c.y * sy, w: c.w * sx, h: c.h * sy }));
const sAvg = (sx + sy) / 2;
const out = {
  id: p.id, nome: p.nome, print_scale: { x: sx, y: sy },
  width_mm: p.width_mm * sx, height_mm: p.height_mm * sy,
  marker_mm: { w: p.marker_size_mm * sx, h: p.marker_size_mm * sy, medio: p.marker_size_mm * sAvg },
  markers: p.markers.map((m) => ({ id: m.id, x: m.x_mm * sx, y: m.y_mm * sy })),
  ribbon: { inset: Ribbon.RIBBON_INSET_MM, banda: Ribbon.RIBBON_BAND_WIDTH_MM, celula: Ribbon.RIBBON_CELL_LEN_MM, folga_canto: Ribbon.RIBBON_CORNER_GAP_MM },
  cells,
};
console.log(JSON.stringify(out));
