const R = require("../web/regularizar.js");
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
// densifica um polígono (com arestas retas) a cada 0.7 mm e põe ruído "papel" (suave + fino)
function dense(poly, noise, wob) {
  const out = [];
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.7));
    for (let k = 0; k < n; k++) { const t = k / n; out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t }); } });
  return out.map((p, i) => ({ x: p.x + g() * noise + Math.sin(i / 40) * wob, y: p.y + g() * noise + Math.cos(i / 55) * wob }));
}
function arcPoly(cx, cy, r, a0, a1, n) { const o = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; }
function show(nome, res, extra) {
  if (!res) return console.log(nome, "-> null");
  console.log(nome.padEnd(26), "linhas", res.linhas, "arcos", res.arcos, "desvioMax", res.devMax.toFixed(2) + "mm", "R2:", res.smallFillets, "semRaio:", res.sharpLeft, extra || "");
}
const t0 = Date.now();
// 1) retângulo 300x200
show("retangulo 300x200", R.regularizarContorno(dense([[0,0],[300,0],[300,200],[0,200]], 0.25, 0.4)));
// 2) peça com borda convexa R400 + 3 retas
const arc = arcPoly(150, -350, 400, Math.PI * 0.62, Math.PI * 0.38, 40).map(p => [p[0], p[1]]);
show("porta (arco R400)", R.regularizarContorno(dense([[0,0],[300,0],...arc.map(p=>[p[0],p[1]+350]).reverse().slice(0,0),[300,150],[150,175],[0,150]], 0.25, 0.4)));
// 3) L
show("L concavo", R.regularizarContorno(dense([[0,0],[120,0],[120,500],[300,500],[300,700],[0,700]], 0.25, 0.5)));
// 4) borda reta com ondulação do papel (±1.5)
show("reta ondulada +-1.5", R.regularizarContorno(dense([[0,0],[600,0],[600,60],[0,60]], 0.2, 1.4)));
// 5) recorte retangular 80x40 ruidoso
const rh = R.regularizarRecorte(dense([[0,0],[80,0],[80,40],[0,40]], 0.2, 0.5)); show("recorte retangular", rh, rh && ("ret=" + rh.retangulo + " R" + (rh.raio||0)));
// 6) recorte em D
const d = [[0,0],[60,0],...arcPoly(60,20,20,-Math.PI/2,Math.PI/2,16).slice(1,-1),[60,40],[0,40]]; const rd = R.regularizarRecorte(dense(d, 0.2, 0.3)); show("recorte em D", rd, rd && ("ret=" + rd.retangulo));
// 7) círculo (furo) não é tratado aqui; diametros
console.log("furoPadrao:", [7.2, 8.9, 10.4, 12.6, 14.5, 15.8, 22].map(v => v + "->" + R.furoPadrao(v)).join("  "));
console.log("tempo total", Date.now() - t0, "ms");
