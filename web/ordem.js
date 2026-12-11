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

// Formato do código (padrão AllSets, do ALLCAD):  <PREFIXO> <ESP×10> <NN><PEÇA><L|R> 00
//   ex.: SON25 25 01COAL 00  (3 letras do veículo + ano, aço ×10, NN + código da lista, revisão)   (NN segue a ordem da lista de peças; L/R só quando a peça é par)
// Campos: {PREFIXO} {ESP10} {NN} {PECA} {LR} {CLIENTE} {MARCA} {MODELO} {VERSAO} {ANO} {LADO} {ESP} {QTD}
// {VFAB} {VMOD} {VMED} {SEQ} {DATA}. Com hífen dentro da chave ({-VERSAO}) o hífen só entra se houver valor.
const CODE_TEMPLATE_DEFAULT = "{PREFIXO} {ESP10} {NN}{PECA}{LR} 00";
// suporte de vidro: <PREFIXO> 10 <NN>SV<D|T><L|R> 00 <16|22> - <MARCA>
const CODE_TEMPLATE_VIDRO_DEFAULT = "{PREFIXO} 10 {NN}{PECA}{LR} 00 {VMED} - {VFAB}";
const CODE_TEMPLATE_ANTIGOS = ["{MARCA}-{MODELO}{-VERSAO}-{ANO}-{PECA}-{LADO}-{ESP}MM{-VFAB}{-VMOD}-Q{QTD}"];

const CAD_DEFAULT = {
  clientes: [],   // { nome, cod, email }
  marcas: [],     // { nome, cod }
  modelos: [],    // { marca, nome, cod }
  versoes: [],    // { nome, cod }
  pecas: [],      // { nome, cod, lados: "LR"|"U", esp: "2.5", ordem: "7" }
  vidroFab: [],   // { nome, cod }
  vidroMod: [],   // { fab, nome, cod }
  template: CODE_TEMPLATE_DEFAULT,
  templateVidro: CODE_TEMPLATE_VIDRO_DEFAULT,
  textoNoDxf: true,
  padroesAllsets: "",
};

// L = lado do molde (Diego sempre tira o molde do lado ESQUERDO); R = o espelho
const LADOS = [
  { v: "L", nome: "Esquerdo (L) — o do molde" },
  { v: "R", nome: "Direito (R)" },
  { v: "U", nome: "Único / central" },
];
const LADO_OPOSTO = { L: "R", R: "L" };
// aceita os valores antigos (LD/LE/UN) de fotos já guardadas
const normLado = (l) => (l === "LD" ? "R" : l === "LE" ? "L" : l === "UN" ? "U" : l || "");
const ladoCod = (l) => { l = normLado(l); return l === "L" || l === "R" ? l : ""; };

/* ---------------- cadastros ---------------- */

let cad = null; // carregado logo abaixo, depois dos helpers (norm, autoCod)
function loadCad() {
  let c = null;
  try {
    const j = JSON.parse(localStorage.getItem(CAD_KEY) || "null");
    if (j && typeof j === "object") c = Object.assign({}, CAD_DEFAULT, j);
  } catch (e) { /* sem memória */ }
  if (!c) c = JSON.parse(JSON.stringify(CAD_DEFAULT));
  if (CODE_TEMPLATE_ANTIGOS.includes(c.template)) c.template = CODE_TEMPLATE_DEFAULT;
  if (!c.templateVidro) c.templateVidro = CODE_TEMPLATE_VIDRO_DEFAULT;
  if (c.padroesAllsets !== padroesVersao()) mesclarPadroesAllsets(c);
  return c;
}
const padroesVersao = () => (typeof ALLSETS_PADROES_VERSAO !== "undefined" ? ALLSETS_PADROES_VERSAO : "2026-12-02");
// Lista oficial da AllSets no cadastro. Peças: a lista oficial SUBSTITUI a anterior (nº, código, lados,
// espessura); as peças digitadas à mão (sem nº na lista) continuam. Vidros e carros: só acrescenta.
function mesclarPadroesAllsets(c) {
  if (typeof ALLSETS_PECAS === "undefined") return 0;
  const tem = (list, nome, k, v) => c[list].some((it) => norm(it.nome) === norm(nome) && (!k || norm(it[k]) === norm(v)));
  let n = 0;
  const oficiais = ALLSETS_PECAS.map((p) => ({ nome: p.nome, cod: p.cod, lados: p.lados, esp: p.esp, ordem: String(p.ordem), codU: p.codU || "" }));
  const nomes = new Set(oficiais.map((p) => norm(p.nome)));
  n += oficiais.filter((p) => !c.pecas.some((x) => norm(x.nome) === norm(p.nome))).length;
  const extras = c.pecas.filter((x) => !String(x.ordem || "").trim() && !nomes.has(norm(x.nome)));
  c.pecas = oficiais.concat(extras);
  for (const f of ALLSETS_VIDRO_FAB) if (!tem("vidroFab", f)) { c.vidroFab.push({ nome: f, cod: autoCod(f) }); n++; }
  for (const m of ALLSETS_VIDRO_MOD) if (!tem("vidroMod", m.nome, "fab", m.fab)) { c.vidroMod.push({ fab: m.fab, nome: m.nome, cod: autoCod(m.nome) }); n++; }
  if (typeof ALLSETS_CARROS !== "undefined") {
    for (const marca of Object.keys(ALLSETS_CARROS)) {
      if (!tem("marcas", marca)) { c.marcas.push({ nome: marca, cod: autoCod(marca) }); n++; }
      for (const mod of ALLSETS_CARROS[marca]) if (!tem("modelos", mod, "marca", marca)) { c.modelos.push({ marca, nome: mod, cod: autoCod(mod) }); n++; }
    }
  }
  c.padroesAllsets = padroesVersao();
  return n;
}
// como os códigos da peça aparecem na lista: "COAL / COAR", "PBSL / PBSR / PBSC", "a definir"
function codigosDaPeca(it) {
  if (!it) return "";
  if (!it.cod && !it.codU) return "código a definir";
  if (it.lados === "U") return it.codU || it.cod;
  const v = it.lados === "LR" ? [it.cod + "L", it.cod + "R"] : [it.cod];
  if (it.codU) v.push(it.codU);
  return v.join(" / ");
}
// código da peça no código final: com lado único/central usa o código próprio (PBSC, SAIA, TAPT) se houver
function codPeca(nome, lado) {
  const it = findItem("pecas", nome);
  if (!it) return codOf("pecas", nome);
  if (normLado(lado) === "U" && it.codU) return it.codU;
  return it.cod || "XXXX"; // código ainda a definir na lista oficial
}
function saveCad() {
  try { localStorage.setItem(CAD_KEY, JSON.stringify(cad)); } catch (e) { /* ok */ }
}

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s) => semAcento(s).trim().toUpperCase().replace(/\s+/g, " ");
// código automático quando o item não tem código cadastrado
const autoCod = (s) => semAcento(s).toUpperCase().replace(/[^A-Z0-9.,]+/g, "").replace(",", ".");
cad = loadCad();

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
  pecas: { cols: ["nome", "cod", "lados", "esp", "ordem", "codU"], help: "Nome da peça ; CÓDIGO ; LR (par) ou U (única) ; espessura mm ; nº na lista ; código quando é única/central" },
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

const ORDEM_CAMPOS = ["cliente", "marca", "modelo", "versao", "ano", "prefixo", "nInicial", "obs"];
let ordem = {};
try { ordem = JSON.parse(localStorage.getItem(ORDEM_KEY) || "{}") || {}; } catch (e) { ordem = {}; }
const saveOrdem = () => { try { localStorage.setItem(ORDEM_KEY, JSON.stringify(ordem)); } catch (e) { /* ok */ } };

/* ---------------- código da peça ---------------- */

