/* ------------------------------------------------------------------ *
 * Ordem de serviço: cliente + veículo (marca, modelo, versão, ano),
 * dados de cada peça (nome, espessura, lado, quantidade, vidro),
 * código de cada peça, espelhamento para o outro lado e o pacote
 * que vai por e-mail (um DXF por peça, já pronto para o corte).
 *
 * Tudo fica no aparelho (localStorage / IndexedDB do lote). Quando o app
 * for ligado ao sistema da AllSets, os cadastros passam a vir de lá:
 * basta trocar loadCad()/saveCad() (formato em CAD_DEFAULT).
 *
 * Carregado DEPOIS de app.js (usa expandLoop, vecInside, vectorToDXF,
 * currentResult, batch, fileStamp, el).
 * ------------------------------------------------------------------ */

const CAD_KEY = "moldeflat_cadastros_v1";
const ORDEM_KEY = "moldeflat_ordem_v1";

// Formato do código. Tokens: {CLIENTE} {MARCA} {MODELO} {VERSAO} {ANO} {PECA} {LADO} {ESP} {QTD}
// {VFAB} {VMOD} {SEQ} {DATA}. Com hífen dentro da chave ({-VERSAO}) o hífen só entra se houver valor.
const CODE_TEMPLATE_DEFAULT = "{MARCA}-{MODELO}{-VERSAO}-{ANO}-{PECA}-{LADO}-{ESP}MM{-VFAB}{-VMOD}-Q{QTD}";

const CAD_DEFAULT = {
  clientes: [],   // { nome, cod, email }
  marcas: [],     // { nome, cod }
  modelos: [],    // { marca, nome, cod }
  versoes: [],    // { nome, cod }
  pecas: [],      // { nome, cod }
  vidroFab: [],   // { nome, cod }
  vidroMod: [],   // { fab, nome, cod }
  template: CODE_TEMPLATE_DEFAULT,
  textoNoDxf: true,
};

const LADOS = [
  { v: "LD", nome: "Lado direito (LD)" },
  { v: "LE", nome: "Lado esquerdo (LE)" },
  { v: "UN", nome: "Único / central" },
];
const LADO_OPOSTO = { LD: "LE", LE: "LD" };

/* ---------------- cadastros ---------------- */

let cad = loadCad();
function loadCad() {
  try {
    const j = JSON.parse(localStorage.getItem(CAD_KEY) || "null");
    if (j && typeof j === "object") return Object.assign({}, CAD_DEFAULT, j);
  } catch (e) { /* sem memória */ }
  return JSON.parse(JSON.stringify(CAD_DEFAULT));
}
function saveCad() {
  try { localStorage.setItem(CAD_KEY, JSON.stringify(cad)); } catch (e) { /* ok */ }
}

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s) => semAcento(s).trim().toUpperCase().replace(/\s+/g, " ");
// código automático quando o item não tem código cadastrado
const autoCod = (s) => semAcento(s).toUpperCase().replace(/[^A-Z0-9.,]+/g, "").replace(",", ".");

function findItem(list, nome, extra) {
  const n = norm(nome);
  if (!n) return null;
  return (cad[list] || []).find((it) => norm(it.nome) === n && (!extra || Object.keys(extra).every((k) => norm(it[k]) === norm(extra[k])))) || null;
}
function codOf(list, nome, extra) {
  if (!String(nome || "").trim()) return "";
  const it = findItem(list, nome, extra);
  return it && it.cod ? it.cod : autoCod(nome);
}
// valor digitado que ainda não existe na lista entra no cadastro (com código automático)
function learn(list, nome, extra) {
  if (!String(nome || "").trim() || findItem(list, nome, extra)) return;
  cad[list].push(Object.assign({ nome: String(nome).trim(), cod: autoCod(nome) }, extra || {}));
}

/* ---- edição dos cadastros: uma linha por item, campos separados por ";" ---- */
const CAD_TEXT = {
  clientes: { cols: ["nome", "cod", "email"], help: "Nome ; CÓDIGO ; e-mail para envio" },
  marcas: { cols: ["nome", "cod"], help: "Marca ; CÓDIGO" },
  modelos: { cols: ["marca", "nome", "cod"], help: "Marca ; Modelo ; CÓDIGO" },
  versoes: { cols: ["nome", "cod"], help: "Versão ; CÓDIGO" },
  pecas: { cols: ["nome", "cod"], help: "Nome da peça ; CÓDIGO" },
  vidroFab: { cols: ["nome", "cod"], help: "Fabricante do vidro ; CÓDIGO" },
  vidroMod: { cols: ["fab", "nome", "cod"], help: "Fabricante ; Modelo do vidro ; CÓDIGO" },
};
const listToText = (k) => (cad[k] || []).map((it) => CAD_TEXT[k].cols.map((c) => it[c] || "").join(" ; ").replace(/( ; )+$/, "")).join("\n");
function textToList(k, text) {
  const cols = CAD_TEXT[k].cols;
  return text.split(/\r?\n/).map((ln) => ln.split(";").map((s) => s.trim())).filter((f) => f.some(Boolean)).map((f) => {
    const it = {};
    cols.forEach((c, i) => { it[c] = f[i] || ""; });
    if (!it.cod && it.nome) it.cod = autoCod(it.nome);
    if (it.cod) it.cod = semAcento(it.cod).toUpperCase().replace(/\s+/g, "");
    return it;
  });
}

