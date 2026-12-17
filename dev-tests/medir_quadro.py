# Mede os pontos do QUADRO numa foto JÁ CORRIGIDA (saída do app, 1 pixel = a mesma medida nos dois eixos)
# e compara com o que o quadro deveria ter. Gera um relatório HTML (+ CSV) para ver se o app foge nas medidas.
#
#   python dev-tests/medir_quadro.py foto_corrigida.jpg pasta_de_saida [perfil]
#
# Precisa de Node (dev-tests/ribbon_cells.js dá a posição "de projeto" dos marcadores e da fita), numpy, scipy,
# Pillow e matplotlib. Tudo em mm REAIS do quadro impresso (já com o print_scale do perfil).
import base64, csv, html, io, json, math, os, subprocess, sys, shutil
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OK_MM, ATENCAO_MM = 1.0, 2.0   # até 1 mm: dentro da meta; até 2 mm: atenção; acima: fora

def node_cells(perfil):
    here = os.path.dirname(os.path.abspath(__file__))
    node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
    args = [node, os.path.join(here, "ribbon_cells.js")] + ([perfil] if perfil else [])
    return json.loads(subprocess.check_output(args, text=True, encoding="utf-8"))

def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 3:
        print(__doc__); sys.exit(1)
    foto, saida = sys.argv[1], sys.argv[2]
    perfil = sys.argv[3] if len(sys.argv) > 3 else None
    os.makedirs(saida, exist_ok=True)
    P = node_cells(perfil)
    im = Image.open(foto).convert("RGB")
    luma = np.asarray(im).astype(float).mean(axis=2)
    Hpx, Wpx = luma.shape
    mmpx = P["width_mm"] / Wpx                       # a foto corrigida tem a largura exata do quadro
    quadro_h_px = P["height_mm"] / mmpx

    def amostra(xs, ys):                              # luminância em coordenadas de mm (interpolação bilinear)
        return ndi.map_coordinates(luma, [np.asarray(ys) / mmpx - 0.5, np.asarray(xs) / mmpx - 0.5], order=1, mode="nearest")

    def cruza(vals, pos, T, desc=False):
        """primeiro cruzamento do limiar T (subpixel); subindo (claro depois do escuro) ou descendo"""
        a = vals >= T
        idx = np.nonzero(a[1:] != a[:-1])[0]
        out = []
        for i in idx:
            v0, v1 = vals[i], vals[i + 1]
            t = (T - v0) / (v1 - v0) if v1 != v0 else 0.5
            out.append((pos[i] + t * (pos[i + 1] - pos[i]), "sobe" if v1 > v0 else "desce"))
        return out

    # ---------------- marcadores (quadrado branco externo) ----------------
    mk = []
    mw, mh = P["marker_mm"]["w"], P["marker_mm"]["h"]
    for m in P["markers"]:
        cx, cy = m["x"], m["y"]
        hw, hh = mw / 2, mh / 2
        passo = mmpx / 4
        # níveis: quadro (fora do marcador) e papel branco do marcador
        fora = amostra(np.full(20, cx - hw - 6), np.linspace(cy - 20, cy + 20, 20)).mean()
        gx, gy = np.meshgrid(np.linspace(cx - hw, cx + hw, 40), np.linspace(cy - hh, cy + hh, 40))
        branco = np.percentile(amostra(gx.ravel(), gy.ravel()), 97)
        T = (fora + branco) / 2
        faixa = np.arange(-0.3 * mh, 0.3 * mh, mmpx)
        L, R, Tp, B = [], [], [], []
        for dy in faixa:
            xs = np.arange(cx - hw - 3, cx, passo); v = amostra(xs, np.full_like(xs, cy + dy))
            c = [p for p, t in cruza(v, xs, T) if t == "sobe"]
            if c: L.append(c[0])
            xs = np.arange(cx + hw + 3, cx, -passo); v = amostra(xs, np.full_like(xs, cy + dy))
            c = [p for p, t in cruza(v, xs, T) if t == "sobe"]
            if c: R.append(c[0])
        for dx in np.arange(-0.3 * mw, 0.3 * mw, mmpx):
            ys = np.arange(cy - hh - 3, cy, passo); v = amostra(np.full_like(ys, cx + dx), ys)
            c = [p for p, t in cruza(v, ys, T) if t == "sobe"]
            if c: Tp.append(c[0])
            ys = np.arange(cy + hh + 3, cy, -passo); v = amostra(np.full_like(ys, cx + dx), ys)
            c = [p for p, t in cruza(v, ys, T) if t == "sobe"]
            if c: B.append(c[0])
        l, r, t_, b = (float(np.median(z)) for z in (L, R, Tp, B))
        mk.append(dict(id=m["id"], nx=cx, ny=cy, mx=(l + r) / 2, my=(t_ + b) / 2, w=r - l, h=b - t_, l=l, r=r, t=t_, b=b,
                       nw=mw, nh=mh, amostras=len(L) + len(R) + len(Tp) + len(B)))

    # ---------------- distâncias entre centros ----------------
    def dist(a, b, medido=True):
        A, B_ = mk[a], mk[b]
        if medido: return math.hypot(A["mx"] - B_["mx"], A["my"] - B_["my"])
        return math.hypot(A["nx"] - B_["nx"], A["ny"] - B_["ny"])
    pares = [("Horizontal em cima (ID0 → ID1)", 0, 1), ("Horizontal embaixo (ID3 → ID2)", 3, 2),
             ("Vertical à esquerda (ID0 → ID3)", 0, 3), ("Vertical à direita (ID1 → ID2)", 1, 2),
             ("Diagonal (ID0 → ID2)", 0, 2), ("Diagonal (ID1 → ID3)", 1, 3)]
    dist_rows = [dict(nome=n, nominal=dist(a, b, False), medido=dist(a, b, True)) for n, a, b in pares]

    # ---------------- fita (pontos de borda de cada célula branca) ----------------
    W, H = P["width_mm"], P["height_mm"]
    lados = {"Cima": [], "Direita": [], "Baixo": [], "Esquerda": []}
    for c in P["cells"]:
        horiz = c["w"] >= c["h"]
        if horiz: lados["Cima" if c["y"] + c["h"] / 2 < H / 2 else "Baixo"].append(c)
        else: lados["Direita" if c["x"] + c["w"] / 2 > W / 2 else "Esquerda"].append(c)
    fita_pts, fita_stats = [], {}
    for lado, cs in lados.items():
        horiz = lado in ("Cima", "Baixo")
        cs = sorted(cs, key=lambda c: c["x"] if horiz else c["y"])
        lo = min((c["x"] if horiz else c["y"]) for c in cs); hi = max((c["x"] + c["w"] if horiz else c["y"] + c["h"]) for c in cs)
        centro = (cs[0]["y"] + cs[0]["h"] / 2) if horiz else (cs[0]["x"] + cs[0]["w"] / 2)
        larg = (cs[0]["h"] if horiz else cs[0]["w"])
        eixo = np.arange(lo - 8, hi + 8, mmpx / 4)
        offs = np.linspace(-0.3 * larg, 0.3 * larg, 7)
        perfil = np.zeros_like(eixo)
        for o in offs:
            perfil += amostra(eixo, np.full_like(eixo, centro + o)) if horiz else amostra(np.full_like(eixo, centro + o), eixo)
        perfil /= len(offs)
        T = (np.percentile(perfil, 6) + np.percentile(perfil, 94)) / 2
        med = cruza(perfil, eixo, T)
        # bordas de projeto: onde a cor muda de uma célula para a seguinte (e nas pontas, se a célula for branca)
        nom = []
        bits = [c["bit"] for c in cs]
        for i, c in enumerate(cs):
            ini = c["x"] if horiz else c["y"]; fim = ini + (c["w"] if horiz else c["h"])
            ant = bits[i - 1] if i > 0 else 0
            if ant != c["bit"]: nom.append((ini, "sobe" if c["bit"] else "desce"))
        nom.append(((cs[-1]["x"] + cs[-1]["w"]) if horiz else (cs[-1]["y"] + cs[-1]["h"]), "desce" if bits[-1] else "sobe"))
        pts = []
        for pn, tp in nom:
            cand = [(abs(pm - pn), pm) for pm, t in med if t == tp and abs(pm - pn) < 7]
            if cand:
                _, pm = min(cand)
                pts.append(dict(lado=lado, nominal=pn, medido=pm, desvio=pm - pn, tipo=tp, eixo_fixo=centro))
        fita_pts += pts
        d = np.array([p["desvio"] for p in pts]); x = np.array([p["nominal"] for p in pts])
        if len(d) > 3:
            k, b0 = np.polyfit(x, d, 1)
            fita_stats[lado] = dict(n=len(d), de=len(nom), media=d.mean(), desvio_padrao=d.std(), maximo=np.abs(d).max(),
                                    inclinacao=k * 1000, em_cima=(x[np.argmax(np.abs(d))]))
        else:
            fita_stats[lado] = dict(n=len(d), de=len(nom), media=float("nan"), desvio_padrao=float("nan"), maximo=float("nan"), inclinacao=float("nan"), em_cima=0)

    # ---------------- régua de 100 mm (embaixo, à esquerda) ----------------
    regua = None
    y0 = int(quadro_h_px) + 2
    if y0 < Hpx - 3:
        faixa = luma[y0:Hpx, :int(Wpx * 0.3)]
        escura = faixa < 110
        if escura.any():
            linhas = escura.sum(axis=1); r = int(np.argmax(linhas))
            xs = np.nonzero(escura[r])[0]
            if len(xs) > 20:
                regua = dict(px=float(xs.max() - xs.min() + 1), mm=float((xs.max() - xs.min() + 1) * mmpx))

    # ---------------- gráficos e imagem anotada ----------------
    def cor_dev(d):
        a = abs(d); return "#2e9e44" if a <= OK_MM else ("#e0a800" if a <= ATENCAO_MM else "#d63b3b")
    fig, axs = plt.subplots(2, 2, figsize=(11, 6.5))
    for ax, lado in zip(axs.ravel(), ["Cima", "Direita", "Baixo", "Esquerda"]):
        ps = [p for p in fita_pts if p["lado"] == lado]
        ax.axhspan(-OK_MM, OK_MM, color="#2e9e44", alpha=0.12); ax.axhline(0, color="#555", lw=0.8)
        ax.scatter([p["nominal"] for p in ps], [p["desvio"] for p in ps], c=[cor_dev(p["desvio"]) for p in ps], s=14)
        ax.set_title("Fita – lado " + lado + " (desvio de cada borda, mm)", fontsize=10)
        ax.set_xlabel("posição ao longo do lado (mm)"); ax.set_ylabel("medido − projeto (mm)")
        ax.set_ylim(-3, 3); ax.grid(alpha=0.3)
    fig.tight_layout(); buf = io.BytesIO(); fig.savefig(buf, format="png", dpi=90); plt.close(fig)
    grafico_b64 = base64.b64encode(buf.getvalue()).decode()

    ov = im.copy(); dr = ImageDraw.Draw(ov)
    px = lambda v: v / mmpx
    for m in mk:
        dr.rectangle([px(m["l"]), px(m["t"]), px(m["r"]), px(m["b"])], outline=(255, 0, 0), width=2)
        dr.line([px(m["mx"]) - 12, px(m["my"]), px(m["mx"]) + 12, px(m["my"])], fill=(255, 0, 0), width=2)
        dr.line([px(m["mx"]), px(m["my"]) - 12, px(m["mx"]), px(m["my"]) + 12], fill=(255, 0, 0), width=2)
        dr.rectangle([px(m["nx"] - mw / 2), px(m["ny"] - mh / 2), px(m["nx"] + mw / 2), px(m["ny"] + mh / 2)], outline=(0, 200, 255), width=1)
    for p in fita_pts:
        if p["lado"] in ("Cima", "Baixo"): x, y = p["medido"], p["eixo_fixo"]
        else: x, y = p["eixo_fixo"], p["medido"]
        col = tuple(int(cor_dev(p["desvio"])[i:i + 2], 16) for i in (1, 3, 5))
        dr.ellipse([px(x) - 3, px(y) - 3, px(x) + 3, px(y) + 3], fill=col)
    ov.thumbnail((760, 1200)); buf = io.BytesIO(); ov.save(buf, format="JPEG", quality=85)
    overlay_b64 = base64.b64encode(buf.getvalue()).decode()

    # ---------------- CSV ----------------
    with open(os.path.join(saida, "medidas_quadro.csv"), "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["tipo", "item", "projeto_mm", "medido_mm", "diferenca_mm"])
        for m in mk:
            for nome, nom, med in [("centro X", m["nx"], m["mx"]), ("centro Y", m["ny"], m["my"]), ("largura", m["nw"], m["w"]), ("altura", m["nh"], m["h"])]:
                w.writerow(["marcador", f"ID{m['id']} {nome}", f"{nom:.2f}".replace(".", ","), f"{med:.2f}".replace(".", ","), f"{med - nom:.2f}".replace(".", ",")])
        for d in dist_rows:
            w.writerow(["distancia", d["nome"], f"{d['nominal']:.2f}".replace(".", ","), f"{d['medido']:.2f}".replace(".", ","), f"{d['medido'] - d['nominal']:.2f}".replace(".", ",")])
        for p in fita_pts:
            w.writerow(["fita " + p["lado"], p["tipo"], f"{p['nominal']:.2f}".replace(".", ","), f"{p['medido']:.2f}".replace(".", ","), f"{p['desvio']:.2f}".replace(".", ",")])

    # ---------------- relatório HTML ----------------
    f2 = lambda v: ("%.2f" % v).replace(".", ",")
    f1 = lambda v: ("%.1f" % v).replace(".", ",")
    def badge(d):
        a = abs(d); c = "ok" if a <= OK_MM else ("at" if a <= ATENCAO_MM else "fo")
        return f'<span class="b {c}">{"+" if d >= 0 else "−"}{f2(abs(d))}</span>'
    todos = [abs(p["desvio"]) for p in fita_pts]
    linhas_m = "".join(
        f"<tr><td>ID{m['id']}</td><td>{f1(m['nx'])} ; {f1(m['ny'])}</td><td>{f1(m['mx'])} ; {f1(m['my'])}</td>"
        f"<td>{badge(m['mx'] - m['nx'])} ; {badge(m['my'] - m['ny'])}</td><td>{f2(m['nw'])} × {f2(m['nh'])}</td><td>{f2(m['w'])} × {f2(m['h'])}</td>"
        f"<td>{badge(m['w'] - m['nw'])} × {badge(m['h'] - m['nh'])}</td></tr>" for m in mk)
    linhas_d = "".join(f"<tr><td>{d['nome']}</td><td>{f2(d['nominal'])}</td><td>{f2(d['medido'])}</td><td>{badge(d['medido'] - d['nominal'])} ({('%+.2f' % ((d['medido'] / d['nominal'] - 1) * 100)).replace('.', ',')}%)</td></tr>" for d in dist_rows)
    linhas_f = "".join(
        f"<tr><td>{l}</td><td>{s['n']} de {s['de']}</td><td>{f2(s['media'])}</td><td>{f2(s['desvio_padrao'])}</td><td>{f2(s['maximo'])}</td><td>{f2(s['inclinacao'])}</td></tr>" for l, s in fita_stats.items())
    # tabela "para medir com a trena": o que o quadro FÍSICO deve ter
    art_w, art_h = P["width_mm"], P["height_mm"]
    trena = [
        ("Quadrado branco de cada marcador (QR/ArUco), lado a lado", f"{f2(mw)} mm de largura × {f2(mh)} mm de altura"),
        ("Centro do marcador ID0 (canto superior esquerdo) a partir da borda da ARTE", f"{f2(P['markers'][0]['x'])} mm da esquerda, {f2(P['markers'][0]['y'])} mm de cima"),
        ("Distância entre centros, horizontal (ID0 → ID1 e ID3 → ID2)", f"{f2(dist_rows[0]['nominal'])} mm"),
        ("Distância entre centros, vertical (ID0 → ID3 e ID1 → ID2)", f"{f2(dist_rows[2]['nominal'])} mm"),
        ("Diagonais entre centros (ID0 → ID2 e ID1 → ID3)", f"{f2(dist_rows[4]['nominal'])} mm"),
        ("Borda externa da ARTE (impressa): largura × altura", f"{f2(art_w)} × {f2(art_h)} mm"),
        ("Fita: cada célula tem", f"{P['ribbon']['celula']} mm de comprimento × {P['ribbon']['banda']} mm de largura; a fita começa a {P['ribbon']['inset'] - P['ribbon']['banda'] / 2:g} mm da borda da arte"),
    ]
    linhas_t = "".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a, b in trena)
    regua_txt = f"{f2(regua['mm'])} mm (esperado 100; ±1,5 mm porque inclui a espessura dos traços)" if regua else "não encontrada na foto"
    pior = max(todos) if todos else float("nan")
    corpo = f"""<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de medidas do quadro</title>
<style>body{{font-family:Segoe UI,Arial,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#1b1f24}}
h1{{font-size:22px}}h2{{font-size:17px;margin-top:28px;border-bottom:1px solid #ccd;padding-bottom:4px}}
table{{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}}td,th{{border:1px solid #cdd3da;padding:5px 8px;text-align:left}}th{{background:#eef1f5}}
.b{{padding:1px 6px;border-radius:9px;font-weight:600;font-size:12px}}.ok{{background:#d7f2dd;color:#14602a}}.at{{background:#fff0c2;color:#7a5800}}.fo{{background:#fbd5d5;color:#8a1b1b}}
.nota{{background:#f4f6f9;border-left:4px solid #6b8bd1;padding:8px 12px;margin:10px 0;font-size:13px}}img{{max-width:100%}}</style></head><body>
<h1>Relatório de medidas do quadro</h1>
<p>Foto analisada: <b>{html.escape(os.path.basename(foto))}</b> ({Wpx} × {Hpx} px; {f2(mmpx)} mm por pixel). Perfil: <b>{html.escape(P['nome'])}</b>. Gerado por <code>dev-tests/medir_quadro.py</code>.</p>
<div class="nota"><b>Como ler:</b> “projeto” = onde o ponto deveria estar (já com a correção de escala do quadro impresso, <code>print_scale</code> x {P['print_scale']['x']:g}, y {P['print_scale']['y']:g}). “medido” = onde ele aparece na foto já corrigida pelo app.
Diferenças: <span class="b ok">até 1 mm</span> dentro da meta, <span class="b at">1 a 2 mm</span> atenção, <span class="b fo">acima de 2 mm</span> fora. Os 4 centros dos marcadores são os pontos que o app usa para corrigir a foto,
então tendem a bater por construção; os pontos da <b>fita</b> são independentes e mostram se o resto do quadro acompanha.</div>
<h2>Resumo</h2>
<table><tr><th>Pontos da fita medidos</th><th>Desvio médio absoluto</th><th>Pior desvio</th><th>Régua de 100 mm da foto</th></tr>
<tr><td>{len(todos)}</td><td>{f2(float(np.mean(todos))) if todos else '–'} mm</td><td>{f2(pior)} mm</td><td>{regua_txt}</td></tr></table>
<h2>1. Marcadores (quadrado branco externo)</h2>
<table><tr><th>ID</th><th>Centro projeto (mm)</th><th>Centro medido (mm)</th><th>Diferença X ; Y</th><th>Tamanho projeto (mm)</th><th>Tamanho medido (mm)</th><th>Diferença L × A</th></tr>{linhas_m}</table>
<h2>2. Distâncias entre os centros dos marcadores</h2>
<table><tr><th>Distância</th><th>Projeto (mm)</th><th>Medido na foto (mm)</th><th>Diferença</th></tr>{linhas_d}</table>
<h2>3. Fita (bordas de cada célula branca)</h2>
<table><tr><th>Lado</th><th>Bordas achadas</th><th>Desvio médio (mm)</th><th>Desvio padrão (mm)</th><th>Pior (mm)</th><th>Inclinação (mm por metro)</th></tr>{linhas_f}</table>
<p style="font-size:12px">“Inclinação” = quanto o desvio cresce ao longo do lado: valor diferente de zero indica que a escala daquele lado está esticada ou encolhida.</p>
<img src="data:image/png;base64,{grafico_b64}" alt="desvios da fita">
<h2>4. Onde cada ponto foi medido</h2>
<p style="font-size:12px">Vermelho = caixa medida de cada marcador; azul = onde o projeto manda; pontos da fita coloridos pelo desvio.</p>
<img src="data:image/jpeg;base64,{overlay_b64}" alt="pontos medidos" style="max-width:520px">
<h2>5. Para conferir o quadro físico com a trena</h2>
<table><tr><th>O que medir</th><th>Valor esperado</th></tr>{linhas_t}</table>
<p style="font-size:12px">O quadro rígido tem 1000 × 1500 mm e a arte impressa fica centralizada, com 10 mm de folga sem impressão por lado. Meça sempre na mesma borda do quadrado branco.</p>
</body></html>"""
    with open(os.path.join(saida, "relatorio_quadro.html"), "w", encoding="utf-8") as f:
        f.write(corpo)
    # resumo no terminal
    print("marcadores (tamanho medido):", [(m["id"], round(m["w"], 2), round(m["h"], 2)) for m in mk])
    print("marcadores (centro medido - projeto):", [(m["id"], round(m["mx"] - m["nx"], 2), round(m["my"] - m["ny"], 2)) for m in mk])
    for d in dist_rows: print("dist", d["nome"], round(d["nominal"], 2), round(d["medido"], 2), round(d["medido"] - d["nominal"], 2))
    for l, s in fita_stats.items(): print("fita", l, {k: (round(v, 2) if isinstance(v, float) else v) for k, v in s.items()})
    print("régua:", regua)
    print("relatório em", os.path.join(saida, "relatorio_quadro.html"))

main()
