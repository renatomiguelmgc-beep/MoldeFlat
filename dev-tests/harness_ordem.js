// Roda no NAVEGADOR, com o app aberto em http://localhost:<porta>/web/ (servidor na raiz do projeto).
// Injetar pelo console:  const s = document.createElement("script"); s.src = "/dev-tests/harness_ordem.js"; document.body.appendChild(s);
// Depois: await runScen("A")  -> compara o vetor do app com synt_ordem_A_gt.json (gerado por make_synthetic_ordem.js)
(function () {
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appRoot").classList.remove("hidden");
  if (!window.__harnessInit) { window.__harnessInit = true; window.MoldeFlatInit(); }

  const area = (pts) => { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }); return Math.abs(a) / 2; };
  const segd = (p, a, b) => {
    const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(a.x + t * vx - p.x, a.y + t * vy - p.y);
  };
  // maior distância entre a verdade (amostrada a cada 2 mm) e o contorno detectado, e vice-versa
  function hausdorff(gtPts, dense) {
    let m1 = 0;
    for (let i = 0; i < gtPts.length; i++) {
      const a = gtPts[i], b = gtPts[(i + 1) % gtPts.length], L = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = 0; s <= L; s += 2) {
        const p = { x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L };
        let m = Infinity;
        for (let k = 0; k < dense.length; k++) m = Math.min(m, segd(p, dense[k], dense[(k + 1) % dense.length]));
        m1 = Math.max(m1, m);
      }
    }
    let m2 = 0;
    for (const p of dense) {
      let m = Infinity;
      for (let k = 0; k < gtPts.length; k++) m = Math.min(m, segd(p, gtPts[k], gtPts[(k + 1) % gtPts.length]));
      m2 = Math.max(m2, m);
    }
    return Math.max(m1, m2);
  }

  window.runScen = async (name, opts) => {
    opts = opts || {};
    currentResult = null;
    const blob = await (await fetch("/dev-tests/synt_ordem_" + name + ".jpg?" + Date.now())).blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "synt_" + name + ".jpg", { type: "image/jpeg" }));
    const fi = document.getElementById("fileInput");
    fi.files = dt.files;
    fi.dispatchEvent(new Event("change"));
    const t0 = performance.now();
    while (performance.now() - t0 < 120000) {
      await new Promise((r) => setTimeout(r, 400));
      if (currentResult && currentResult.vectorPromise) { await currentResult.vectorPromise; break; }
    }
    if (!currentResult || !currentResult.vector) return { erro: document.getElementById("processStatus").textContent + " | " + document.getElementById("vectorInfo").textContent };
    const gt = await (await fetch("/dev-tests/synt_ordem_" + name + "_gt.json?" + Date.now())).json();
    const pcs = splitPieces(currentResult.vector);
    const usados = new Set();
    const rows = gt.map((g) => {
      const gp = g.pts.map(([x, y]) => ({ x, y }));
      const gx = Math.min(...gp.map((p) => p.x)), gy = Math.min(...gp.map((p) => p.y));
      const pc = pcs.find((p) => Math.abs(p.box.x0 - gx) < 20 && Math.abs(p.box.y0 - gy) < 20);
      if (!pc) return { nome: g.nome, achou: false };
      usados.add(pc);
      return {
        nome: g.nome,
        dW: +(pc.box.w - g.w).toFixed(2), dH: +(pc.box.h - g.h).toFixed(2),
        areaPct: +((area(pc.dense) / g.area - 1) * 100).toFixed(2),
        desvioMaxMm: +hausdorff(gp, pc.dense).toFixed(2),
        furos: pc.holes.length + "/" + g.furos,
      };
    });
    const info = document.getElementById("vectorInfo").textContent;
    return {
      segundos: +((performance.now() - t0) / 1000).toFixed(1),
      pecasDetectadas: pcs.length, pecasVerdade: gt.length,
      extras: pcs.filter((p) => !usados.has(p)).map((p) => Math.round(p.box.w) + "x" + Math.round(p.box.h) + "@" + Math.round(p.box.x0) + "," + Math.round(p.box.y0)),
      logoIgnorado: /logo/.test(info),
      calib: (document.getElementById("resultInfo").textContent.match(/Concordância[^\n]*?mm[^\n]*?mm/) || [""])[0],
      rows,
    };
  };
})();