/* ---------------- ordem atual ---------------- */

const ORDEM_CAMPOS = ["cliente", "marca", "modelo", "versao", "ano", "obs"];
let ordem = {};
try { ordem = JSON.parse(localStorage.getItem(ORDEM_KEY) || "{}") || {}; } catch (e) { ordem = {}; }
const saveOrdem = () => { try { localStorage.setItem(ORDEM_KEY, JSON.stringify(ordem)); } catch (e) { /* ok */ } };

/* ---------------- código da peça ---------------- */

function sanitizeCode(s) {
  return semAcento(s).toUpperCase().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
}
function espStr(v) {
  const s = String(v || "").trim().replace(",", ".");
  return s ? s.replace(/\.0+$/, "") : "";
}
function pieceCode(o, info, lado, qtd, seq) {
  const tok = {
    CLIENTE: codOf("clientes", o.cliente),
    MARCA: codOf("marcas", o.marca),
    MODELO: codOf("modelos", o.modelo, o.marca ? { marca: o.marca } : null) || codOf("modelos", o.modelo),
    VERSAO: codOf("versoes", o.versao),
    ANO: String(o.ano || "").trim().replace(/\s+/g, ""),
    PECA: codOf("pecas", info.peca),
    LADO: lado || "",
    ESP: espStr(info.esp),
    QTD: qtd != null ? String(qtd) : "",
    VFAB: info.vidro ? codOf("vidroFab", info.vfab) : "",
    VMOD: info.vidro ? codOf("vidroMod", info.vmod, info.vfab ? { fab: info.vfab } : null) || (info.vidro ? autoCod(info.vmod) : "") : "",
    SEQ: seq != null ? String(seq).padStart(2, "0") : "",
    DATA: fileStamp(new Date()).slice(0, 8),
  };
  const out = String(cad.template || CODE_TEMPLATE_DEFAULT).replace(/\{(-?)([A-Z]+)\}/g, (m, dash, k) => {
    if (!(k in tok)) return m;
    const v = tok[k];
    if (dash) return v ? "-" + v : "";
    return v || "X";
  });
  return sanitizeCode(out);
}

/* ---------------- peças de uma foto ---------------- */

// Agrupa o desenho da foto em peças: cada contorno externo + os furos/linhas que estão dentro dele.
function splitPieces(view) {
  const outers = [];
  const circlePts = (c) => Array.from({ length: 72 }, (_, k) => ({ x: c.cx + c.r * Math.cos((k * Math.PI) / 36), y: c.cy + c.r * Math.sin((k * Math.PI) / 36) }));
  view.loops.forEach((l) => { if (!l.hole) outers.push({ loop: l, dense: l.circle ? circlePts(l.circle) : expandLoop(l.pts, 10), holes: [], lines: [] }); });
  const owner = (pt) => outers.find((o) => o.dense && vecInside(pt, o.dense));
  for (const l of view.loops) {
    if (!l.hole) continue;
    const pt = l.circle ? { x: l.circle.cx, y: l.circle.cy } : l.pts[0];
    const o = owner(pt);
    if (o) o.holes.push(l);
  }
  for (const ln of view.lines || []) {
    const o = ln.pts.length ? owner(ln.pts[0]) : null;
    if (o) o.lines.push(ln);
  }
  for (const o of outers) {
    const pts = o.dense || [];
    let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
    for (const p of pts) { mnx = Math.min(mnx, p.x); mny = Math.min(mny, p.y); mxx = Math.max(mxx, p.x); mxy = Math.max(mxy, p.y); }
    o.box = { x0: mnx, y0: mny, x1: mxx, y1: mxy, w: mxx - mnx, h: mxy - mny };
  }
  return outers;
}

// Peça isolada, no próprio sistema de coordenadas (canto em 0,0); espelhada = refletida na vertical.
function pieceGeometry(pc, mirror) {
  const { x0, y0, x1 } = pc.box;
  const tx = (x) => (mirror ? x1 - x : x - x0);
  const ty = (y) => y - y0;
  const mapLoop = (l) => l.circle
    ? { pts: [], hole: l.hole, circle: { cx: tx(l.circle.cx), cy: ty(l.circle.cy), r: l.circle.r } }
    : { hole: l.hole, circle: null, pts: l.pts.map((p) => (p.bulge ? { x: tx(p.x), y: ty(p.y), bulge: mirror ? -p.bulge : p.bulge } : { x: tx(p.x), y: ty(p.y) })) };
  return {
    loops: [mapLoop(pc.loop), ...pc.holes.map(mapLoop)],
    lines: pc.lines.map((ln) => ({ pts: ln.pts.map((p) => ({ x: tx(p.x), y: ty(p.y) })) })),
    w: pc.box.w, h: pc.box.h,
  };
}

