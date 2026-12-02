/* ------------------------------------------------------------------ *
 * Gravação do código DENTRO da peça (DXF).
 *
 * - Fonte de traço simples (linha única, sem contorno de letra): a CNC grava/risca
 *   passando uma vez por cada traço. Não depende de fonte instalada no CAD/CAM.
 * - Posição e tamanho automáticos: procura o maior bloco de texto que cabe dentro
 *   da peça (fora dos furos, com folga da borda), na horizontal ou na vertical,
 *   em 1, 2 ou 3 linhas, e centraliza no meio da área livre.
 *
 * Coordenadas em mm, eixo Y para CIMA (o mesmo do DXF).
 * ------------------------------------------------------------------ */
(function (root) {
  // grade 4 x 6 (largura x altura de maiúscula), avanço de 5 por caractere
  const O = [[1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]];
  const P = [[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]];
  const GLYPHS = {
    A: [[[0, 0], [0, 4], [2, 6], [4, 4], [4, 0]], [[0, 3], [4, 3]]],
    B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
    C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
    D: [[[0, 0], [0, 6], [2, 6], [4, 4], [4, 2], [2, 0], [0, 0]]],
    E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]],
    F: [[[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]],
    G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2, 3]]],
    H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
    I: [[[1, 6], [3, 6]], [[2, 6], [2, 0]], [[1, 0], [3, 0]]],
    J: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1]]],
    K: [[[0, 0], [0, 6]], [[4, 6], [0, 2]], [[1, 3], [4, 0]]],
    L: [[[0, 6], [0, 0], [4, 0]]],
    M: [[[0, 0], [0, 6], [2, 3], [4, 6], [4, 0]]],
    N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
    O: [O],
    P: [P],
    Q: [O, [[2, 2], [4, 0]]],
    R: [P, [[2, 3], [4, 0]]],
    S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
    T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
    U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
    V: [[[0, 6], [2, 0], [4, 6]]],
    W: [[[0, 6], [1, 0], [2, 3], [3, 0], [4, 6]]],
    X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
    Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
    Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
    0: [O, [[4, 5], [0, 1]]],
    1: [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
    2: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
    3: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]], [[1, 3], [3, 3]]],
    4: [[[3, 0], [3, 6], [0, 2], [4, 2]]],
    5: [[[4, 6], [0, 6], [0, 3], [3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
    6: [[[3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
    7: [[[0, 6], [4, 6], [1, 0]]],
    8: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
    9: [[[4, 3], [1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0]]],
    "-": [[[1, 3], [3, 3]]],
    ".": [[[1.6, 0], [2.4, 0], [2.4, 0.8], [1.6, 0.8], [1.6, 0]]],
    ",": [[[2, 0.8], [2, 0], [1.4, -1]]],
    _: [[[0, -0.6], [4, -0.6]]],
    "/": [[[0, 0], [4, 6]]],
    "+": [[[2, 1], [2, 5]], [[0, 3], [4, 3]]],
    "(": [[[3, 6], [2, 5], [2, 1], [3, 0]]],
    ")": [[[1, 6], [2, 5], [2, 1], [1, 0]]],
    " ": [],
  };
  const ADV = 5, CAP = 6, LINE_GAP = 0.6; // entrelinha = 60% da altura da letra

  const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const glyph = (ch) => GLYPHS[ch] || [[[0, 0], [4, 0], [4, 6], [0, 6], [0, 0]]]; // caractere sem desenho: caixinha

  // divide o código em n linhas, quebrando em hífens, com comprimentos parecidos
  function splitLines(text, n) {
    if (n <= 1) return [text];
    const parts = text.split(/(?<=-)/); // mantém o hífen no fim de cada pedaço
    if (parts.length < n) return null;
    const total = text.length;
    const lines = [];
    let cur = "";
    for (let i = 0; i < parts.length; i++) {
      const restantes = n - lines.length;
      const alvo = (total - lines.join("").length) / restantes;
      if (cur && restantes > 1 && cur.length + parts[i].length / 2 > alvo) { lines.push(cur); cur = ""; }
      cur += parts[i];
    }
    lines.push(cur);
    return lines.length === n ? lines : null;
  }

  // máscara de "dentro da peça" (regra par-ímpar: furos ficam fora) por varredura de linhas
  function buildMask(polys, x0, y0, W, H, g) {
    const m = new Uint8Array(W * H);
    const edges = [];
    for (const P of polys) for (let i = 0; i < P.length; i++) edges.push([P[i], P[(i + 1) % P.length]]);
    for (let r = 0; r < H; r++) {
      const y = y0 + (r + 0.5) * g;
      const xs = [];
      for (const [a, b] of edges) {
        if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / g - 0.5)), c1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / g - 0.5));
        for (let c = c0; c <= c1; c++) m[r * W + c] = 1;
      }
    }
    return m;
  }

  // posição (canto) onde cabe um retângulo w x h células, mais perto de (cx, cy); null se não cabe
  function fitRect(S, W, H, w, h, cx, cy) {
    if (w > W || h > H || w < 1 || h < 1) return null;
    const full = w * h;
    let best = null, bd = Infinity;
    for (let r = 0; r + h <= H; r++) {
      for (let c = 0; c + w <= W; c++) {
        const s = S[(r + h) * (W + 1) + c + w] - S[r * (W + 1) + c + w] - S[(r + h) * (W + 1) + c] + S[r * (W + 1) + c];
        if (s !== full) continue;
        const d = (c + w / 2 - cx) ** 2 + (r + h / 2 - cy) ** 2;
        if (d < bd) { bd = d; best = { c, r }; }
      }
    }
    return best;
  }

  /**
   * polys: [ [{x,y}...], ... ] contorno externo + furos (y para cima).
   * Devolve { strokes: [[{x,y}...]...], altura, vertical, linhas } ou null se não couber nem com letra mínima.
   */
  function placeCode(polys, text, opts) {
    opts = opts || {};
    const minH = opts.minH || 2.5, maxH = opts.maxH || 30;
    text = semAcento(text).toUpperCase();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys[0]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const g = Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 350); // tamanho da célula (mm)
    const W = Math.ceil((x1 - x0) / g) + 1, H = Math.ceil((y1 - y0) / g) + 1;
    const mask = buildMask(polys, x0, y0, W, H, g);
    const S = new Float64Array((W + 1) * (H + 1));
    let sx = 0, sy = 0, n = 0;
    for (let r = 0; r < H; r++) {
      let row = 0;
      for (let c = 0; c < W; c++) {
        const v = mask[r * W + c];
        row += v;
        S[(r + 1) * (W + 1) + c + 1] = S[r * (W + 1) + c + 1] + row;
        if (v) { sx += c; sy += r; n++; }
      }
    }
    if (!n) return null;
    const cx = sx / n, cy = sy / n; // centro da área da peça

    // folga da borda: 30% da altura da letra (mín. 1,5 mm)
    const margem = (h) => Math.max(3, 0.5 * h); // folga da borda: meia letra (mín. 3 mm)
    let best = null;
    for (let nl = 1; nl <= 3; nl++) {
      const lines = splitLines(text, nl);
      if (!lines) continue;
      const maxLen = Math.max(...lines.map((l) => l.length));
      const bw = (maxLen * ADV - (ADV - 4)) / CAP;        // largura do bloco / altura da letra
      const bh = nl + (nl - 1) * LINE_GAP;                 // altura do bloco / altura da letra
      for (const vertical of [false, true]) {
        const cells = (h) => {
          const m = margem(h);
          const a = Math.ceil((bw * h + 2 * m) / g), b = Math.ceil((bh * h + 2 * m) / g);
          return vertical ? [b, a] : [a, b];
        };
        const fits = (h) => { const [a, b] = cells(h); return fitRect(S, W, H, a, b, cx, cy); };
        if (!fits(minH)) continue;
        let lo = minH, hi = maxH;
        if (fits(hi)) lo = hi;
        else for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
        // prefere a horizontal quando a diferença é pequena (mais fácil de ler)
        const score = lo * (vertical ? 0.9 : 1) * (nl === 1 ? 1 : nl === 2 ? 0.96 : 0.9);
        if (!best || score > best.score) best = { score, h: lo, vertical, lines, bw, bh };
      }
    }
    if (!best) return null;

    // tamanho "bonito": no máximo 80% do que cabe, arredondado para 0,5 mm
    const h = Math.max(minH, Math.floor(Math.min(best.h * 0.8, maxH) * 2) / 2);
    const [a, b] = (() => { const m = margem(h); const A = Math.ceil((best.bw * h + 2 * m) / g), B = Math.ceil((best.bh * h + 2 * m) / g); return best.vertical ? [B, A] : [A, B]; })();
    let pos = fitRect(S, W, H, a, b, cx, cy);
    if (!pos) return null;
    // centraliza na parte mais "folgada" da peça: cresce a moldura em volta do texto enquanto couber
    let lo = 0, hi = Math.ceil(Math.max(W, H) / 2);
    while (lo < hi) {
      const e = Math.ceil((lo + hi + 1) / 2);
      if (fitRect(S, W, H, a + 2 * e, b + 2 * e, cx, cy)) lo = e; else hi = e - 1;
    }
    if (lo > 0) { const p2 = fitRect(S, W, H, a + 2 * lo, b + 2 * lo, cx, cy); pos = { c: p2.c + lo, r: p2.r + lo }; }
    const bx = x0 + (pos.c + a / 2) * g, by = y0 + (pos.r + b / 2) * g; // centro do bloco
    const s = h / CAP;
    const blockW = best.bw * h, blockH = best.bh * h;
    const strokes = [];
    best.lines.forEach((line, li) => {
      const lw = (line.length * ADV - (ADV - 4)) * s;
      // texto local: origem no centro do bloco, y para cima; linha 0 em cima
      const ox = -lw / 2, oy = blockH / 2 - (li + 1) * h - li * LINE_GAP * h;
      for (let k = 0; k < line.length; k++) {
        for (const st of glyph(line[k])) {
          strokes.push(st.map(([gx, gy]) => {
            const lx = ox + (k * ADV + gx) * s, ly = oy + gy * s;
            // vertical: gira 90° (lê de baixo para cima)
            return best.vertical ? { x: bx - ly, y: by + lx } : { x: bx + lx, y: by + ly };
          }));
        }
      }
    });
    return { strokes, altura: h, vertical: best.vertical, linhas: best.lines.length, largura: blockW };
  }

  // fora da peça (quando nem a letra mínima cabe dentro): embaixo, à esquerda
  function placeBelow(polys, text, h) {
    text = semAcento(text).toUpperCase();
    let x0 = Infinity, y0 = Infinity;
    for (const p of polys[0]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); }
    const s = h / CAP, strokes = [];
    for (let k = 0; k < text.length; k++) {
      for (const st of glyph(text[k])) strokes.push(st.map(([gx, gy]) => ({ x: x0 + (k * ADV + gx) * s, y: y0 - 2 * h + gy * s })));
    }
    return { strokes, altura: h, vertical: false, linhas: 1, fora: true };
  }

  /**
   * Ponto DENTRO da peça, o mais perto possível de `alvo`, com folga de pelo menos `r` mm em volta
   * (usado para colocar o número da peça sobre a própria peça). Tenta os raios da lista, do maior
   * para o menor; se nenhum cabe, devolve o ponto interno mais folgado. polys: contorno + furos.
   */
  function pontoInterno(polys, raios, alvo) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys[0]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const g = Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 300);
    const W = Math.ceil((x1 - x0) / g) + 1, H = Math.ceil((y1 - y0) / g) + 1;
    const mask = buildMask(polys, x0, y0, W, H, g);
    const S = new Float64Array((W + 1) * (H + 1));
    for (let r = 0; r < H; r++) {
      let row = 0;
      for (let c = 0; c < W; c++) { row += mask[r * W + c]; S[(r + 1) * (W + 1) + c + 1] = S[r * (W + 1) + c + 1] + row; }
    }
    const tx = (alvo.x - x0) / g, ty = (alvo.y - y0) / g;
    for (const r of raios) {
      const n = Math.max(1, Math.ceil((2 * r) / g));
      const pos = fitRect(S, W, H, n, n, tx, ty);
      if (pos) return { x: x0 + (pos.c + n / 2) * g, y: y0 + (pos.r + n / 2) * g, r, cabe: true };
    }
    // não coube nem o menor: usa o ponto interno mais folgado (cresce o quadrado até não caber mais)
    let n = 1, pos = fitRect(S, W, H, 1, 1, tx, ty);
    if (!pos) return null;
    for (let m = 2; m < Math.max(W, H); m++) { const q = fitRect(S, W, H, m, m, tx, ty); if (!q) break; n = m; pos = q; }
    return { x: x0 + (pos.c + n / 2) * g, y: y0 + (pos.r + n / 2) * g, r: (n * g) / 2, cabe: false };
  }

  const api = { placeCode, placeBelow, pontoInterno, GLYPHS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Gravacao = api;
})(typeof window !== "undefined" ? window : globalThis);
