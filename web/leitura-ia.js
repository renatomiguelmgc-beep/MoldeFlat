"use strict";
/* ------------------------------------------------------------------ *
 * Leitura por IA do que está escrito à mão no molde de papel:
 *   - a ETIQUETA padrão AllSets (fabricante, ano, modelo, peça, qtd, código, espessura, lado, vidro)
 *   - o ÂNGULO de cada linha de dobra (+135, -135, ...)
 *   - a MEDIDA de cada furo (8, 10, 12, 18 mm ...)
 *
 * O app recorta cada peça da FOTO ORIGINAL (resolução bem maior que a imagem corrigida), marca em ciano
 * os furos (F1, F2…) e as dobras (D1, D2…), e manda para o servidor de leitura (servidor-leitura/, um
 * Cloudflare Worker que chama o Claude). O resultado preenche a ficha das peças e o carro (só campos
 * vazios), põe o furo no diâmetro lido e escreve o ângulo junto da linha de dobra no DXF.
 *
 * As fotos SAEM do aparelho só quando a pessoa toca no botão de leitura.
 * ------------------------------------------------------------------ */

// endereço do servidor de leitura (Cloudflare Worker). Vazio = ainda não configurado.
const LEITURA_IA_URL = "https://moldeflat-leitura.estoque-de-vidros.workers.dev";

const LEITURA_MAX_PX = 1600;   // lado maior de cada recorte
const LEITURA_MAX_PXMM = 6;    // não amplia além disso (a foto original raramente passa de ~3 px/mm)
const LEITURA_MARGEM_MM = 12;  // folga em volta da peça
const CIANO = "#00e5ff";

function centroDoFuro(l) {
  if (l.circle) return { x: l.circle.cx, y: l.circle.cy, r: l.circle.r };
  const pts = expandLoop(l.pts, 10);
  let sx = 0, sy = 0, x0 = Infinity, x1 = -Infinity;
  for (const p of pts) { sx += p.x; sy += p.y; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
  return { x: sx / pts.length, y: sy / pts.length, r: (x1 - x0) / 2 };
}
function meioDaLinha(ln) {
  const a = ln.pts[0], b = ln.pts[ln.pts.length - 1];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// px da foto original por mm, perto de (x, y) mm (derivada da homografia)
function pxmmOriginal(am, x, y) {
  const k = am.pxPerMm;
  const p = applyH(am.Hinv, x * k, y * k), q = applyH(am.Hinv, (x + 10) * k, y * k), r = applyH(am.Hinv, x * k, (y + 10) * k);
  return Math.min(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - p[0], r[1] - p[1])) / 10;
}

// recorte de uma peça, sem perspectiva, direto da foto original
async function recortePeca(holder, pc) {
  const am = holder.amostra;
  const m = LEITURA_MARGEM_MM;
  const x0 = Math.max(0, pc.box.x0 - m), y0 = Math.max(0, pc.box.y0 - m);
  const W = holder.geo.outW / holder.geo.pxPerMm, H = holder.geo.outH / holder.geo.pxPerMm;
  const x1 = Math.min(W, pc.box.x1 + m), y1 = Math.min(H, pc.box.y1 + m);
  const wMm = x1 - x0, hMm = y1 - y0;
  let s = Math.min(LEITURA_MAX_PXMM, Math.max(1.5, pxmmOriginal(am, (x0 + x1) / 2, (y0 + y1) / 2) * 1.15));
  s = Math.min(s, LEITURA_MAX_PX / Math.max(wMm, hMm));
  const cw = Math.max(16, Math.round(wMm * s)), ch = Math.max(16, Math.round(hMm * s));
  const cv = document.createElement("canvas");
  cv.width = cw; cv.height = ch;
  const ctx = cv.getContext("2d");
  const img = ctx.createImageData(cw, ch);
  const d = img.data, k = am.pxPerMm;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let [sx, sy] = applyH(am.Hinv, (x0 + (x + 0.5) / s) * k, (y0 + (y + 0.5) / s) * k);
      if (am.lens) [sx, sy] = lensDistort(am.lens, sx, sy);
      const px = sampleBilinear(am.srcData, am.srcW, am.srcH, sx, sy);
      const o = (y * cw + x) * 4;
      if (px) { d[o] = px[0]; d[o + 1] = px[1]; d[o + 2] = px[2]; } else { d[o] = d[o + 1] = d[o + 2] = 255; }
      d[o + 3] = 255;
    }
    if (y % 200 === 199) await new Promise((r) => setTimeout(r, 0));
  }
  ctx.putImageData(img, 0, 0);

  // marcações do app (ciano): furos F#, dobras D#
  const P = (p) => [(p.x - x0) * s, (p.y - y0) * s];
  const fs = Math.max(22, Math.round(8 * s));
  ctx.font = "bold " + fs + "px Arial";
  ctx.textBaseline = "middle";
  const etiqueta = (txt, x, y) => {
    const w = ctx.measureText(txt).width + 6;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(x - 3, y - fs / 2 - 2, w, fs + 4);
    ctx.fillStyle = CIANO;
    ctx.fillText(txt, x, y);
  };
  ctx.strokeStyle = CIANO;
  ctx.lineWidth = Math.max(2, s * 0.5);
  const furos = pc.holes.map((l, j) => {
    const c = centroDoFuro(l);
    const [cx, cy] = P(c);
    ctx.beginPath();
    ctx.arc(cx, cy, (c.r + 2.5) * s, 0, Math.PI * 2);
    ctx.stroke();
    etiqueta("F" + (j + 1), cx + (c.r + 3) * s, cy - (c.r + 3) * s);
    return "F" + (j + 1);
  });
  const dobras = pc.lines.map((ln, j) => {
    const a = ln.pts[0], b = ln.pts[ln.pts.length - 1];
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    // marquinhas nas pontas (não cobrem o que está escrito junto da linha)
    for (const [p, sg] of [[a, -1], [b, 1]]) {
      const [px, py] = P(p);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + sg * ux * 6 * s, py + sg * uy * 6 * s);
      ctx.stroke();
    }
    // rótulo perto de uma ponta (15% da linha), afastado para o lado: o meio fica livre para o ângulo escrito
    const [lx, ly] = P({ x: a.x + ux * L * 0.15 - uy * 10, y: a.y + uy * L * 0.15 + ux * 10 });
    etiqueta("D" + (j + 1), lx - fs * 0.6, ly);
    return "D" + (j + 1);
  });
  const jpeg = cv.toDataURL("image/jpeg", 0.88).split(",")[1];
  return { imagem: jpeg, furos, dobras, larguraMm: wMm, alturaMm: hMm };
}