// Contorno + furos da peça em coordenadas do DXF (mm, Y para cima), para posicionar a gravação.
function geoPolysDxf(geo) {
  const H = geo.h;
  const ring = (l) => l.circle
    ? Array.from({ length: 48 }, (_, k) => ({ x: l.circle.cx + l.circle.r * Math.cos((k * Math.PI) / 24), y: H - (l.circle.cy + l.circle.r * Math.sin((k * Math.PI) / 24)) }))
    : expandLoop(l.pts, 10).map((p) => ({ x: p.x, y: H - p.y }));
  const outer = geo.loops.find((l) => !l.hole);
  return outer ? [ring(outer), ...geo.loops.filter((l) => l.hole).map(ring)] : null;
}
// Onde e de que tamanho o código fica gravado (cacheado por peça + texto).
function gravacaoDe(geo, text) {
  if (!text || cad.textoNoDxf === false || typeof Gravacao === "undefined") return null;
  geo._grav = geo._grav || {};
  if (geo._grav[text] !== undefined) return geo._grav[text];
  const polys = geoPolysDxf(geo);
  let g = null;
  if (polys) {
    try { g = Gravacao.placeCode(polys, text) || Gravacao.placeBelow(polys, text, 5); } catch (e) { g = null; }
  }
  geo._grav[text] = g;
  return g;
}

function dxfWithText(geo, text) {
  let dxf = vectorToDXF(geo, geo.h);
  const g = gravacaoDe(geo, text);
  if (!g) return dxf;
  // código GRAVADO dentro da peça: traços simples (linha única) numa camada própria, GRAVACAO,
  // para a máquina riscar/gravar (não é contorno de corte). Não depende de fonte no CAD/CAM.
  const L = [];
  for (const st of g.strokes) {
    L.push("0", "POLYLINE", "8", "GRAVACAO", "62", "3", "66", "1", "70", "0");
    for (const p of st) L.push("0", "VERTEX", "8", "GRAVACAO", "10", p.x.toFixed(3), "20", p.y.toFixed(3), "30", "0.0");
    L.push("0", "SEQEND", "8", "GRAVACAO");
  }
  return addGravacaoLayer(dxf, L);
}
// acrescenta a camada GRAVACAO na tabela de camadas e as entidades (lista código/valor) no fim
function addGravacaoLayer(dxf, L) {
  return dxf
    .replace(/0\nLAYER\n2\nLINHAS\n/, (m) => "0\nLAYER\n2\nGRAVACAO\n70\n0\n62\n3\n6\nCONTINUOUS\n" + m)
    .replace(/(0\nTABLE\n2\nLAYER\n70\n)3\n/, (m, a) => a + "4\n")
    .replace(/0\nENDSEC\n0\nEOF\n$/, () => L.join("\n") + "\n0\nENDSEC\n0\nEOF\n");
}

// Arquivos de corte de uma foto: um DXF por peça (e o espelho, quando pedido). seq0 = numeração inicial.
function exportPieces(pieces, o, seq0) {
  const out = [];
  let seq = seq0 || 1;
  pieces.forEach((p, i) => {
    const info = p.info || {};
    if (info.ignorar) return;
    const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
    const lado = info.lado || "UN";
    const espelha = !!info.espelhar && !!LADO_OPOSTO[lado];
    const qA = espelha ? Math.ceil(qtd / 2) : qtd;
    const codeA = pieceCode(o, info, lado, qA, seq);
    out.push({ code: codeA, dxf: dxfWithText(p.geo, codeA), info, lado, qtd: qA, espelhoDe: "", num: i + 1, w: p.geo.w, h: p.geo.h });
    seq++;
    if (espelha) {
      const qB = Math.max(1, qtd - qA);
      const ladoB = LADO_OPOSTO[lado];
      const codeB = pieceCode(o, info, ladoB, qB, seq);
      out.push({ code: codeB, dxf: dxfWithText(p.geoMirror, codeB), info, lado: ladoB, qtd: qB, espelhoDe: codeA, num: i + 1, w: p.geo.w, h: p.geo.h });
      seq++;
    }
  });
  // códigos repetidos (mesma peça fotografada duas vezes): numera
  const seen = {};
  for (const f of out) {
    if (seen[f.code]) f.code = f.code + "_" + (++seen[f.code]);
    else seen[f.code] = 1;
  }
  return out;
}

/* ---------------- interface: ordem ---------------- */