function sanitizeCode(s) {
  return semAcento(s).toUpperCase().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").replace(/-{2,}/g, "-").replace(/^[-\s]+|[-\s]+$/g, "");
}
function espStr(v) {
  const s = String(v || "").trim().replace(",", ".");
  return s ? s.replace(/\.0+$/, "") : "";
}
// espessura × 10: 2,5 -> 25 · 2 -> 20 · 1 -> 10
function espDez(v) {
  const n = parseFloat(String(v || "").replace(",", "."));
  return isFinite(n) && n > 0 ? String(Math.round(n * 10)) : "";
}
// prefixo do carro: o digitado, ou (3 letras do veículo + 2 últimos dígitos do ano de lançamento), ou CAR26 sem carro
// ex.: Song Plus 2025 -> SON25 · Onix 2020 -> ONI20. Se o modelo tiver código de 3 letras no cadastro, usa ele.
function prefixoCarro(o) {
  const dig = String(o.prefixo || "").trim();
  if (dig) return sanitizeCode(dig).replace(/ /g, "");
  const ano = String(o.ano || "").match(/(\d{4})/);
  const yy = ano ? ano[1].slice(2) : "26";
  const mod = String(o.modelo || "").trim();
  if (!mod) return "CAR" + yy;
  const cod = (codOf("modelos", mod, o.marca ? { marca: o.marca } : null) || codOf("modelos", mod) || autoCod(mod)).replace(/[^A-Z0-9]/g, "");
  return (cod.length >= 3 ? cod.slice(0, 3) : cod.padEnd(3, "X")) + yy;
}
function pieceCode(o, info, lado, qtd, seq) {
  const L = normLado(lado);
  const tok = {
    PREFIXO: prefixoCarro(o),
    ESP10: espDez(info.esp),
    NN: seq != null ? String(seq).padStart(2, "0") : "NN",
    PECA: codPeca(info.peca, L),
    LR: ladoCod(L),
    CLIENTE: codOf("clientes", o.cliente),
    MARCA: codOf("marcas", o.marca),
    MODELO: codOf("modelos", o.modelo, o.marca ? { marca: o.marca } : null) || codOf("modelos", o.modelo),
    VERSAO: codOf("versoes", o.versao),
    ANO: String(o.ano || "").trim().replace(/\s+/g, ""),
    LADO: L,
    ESP: espStr(info.esp),
    QTD: qtd != null ? String(qtd) : "",
    VFAB: info.vidro ? codOf("vidroFab", info.vfab) : "",
    VMOD: info.vidro ? codOf("vidroMod", info.vmod, info.vfab ? { fab: info.vfab } : null) || (info.vmod ? autoCod(info.vmod) : "") : "",
    VMED: info.vidro ? espStr(info.vmed) : "",
    SEQ: seq != null ? String(seq).padStart(2, "0") : "",
    DATA: fileStamp(new Date()).slice(0, 8),
  };
  const vazioOk = { LR: 1, LADO: 1, VFAB: 1, VMOD: 1, VMED: 1 };
  const tpl = info.vidro ? (cad.templateVidro || CODE_TEMPLATE_VIDRO_DEFAULT) : (cad.template || CODE_TEMPLATE_DEFAULT);
  const out = String(tpl).replace(/\{(-?)([A-Z0-9]+)\}/g, (m, dash, k) => {
    if (!(k in tok)) return m;
    const v = tok[k];
    if (dash) return v ? "-" + v : "";
    return v || (vazioOk[k] ? "" : "X");
  });
  // com a medida do vidro ou o fabricante vazios, o " - " / espaço sobrando sai
  return sanitizeCode(out.replace(/\s+-\s*$/, "").replace(/\s{2,}/g, " "));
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
    lines: pc.lines.map((ln) => Object.assign({ pts: ln.pts.map((p) => ({ x: tx(p.x), y: ty(p.y) })) }, ln.angulo ? { angulo: ln.angulo } : {})),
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
    .replace(/(0\nTABLE\n2\nLAYER\n70\n)(\d+)\n/, (m, a, n) => a + (parseInt(n, 10) + 1) + "\n")
    .replace(/0\nENDSEC\n0\nEOF\n$/, () => L.join("\n") + "\n0\nENDSEC\n0\nEOF\n");
}

// Numeração do padrão AllSets: o NN segue a ORDEM DA LISTA de peças do carro (todas as fotos juntas) e
// o L e o R da mesma peça ficam consecutivos (…12COBL, 13COBR). Começa em "Nº inicial" da ordem.
function ordemNaLista(nome) {
  const it = findItem("pecas", nome);
  const n = it ? parseInt(it.ordem, 10) : NaN;
  return isFinite(n) ? n : 999;
}
const ordenaPecas = (a, b) => ordemNaLista((a.p.info || {}).peca) - ordemNaLista((b.p.info || {}).peca) || a.fi - b.fi || a.i - b.i;
const seqInicial = (o) => { const s = parseInt(o.nInicial, 10); return isFinite(s) && s >= 1 ? s : 1; };
// Número (NN) que cada peça da foto atual vai receber, igual ao do envio: fotos já guardadas do carro + a atual.
// Devolve { "i|L": 1, "i|R": 2, ... } (i = peça na foto atual)
function numeracaoAtual(holder) {
  const all = [];
  const b = typeof batch !== "undefined" && Array.isArray(batch) ? batch : [];
  b.forEach((it, fi) => (it.pieces || []).forEach((p, i) => all.push({ fi, i, p })));
  piecesFromHolder(holder).forEach(({ info }, i) => all.push({ fi: b.length, i, p: { info }, atual: true }));
  const itens = all.filter((x) => !(x.p.info || {}).ignorar);
  itens.sort(ordenaPecas);
  let seq = seqInicial(ordem);
  const map = {};
  for (const x of itens) {
    const info = x.p.info || {};
    const lado = normLado(info.lado) || "U";
    const lados = info.espelhar && LADO_OPOSTO[lado] ? [lado, LADO_OPOSTO[lado]].sort((a, c) => (a === "L" ? 0 : 1) - (c === "L" ? 0 : 1)) : [lado];
    for (const l of lados) { if (x.atual) map[x.i + "|" + l] = seq; seq++; }
  }
  return map;
}

// all: [{ fi (foto), i (peça na foto), p: { info, geo, geoMirror } }]
function exportarTodas(all, o) {
  const itens = all.filter((x) => !(x.p.info || {}).ignorar).map((x, k) => Object.assign({ k }, x));
  itens.sort(ordenaPecas);
  let seq = seqInicial(o);
  const out = [];
  for (const x of itens) {
    const info = x.p.info || {};
    const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
    const lado = normLado(info.lado) || "U";
    const espelha = !!info.espelhar && !!LADO_OPOSTO[lado];
    const qA = espelha ? Math.ceil(qtd / 2) : qtd;
    const par = [{ geo: x.p.geo, lado, qtd: qA, doFoto: true }];
    if (espelha) par.push({ geo: x.p.geoMirror, lado: LADO_OPOSTO[lado], qtd: Math.max(1, qtd - qA), doFoto: false });
    par.sort((a, b) => (a.lado === "L" ? 0 : 1) - (b.lado === "L" ? 0 : 1)); // L antes de R
    const feitos = par.map((e) => {
      const code = pieceCode(o, info, e.lado, e.qtd, seq++);
      return { code, dxf: dxfWithText(e.geo, code), info, lado: e.lado, qtd: e.qtd, espelhoDe: "", doFoto: e.doFoto, fi: x.fi, num: x.i + 1, w: x.p.geo.w, h: x.p.geo.h };
    });
    if (feitos.length === 2) {
      const orig = feitos.find((f) => f.doFoto);
      feitos.forEach((f) => { if (!f.doFoto) f.espelhoDe = orig.code; });
    }
    out.push(...feitos);
  }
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
  fillDatalist("dl_vmed", ["15", "16", "20", "21", "22"]);
}