function tokenLogin() {
  try { const s = JSON.parse(localStorage.getItem("moldeflat_auth_session") || "null"); return s && s.idToken; } catch (e) { return null; }
}

// ---- aplica o que foi lido ----
const numLido = (s) => { const n = parseFloat(String(s || "").replace(",", ".").replace(/[^\d.+-]/g, "")); return isFinite(n) ? n : null; };
function anguloLido(s) {
  const t = String(s || "").replace(/\s|°|º/g, "");
  const n = numLido(t);
  if (n == null || Math.abs(n) > 180 || n === 0) return "";
  return (t.startsWith("-") ? "-" : "+") + Math.abs(n);
}

// grava no vetor (contornos da foto) os furos e dobras lidos: furo vira círculo no diâmetro lido
// e a linha de dobra guarda o ângulo. Usado também quando o vetor é refeito (mudou uma opção).
function aplicarLeituraVetor(view, lido) {
  if (!view || !lido) return;
  for (const f of lido.furos || []) {
    let best = null, bd = 6;
    for (const l of view.loops) {
      if (!l.hole) continue;
      const c = centroDoFuro(l), dd = Math.hypot(c.x - f.x, c.y - f.y);
      if (dd < bd) { bd = dd; best = { l, c }; }
    }
    if (best) { best.l.circle = { cx: best.c.x, cy: best.c.y, r: f.d / 2 }; best.l.pts = []; best.l.diamLido = f.d; }
  }
  for (const g of lido.dobras || []) {
    let best = null, bd = 15;
    for (const ln of view.lines || []) {
      const m = meioDaLinha(ln), dd = Math.hypot(m.x - g.x, m.y - g.y);
      if (dd < bd) { bd = dd; best = ln; }
    }
    if (best) best.angulo = g.ang;
  }
}