const ordemEls = {};
ORDEM_CAMPOS.forEach((k) => { ordemEls[k] = el("ordem_" + k); });
const ordemResumo = el("ordemResumo");
const dlIds = { cliente: "dl_clientes", marca: "dl_marcas", modelo: "dl_modelos", versao: "dl_versoes" };

function fillDatalist(id, names) {
  const dl = el(id);
  if (!dl) return;
  dl.innerHTML = "";
  [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).forEach((n) => {
    const op = document.createElement("option");
    op.value = n;
    dl.appendChild(op);
  });
}
function refreshDatalists() {
  fillDatalist("dl_clientes", cad.clientes.map((c) => c.nome));
  fillDatalist("dl_marcas", cad.marcas.map((c) => c.nome));
  const m = norm(ordem.marca);
  fillDatalist("dl_modelos", cad.modelos.filter((c) => !m || !c.marca || norm(c.marca) === m).map((c) => c.nome));
  fillDatalist("dl_versoes", cad.versoes.map((c) => c.nome));
  fillDatalist("dl_pecas", cad.pecas.map((c) => c.nome));
  fillDatalist("dl_vfab", cad.vidroFab.map((c) => c.nome));
  fillDatalist("dl_vmod", cad.vidroMod.map((c) => c.nome));
}

function clienteEmail() {
  const c = findItem("clientes", ordem.cliente);
  return c && c.email ? c.email : "";
}
function applyClienteEmail() {
  const em = clienteEmail();
  if (!em) return;
  for (const inp of [el("emailTo"), el("emailBatchTo")]) if (inp) inp.value = em;
  try { localStorage.setItem("moldeflat_email_to", em); } catch (e) { /* ok */ }
}

function renderOrdemResumo() {
  const carro = [ordem.marca, ordem.modelo, ordem.versao, ordem.ano].filter(Boolean).join(" ");
  const falta = ["cliente", "marca", "modelo", "ano"].filter((k) => !String(ordem[k] || "").trim());
  ordemResumo.textContent = (ordem.cliente || "(sem cliente)") + " · " + (carro || "(sem veículo)") +
    (clienteEmail() ? "\nE-mail do cliente: " + clienteEmail() : "") +
    (falta.length ? "\nFalta preencher: " + falta.join(", ") + "." : "");
  ordemResumo.classList.toggle("ordem-falta", falta.length > 0);
}

ORDEM_CAMPOS.forEach((k) => {
  const inp = ordemEls[k];
  if (!inp) return;
  inp.value = ordem[k] || "";
  inp.addEventListener("input", () => {
    ordem[k] = inp.value;
    saveOrdem();
    if (k === "marca") refreshDatalists();
    if (k === "cliente") applyClienteEmail();
    renderOrdemResumo();
    refreshCodePreviews();
  });
  inp.addEventListener("change", () => {
    // completa o modelo -> marca quando o modelo cadastrado só existe numa marca
    if (k === "modelo" && !ordem.marca) {
      const mm = cad.modelos.filter((c) => norm(c.nome) === norm(ordem.modelo) && c.marca);
      if (mm.length === 1) { ordem.marca = ordemEls.marca.value = mm[0].marca; saveOrdem(); renderOrdemResumo(); refreshCodePreviews(); }
    }
  });
});

el("btnNovaOrdem").addEventListener("click", async () => {
  const temLote = typeof batch !== "undefined" && batch.length;
  if (!confirm("Começar uma ordem nova? Os campos de cliente e veículo serão limpos." + (temLote ? "\n\nAs " + batch.length + " foto(s) guardadas também serão apagadas (envie antes, se ainda não enviou)." : ""))) return;
  ordem = {};
  saveOrdem();
  ORDEM_CAMPOS.forEach((k) => { if (ordemEls[k]) ordemEls[k].value = ""; });
  if (temLote) {
    await dbClear();
    for (const b of batch) URL.revokeObjectURL(b.thumbUrl);
    batch = [];
    renderBatch();
  }
  renderOrdemResumo();
  refreshDatalists();
});

/* ---------------- interface: cadastros ---------------- */

