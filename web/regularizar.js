/* ------------------------------------------------------------------ *
 * Geometria "estilo João": transforma o contorno traçado da foto (tremido) em retas, arcos de
 * raio redondo e R3 em todo canto vivo — o que o João desenha à mão no AutoCAD.
 *
 * Port para JavaScript do Regularize.cs do ALLCAD (AllSets), mantendo as regras e tolerâncias:
 *  - trecho entre dois cantos: reta (desvio até 1,8 mm ou 1,5% do comprimento, máx. 3 mm);
 *    um arco (1,4 mm, raio arredondado para R5/10/15/…/1000; arco < 6° vira reta); senão
 *    retas primeiro + arcos tangentes entre elas (biarcos);
 *  - ruído do papel: dentes de fita/emenda (< 25 mm) não são canto; degraus < 6 mm somem;
 *  - cantos refinados: cada reta reajustada por mínimos quadrados, canto no cruzamento das retas;
 *  - R3 em todo canto vivo (≥ 12°); onde R3 não cabe, R2; onde nem R2 cabe, conta como "sem raio";
 *  - recorte que é basicamente um retângulo vira retângulo perfeito com cantos arredondados;
 *  - furo redondo: diâmetro arredondado para o padrão Ø8/10/12/13/16/18.
 *
 * Entrada em mm com Y para BAIXO (como o resto do MoldeFlat); por dentro roda em Y para cima
 * (convenção do DXF, bulge positivo = anti-horário) e converte na saída.
 * ------------------------------------------------------------------ */