function aplicarLeitura(holder, lidos, mapa) {
  const items = piecesFromHolder(holder);
  holder.leituraIA = holder.leituraIA || { furos: [], dobras: [] };
  const resumo = { etiquetas: 0, dobras: 0, furos: 0, duvidas: [] };
  for (const p of lidos.pecas || []) {
    const i = p.n - 1, it = items[i], m = mapa[i];
    if (!it || !m) continue;
    const info = it.info, e = p.etiqueta || {};
    if (e.presente) {
      resumo.etiquetas++;
      const nome = e.peca_lista || e.peca;
      if (nome && !String(info.peca || "").trim()) info.peca = nome;
      const esp = numLido(e.espessura_mm);
      if (esp && !String(info.esp || "").trim()) info.esp = String(esp);
      if ((e.lado === "L" || e.lado === "R") && !info.lado) info.lado = e.lado;
      if (!info.lado && nome) { const li = findItem("pecas", nome); if (li) info.lado = li.lados === "U" ? "U" : ""; }
      const q = parseInt(e.qtd, 10);
      if (q > 0 && (!info.qtd || info.qtd === "1")) info.qtd = String(q);
      if (String(e.vidro || "").trim() && !info.vidro) { info.vidro = true; if (!info.vfab) info.vfab = e.vidro.trim(); }
      // mesma regra da ficha: 2 ou mais com lado definido => espelha para o outro lado
      if (info.espelharAuto !== false) info.espelhar = (parseInt(info.qtd, 10) || 1) >= 2 && !!LADO_OPOSTO[normLado(info.lado)];
      // carro: só preenche o que está vazio na ordem
      const setO = (k, v) => { if (String(v || "").trim() && !String(ordem[k] || "").trim()) { ordem[k] = String(v).trim(); if (ordemEls[k]) ordemEls[k].value = ordem[k]; } };
      setO("marca", e.fabricante); setO("modelo", e.modelo);
      const ano = String(e.ano || "").match(/\d{4}|\d{2}/);
      if (ano) setO("ano", ano[0].length === 2 ? "20" + ano[0] : ano[0]);
    }
    for (const g of p.dobras || []) {
      const j = m.dobras.indexOf(g.id), ang = anguloLido(g.angulo);
      if (j < 0 || !ang) continue;
      const ln = it.pc.lines[j], c = meioDaLinha(ln);
      ln.angulo = ang;
      holder.leituraIA.dobras.push({ x: c.x, y: c.y, ang });
      resumo.dobras++;
    }
    for (const f of p.furos || []) {
      const j = m.furos.indexOf(f.id), d = numLido(f.diametro_mm);
      if (j < 0 || !d || d < 2 || d > 60) continue;
      const c = centroDoFuro(it.pc.holes[j]);
      holder.leituraIA.furos.push({ x: c.x, y: c.y, d });
      resumo.furos++;
    }
    if (String(p.duvidas || "").trim()) resumo.duvidas.push("peça " + p.n + ": " + p.duvidas.trim());
  }
  saveOrdem();
  // refaz o desenho com os furos no diâmetro lido e os ângulos nas dobras
  aplicarLeituraVetor(holder.vector, holder.leituraIA);
  const k = holder.geo.pxPerMm;
  holder.vector.dxf = vectorToDXF(holder.vector, holder.geo.outH / k);
  holder.vector.svg = vectorToSVG(holder.vector, holder.geo.outW / k, holder.geo.outH / k);
  holder._pcFor = null; // geometria das peças muda (furos)
  if (typeof renderOrdemResumo === "function") renderOrdemResumo();
  onPiecesReady(holder);
  refreshCodePreviews();
  return resumo;
}

async function lerComIA() {
  const st = el("leituraStatus"), bt = el("btnLeituraIA");
  const h = currentResult;
  const msg = (t, cls) => { st.textContent = t; st.className = "hint" + (cls ? " " + cls : ""); };
  if (!h || !h.vector) return;
  if (!LEITURA_IA_URL) { msg("A leitura por IA ainda não foi ligada: falta configurar o servidor de leitura.", "warn"); return; }
  if (!h.amostra) { msg("Esta foto já foi guardada; a leitura só funciona logo depois de fotografar.", "warn"); return; }
  const token = tokenLogin();
  if (!token) { msg("Entre de novo no app para usar a leitura.", "warn"); return; }
  bt.disabled = true;
  try {
    const items = piecesFromHolder(h).filter(({ info }) => !info.ignorar);
    const recortes = [], mapa = [];
    const todas = pieceCaches(h);
    for (let i = 0; i < todas.length; i++) {
      if (piecesFromHolder(h)[i].info.ignorar) continue;
      msg("Preparando as peças… " + (recortes.length + 1) + " de " + items.length);
      const r = await recortePeca(h, todas[i]);
      mapa[i] = { furos: r.furos, dobras: r.dobras };
      recortes.push(Object.assign({ n: i + 1 }, r));
    }
    msg("Lendo etiqueta, dobras e furos de " + recortes.length + " peça(s)… (pode levar até 1 minuto)");
    const catalogo = (cad.pecas || []).map((it) => ({ nome: it.nome, cod: typeof codigosDaPeca === "function" ? codigosDaPeca(it) : it.cod || "" }));
    const resp = await fetch(LEITURA_IA_URL.replace(/\/+$/, "") + "/ler", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ catalogo, recortes }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.erro || "erro " + resp.status);
    if (currentResult !== h) return;
    const r = aplicarLeitura(h, data.leitura, mapa);
    msg("Lido: " + r.etiquetas + " etiqueta(s), " + r.dobras + " ângulo(s) de dobra, " + r.furos + " medida(s) de furo. Confira cada peça antes de enviar." +
      (r.duvidas.length ? "\nDúvidas: " + r.duvidas.join(" · ") : ""), "ok");
  } catch (e) {
    msg("Não consegui ler: " + e.message, "warn");
  } finally {
    bt.disabled = false;
  }
}

el("btnLeituraIA").addEventListener("click", lerComIA);