const cadTextareas = {};
Object.keys(CAD_TEXT).forEach((k) => {
  cadTextareas[k] = el("cad_" + k);
  if (cadTextareas[k]) cadTextareas[k].placeholder = CAD_TEXT[k].help;
});
const cadTemplate = el("cad_template");
const cadTexto = el("cad_texto");
const cadStatus = el("cadStatus");
function renderCad() {
  Object.keys(CAD_TEXT).forEach((k) => { if (cadTextareas[k]) cadTextareas[k].value = listToText(k); });
  cadTemplate.value = cad.template || CODE_TEMPLATE_DEFAULT;
  cadTexto.checked = cad.textoNoDxf !== false;
}
el("btnCadSalvar").addEventListener("click", () => {
  Object.keys(CAD_TEXT).forEach((k) => { if (cadTextareas[k]) cad[k] = textToList(k, cadTextareas[k].value); });
  cad.template = cadTemplate.value.trim() || CODE_TEMPLATE_DEFAULT;
  cad.textoNoDxf = cadTexto.checked;
  saveCad();
  renderCad();
  refreshDatalists();
  renderOrdemResumo();
  applyClienteEmail();
  refreshCodePreviews();
  cadStatus.textContent = "Cadastros salvos neste aparelho. Exemplo de código: " + pieceCode(
    Object.assign({ marca: "Toyota", modelo: "Hilux", ano: "2024" }, ordem),
    { peca: "Porta dianteira", esp: "21", vidro: true, vfab: "Fabricante", vmod: "X1" }, "LD", 1, 1);
});
el("btnCadPadrao").addEventListener("click", () => { cadTemplate.value = CODE_TEMPLATE_DEFAULT; });
el("btnCadExportar").addEventListener("click", () => {
  triggerDownload(new Blob([JSON.stringify(cad, null, 2)], { type: "application/json" }), "moldeflat_cadastros_" + fileStamp(new Date()) + ".json");
});
el("cadImportar").addEventListener("change", async (ev) => {
  const f = ev.target.files && ev.target.files[0];
  ev.target.value = "";
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j || typeof j !== "object" || !Array.isArray(j.pecas)) throw new Error("arquivo não é um cadastro do MoldeFlat");
    if (!confirm("Substituir os cadastros deste aparelho pelos do arquivo " + f.name + "?")) return;
    cad = Object.assign({}, CAD_DEFAULT, j);
    saveCad();
    renderCad();
    refreshDatalists();
    renderOrdemResumo();
    refreshCodePreviews();
    cadStatus.textContent = "Cadastros importados de " + f.name + ".";
  } catch (e) {
    cadStatus.textContent = "Não consegui importar: " + e.message;
  }
});

/* ---------------- interface: peças da foto ---------------- */

const pecasBox = el("pecasBox");
const pecasList = el("pecasList");
const ESP_COMUNS = ["3", "6", "8", "10", "12", "15", "18", "21", "25", "30", "38", "41", "45"];

function piecesFromHolder(holder) {
  if (!holder || !holder.vector) return [];
  if (!holder.pieceInfo) holder.pieceInfo = [];
  return splitPieces(holder.vector).map((pc, i) => {
    if (!holder.pieceInfo[i]) holder.pieceInfo[i] = { peca: "", esp: "", lado: "", qtd: "1", espelhar: false, vidro: false, vfab: "", vmod: "", ignorar: false, espelharAuto: true };
    return { pc, info: holder.pieceInfo[i] };
  });
}

function infoPreview(info, o) {
  if (info.ignorar) return "Ignorada (não vai para o corte).";
  const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
  const lado = info.lado || "UN";
  const espelha = info.espelhar && LADO_OPOSTO[lado];
  const qA = espelha ? Math.ceil(qtd / 2) : qtd;
  let t = pieceCode(o, info, lado, qA);
  if (espelha) t += "\n+ espelhada: " + pieceCode(o, info, LADO_OPOSTO[lado], Math.max(1, qtd - qA));
  return t;
}

function refreshCodePreviews() {
  if (!pecasList) return;
  pecasList.querySelectorAll(".peca-card").forEach((card) => {
    const info = card._info;
    if (info) card.querySelector(".peca-code").textContent = infoPreview(info, ordem);
  });
  scheduleGravacaoPreview();
}

function mkField(labelText, input) {
  const w = document.createElement("label");
  w.className = "peca-field";
  const s = document.createElement("span");
  s.textContent = labelText;
  w.append(s, input);
  return w;
}