/* ---- campo com lista: toca e abre a lista; digitando, filtra (sem acento, qualquer palavra ou código) ---- */
// getOpts() -> [{ value, label?, sub?, keys? }]. Dá para digitar um valor que não está na lista.
function attachCombo(input, getOpts) {
  input.removeAttribute("list");
  input.autocomplete = "off";
  const box = document.createElement("div");
  box.className = "combo-list hidden";
  box.setAttribute("role", "listbox");
  const anchor = input.parentElement && input.parentElement.tagName === "LABEL" ? input.parentElement : input;
  anchor.insertAdjacentElement("afterend", box);
  let digitou = false;
  const close = () => box.classList.add("hidden");
  const pick = (o) => {
    input.value = o.value;
    digitou = false;
    close();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const render = () => {
    const opts = getOpts();
    const q = norm(input.value);
    // campo já preenchido com um item da lista e a pessoa só tocou: mostra a lista inteira
    const palavras = digitou || !opts.some((o) => norm(o.value) === q) ? q.split(" ").filter(Boolean) : [];
    // cada palavra digitada tem que ser o COMEÇO de alguma palavra do item ("col" -> Coluna A, Coluna B...)
    const hit = opts.filter((o) => {
      const ws = norm([o.value, o.label, o.sub, o.keys].filter(Boolean).join(" ")).split(/[^A-Z0-9]+/).filter(Boolean);
      return palavras.every((w) => ws.some((x) => x.startsWith(w.replace(/[^A-Z0-9]+/g, ""))));
    });
    // quem começa com o que foi digitado vem primeiro
    if (palavras.length) {
      const ini = (o) => (norm(o.value).startsWith(q) ? 0 : 1);
      hit.sort((a, b) => ini(a) - ini(b));
    }
    box.innerHTML = "";
    if (!hit.length) {
      if (opts.length && palavras.length) {
        const p = document.createElement("div");
        p.className = "combo-empty";
        p.textContent = "Nada na lista com \"" + input.value.trim() + "\" — o que você digitar entra como novo.";
        box.appendChild(p);
        box.classList.remove("hidden");
      } else close();
      return;
    }
    for (const o of hit.slice(0, 100)) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "combo-opt" + (norm(o.value) === q ? " sel" : "");
      const t = document.createElement("span");
      t.textContent = o.label || o.value;
      b.appendChild(t);
      if (o.sub) { const s = document.createElement("small"); s.textContent = o.sub; b.appendChild(s); }
      b.addEventListener("pointerdown", (e) => e.preventDefault()); // não tira o foco do campo antes do clique
      b.addEventListener("click", (e) => { e.preventDefault(); pick(o); });
      box.appendChild(b);
    }
    box.classList.remove("hidden");
  };
  input.addEventListener("focus", () => { digitou = false; render(); });
  input.addEventListener("click", () => { if (box.classList.contains("hidden")) render(); });
  input.addEventListener("input", (e) => { if (e.isTrusted) { digitou = true; render(); } });
  input.addEventListener("blur", () => setTimeout(close, 150));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Enter" && !box.classList.contains("hidden")) {
      const first = box.querySelector(".combo-opt");
      if (first) { e.preventDefault(); first.click(); }
    }
  });
  return { refresh: () => { if (!box.classList.contains("hidden")) render(); } };
}
const sortNome = (a, b) => String(a.value).localeCompare(String(b.value), "pt-BR");
const optsPecas = () => cad.pecas.slice()
  .sort((a, b) => (parseInt(a.ordem, 10) || 999) - (parseInt(b.ordem, 10) || 999) || a.nome.localeCompare(b.nome, "pt-BR"))
  .map((p) => ({
    value: p.nome,
    label: (p.ordem ? String(p.ordem).padStart(2, "0") + " · " : "") + p.nome,
    sub: [codigosDaPeca(p), p.esp ? espStr(p.esp).replace(".", ",") + " mm" : ""].filter(Boolean).join(" · "),
    keys: [p.cod, p.codU].filter(Boolean).join(" "),
  }));