(function (root) {
  "use strict";

  const TOL = { line: 1.8, arc: 1.4, cornerDeg: 35, fillet: 3, filletMin: 2, filletMinDeg: 12, minJog: 6, straight: 0.9, outlineArc: 1.2 };
  const NICE = [3, 5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 70, 75, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000];
  const HOLE_STD = [8, 10, 12, 13, 16, 18];
  const st = { chainTol: 4.0, chainMinPts: 24, chainDepth: 4, smallFillets: 0, sharpLeft: 0 };

  const P = (x, y) => ({ x, y });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const dir = (a, b) => { const d = Math.max(1e-12, dist(a, b)); return P((b.x - a.x) / d, (b.y - a.y) / d); };
  const rotV = (v, a) => P(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a));
  const rot = (p, c, a) => { const x = p.x - c.x, y = p.y - c.y; return P(c.x + x * Math.cos(a) - y * Math.sin(a), c.y + x * Math.sin(a) + y * Math.cos(a)); };
  const turn = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) * 180) / Math.PI;
  const isArc = (p) => Math.abs(p.Bu) > 1e-9;
  const mean = (a, f) => a.reduce((s, q) => s + f(q), 0) / a.length;

  const tanStart = (p) => { const u = dir(p.S, p.E); return isArc(p) ? rotV(u, -2 * Math.atan(p.Bu)) : u; };
  const tanEnd = (p) => { const u = dir(p.S, p.E); return isArc(p) ? rotV(u, 2 * Math.atan(p.Bu)) : u; };
  function primLength(p) {
    const c = dist(p.S, p.E);
    if (!isArc(p)) return c;
    const th = 4 * Math.atan(Math.abs(p.Bu));
    return (c / (2 * Math.sin(th / 2))) * th;
  }
  function arcGeom(p) {
    const th = 4 * Math.atan(p.Bu), ch = dist(p.S, p.E), r = ch / (2 * Math.sin(Math.abs(th) / 2));
    const m = P((p.S.x + p.E.x) / 2, (p.S.y + p.E.y) / 2), u = dir(p.S, p.E), nrm = P(-u.y, u.x);
    const h = r * Math.cos(Math.abs(th) / 2), sgn = th > 0 ? 1 : -1;
    return { c: P(m.x + nrm.x * h * sgn, m.y + nrm.y * h * sgn), r, th };
  }
  // pontos do arco a→b com "bulge" bu (inclui as duas pontas)
  function bulgeArc(a, b, bu) {
    if (Math.abs(bu) < 1e-9) return [a, b];
    const g = arcGeom({ S: a, E: b, Bu: bu });
    const a0 = Math.atan2(a.y - g.c.y, a.x - g.c.x), n = Math.max(4, Math.ceil(Math.abs(g.th) / (Math.PI / 45)));
    const out = [];
    for (let k = 0; k <= n; k++) out.push(P(g.c.x + g.r * Math.cos(a0 + (g.th * k) / n), g.c.y + g.r * Math.sin(a0 + (g.th * k) / n)));
    out[0] = a; out[n] = b;
    return out;
  }
  function trimEnd(p, t) {
    if (!isArc(p)) { const u = dir(p.S, p.E); p.E = P(p.E.x - u.x * t, p.E.y - u.y * t); return p.E; }
    const g = arcGeom(p), phi = (t / g.r) * Math.sign(g.th);
    p.E = rot(p.E, g.c, -phi); p.Bu = Math.tan((g.th - phi) / 4);
    return p.E;
  }
  function trimStart(p, t) {
    if (!isArc(p)) { const u = dir(p.S, p.E); p.S = P(p.S.x + u.x * t, p.S.y + u.y * t); return p.S; }
    const g = arcGeom(p), phi = (t / g.r) * Math.sign(g.th);
    p.S = rot(p.S, g.c, phi); p.Bu = Math.tan((g.th - phi) / 4);
    return p.S;
  }

  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    if (L < 1e-12) return dist(p, a);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
    return dist(p, P(a.x + t * dx, a.y + t * dy));
  }
  function polyDist(l, p) { let m = Infinity; for (let i = 1; i < l.length; i++) m = Math.min(m, segDist(p, l[i - 1], l[i])); return m; }
  function intersect(a, b, c, d) {
    const r1x = b.x - a.x, r1y = b.y - a.y, r2x = d.x - c.x, r2y = d.y - c.y, den = r1x * r2y - r1y * r2x;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c.x - a.x) * r2y - (c.y - a.y) * r2x) / den;
    return P(a.x + t * r1x, a.y + t * r1y);
  }
  function proj(l, p) { const u = dir(l[0], l[1]), t = (p.x - l[0].x) * u.x + (p.y - l[0].y) * u.y; return P(l[0].x + u.x * t, l[0].y + u.y * t); }
  const signedArea = (l) => { let a = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; a += p.x * q.y - q.x * p.y; }); return a / 2; };

  function resample(pts, closed, step) {
    const src = closed ? pts.concat([pts[0]]) : pts;
    const o = [src[0]];
    let carry = 0;
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1], b = src[i], L = dist(a, b);
      let pos = step - carry;
      while (pos <= L) { const t = pos / L; o.push(P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)); pos += step; }
      carry = L - (pos - step);
    }
    if (closed) { if (dist(o[o.length - 1], o[0]) < step * 0.5) o.pop(); }
    else if (dist(o[o.length - 1], src[src.length - 1]) > 1e-6) o.push(src[src.length - 1]);
    return o;
  }
  function smooth(l, closed, it) {
    for (let k = 0; k < it; k++) {
      const n = l.length, o = [];
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) { o.push(l[i]); continue; }
        const a = l[(i - 1 + n) % n], b = l[i], c = l[(i + 1) % n];
        o.push(P((a.x + 2 * b.x + c.x) / 4, (a.y + 2 * b.y + c.y) / 4));
      }
      l = o;
    }
    return l;
  }

  /* ---------------- cantos ---------------- */
  function corners(p) {
    const n = p.length, w = 4, ang = new Array(n);
    for (let i = 0; i < n; i++) ang[i] = turn(dir(p[(i - w + n) % n], p[i]), dir(p[i], p[(i + w) % n]));
    const res = [];
    for (let i = 0; i < n; i++) {
      if (ang[i] < TOL.cornerDeg) continue;
      let max = true;
      for (let k = -w; k <= w && max; k++) if (k !== 0 && ang[(i + k + n) % n] > ang[i]) max = false;
      if (max && (res.length === 0 || i - res[res.length - 1] > w)) res.push(i);
    }
    if (res.length > 1 && res[0] + n - res[res.length - 1] <= w) res.pop();
    return res;
  }
  // dente de fita/emenda = dois cantos juntos numa borda que, 30 mm antes e depois, é reta
  function noiseCornersOut(p, cs) {
    const n = p.length;
    const span = (s, e) => { const seg = []; for (let i = s; i !== e; i = (i + 1) % n) seg.push(p[i]); seg.push(p[e]); return seg; };
    let changed = true;
    while (changed && cs.length >= 2) {
      changed = false;
      for (let k = 0; k < cs.length && !changed; k++) {
        const a = cs[k], b = cs[(k + 1) % cs.length], gap = (b - a + n) % n;
        if (gap === 0 || gap > 25) continue;
        const seg = span((a - 30 + n) % n, (b + 30) % n);
        if (seg.length < 40) continue;
        const md = Math.max(...seg.map((q) => segDist(q, seg[0], seg[seg.length - 1])));
        if (md <= 3.5) { cs = cs.filter((c) => c !== a && c !== b); changed = true; }
      }
    }
    for (let k = cs.length - 1; k >= 0 && cs.length > 2; k--) {
      const c = cs[k], seg = span((c - 30 + n) % n, (c + 30) % n);
      if (Math.max(...seg.map((q) => segDist(q, seg[0], seg[seg.length - 1]))) <= 1.5) cs.splice(k, 1);
    }
    return cs.slice().sort((x, y) => x - y);
  }

  /* ---------------- ajuste de retas e arcos ---------------- */
  function maxDev(p, i0, i1) {
    let md = 0, mi = (i0 + i1) >> 1;
    for (let i = i0 + 1; i < i1; i++) { const d = segDist(p[i], p[i0], p[i1]); if (d > md) { md = d; mi = i; } }
    return { md, mi };
  }
  function tryArc(p, i0, i1) {
    const n = i1 - i0 + 1;
    let mx = 0, my = 0;
    for (let i = i0; i <= i1; i++) { mx += p[i].x; my += p[i].y; }
    mx /= n; my /= n;
    let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (let i = i0; i <= i1; i++) {
      const u = p[i].x - mx, v = p[i].y - my;
      suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
    }
    const det = suu * svv - suv * suv;
    if (Math.abs(det) < 1e-9) return null;
    const r1 = 0.5 * (suuu + suvv), r2 = 0.5 * (svvv + svuu);
    const uc = (r1 * svv - r2 * suv) / det, vc = (r2 * suu - r1 * suv) / det;
    let R = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
    if (R < 2 || R > 3000) return null;
    const chord = dist(p[i0], p[i1]);
    for (const nr of NICE) if (Math.abs(nr - R) <= Math.max(0.06 * R, 0.6) && nr * 2 >= chord) { R = nr; break; }
    const S = p[i0], E = p[i1], M = p[(i0 + i1) >> 1];
    const side = (E.x - S.x) * (M.y - S.y) - (E.y - S.y) * (M.x - S.x);
    if (chord < 1e-6) return null;
    const half = Math.asin(Math.min(1, chord / (2 * R)));
    const sagMinor = R - Math.sqrt(Math.max(0, R * R - (chord * chord) / 4));
    const mDist = segDist(M, S, E);
    const theta = mDist > sagMinor * 1.5 + 0.5 && mDist > R * 0.9 ? 2 * Math.PI - 2 * half : 2 * half;
    if (theta < Math.PI && sagMinor < 2.5 && chord < 60) return null; // arco curto e quase plano = ondulação do papel
    const bu = Math.tan(theta / 4) * (side > 0 ? -1 : 1);
    const cand = { S, E, Bu: bu };
    const arcPts = bulgeArc(S, E, bu);
    for (let i = i0; i <= i1; i++) if (polyDist(arcPts, p[i]) > TOL.arc) return null;
    return cand;
  }
  function fit(p, i0, i1) {
    const src = p.slice(i0, i1 + 1);
    if (i1 - i0 < 2) return [{ S: p[i0], E: p[i1], Bu: 0, Src: src }];
    const { md, mi } = maxDev(p, i0, i1);
    if (md <= TOL.line) return [{ S: p[i0], E: p[i1], Bu: 0, Src: src }];
    if (i1 - i0 >= 6) { const arc = tryArc(p, i0, i1); if (arc) { arc.Src = src; return [arc]; } }
    const k = mi <= i0 || mi >= i1 ? (i0 + i1) >> 1 : mi;
    return fit(p, i0, k).concat(fit(p, k, i1));
  }

  // tangente local (mínimos quadrados sobre ~±12 pontos)
  function tangentAt(p, i) {
    let a = Math.max(0, i - 12), b = Math.min(p.length - 1, i + 12);
    if (i === 0) b = Math.min(p.length - 1, 25);
    if (i === p.length - 1) a = Math.max(0, p.length - 26);
    const s = p.slice(a, b + 1), mx = mean(s, (q) => q.x), my = mean(s, (q) => q.y);
    let sxx = 0, syy = 0, sxy = 0;
    for (const q of s) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    let t = P(Math.cos(th), Math.sin(th));
    const d = dir(p[a], p[b]);
    if (t.x * d.x + t.y * d.y < 0) t = P(-t.x, -t.y);
    return t;
  }
  function arcTangent(a, t, b) { const c = P(b.x - a.x, b.y - a.y), al = Math.atan2(t.x * c.y - t.y * c.x, t.x * c.x + t.y * c.y); return { S: a, E: b, Bu: Math.abs(al) < 1e-6 ? 0 : Math.tan(al / 2) }; }
  function arcTangentEnd(a, b, t) { const c = P(b.x - a.x, b.y - a.y), al = Math.atan2(c.x * t.y - c.y * t.x, c.x * t.x + c.y * t.y); return { S: a, E: b, Bu: Math.abs(al) < 1e-6 ? 0 : Math.tan(al / 2) }; }
  // biarco clássico: dois arcos, tangentes a t0 em a, a t1 em b e entre si
  function biarc(a, t0, b, t1) {
    const v = P(b.x - a.x, b.y - a.y), t = P(t0.x + t1.x, t0.y + t1.y);
    const vt = v.x * t.x + v.y * t.y, vv = v.x * v.x + v.y * v.y, den = 2 * (1 - (t0.x * t1.x + t0.y * t1.y));
    let d;
    if (Math.abs(den) < 1e-9) { const vt1 = v.x * t1.x + v.y * t1.y; if (Math.abs(vt1) < 1e-9) return null; d = vv / (4 * vt1); }
    else d = (-vt + Math.sqrt(vt * vt + den * vv)) / den;
    if (!(d > 0) || Number.isNaN(d)) return null;
    const m = P((a.x + d * t0.x + (b.x - d * t1.x)) / 2, (a.y + d * t0.y + (b.y - d * t1.y)) / 2);
    return [arcTangent(a, t0, m), arcTangentEnd(m, b, t1)];
  }
  function evalBiarc(p, i0, i1, t0, t1) {
    const two = biarc(p[i0], t0, p[i1], t1);
    if (!two) return null;
    const tess = two.flatMap((a) => bulgeArc(a.S, a.E, a.Bu));
    const ds = [];
    let mx = 0, wi = -1;
    for (let i = i0 + 1; i < i1; i += 2) { const d = polyDist(tess, p[i]); ds.push(d); if (d > mx) { mx = d; wi = i; } }
    if (!ds.length) return { p90: 0, mx: 0, wi };
    ds.sort((a, b) => a - b);
    return { p90: ds[Math.floor(ds.length * 0.9)], mx, wi };
  }
  function biarcFit(p, i0, i1, t0, t1, out, depth) {
    const two = biarc(p[i0], t0, p[i1], t1);
    let worst = 0, p90 = 0, wi = -1;
    if (two) {
      const tess = two.flatMap((a) => bulgeArc(a.S, a.E, a.Bu)), ds = [];
      for (let i = i0 + 1; i < i1; i++) { const d = polyDist(tess, p[i]); ds.push(d); if (d > worst) { worst = d; wi = i; } }
      if (ds.length) { ds.sort((a, b) => a - b); p90 = ds[Math.floor(ds.length * 0.9)]; }
    }
    if (two && ((p90 <= st.chainTol && worst <= 2 * st.chainTol) || i1 - i0 < st.chainMinPts || depth > st.chainDepth)) { out.push(...two); return; }
    if (wi < 0) wi = (i0 + i1) >> 1;
    wi = Math.max(i0 + 5, Math.min(i1 - 5, wi));
    const tm0 = tangentAt(p, wi);
    let tm = tm0, bs = Infinity;
    for (let a = -15; a <= 15; a++) {
      const u = rotV(tm0, (a * Math.PI) / 180), A = evalBiarc(p, i0, wi, t0, u), B = A && evalBiarc(p, wi, i1, u, t1);
      if (!A || !B) continue;
      const sc = Math.max(A.p90, B.p90) + 0.25 * Math.max(A.mx, B.mx);
      if (sc < bs) { bs = sc; tm = u; }
    }
    biarcFit(p, i0, wi, t0, tm, out, depth + 1);
    biarcFit(p, wi, i1, tm, t1, out, depth + 1);
  }

  // trechos retos (≥ minLen mm) dentro de uma curva
  function straightStretches(s, minLen) {
    const o = [], n = s.length;
    let i = 0;
    while (i < n - 2) {
      let j = i + 2;
      while (j < n - 1) { if (maxDev(s, i, j + 1).md > TOL.straight) break; j++; }
      if (dist(s[i], s[j]) >= minLen) { o.push([i, j]); i = j; } else i += 2;
    }
    return o;
  }
  function curveBetween(s, a, b, t0, t1) {
    let res = [];
    const arc = b - a >= 6 ? tryArc(s, a, b) : null;
    if (arc) res.push(arc);
    else {
      st.chainTol = TOL.outlineArc; st.chainMinPts = 12; st.chainDepth = 5;
      biarcFit(s, a, b, t0, t1, res, 0);
    }
    for (const c of res) {
      const ch = dist(c.S, c.E), sag = (Math.abs(c.Bu) * ch) / 2;
      if (sag < Math.max(0.4, 0.004 * ch) || (4 * Math.atan(Math.abs(c.Bu)) < (6 * Math.PI) / 180 && sag < 3)) c.Bu = 0;
    }
    return res;
  }
  // duas retas alinhadas com um trecho ondulado curto no meio (fita, emenda) viram uma reta só
  function bridgeStraights(pr) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < pr.length && !changed; i++) {
        if (isArc(pr[i]) || !pr[i].Src) continue;
        let between = 0;
        for (let j = i + 1; j < pr.length; j++) {
          const b = pr[j];
          if (!isArc(b) && b.Src) {
            if (j === i + 1 || between > 60) break;
            const a = pr[i];
            if (turn(dir(a.S, a.E), dir(b.S, b.E)) > 5) break;
            const pts = [a.E, b.S];
            for (let k = i + 1; k < j; k++) { pts.push(pr[k].S, pr[k].E); if (isArc(pr[k])) pts.push(...bulgeArc(pr[k].S, pr[k].E, pr[k].Bu)); }
            if (pts.some((q) => segDist(q, a.S, b.E) > 3.0)) break;
            const m = { S: a.S, E: b.E, Bu: 0, Src: a.Src.concat(b.Src) };
            pr.splice(i, j - i + 1, m);
            changed = true;
            break;
          }
          between += primLength(b);
        }
      }
    }
    return pr;
  }
  // um trecho entre dois cantos
  function fitSmooth(p, i0, i1) {
    const src = p.slice(i0, i1 + 1);
    if (i1 - i0 < 2) return [{ S: p[i0], E: p[i1], Bu: 0, Src: src }];
    const { md: dev } = maxDev(p, i0, i1), chord = dist(p[i0], p[i1]);
    // borda longa e quase reta é reta (papel abaulado): 1,5% do comprimento, até 3 mm
    if (dev <= Math.min(3.0, Math.max(TOL.line, 0.015 * chord))) return [{ S: p[i0], E: p[i1], Bu: 0, Src: src }];
    if (i1 - i0 >= 6) {
      const arc = tryArc(p, i0, i1);
      if (arc) {
        if (4 * Math.atan(Math.abs(arc.Bu)) < (6 * Math.PI) / 180 && dev <= 3) return [{ S: p[i0], E: p[i1], Bu: 0, Src: src }];
        arc.Src = src;
        return [arc];
      }
    }
    if (dist(p[i0], p[i1]) < 40 || src.length < 20) return fit(p, i0, i1);
    // como o João: primeiro as retas (≥ 50 mm), depois cada curva entre duas retas em arcos tangentes a elas
    const straight = straightStretches(src, 50), res = [];
    let last = 0, tPrev = null;
    for (let k = 0; k <= straight.length; k++) {
      const a = last, b = k < straight.length ? straight[k][0] : src.length - 1;
      if (b - a >= 2) {
        const t0 = tPrev || tangentAt(src, a), t1 = k < straight.length ? dir(src[straight[k][0]], src[straight[k][1]]) : tangentAt(src, b);
        res.push(...curveBetween(src, a, b, t0, t1));
      } else if (b > a) res.push({ S: src[a], E: src[b], Bu: 0 });
      if (k < straight.length) {
        const s0 = straight[k][0], s1 = straight[k][1];
        res.push({ S: src[s0], E: src[s1], Bu: 0, Src: src.slice(s0, s1 + 1) });
        tPrev = dir(src[s0], src[s1]);
        last = s1;
      }
    }
    return bridgeStraights(res);
  }

  function mergeLines(pr, closed) {
    let changed = true;
    while (changed && pr.length > 2) {
      changed = false;
      const lim = closed ? pr.length : pr.length - 1;
      for (let i = 0; i < lim; i++) {
        const a = pr[i], b = pr[(i + 1) % pr.length];
        if (isArc(a) || isArc(b)) continue;
        if (turn(dir(a.S, a.E), dir(b.S, b.E)) > 8) continue;
        if (segDist(a.E, a.S, b.E) > TOL.line) continue;
        const m = { S: a.S, E: b.E, Bu: 0, Src: (a.Src || []).concat(b.Src || []) };
        const j = (i + 1) % pr.length;
        pr[i] = m; pr.splice(j, 1);
        changed = true;
        break;
      }
    }
    return pr;
  }
  // linha curta entre duas retas cuja remoção (estender as vizinhas até se encontrarem) move o contorno < 1,8 mm
  function removeJogs(pr, closed) {
    let changed = true;
    while (changed && pr.length > 3) {
      changed = false;
      for (let i = 0; i < pr.length; i++) {
        if (!closed && (i === 0 || i === pr.length - 1)) continue;
        const j = pr[i];
        if (isArc(j) || dist(j.S, j.E) > TOL.minJog) continue;
        const a = pr[(i - 1 + pr.length) % pr.length], b = pr[(i + 1) % pr.length];
        if (isArc(a) || isArc(b)) continue;
        let x = intersect(a.S, a.E, b.S, b.E);
        const near = Math.max(TOL.line * 1.5, 1.2 * dist(j.S, j.E));
        if (!x || dist(x, j.S) > near || dist(x, j.E) > near) {
          if (turn(dir(a.S, a.E), dir(b.S, b.E)) > 10 || segDist(j.S, a.S, b.E) > TOL.line) continue;
          x = P((j.S.x + j.E.x) / 2, (j.S.y + j.E.y) / 2);
        }
        a.E = x; b.S = x;
        pr.splice(i, 1);
        changed = true;
        break;
      }
    }
    return pr;
  }
  // cada reta reajustada por mínimos quadrados nos pontos traçados; o canto fica onde as retas vizinhas se cruzam
  function refineCorners(pr) {
    const n = pr.length, fitL = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const a = pr[i];
      if (isArc(a) || !a.Src || a.Src.length < 8) continue;
      const s = a.Src.slice(3, a.Src.length - 3), mx = mean(s, (q) => q.x), my = mean(s, (q) => q.y);
      let sxx = 0, syy = 0, sxy = 0;
      for (const q of s) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      fitL[i] = [P(mx, my), P(mx + Math.cos(th), my + Math.sin(th))];
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = pr[i], B = pr[j], V = A.E;
      let X = null;
      if (fitL[i] && fitL[j]) {
        const t = turn(dir(fitL[i][0], fitL[i][1]), dir(fitL[j][0], fitL[j][1]));
        X = Math.min(t, 180 - t) < 5 ? proj(fitL[i], V) : intersect(fitL[i][0], fitL[i][1], fitL[j][0], fitL[j][1]);
      } else if (fitL[i]) X = proj(fitL[i], V);
      else if (fitL[j]) X = proj(fitL[j], V);
      if (X && dist(X, V) < 6) { A.E = X; B.S = X; }
    }
  }
  // R3 em todo canto vivo; onde não cabe, R2; senão conta "sem raio"
  function addFillets(pr, closed) {
    const o = pr.map((x) => ({ S: x.S, E: x.E, Bu: x.Bu })), n = o.length, fil = new Array(n).fill(null), lim = closed ? n : n - 1;
    for (let i = 0; i < lim; i++) {
      const A = o[i], B = o[(i + 1) % n], dA = tanEnd(A), dB = tanStart(B), th = turn(dA, dB);
      if (th < TOL.filletMinDeg || th > 170) continue;
      let t = TOL.fillet * Math.tan((th * Math.PI) / 360);
      if (t > 0.45 * primLength(A) || t > 0.45 * primLength(B)) {
        t = TOL.filletMin * Math.tan((th * Math.PI) / 360);
        if (t > 0.45 * primLength(A) || t > 0.45 * primLength(B)) { st.sharpLeft++; continue; }
        st.smallFillets++;
      }
      const nE = trimEnd(A, t), nS = trimStart(B, t), cross = dA.x * dB.y - dA.y * dB.x;
      fil[i] = { S: nE, E: nS, Bu: Math.tan((th * Math.PI) / 720) * (cross > 0 ? 1 : -1) };
    }
    const res = [];
    for (let i = 0; i < n; i++) { res.push(o[i]); if (fil[i]) res.push(fil[i]); }
    return res;
  }

  // contorno fechado em mm (Y para cima) -> primitivas (reta/arco) em sequência
  function runClosed(pts) {
    let p = resample(pts, true, 1.0);
    if (p.length < 4) return null;
    p = smooth(p, true, 2);
    let cs = noiseCornersOut(p, corners(p));
    if (!cs.length) { // sem canto: parte nos dois pontos mais distantes (furo redondo / mancha)
      let a = 0, b = 0, md = 0;
      for (let i = 0; i < p.length; i++) { const d = dist(p[0], p[i]); if (d > md) { md = d; b = i; } }
      md = 0;
      for (let i = 0; i < p.length; i++) { const d = dist(p[b], p[i]); if (d > md) { md = d; a = i; } }
      cs = [Math.min(a, b), Math.max(a, b)];
    }
    const sh = cs[0], q = p.slice(sh).concat(p.slice(0, sh));
    const c2 = cs.map((c) => (c - sh + p.length) % p.length).sort((x, y) => x - y);
    c2.push(q.length);
    q.push(q[0]);
    let prims = [];
    for (let k = 0; k + 1 < c2.length; k++) prims.push(...fitSmooth(q, c2[k], c2[k + 1]));
    prims = mergeLines(prims, true);
    prims = removeJogs(prims, true);
    prims = mergeLines(prims, true);
    refineCorners(prims);
    prims = mergeLines(removeJogs(prims, true), true);
    return prims; // ainda sem os raios dos cantos (addFillets) — o desvio é medido assim
  }

  /* ---------------- recorte retangular ---------------- */
  function minRectAngle(p) {
    const area = (deg) => {
      const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of p) { const x = q.x * c + q.y * s, y = -q.x * s + q.y * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return (x1 - x0) * (y1 - y0);
    };
    let best = 0, ba = Infinity;
    for (let d = 0; d < 90; d += 1) { const a = area(d); if (a < ba) { ba = a; best = d; } }
    for (let d = best - 1; d <= best + 1; d += 0.1) { const a = area(d); if (a < ba) { ba = a; best = d; } }
    return best;
  }
  // recorte que é basicamente um retângulo -> retângulo perfeito com cantos arredondados (R3 ou o raio redondo que encaixa)
  function rectHole(ptsUp, tol) {
    const p = resample(ptsUp, true, 1.0);
    const ang = (minRectAngle(p) * Math.PI) / 180, cs = Math.cos(ang), sn = Math.sin(ang);
    const prims = runClosed(ptsUp);
    if (!prims) return null;
    const toL = (q) => P(q.x * cs + q.y * sn, -q.x * sn + q.y * cs), toW = (q) => P(q.x * cs - q.y * sn, q.x * sn + q.y * cs);
    const l = p.map(toL);
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const q of l) { bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x); by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y); }
    const minSide = Math.min(bx1 - bx0, by1 - by0);
    let axisX = 0, axisY = 0;
    for (const pr of prims) {
      if (isArc(pr)) continue;
      const L = dist(pr.S, pr.E);
      if (L < 0.45 * minSide) continue;
      const la = Math.atan2(pr.E.y - pr.S.y, pr.E.x - pr.S.x) - ang;
      let dg = Math.abs((((la * 180) / Math.PI) % 90 + 90) % 90);
      dg = Math.min(dg, 90 - dg);
      if (dg > 12) return null;
      const rel = Math.abs((((la * 180) / Math.PI) % 180 + 180) % 180);
      if (rel < 45 || rel > 135) axisX++; else axisY++;
    }
    if (axisX < 2 && axisY < 2) return null;
    const xs = l.map((q) => q.x).sort((a, b) => a - b), ys = l.map((q) => q.y).sort((a, b) => a - b);
    const lo = Math.floor(xs.length * 0.02), hi = xs.length - 1 - lo;
    const x0 = xs[lo], x1 = xs[hi], y0 = ys[lo], y1 = ys[hi], w = x1 - x0, h = y1 - y0;
    if (w < 6 || h < 6) return null;
    const area = Math.abs(signedArea(l)), rEst = Math.sqrt(Math.max(0, w * h - area) / (4 - Math.PI)), rMax = Math.min(w, h) / 2 - 0.01;
    const cands = [TOL.fillet];
    const nice = NICE.filter((v) => v <= rMax).sort((a, b) => Math.abs(a - rEst) - Math.abs(b - rEst))[0];
    if (nice && nice > TOL.fillet) cands.push(nice);
    let r = TOL.fillet, bestP90 = Infinity, bestMax = 0;
    for (const rc of cands) {
      const devs = [];
      for (const q of l) {
        let d;
        if (q.x > x0 + rc && q.x < x1 - rc) d = Math.min(Math.abs(q.y - y0), Math.abs(q.y - y1));
        else if (q.y > y0 + rc && q.y < y1 - rc) d = Math.min(Math.abs(q.x - x0), Math.abs(q.x - x1));
        else {
          const cx = q.x < (x0 + x1) / 2 ? x0 + rc : x1 - rc, cy = q.y < (y0 + y1) / 2 ? y0 + rc : y1 - rc;
          d = Math.abs(dist(q, P(cx, cy)) - rc);
        }
        devs.push(d);
      }
      devs.sort((a, b) => a - b);
      const p90 = devs[Math.floor(devs.length * 0.9)];
      if (p90 < bestP90) { bestP90 = p90; bestMax = devs[devs.length - 1]; r = rc; }
    }
    if (bestP90 > tol || bestMax > 4 * tol) return null;
    const b = Math.tan(Math.PI / 8);
    const V = [P(x0 + r, y0), P(x1 - r, y0), P(x1, y0 + r), P(x1, y1 - r), P(x1 - r, y1), P(x0 + r, y1), P(x0, y1 - r), P(x0, y0 + r)].map(toW);
    return { V, B: [0, b, 0, b, 0, b, 0, b], r };
  }

  /* ---------------- API (entrada/saída em mm, Y para baixo) ---------------- */
  const up = (pts) => pts.map((q) => P(q.x, -q.y));
  function primsToPts(prims) {
    // volta para Y para baixo: o bulge troca de sinal (mesma convenção do restante do app)
    return prims.map((pr) => ({ x: pr.S.x, y: -pr.S.y, bulge: isArc(pr) ? -pr.Bu : 0 })).map((q) => (q.bulge ? q : { x: q.x, y: q.y }));
  }
  function maxDeviation(prims, ptsUp) {
    const tess = [];
    for (const pr of prims) { const a = bulgeArc(pr.S, pr.E, pr.Bu); a.pop(); tess.push(...a); }
    tess.push(tess[0]);
    const step = Math.max(1, Math.floor(ptsUp.length / 600));
    let m1 = 0;
    for (let i = 0; i < ptsUp.length; i += step) m1 = Math.max(m1, polyDist(tess, ptsUp[i]));
    return m1;
  }

  /**
   * Contorno externo: dense = pontos em mm (Y para baixo). Devolve { pts: [{x,y,bulge?}], devMax, sharpLeft, smallFillets, linhas, arcos }
   * ou null se não deu para regularizar.
   */
  function regularizarContorno(dense, opts) {
    opts = opts || {};
    st.sharpLeft = 0; st.smallFillets = 0;
    const d = up(dense);
    const base = runClosed(d);
    if (!base || base.length < 3) return null;
    // o desvio é medido ANTES dos raios dos cantos: o R3 de propósito arredonda a ponta (até ~2 mm num canto agudo)
    const dev = maxDeviation(base, d);
    const prims = opts.fillets === false ? base : addFillets(base, true);
    return {
      pts: primsToPts(prims),
      devMax: dev,
      sharpLeft: st.sharpLeft, smallFillets: st.smallFillets,
      linhas: prims.filter((p) => !isArc(p)).length, arcos: prims.filter(isArc).length,
    };
  }
  // recorte (janela) que não é redondo: retângulo perfeito se for, senão retas+arcos com R3
  function regularizarRecorte(dense) {
    const d = up(dense);
    const rc = rectHole(d, 1.6);
    if (rc) {
      const prims = rc.V.map((v, i) => ({ S: v, E: rc.V[(i + 1) % rc.V.length], Bu: rc.B[i] }));
      return { pts: primsToPts(prims), retangulo: true, raio: rc.r, devMax: maxDeviation(prims, d) };
    }
    const r = regularizarContorno(dense);
    return r ? Object.assign(r, { retangulo: false }) : null;
  }
  // diâmetro do furo para o padrão (Ø8/10/12/13/16/18) quando perto; furos grandes ficam como medidos
  function furoPadrao(diametro) {
    if (diametro > 20) return diametro;
    let best = HOLE_STD[0];
    for (const s of HOLE_STD) if (Math.abs(s - diametro) < Math.abs(best - diametro)) best = s;
    return Math.abs(best - diametro) <= 1.5 ? best : diametro;
  }

  const api = { regularizarContorno, regularizarRecorte, furoPadrao, HOLE_STD, TOL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Regularizar = api;
})(typeof window !== "undefined" ? window : globalThis);