function renderPiecesUI(holder) {
  const items = piecesFromHolder(holder);
  pecasList.innerHTML = "";
  pecasBox.classList.toggle("hidden", items.length === 0);
  items.forEach(({ pc, info }, i) => {
    const card = document.createElement("div");
    card.className = "peca-card";
    card._info = info;
    const head = document.createElement("div");
    head.className = "peca-head";
    head.textContent = "Peça " + (i + 1) + " · " + pc.box.w.toFixed(0) + " x " + pc.box.h.toFixed(0) + " mm" +
      (typeof crossesMatLogo === "function" && holder.geo && crossesMatLogo(pc.loop, holder.geo.profile) ? "  ⚠ borda sobre o logo do quadro — confira" : "");

    const nome = document.createElement("input");
    nome.className = "email-input"; nome.setAttribute("list", "dl_pecas"); nome.placeholder = "ex.: Porta dianteira"; nome.value = info.peca;
    const esp = document.createElement("input");
    esp.className = "email-input"; esp.setAttribute("list", "dl_esp"); esp.inputMode = "decimal"; esp.placeholder = "mm"; esp.value = info.esp;
    const lado = document.createElement("select");
    lado.className = "peca-select";
    const op0 = document.createElement("option"); op0.value = ""; op0.textContent = "— escolher —"; lado.appendChild(op0);
    LADOS.forEach((l) => { const op = document.createElement("option"); op.value = l.v; op.textContent = l.nome; lado.appendChild(op); });
    lado.value = info.lado;
    const qtd = document.createElement("input");
    qtd.className = "email-input"; qtd.type = "number"; qtd.min = "1"; qtd.step = "1"; qtd.inputMode = "numeric"; qtd.value = info.qtd;

    const espel = document.createElement("input"); espel.type = "checkbox"; espel.checked = info.espelhar;
    const espelL = document.createElement("label"); espelL.className = "vector-toggle"; espelL.append(espel, document.createTextNode(" Espelhar uma peça idêntica para o outro lado"));
    const vid = document.createElement("input"); vid.type = "checkbox"; vid.checked = info.vidro;
    const vidL = document.createElement("label"); vidL.className = "vector-toggle"; vidL.append(vid, document.createTextNode(" É peça de vidro (depende do fabricante do vidro)"));
    const ign = document.createElement("input"); ign.type = "checkbox"; ign.checked = info.ignorar;
    const ignL = document.createElement("label"); ignL.className = "vector-toggle"; ignL.append(ign, document.createTextNode(" Ignorar (não é peça)"));

    const vfab = document.createElement("input");
    vfab.className = "email-input"; vfab.setAttribute("list", "dl_vfab"); vfab.placeholder = "fabricante do vidro"; vfab.value = info.vfab;
    const vmod = document.createElement("input");
    vmod.className = "email-input"; vmod.setAttribute("list", "dl_vmod"); vmod.placeholder = "modelo do vidro"; vmod.value = info.vmod;
    const vidBox = document.createElement("div");
    vidBox.className = "peca-grid";
    vidBox.append(mkField("Fabricante do vidro", vfab), mkField("Modelo do vidro", vmod));
    vidBox.classList.toggle("hidden", !info.vidro);

    const grid = document.createElement("div");
    grid.className = "peca-grid";
    grid.append(mkField("Peça", nome), mkField("Espessura (mm)", esp), mkField("Lado", lado), mkField("Quantidade", qtd));

    const code = document.createElement("div");
    code.className = "peca-code";

    const sync = () => {
      info.peca = nome.value; info.esp = esp.value; info.lado = lado.value; info.qtd = qtd.value;
      info.vidro = vid.checked; info.vfab = vfab.value; info.vmod = vmod.value; info.ignorar = ign.checked;
      // regra: 2 ou mais peças com lado definido => espelha para o outro lado (dá pra desmarcar)
      if (info.espelharAuto) espel.checked = (parseInt(info.qtd, 10) || 1) >= 2 && !!LADO_OPOSTO[info.lado];
      info.espelhar = espel.checked;
      espel.disabled = !LADO_OPOSTO[info.lado];
      vidBox.classList.toggle("hidden", !info.vidro);
      card.classList.toggle("peca-ignorada", info.ignorar);
      code.textContent = infoPreview(info, ordem);
      scheduleGravacaoPreview();
    };
    [nome, esp, qtd, vfab, vmod].forEach((x) => x.addEventListener("input", sync));
    [lado, vid, ign].forEach((x) => x.addEventListener("change", sync));
    espel.addEventListener("change", () => { info.espelharAuto = false; info.espelhar = espel.checked; sync(); });

    card.append(head, grid, espelL, vidL, vidBox, ignL, code);
    pecasList.appendChild(card);
    sync();
  });
  drawPieceNumbers(items.map((x) => x.pc));
  scheduleGravacaoPreview();
}

// Mostra na imagem onde o código vai ficar gravado em cada peça (mesmo cálculo do DXF).
let gravTimer = null;
function scheduleGravacaoPreview() {
  clearTimeout(gravTimer);
  gravTimer = setTimeout(drawGravacaoPreview, 250);
}
function drawGravacaoPreview() {
  const holder = currentResult;
  if (!holder || !holder.vector || !holder.geo || typeof drawVectorOverlay !== "function") return;
  const items = piecesFromHolder(holder);
  drawVectorOverlay(holder.vector, holder.geo.pxPerMm);
  drawPieceNumbers(items.map((x) => x.pc));
  if (cad.textoNoDxf === false) return;
  holder._geoCache = holder._geoCache || [];
  const k = holder.geo.pxPerMm;
  const ctx = el("vectorOverlay").getContext("2d");
  ctx.save();
  ctx.strokeStyle = "#e0005a"; // magenta: contrasta com o papelão claro
  ctx.lineWidth = Math.max(1.5, el("vectorOverlay").width / 900);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  items.forEach(({ pc, info }, i) => {
    if (info.ignorar) return;
    const key = pc.box.x0.toFixed(2) + "," + pc.box.y0.toFixed(2);
    if (!holder._geoCache[i] || holder._geoCache[i].key !== key) holder._geoCache[i] = { key, geo: pieceGeometry(pc, false) };
    const geo = holder._geoCache[i].geo;
    const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
    const lado = info.lado || "UN";
    const qA = info.espelhar && LADO_OPOSTO[lado] ? Math.ceil(qtd / 2) : qtd;
    const g = gravacaoDe(geo, pieceCode(ordem, info, lado, qA));
    if (!g) return;
    for (const st of g.strokes) {
      ctx.beginPath();
      st.forEach((p, j) => {
        const X = (pc.box.x0 + p.x) * k, Y = (pc.box.y0 + geo.h - p.y) * k;
        if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      });
      ctx.stroke();
    }
  });
  ctx.restore();
}