const optsMarcas = () => cad.marcas.map((m) => ({ value: m.nome })).sort(sortNome);
function optsModelos() {
  const m = norm(ordem.marca);
  const lista = cad.modelos.filter((c) => !m || !c.marca || norm(c.marca) === m);
  return [...new Map(lista.map((c) => [norm(c.nome) + "|" + (m ? "" : norm(c.marca)), { value: c.nome, sub: m ? "" : c.marca }])).values()].sort(sortNome);
}
const optsClientes = () => cad.clientes.map((c) => ({ value: c.nome, sub: c.email || "" })).sort(sortNome);
const optsVersoes = () => cad.versoes.map((c) => ({ value: c.nome })).sort(sortNome);
const optsVidroFab = () => cad.vidroFab.map((c) => ({ value: c.nome })).sort(sortNome);
const optsVidroMod = (fab) => () => {
  const f = norm(fab());
  return cad.vidroMod.filter((c) => !f || !c.fab || norm(c.fab) === f).map((c) => ({ value: c.nome, sub: f ? "" : c.fab })).sort(sortNome);
};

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
  if (ordemEls.prefixo) ordemEls.prefixo.placeholder = prefixoCarro(Object.assign({}, ordem, { prefixo: "" })) + " (automático)";
  ordemResumo.textContent = (ordem.cliente || "(sem cliente)") + " · " + (carro || "(sem veículo)") + "\nPrefixo do código: " + prefixoCarro(ordem) +
    (clienteEmail() ? "\nE-mail do cliente: " + clienteEmail() : "") +
    (falta.length ? "\nFalta preencher: " + falta.join(", ") + "." : "");
  ordemResumo.classList.toggle("ordem-falta", falta.length > 0);
  renderBatchCarro();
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
    // trocou a marca e o modelo digitado não é dela: limpa o modelo (a lista de modelos muda)
    if (k === "marca" && ordem.marca && ordem.modelo) {
      const daMarca = cad.modelos.some((c) => norm(c.nome) === norm(ordem.modelo) && norm(c.marca) === norm(ordem.marca));
      const deOutra = cad.modelos.some((c) => norm(c.nome) === norm(ordem.modelo) && c.marca && norm(c.marca) !== norm(ordem.marca));
      if (!daMarca && deOutra) { ordem.modelo = ordemEls.modelo.value = ""; saveOrdem(); renderOrdemResumo(); refreshCodePreviews(); }
    }
  });
});
if (ordemEls.cliente) attachCombo(ordemEls.cliente, optsClientes);
if (ordemEls.marca) attachCombo(ordemEls.marca, optsMarcas);
if (ordemEls.modelo) attachCombo(ordemEls.modelo, optsModelos);
if (ordemEls.versao) attachCombo(ordemEls.versao, optsVersoes);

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
  if (el("cad_templateVidro")) el("cad_templateVidro").value = cad.templateVidro || CODE_TEMPLATE_VIDRO_DEFAULT;
  cadTexto.checked = cad.textoNoDxf !== false;
}
el("btnCadSalvar").addEventListener("click", () => {
  Object.keys(CAD_TEXT).forEach((k) => { if (cadTextareas[k]) cad[k] = textToList(k, cadTextareas[k].value); });
  cad.template = cadTemplate.value.trim() || CODE_TEMPLATE_DEFAULT;
  if (el("cad_templateVidro")) cad.templateVidro = el("cad_templateVidro").value.trim() || CODE_TEMPLATE_VIDRO_DEFAULT;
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
el("btnCadPadrao").addEventListener("click", () => { cadTemplate.value = CODE_TEMPLATE_DEFAULT; if (el("cad_templateVidro")) el("cad_templateVidro").value = CODE_TEMPLATE_VIDRO_DEFAULT; });
el("btnCadAllsets").addEventListener("click", () => {
  const n = mesclarPadroesAllsets(cad);
  saveCad(); renderCad(); refreshDatalists();
  cadStatus.textContent = n ? n + " item(ns) da lista oficial da AllSets adicionados (peças e vidros)." : "A lista oficial da AllSets já estava toda no cadastro.";
});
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
const pecasResumo = el("pecasResumo");
const pecaSheet = el("pecaSheet");
const sheetBody = el("sheetBody");
const sheetTitle = el("sheetTitle");
const ESP_COMUNS = ["1", "2", "2.5"];

// peças da foto (geometria em cache: o mesmo objeto enquanto o desenho não muda)
function pieceCaches(holder) {
  if (!holder || !holder.vector) return [];
  if (holder._pcFor !== holder.vector) {
    holder._pc = splitPieces(holder.vector);
    holder._pcFor = holder.vector;
    holder._badge = [];
    holder._geoCache = [];
  }
  return holder._pc;
}
function piecesFromHolder(holder) {
  if (!holder || !holder.vector) return [];
  if (!holder.pieceInfo) holder.pieceInfo = [];
  return pieceCaches(holder).map((pc, i) => {
    if (!holder.pieceInfo[i]) holder.pieceInfo[i] = { peca: "", esp: "", lado: "", qtd: "1", espelhar: false, vidro: false, vfab: "", vmod: "", vmed: "", ignorar: false, espelharAuto: true };
    return { pc, info: holder.pieceInfo[i] };
  });
}
const pieceDone = (info) => !!info.ignorar || !!(String(info.peca || "").trim() && String(info.esp || "").trim() && info.lado);
function geoCached(holder, i, pc) {
  holder._geoCache = holder._geoCache || [];
  if (!holder._geoCache[i]) holder._geoCache[i] = pieceGeometry(pc, false);
  return holder._geoCache[i];
}

function infoPreview(info, o) {
  if (info.ignorar) return "Ignorada (não vai para o corte).";
  const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
  const lado = normLado(info.lado) || "U";
  const espelha = info.espelhar && LADO_OPOSTO[lado];
  const qA = espelha ? Math.ceil(qtd / 2) : qtd;
  // número real da peça (o mesmo que vai no envio), se a peça é da foto atual
  let nums = {}, i = -1;
  const h = typeof currentResult !== "undefined" ? currentResult : null;
  if (h && h.pieceInfo) { i = h.pieceInfo.indexOf(info); if (i >= 0) { try { nums = numeracaoAtual(h); } catch (e) { nums = {}; } } }
  let t = pieceCode(o, info, lado, qA, nums[i + "|" + lado]);
  if (espelha) t += "\n+ espelhada: " + pieceCode(o, info, LADO_OPOSTO[lado], Math.max(1, qtd - qA), nums[i + "|" + LADO_OPOSTO[lado]]);
  return t;
}

function mkField(labelText, input) {
  const w = document.createElement("label");
  w.className = "peca-field";
  const s = document.createElement("span");
  s.textContent = labelText;
  w.append(s, input);
  return w;
}

/* ---- número da peça: fica DENTRO da peça (no canto de cima à esquerda), não no canto da caixa ---- */
const ringOfCircle = (c) => Array.from({ length: 24 }, (_, k) => ({ x: c.cx + c.r * Math.cos((k * Math.PI) / 12), y: c.cy + c.r * Math.sin((k * Math.PI) / 12) }));
function badgeOf(holder, i, pc) {
  holder._badge = holder._badge || [];
  if (!holder._badge[i]) {
    const polys = [pc.dense, ...pc.holes.map((h) => (h.circle ? ringOfCircle(h.circle) : expandLoop(h.pts, 10)))];
    let b = null;
    try { b = Gravacao.pontoInterno(polys, [16, 12, 8], { x: pc.box.x0, y: pc.box.y0 }); } catch (e) { b = null; }
    holder._badge[i] = b || { x: (pc.box.x0 + pc.box.x1) / 2, y: (pc.box.y0 + pc.box.y1) / 2, r: 8, cabe: false };
  }
  return holder._badge[i];
}

// traços do código gravado de cada peça, em mm da foto (Y para baixo)
function gravacaoFotoStrokes(holder) {
  const out = [];
  if (cad.textoNoDxf === false || typeof Gravacao === "undefined") return out;
  const nums = numeracaoAtual(holder);
  piecesFromHolder(holder).forEach(({ pc, info }, i) => {
    if (info.ignorar || !String(info.peca || "").trim()) return; // peça sem nome ainda: sem código
    const geo = geoCached(holder, i, pc);
    const qtd = Math.max(1, parseInt(info.qtd, 10) || 1);
    const lado = normLado(info.lado) || "U";
    const qA = info.espelhar && LADO_OPOSTO[lado] ? Math.ceil(qtd / 2) : qtd;
    const g = gravacaoDe(geo, pieceCode(ordem, info, lado, qA, nums[i + "|" + lado]));
    if (!g) return;
    for (const st of g.strokes) out.push(st.map((p) => ({ x: pc.box.x0 + p.x, y: pc.box.y0 + geo.h - p.y })));
  });
  return out;
}

let gravTimer = null;
function scheduleGravacaoPreview() {
  clearTimeout(gravTimer);
  gravTimer = setTimeout(() => redrawOverlay(currentResult), 200);
}

// contornos + peça selecionada + código gravado (magenta) + números
function redrawOverlay(holder, semNumeros, semEixos) {
  if (!holder || !holder.vector || !holder.geo || typeof drawVectorOverlay !== "function") return;
  const k = holder.geo.pxPerMm;
  const ov = el("vectorOverlay");
  drawVectorOverlay(semEixos ? Object.assign({}, holder.vector, { axes: [] }) : holder.vector, k);
  const ctx = ov.getContext("2d");
  const items = piecesFromHolder(holder);
  const sel = holder.selPiece;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (!semNumeros && sel != null && items[sel]) {
    const pc = items[sel].pc;
    ctx.beginPath();
    for (const ring of [pc.dense, ...pc.holes.map((h) => (h.circle ? ringOfCircle(h.circle) : expandLoop(h.pts, 10)))]) {
      ring.forEach((p, j) => (j ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
      ctx.closePath();
    }
    ctx.fillStyle = "rgba(255, 212, 0, 0.28)";
    ctx.fill("evenodd");
    ctx.strokeStyle = "#ffd400";
    ctx.lineWidth = Math.max(4, ov.width / 300);
    ctx.stroke();
  }
  ctx.strokeStyle = "#e0005a"; // magenta: contrasta com o papelão claro
  ctx.lineWidth = Math.max(1.5, ov.width / 900);
  for (const st of gravacaoFotoStrokes(holder)) {
    ctx.beginPath();
    st.forEach((p, j) => (j ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
    ctx.stroke();
  }
  // o que a leitura por IA leu: ângulo junto da dobra, diâmetro junto do furo (ciano)
  {
    const fs = Math.max(12, ov.width / 90);
    ctx.font = "bold " + fs + "px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const rotulo = (t, x, y) => {
      const w = ctx.measureText(t).width + 8;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(x - w / 2, y - fs / 2 - 3, w, fs + 6);
      ctx.fillStyle = "#00e5ff";
      ctx.fillText(t, x, y);
    };
    for (const ln of holder.vector.lines || []) {
      if (!ln.angulo || ln.pts.length < 2) continue;
      const a = ln.pts[0], b = ln.pts[ln.pts.length - 1];
      rotulo(ln.angulo + "°", ((a.x + b.x) / 2) * k, ((a.y + b.y) / 2) * k);
    }
    for (const l of holder.vector.loops || []) {
      if (l.hole && l.diamLido && l.circle) rotulo("Ø" + String(l.diamLido).replace(".", ","), l.circle.cx * k, (l.circle.cy - l.circle.r - 6) * k);
    }
  }
  if (!semNumeros) {
    // o número tem que ser legível na TELA do celular (a imagem é reduzida): raio mínimo ~13 px de tela
    const shown = el("resultCanvas").getBoundingClientRect().width;
    const minRad = shown > 0 ? 13 / (shown / ov.width) : 24;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    items.forEach(({ pc, info }, i) => {
      const b = badgeOf(holder, i, pc);
      const rad = Math.max(b.r * k * 0.95, minRad);
      ctx.beginPath();
      ctx.arc(b.x * k, b.y * k, rad, 0, Math.PI * 2);
      ctx.fillStyle = i === sel ? "#ffd400" : "rgba(0,0,0,0.78)";
      ctx.fill();
      ctx.lineWidth = Math.max(2, rad / 7);
      ctx.strokeStyle = info.ignorar ? "#888" : pieceDone(info) ? "#35d68a" : "#ffffff";
      ctx.stroke();
      ctx.font = "bold " + Math.round(rad * (i >= 9 ? 1.05 : 1.25)) + "px Arial";
      ctx.fillStyle = i === sel ? "#000" : "#fff";
      ctx.fillText(String(i + 1), b.x * k, b.y * k + rad * 0.05);
    });
  }
  ctx.restore();
}

/* ---- resumo (lista) das peças ---- */
function renderSummary(holder) {
  const items = piecesFromHolder(holder);
  pecasList.innerHTML = "";
  const feitas = items.filter((x) => pieceDone(x.info)).length;
  pecasResumo.textContent = items.length + " peça(s) · " + feitas + " com dados completos. Toque numa peça na imagem (ou numa linha abaixo) para preencher.";
  items.forEach(({ pc, info }, i) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "peca-row" + (holder.selPiece === i ? " sel" : "") + (info.ignorar ? " ign" : "");
    const num = document.createElement("span");
    num.className = "peca-num";
    num.textContent = String(i + 1);
    const main = document.createElement("span");
    main.className = "peca-row-main";
    const nm = document.createElement("strong");
    nm.textContent = info.ignorar ? "(ignorada)" : (info.peca || "sem nome");
    const sub = document.createElement("small");
    sub.textContent = pc.box.w.toFixed(0) + " x " + pc.box.h.toFixed(0) + " mm" + (info.esp ? " · " + info.esp + " mm" : "") + (info.lado ? " · " + info.lado : "") + (info.qtd && info.qtd !== "1" ? " · qtd " + info.qtd : "");
    main.append(nm, sub);
    const st = document.createElement("span");
    st.className = "peca-st " + (pieceDone(info) ? "ok" : "pend");
    st.textContent = pieceDone(info) ? "✓" : "○";
    row.append(num, main, st);
    row.addEventListener("click", () => selectPiece(holder, i, true));
    pecasList.appendChild(row);
  });
}

/* ---- ficha da peça selecionada (painel fixo embaixo da tela) ---- */
function buildPieceForm(holder, i, pc, info) {
  const card = document.createElement("div");
  card.className = "peca-card";
  card._info = info;

  const nome = document.createElement("input");
  nome.className = "email-input"; nome.placeholder = "toque para ver a lista ou digite (ex.: coluna)"; nome.value = info.peca; nome.autocomplete = "off";
  const esp = document.createElement("input");
  esp.className = "email-input"; esp.setAttribute("list", "dl_esp"); esp.inputMode = "decimal"; esp.placeholder = "mm"; esp.value = info.esp; esp.autocomplete = "off";
  const lado = document.createElement("select");
  lado.className = "peca-select";
  const op0 = document.createElement("option"); op0.value = ""; op0.textContent = "— escolher —"; lado.appendChild(op0);
  LADOS.forEach((l) => { const op = document.createElement("option"); op.value = l.v; op.textContent = l.nome; lado.appendChild(op); });
  lado.value = normLado(info.lado);
  const qtd = document.createElement("input");
  qtd.className = "email-input"; qtd.type = "number"; qtd.min = "1"; qtd.step = "1"; qtd.inputMode = "numeric"; qtd.value = info.qtd;

  const espel = document.createElement("input"); espel.type = "checkbox"; espel.checked = info.espelhar;
  const espelL = document.createElement("label"); espelL.className = "vector-toggle"; espelL.append(espel, document.createTextNode(" Espelhar uma peça idêntica para o outro lado"));
  const vid = document.createElement("input"); vid.type = "checkbox"; vid.checked = info.vidro;
  const vidL = document.createElement("label"); vidL.className = "vector-toggle"; vidL.append(vid, document.createTextNode(" É peça de vidro (depende do fabricante)"));
  const ign = document.createElement("input"); ign.type = "checkbox"; ign.checked = info.ignorar;
  const ignL = document.createElement("label"); ignL.className = "vector-toggle"; ignL.append(ign, document.createTextNode(" Ignorar (não é peça)"));

  const vfab = document.createElement("input");
  vfab.className = "email-input"; vfab.placeholder = "fabricante do vidro"; vfab.value = info.vfab;
  const vmod = document.createElement("input");
  vmod.className = "email-input"; vmod.placeholder = "modelo do vidro"; vmod.value = info.vmod;
  const vidBox = document.createElement("div");
  vidBox.className = "peca-grid";
  const vmed = document.createElement("input");
  vmed.className = "email-input"; vmed.setAttribute("list", "dl_vmed"); vmed.inputMode = "decimal"; vmed.placeholder = "ex.: 16 ou 22"; vmed.value = info.vmed || ""; vmed.autocomplete = "off";
  vidBox.append(mkField("Fabricante do vidro", vfab), mkField("Modelo do vidro", vmod), mkField("Medida do vidro (mm)", vmed));

  const grid = document.createElement("div");
  grid.className = "peca-grid";
  const fNome = mkField("Peça", nome);
  fNome.classList.add("peca-field-full");
  grid.append(fNome, mkField("Espessura (mm)", esp), mkField("Lado", lado), mkField("Quantidade", qtd));

  const code = document.createElement("div");
  code.className = "peca-code";

  const sync = () => {
    info.peca = nome.value; info.esp = esp.value; info.lado = lado.value; info.qtd = qtd.value;
    info.vidro = vid.checked; info.vfab = vfab.value; info.vmod = vmod.value; info.vmed = vmed.value; info.ignorar = ign.checked;
    // regra: 2 ou mais peças com lado definido => espelha para o outro lado (dá pra desmarcar)
    if (info.espelharAuto) espel.checked = (parseInt(info.qtd, 10) || 1) >= 2 && !!LADO_OPOSTO[normLado(info.lado)];
    info.espelhar = espel.checked;
    espel.disabled = !LADO_OPOSTO[normLado(info.lado)];
    vidBox.classList.toggle("hidden", !info.vidro);
    card.classList.toggle("peca-ignorada", info.ignorar);
    code.textContent = infoPreview(info, ordem);
  };
  const changed = () => { sync(); renderSummary(holder); scheduleGravacaoPreview(); };
  // escolheu uma peça da lista oficial: já sugere o lado (L se for par, único se for única) e a espessura
  const daLista = () => {
    const it = findItem("pecas", nome.value);
    if (!it) return;
    // lado vazio ou que não serve para esta peça (peça única com L/R; peça par sem código de central com U)
    const naoServe = (it.lados === "U" && /^[LR]$/.test(lado.value)) || (it.lados === "LR" && lado.value === "U" && !it.codU);
    if (!lado.value || naoServe) lado.value = it.lados === "U" ? "U" : it.lados === "LR" ? "L" : "";
    if (!String(esp.value).trim() && it.esp) esp.value = it.esp;
  };
  nome.addEventListener("input", () => { daLista(); changed(); });
  [esp, qtd, vfab, vmod, vmed].forEach((x) => x.addEventListener("input", changed));
  [lado, vid, ign].forEach((x) => x.addEventListener("change", changed));
  espel.addEventListener("change", () => { info.espelharAuto = false; info.espelhar = espel.checked; changed(); });

  card.append(grid, espelL, vidL, vidBox, ignL, code);
  // listas com filtro (depois de montar o cartão: a lista aparece logo abaixo do campo)
  attachCombo(nome, optsPecas);
  attachCombo(vfab, optsVidroFab);
  attachCombo(vmod, optsVidroMod(() => vfab.value));
  sync();
  return card;
}

function renderSheet(holder) {
  const items = piecesFromHolder(holder);
  const i = holder.selPiece;
  if (i == null || !items[i]) { closeSheet(); return; }
  const { pc, info } = items[i];
  sheetTitle.textContent = "Peça " + (i + 1) + " de " + items.length + " · " + pc.box.w.toFixed(0) + " x " + pc.box.h.toFixed(0) + " mm" +
    (typeof crossesMatLogo === "function" && holder.geo && crossesMatLogo(pc.loop, holder.geo.profile) ? "  ⚠ borda sobre o logo do quadro" : "");
  sheetBody.innerHTML = "";
  sheetBody.appendChild(buildPieceForm(holder, i, pc, info));
  el("sheetPrev").disabled = i === 0;
  el("sheetNext").disabled = i === items.length - 1;
  el("sheetCopy").disabled = i === 0;
  pecaSheet.classList.remove("hidden");
  document.body.style.paddingBottom = pecaSheet.offsetHeight + 16 + "px";
}
function closeSheet() {
  if (pecaSheet) pecaSheet.classList.add("hidden");
  document.body.style.paddingBottom = "";
  if (currentResult && currentResult.selPiece != null) { currentResult.selPiece = null; redrawOverlay(currentResult); renderSummary(currentResult); }
}
function selectPiece(holder, i, rolar) {
  holder.selPiece = i;
  renderSheet(holder);
  renderSummary(holder);
  redrawOverlay(holder);
  if (rolar) requestAnimationFrame(() => revealPiece(holder, i));
}
// rola a página para a peça ficar visível na parte de cima da tela (acima do painel)
function revealPiece(holder, i) {
  const pc = pieceCaches(holder)[i];
  const cv = el("resultCanvas");
  if (!pc || !cv.height) return;
  const r = cv.getBoundingClientRect(), k = holder.geo.pxPerMm;
  const cy = r.top + ((((pc.box.y0 + pc.box.y1) / 2) * k) / cv.height) * r.height;
  document.body.style.paddingBottom = pecaSheet.offsetHeight + 16 + "px";
  const alvo = (window.innerHeight - pecaSheet.offsetHeight) / 2;
  if (Math.abs(cy - alvo) > 6) window.scrollBy({ top: cy - alvo, behavior: "smooth" });
}

// toque na imagem: seleciona a peça que está embaixo do dedo
function pieceAtEvent(ev) {
  const holder = currentResult;
  if (!holder || !holder.vector || !holder.geo) return -1;
  const cv = el("resultCanvas"), r = cv.getBoundingClientRect(), k = holder.geo.pxPerMm;
  const mx = (((ev.clientX - r.left) * cv.width) / r.width) / k, my = (((ev.clientY - r.top) * cv.height) / r.height) / k;
  let best = -1, ba = Infinity;
  pieceCaches(holder).forEach((pc, i) => {
    if (mx < pc.box.x0 || mx > pc.box.x1 || my < pc.box.y0 || my > pc.box.y1) return;
    if (!vecInside({ x: mx, y: my }, pc.dense)) return;
    const a = pc.box.w * pc.box.h;
    if (a < ba) { ba = a; best = i; }
  });
  return best;
}
el("resultCanvas").parentElement.addEventListener("click", (ev) => {
  const i = pieceAtEvent(ev);
  if (i >= 0) selectPiece(currentResult, i, true);
});
el("sheetPrev").addEventListener("click", () => { if (currentResult && currentResult.selPiece > 0) selectPiece(currentResult, currentResult.selPiece - 1, true); });
el("sheetNext").addEventListener("click", () => { const h = currentResult; if (h && h.selPiece < pieceCaches(h).length - 1) selectPiece(h, h.selPiece + 1, true); });
el("sheetClose").addEventListener("click", closeSheet);
el("sheetCopy").addEventListener("click", () => {
  const h = currentResult;
  if (!h || !h.selPiece) return;
  const it = piecesFromHolder(h), a = it[h.selPiece - 1].info, b = it[h.selPiece].info;
  b.esp = a.esp; b.vidro = a.vidro; b.vfab = a.vfab; b.vmod = a.vmod;
  renderSheet(h); renderSummary(h); scheduleGravacaoPreview();
});
el("sheetEspAll").addEventListener("click", () => {
  const h = currentResult;
  if (!h || h.selPiece == null) return;
  const it = piecesFromHolder(h), e = it[h.selPiece].info.esp;
  if (!String(e || "").trim()) { alert("Preencha a espessura desta peça primeiro."); return; }
  it.forEach((x) => { if (!x.info.ignorar) x.info.esp = e; });
  renderSheet(h); renderSummary(h); scheduleGravacaoPreview();
});
// o painel some quando a tela de resultado some (guardar no lote, refazer, nova foto)
new MutationObserver(() => { if (el("step-result").classList.contains("hidden")) { if (currentResult) currentResult.selPiece = null; closeSheet(); } })
  .observe(el("step-result"), { attributes: true, attributeFilter: ["class"] });

function refreshCodePreviews() {
  const h = currentResult;
  if (!h || !h.vector) return;
  const c = sheetBody && sheetBody.querySelector(".peca-code");
  if (c && h.selPiece != null) {
    const it = piecesFromHolder(h);
    if (it[h.selPiece]) c.textContent = infoPreview(it[h.selPiece].info, ordem);
  }
  scheduleGravacaoPreview();
}

// chamados por app.js
function onPiecesReady(holder) {
  if (holder !== currentResult) return;
  const items = piecesFromHolder(holder);
  if (holder.selPiece != null && !items[holder.selPiece]) holder.selPiece = null;
  pecasBox.classList.toggle("hidden", items.length === 0);
  renderSummary(holder);
  redrawOverlay(holder);
  if (holder.selPiece != null) renderSheet(holder);
}
function onPiecesClear() {
  if (pecasList) pecasList.innerHTML = "";
  if (pecasBox) pecasBox.classList.add("hidden");
  if (pecaSheet) pecaSheet.classList.add("hidden");
  document.body.style.paddingBottom = "";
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

/* ---- pasta do carro: todas as fotos guardadas são do carro da ordem atual ---- */
const carroTexto = (o) => [o.marca, o.modelo, o.versao, o.ano].filter((s) => String(s || "").trim()).join(" ");
// nome da pasta (e do .zip): MARCA_MODELO_VERSAO_ANO_PREFIXO, sem acento nem caractere proibido
function pastaCarro(o) {
  const base = sanitizeCode([carroTexto(o) || "CARRO SEM NOME", prefixoCarro(o)].join(" ")).replace(/[^A-Z0-9.]+/g, "_").replace(/^_+|_+$/g, "");
  return base || "CARRO";
}
function renderBatchCarro() {
  const p = el("batchCarro");
  if (!p || typeof batch === "undefined") return;
  const n = batch.length;
  const pecas = batch.reduce((a, b) => a + (b.pieces ? b.pieces.filter((x) => !x.info.ignorar).length : 0), 0);
  p.textContent = "Pasta do carro: " + (carroTexto(ordem) || "(carro ainda não preenchido na etapa 0)") + (ordem.cliente ? " · cliente " + ordem.cliente : "") +
    "\n" + n + " foto(s)" + (pecas ? " · " + pecas + " peça(s) vetorizada(s)" : "") + " — vão juntas, numa pasta só: " + pastaCarro(ordem);
  p.classList.toggle("ordem-falta", !carroTexto(ordem));
}

// items: [{ name, blob, dxf, svg, errPct, pieces }]
// modo "tudo" = fotos + arquivos de corte (DXF por peça) + resumo; modo "fotos" = só as fotos do carro
async function ordemPackage(items, modo) {
  learnOrdem();
  const so = modo === "fotos";
  const o = ordem;
  const pasta = pastaCarro(o);
  const pref = prefixoCarro(o);
  const carro = carroTexto(o);
  const files = [];
  const rows = [["codigo", "cliente", "marca", "modelo", "versao", "ano", "peca", "lado", "espessura_mm", "quantidade", "vidro_fabricante", "vidro_modelo", "vidro_medida_mm", "espelho_de", "foto", "peca_na_foto", "largura_mm", "altura_mm"]];
  const fotoNomes = [];
  const all = [];
  const nF = items.length;
  for (let fi = 0; fi < nF; fi++) {
    const it = items[fi];
    const foto = await fotoJpeg(it.blob);
    // o nome da foto já diz de que carro é e qual é (1 de 3, 2 de 3...)
    const fotoNome = pref + "_foto_" + (fi + 1) + "de" + nF + "." + foto.ext;
    fotoNomes.push(fotoNome);
    files.push({ name: pasta + "/fotos/" + fotoNome, blob: foto.blob });
    if (so) continue;
    if (it.pieces && it.pieces.length) it.pieces.forEach((p, i) => all.push({ fi, i, p }));
    else if (it.dxf) {
      // foto sem divisão por peça (vetorização antiga): manda o desenho inteiro
      files.push({ name: pasta + "/corte_dxf/" + fotoNome.replace(/\.(png|jpg)$/, "_completo.dxf"), blob: new Blob([it.dxf]) });
    }
  }
  const dateStr = new Date().toLocaleDateString("pt-BR");
  const stamp = fileStamp(new Date());
  if (so) {
    const leia = "MoldeFlat - fotos dos moldes\r\n\r\nCliente: " + (o.cliente || "-") + "\r\nVeículo: " + (carro || "-") + "\r\nPrefixo do código: " + pref +
      (o.obs ? "\r\nObs.: " + o.obs : "") + "\r\n\r\n" + nF + " foto(s) do MESMO carro (já corrigidas: sem perspectiva, em escala real):\r\n" +
      fotoNomes.map((f) => "  - " + f).join("\r\n") + "\r\n\r\nGerado em " + dateStr + ".\r\n";
    files.push({ name: pasta + "/LEIA-ME.txt", blob: new Blob([leia], { type: "text/plain" }) });
    const avisos = [];
    const falta = ["cliente", "marca", "modelo", "ano"].filter((k) => !String(o[k] || "").trim());
    if (falta.length) avisos.push("Ordem sem " + falta.join(", ") + ".");
    return {
      files, avisos, cortes: [],
      zipName: pasta + "_fotos_" + stamp + ".zip",
      subject: "Fotos dos moldes - " + (o.cliente ? o.cliente + " - " : "") + (carro || "veículo não informado") + " - " + nF + " foto(s) - " + dateStr,
      body: "Cliente: " + (o.cliente || "-") + "\nVeículo: " + (carro || "-") + "\nPrefixo do código: " + pref + (o.obs ? "\nObs.: " + o.obs : "") +
        "\n\n" + nF + " foto(s) do mesmo carro, na pasta " + pasta + "/fotos:\n" + fotoNomes.map((f) => "- " + f).join("\n") +
        "\n\nFotos já corrigidas (sem perspectiva, em escala real).\n\nGerado pelo MoldeFlat em " + dateStr + ".",
    };
  }
  const cortes = exportarTodas(all, o);
  let semDados = 0;
  for (const f of cortes) {
    files.push({ name: pasta + "/corte_dxf/" + f.code + ".dxf", blob: new Blob([f.dxf]) });
    if (!f.info.peca || !f.info.esp || !normLado(f.info.lado)) semDados++;
    rows.push([f.code, o.cliente, o.marca, o.modelo, o.versao, o.ano, f.info.peca, f.lado, espStr(f.info.esp), f.qtd,
      f.info.vidro ? f.info.vfab : "", f.info.vidro ? f.info.vmod : "", f.info.vidro ? espStr(f.info.vmed) : "", f.espelhoDe, fotoNomes[f.fi], f.num, f.w.toFixed(1), f.h.toFixed(1)]);
  }
  const csv = "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
  files.push({ name: pasta + "/resumo.csv", blob: new Blob([csv], { type: "text/csv" }) });

  const totalPecas = cortes.reduce((a, c) => a + c.qtd, 0);
  const subject = "Moldes " + (o.cliente ? o.cliente + " - " : "") + (carro || "veículo não informado") + " - " + nF + " foto(s), " + cortes.length + " arquivo(s) de corte - " + dateStr;
  const lines = cortes.map((c) => "- " + c.code + "  (" + [c.info.peca || "peça sem nome", c.lado === "U" ? "" : c.lado, c.info.esp ? espStr(c.info.esp) + " mm" : "", c.qtd > 1 ? "qtd " + c.qtd : "",
    c.info.vidro ? "vidro " + [c.info.vfab, c.info.vmod, c.info.vmed ? c.info.vmed + " mm" : ""].filter(Boolean).join(" ") : "", c.espelhoDe ? "espelho de " + c.espelhoDe : ""].filter(Boolean).join(", ") + ")");
  const body = "Cliente: " + (o.cliente || "-") + "\nVeículo: " + (carro || "-") + "\nPrefixo do código: " + prefixoCarro(o) + (o.obs ? "\nObs.: " + o.obs : "") +
    "\n\nArquivos de corte (" + cortes.length + " DXF, " + totalPecas + " peça(s) no total):\n" + (lines.join("\n") || "(nenhuma peça identificada)") +
    "\n\nNo anexo, pasta " + pasta + ": corte_dxf (um DXF por peça, em mm reais, contorno na camada CONTORNO" +
    (cad.textoNoDxf !== false ? ", código gravado dentro de cada peça na camada GRAVACAO" : "") + "), fotos (" + nF + " foto(s) do mesmo carro) e resumo.csv." +
    "\n\nGerado pelo MoldeFlat em " + dateStr + ".";
  const zipName = pasta + "_completo_" + stamp + ".zip";
  const avisos = [];
  const aDefinir = [...new Set(cortes.filter((c) => /XXXX/.test(c.code)).map((c) => c.info.peca))];
  if (aDefinir.length) avisos.push("Peça(s) com código ainda a definir na lista (sai XXXX no código): " + aDefinir.join(", ") + ".");
  const falta = ["cliente", "marca", "modelo", "ano"].filter((k) => !String(o[k] || "").trim());
  if (falta.length) avisos.push("Ordem sem " + falta.join(", ") + ".");
  if (semDados) avisos.push(semDados + " arquivo(s) de corte sem nome da peça, espessura ou lado.");
  const semLista = [...new Set(cortes.filter((c) => c.info.peca && ordemNaLista(c.info.peca) === 999).map((c) => c.info.peca))];
  if (semLista.length) avisos.push("Peça(s) fora da lista oficial (a numeração fica no fim): " + semLista.join(", ") + ".");
  return { files, subject, body, zipName, avisos, cortes };
}

// DXF da FOTO INTEIRA (botão "Baixar DXF" da tela de resultado) com o código gravado em cada peça,
// na posição em que a peça está na foto. Os DXF por peça (com espelho) vão no e-mail / .zip.
function dxfFotoComGravacao(holder) {
  const base = holder && holder.vector && holder.vector.dxf;
  if (!base || cad.textoNoDxf === false || typeof Gravacao === "undefined") return base;
  const matH = holder.geo.outH / holder.geo.pxPerMm;
  const L = [];
  for (const st of gravacaoFotoStrokes(holder)) {
    L.push("0", "POLYLINE", "8", "GRAVACAO", "62", "3", "66", "1", "70", "0");
    for (const p of st) L.push("0", "VERTEX", "8", "GRAVACAO", "10", p.x.toFixed(3), "20", (matH - p.y).toFixed(3), "30", "0.0");
    L.push("0", "SEQEND", "8", "GRAVACAO");
  }
  return L.length ? addGravacaoLayer(base, L) : base;
}

// ---- exportações com a FOTO de fundo ----
// JPG: a foto corrigida com os contornos (verde), furos (vermelho) e o código gravado (magenta) desenhados em cima.
function fotoComLinhasCanvas(holder) {
  const src = holder.canvas;
  const out = document.createElement("canvas");
  out.width = src.width; out.height = src.height;
  const ctx = out.getContext("2d");
  ctx.drawImage(src, 0, 0);
  const sel = holder.selPiece;
  holder.selPiece = null;
  redrawOverlay(holder, true, true); // sem números e sem as linhas azuis de eixo de simetria
  ctx.drawImage(el("vectorOverlay"), 0, 0);
  holder.selPiece = sel;
  redrawOverlay(holder);
  return out;
}
// Só a área do quadro (sem a faixa da régua de 100 mm embaixo): os cantos da imagem = cantos da MOLDURA do DXF
function fotoSoQuadro(holder) {
  const { outW, outH } = holder.geo;
  if (holder.canvas.height === outH) return holder.canvas;
  const c = document.createElement("canvas");
  c.width = outW; c.height = outH;
  c.getContext("2d").drawImage(holder.canvas, 0, 0);
  return c;
}
// JPG "sem unidade": cabeçalho JFIF com unidade 0 e densidade 1:1. Assim o AutoCAD não usa um DPI
// da imagem para calcular o tamanho dela: no IMAGEATTACH, largura = fator de escala (em mm).
async function jpegSemDpi(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const jfif = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[3] === 0xe0 &&
    b[6] === 0x4a && b[7] === 0x46 && b[8] === 0x49 && b[9] === 0x46 && b[10] === 0;
  if (jfif) {
    b[13] = 0; b[14] = 0; b[15] = 1; b[16] = 0; b[17] = 1;
    return new Blob([b], { type: "image/jpeg" });
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  return new Blob([b.subarray(0, 2), app0, b.subarray(2)], { type: "image/jpeg" });
}
// Script do AutoCAD: anexa foto.jpg com o canto de baixo à esquerda em 0,0, largura W mm, atrás do desenho.
function scriptAnexarFoto(W) {
  return ["_.-IMAGEATTACH", '"foto.jpg"', "0,0", W.toFixed(4), "0", "_.DRAWORDER", "_L", "", "_B", "_.ZOOM", "_E", ""].join("\r\n");
}
// SVG: foto embutida + contornos e código como vetores (abre no Inkscape, Illustrator, CorelDRAW e no navegador)
function svgComFoto(holder) {
  const k = holder.geo.pxPerMm, W = holder.geo.outW / k, H = holder.geo.outH / k;
  const url = fotoSoQuadro(holder).toDataURL("image/jpeg", 0.85);
  let svg = holder.vector.svg.replace(/#000000/g, "#18ff6d").replace("<svg ", '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ');
  const i = svg.indexOf(">", svg.indexOf("<svg")) + 1;
  svg = svg.slice(0, i) + '\n  <image id="FOTO" x="0" y="0" width="' + W.toFixed(3) + '" height="' + H.toFixed(3) + '" href="' + url + '" xlink:href="' + url + '"/>' + svg.slice(i);
  const g = gravacaoFotoStrokes(holder).map((st) => '    <path d="M' + st.map((p) => p.x.toFixed(2) + " " + p.y.toFixed(2)).join(" L") + '" fill="none" stroke="#e0005a" stroke-width="0.35"/>').join("\n");
  return svg.replace(/<\/svg>\s*$/, '  <g id="GRAVACAO">\n' + g + "\n  </g>\n</svg>\n");
}
el("btnFotoLinhas").addEventListener("click", () => {
  const h = currentResult;
  if (!h || !h.vector) return;
  fotoComLinhasCanvas(h).toBlob((b) => b && triggerDownload(b, "molde_" + fileStamp(new Date()) + "_com_contornos.jpg"), "image/jpeg", 0.9);
});
el("btnSvgFoto").addEventListener("click", () => {
  const h = currentResult;
  if (!h || !h.vector) return;
  triggerDownload(new Blob([svgComFoto(h)], { type: "image/svg+xml" }), "molde_" + fileStamp(new Date()) + "_com_foto.svg");
});

// DXF + foto (.zip): o DXF não guarda a foto dentro dele; manda os dois juntos e diz como encaixar.
// O DXF já está na mesma escala e origem da foto (canto de baixo à esquerda = 0,0; 1 unidade = 1 mm).
el("btnDxfFotoZip").addEventListener("click", async () => {
  const h = currentResult;
  if (!h || !h.vector) return;
  const k = h.geo.pxPerMm, W = h.geo.outW / k, H = h.geo.outH / k, mmPx = 1 / k;
  const foto = await jpegSemDpi(await new Promise((res) => fotoSoQuadro(h).toBlob(res, "image/jpeg", 0.92)));
  const nota = "DXF + FOTO DE FUNDO (MoldeFlat)\r\n\r\n" +
    "molde.dxf        - contornos, furos e o código gravado (camada GRAVACAO), em mm.\r\n" +
    "                   Camada MOLDURA (cinza): a borda do quadro e os 4 marcadores dos cantos = a borda da foto.\r\n" +
    "foto.jpg         - a foto corrigida (sem perspectiva), na mesma escala do DXF.\r\n" +
    "anexar_foto.scr  - script do AutoCAD que põe a foto no lugar certo sozinho.\r\n\r\n" +
    "JEITO MAIS FÁCIL (AutoCAD):\r\n" +
    "  1) EXTRAIA o .zip para uma pasta (não abra direto de dentro do .zip).\r\n" +
    "  2) Abra molde.dxf dessa pasta.\r\n" +
    "  3) Arraste anexar_foto.scr para dentro da janela do desenho (ou comando SCRIPT e escolha o arquivo).\r\n" +
    "     A foto entra em 0,0, com " + W.toFixed(1).replace(".", ",") + " mm de largura, atrás do desenho.\r\n" +
    "  Conferência: os quadrados brancos da foto têm que cair dentro dos quadrados cinza da MOLDURA.\r\n\r\n" +
    "Se preferir fazer à mão (AutoCAD, BricsCAD, DraftSight, ZWCAD):\r\n" +
    "  1) Abra molde.dxf.\r\n" +
    "  2) Comando IMAGEATTACH (ou Inserir > Referência de imagem) e escolha foto.jpg.\r\n" +
    "  3) Ponto de inserção: 0,0  (canto de baixo à esquerda da foto = canto de baixo à esquerda da MOLDURA).\r\n" +
    "  4) Escala: a foto tem que ficar com " + W.toFixed(1).replace(".", ",") + " x " + H.toFixed(1).replace(".", ",") + " mm (" + mmPx.toFixed(6).replace(".", ",") + " mm por pixel).\r\n" +
    "     No AutoCAD o fator de escala do IMAGEATTACH é a LARGURA da imagem: digite " + W.toFixed(3) + ".\r\n" +
    "  5) Rotação: 0. Mande a imagem para trás (DRAWORDER) se ela cobrir o desenho.\r\n\r\n" +
    "Ajuste fino (o jeito mais preciso): comando ALIGN (ALINHAR) na imagem, com 2 pares de pontos:\r\n" +
    "  centro do marcador de um canto na foto -> cruz do mesmo marcador na MOLDURA, e o mesmo com o\r\n" +
    "  marcador do canto OPOSTO (na diagonal). Responda SIM para escalar. Não use a régua de 100 mm:\r\n" +
    "  ela é curta e um erro de clique de 1 mm nela vira 10 mm no quadro inteiro.\r\n\r\n" +
    "Foto: " + h.geo.outW + " x " + h.geo.outH + " pixels.\r\n";
  const zip = await buildZip([
    { name: "molde.dxf", blob: new Blob([dxfFotoComGravacao(h)]) },
    { name: "foto.jpg", blob: foto },
    { name: "anexar_foto.scr", blob: new Blob([scriptAnexarFoto(W)]) },
    { name: "LEIA-ME.txt", blob: new Blob([nota]) },
  ]);
  triggerDownload(zip, "molde_" + fileStamp(new Date()) + "_dxf_com_foto.zip");
});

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