function drawPieceNumbers(pcs) {
  const ov = el("vectorOverlay");
  if (!ov || !currentResult || !currentResult.geo) return;
  const k = currentResult.geo.pxPerMm;
  const ctx = ov.getContext("2d");
  const fs = Math.max(22, ov.width / 40);
  ctx.save();
  ctx.font = "bold " + fs + "px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  pcs.forEach((pc, i) => {
    // número no canto de cima à esquerda da peça (o meio fica livre para a prévia da gravação)
    const x = pc.box.x0 * k, y = pc.box.y0 * k;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.beginPath(); ctx.arc(x, y, fs * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd400";
    ctx.fillText(String(i + 1), x, y);
  });
  ctx.restore();
}

// chamados por app.js
function onPiecesReady(holder) {
  if (holder !== currentResult) return;
  renderPiecesUI(holder);
}
function onPiecesClear() {
  if (pecasList) pecasList.innerHTML = "";
  if (pecasBox) pecasBox.classList.add("hidden");
}

// O que vai para o lote (IndexedDB): geometria de cada peça + dados digitados.
// O código é gerado na hora de enviar, com a ordem atual (dá pra corrigir o carro depois das fotos).
function piecesForBatch(holder) {
  const out = piecesFromHolder(holder).map(({ pc, info }) => {
    learn("pecas", info.peca);
    if (info.vidro) { learn("vidroFab", info.vfab); learn("vidroMod", info.vmod, { fab: info.vfab || "" }); }
    return { info: Object.assign({}, info), geo: pieceGeometry(pc, false), geoMirror: pieceGeometry(pc, true) };
  });
  saveCad();
  renderCad();
  refreshDatalists();
  return out;
}
function learnOrdem() {
  learn("clientes", ordem.cliente, { email: "" });
  learn("marcas", ordem.marca);
  learn("modelos", ordem.modelo, { marca: ordem.marca || "" });
  learn("versoes", ordem.versao);
  saveCad();
  renderCad();
  refreshDatalists();
}

/* ---------------- pacote do e-mail / zip ---------------- */

const csvCell = (v) => {
  const s = String(v == null ? "" : v);
  return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

// Foto corrigida vai em JPEG (bem menor que PNG): é só referência, o corte vem dos DXF.
// Sem isso, 6+ fotos passam dos 25 MB que o Gmail/Outlook aceitam por e-mail.
const FOTO_MAX_PX = 3000;
async function fotoJpeg(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, FOTO_MAX_PX / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    const j = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
    return j ? { blob: j, ext: "jpg" } : { blob, ext: "png" };
  } catch (e) {
    return { blob, ext: "png" };
  }
}

// items: [{ name, blob, dxf, svg, errPct, pieces }]
async function ordemPackage(items) {
  learnOrdem();
  const o = ordem;
  const files = [];
  const rows = [["codigo", "cliente", "marca", "modelo", "versao", "ano", "peca", "lado", "espessura_mm", "quantidade", "vidro_fabricante", "vidro_modelo", "espelho_de", "foto", "peca_na_foto", "largura_mm", "altura_mm"]];
  const cortes = [];
  let seq = 1, semDados = 0;
  for (let fi = 0; fi < items.length; fi++) {
    const it = items[fi];
    const foto = await fotoJpeg(it.blob);
    const fotoNome = "foto_" + String(fi + 1).padStart(2, "0") + "." + foto.ext;
    files.push({ name: "fotos/" + fotoNome, blob: foto.blob });
    if (it.pieces && it.pieces.length) {
      const exp = exportPieces(it.pieces, o, seq);
      seq += exp.length;
      for (const f of exp) {
        const usado = new Set(cortes.map((c) => c.code));
        let code = f.code, n = 2;
        while (usado.has(code)) code = f.code + "_" + n++;
        f.code = code;
        cortes.push(f);
        files.push({ name: "corte_dxf/" + code + ".dxf", blob: new Blob([f.dxf]) });
        if (!f.info.peca || !f.info.esp || !f.info.lado) semDados++;
        rows.push([code, o.cliente, o.marca, o.modelo, o.versao, o.ano, f.info.peca, f.lado, espStr(f.info.esp), f.qtd,
          f.info.vidro ? f.info.vfab : "", f.info.vidro ? f.info.vmod : "", f.espelhoDe, fotoNome, f.num, f.w.toFixed(1), f.h.toFixed(1)]);
      }
    } else if (it.dxf) {
      // foto sem divisão por peça (vetorização antiga): manda o desenho inteiro
      files.push({ name: "corte_dxf/" + fotoNome.replace(/\.(png|jpg)$/, "_completo.dxf"), blob: new Blob([it.dxf]) });
    }
  }
  const csv = "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
  files.push({ name: "resumo.csv", blob: new Blob([csv], { type: "text/csv" }) });

  const carro = [o.marca, o.modelo, o.versao, o.ano].filter(Boolean).join(" ");
  const dateStr = new Date().toLocaleDateString("pt-BR");
  const totalPecas = cortes.reduce((a, c) => a + c.qtd, 0);
  const subject = "Moldes " + (o.cliente ? o.cliente + " - " : "") + (carro || "veículo não informado") + " - " + cortes.length + " arquivo(s) de corte - " + dateStr;
  const lines = cortes.map((c) => "- " + c.code + "  (" + [c.info.peca || "peça sem nome", c.lado, c.info.esp ? espStr(c.info.esp) + " mm" : "", "qtd " + c.qtd,
    c.info.vidro ? "vidro " + [c.info.vfab, c.info.vmod].filter(Boolean).join(" ") : "", c.espelhoDe ? "espelho de " + c.espelhoDe : ""].filter(Boolean).join(", ") + ")");
  const body = "Cliente: " + (o.cliente || "-") + "\nVeículo: " + (carro || "-") + (o.obs ? "\nObs.: " + o.obs : "") +
    "\n\nArquivos de corte (" + cortes.length + " DXF, " + totalPecas + " peça(s) no total):\n" + (lines.join("\n") || "(nenhuma peça identificada)") +
    "\n\nNo anexo: pasta corte_dxf (um DXF por peça, em mm reais, contorno na camada CONTORNO" +
    (cad.textoNoDxf !== false ? ", código gravado dentro de cada peça na camada GRAVACAO" : "") + "), fotos corrigidas e resumo.csv." +
    "\n\nGerado pelo MoldeFlat em " + dateStr + ".";
  const zipName = sanitizeCode(["moldes", codOf("clientes", o.cliente), codOf("marcas", o.marca), codOf("modelos", o.modelo), o.ano].filter(Boolean).join("_")).replace(/-/g, "_") + "_" + fileStamp(new Date()) + ".zip";
  const avisos = [];
  const falta = ["cliente", "marca", "modelo", "ano"].filter((k) => !String(o[k] || "").trim());
  if (falta.length) avisos.push("Ordem sem " + falta.join(", ") + ".");
  if (semDados) avisos.push(semDados + " arquivo(s) de corte sem nome da peça, espessura ou lado.");
  return { files, subject, body, zipName, avisos, cortes };
}

// DXF da FOTO INTEIRA (botão "Baixar DXF" da tela de resultado) com o código gravado em cada peça,
// na posição em que a peça está na foto. Os DXF por peça (com espelho) vão no e-mail / .zip.
function dxfFotoComGravacao(holder) {
  const base = holder && holder.vector && holder.vector.dxf;
  if (!base || cad.textoNoDxf === false || typeof Gravacao === "undefined") return base;
  const matH = holder.geo.outH / holder.geo.pxPerMm;
  const L = [];
  piecesFromHolder(holder).forEach(({ pc, info }) => {
    if (info.ignorar) return;
    const geo = pieceGeometry(pc, false);
    const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
    const lado = info.lado || "UN";
    const qA = info.espelhar && LADO_OPOSTO[lado] ? Math.ceil(qtd / 2) : qtd;
    const g = gravacaoDe(geo, pieceCode(ordem, info, lado, qA));
    if (!g) return;
    for (const st of g.strokes) {
      L.push("0", "POLYLINE", "8", "GRAVACAO", "62", "3", "66", "1", "70", "0");
      for (const p of st) L.push("0", "VERTEX", "8", "GRAVACAO", "10", (pc.box.x0 + p.x).toFixed(3), "20", (matH - pc.box.y0 - geo.h + p.y).toFixed(3), "30", "0.0");
      L.push("0", "SEQEND", "8", "GRAVACAO");
    }
  });
  if (!L.length) return base;
  return addGravacaoLayer(base, L);
}

// Se o gravacao.js não veio (index.html antigo em cache), carrega agora.
if (typeof Gravacao === "undefined") {
  const sc = document.createElement("script");
  sc.src = "gravacao.js?v=" + (typeof APP_VERSION !== "undefined" ? APP_VERSION : Date.now());
  sc.onload = () => scheduleGravacaoPreview();
  document.head.appendChild(sc);
}

/* ---------------- início ---------------- */
refreshDatalists();
fillDatalist("dl_esp", ESP_COMUNS);
renderCad();
renderOrdemResumo();
