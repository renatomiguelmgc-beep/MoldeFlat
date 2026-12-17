# MoldeFlat — contexto do projeto (para o Claude Code)

Responda ao usuário em **português do Brasil**, de forma direta. O usuário (Renato, fábrica de blindagem/peças de carro, AllSets) não é programador: explique o que mudou e o que ele precisa testar.

## O que é

PWA estático (instalável no celular, GitHub Pages hoje; migrando para o domínio da AllSets — ver `MIGRACAO_ALLSETS.md`).
Fotografa moldes de peças de carro traçados à mão em papel/papelão (cortados com tesoura, nunca perfeitos) sobre um **tapete de calibração preto impresso**
(4 marcadores ArUco nos cantos + fita De Bruijn na borda), corrige perspectiva e escala (homografia + distorção da lente + `print_scale`),
e **vetoriza o contorno** em DXF/SVG (mm reais) para o AutoCAD e o corte a laser CNC.
Tudo roda no navegador. Login por usuário via Firebase Auth (REST, `web/auth.js`); a chave do projeto fica só em `web/firebase-config.js`; usuários criados à mão no console Firebase. A migração está trocando para um projeto Firebase novo da empresa.

Ordem dos scripts no `index.html` importa: `lib/cv.js`, `lib/aruco.js`, `lib/ribbon.js`, `regularizar.js`, `app.js`, `gravacao.js`, `allsets-padroes.js`, `ordem.js`, `firebase-config.js`, `auth.js`.

## Estrutura

- `web/` — o site (só isso é publicado). `app.js`: câmera, detecção, fita, lente, lote (IndexedDB), ZIP, e-mail, vetorização, simetria. `regularizar.js`: geometria estilo João. `ordem.js`: ordem de serviço, peças, códigos, cadastros, exportações. `gravacao.js`: código gravado dentro da peça. `allsets-padroes.js`: lista oficial de peças e vidros.
- `web/mat-profiles.json` — perfis de tapete. PRINCIPAL (primeiro): `tapete_1000x1500_fita` = arte 980 x 1480 mm, tamanho nominal, sem `print_scale`. Outros: `tapete_900x1200_fita` e `teste_quadro_atual` (só para testes; remover quando o quadro novo for validado com trena).
- `generate_mat.js`, `build_profile.js`, `render_mat_png.js`, `make_icons.js` — geram tapetes/ícones (Node). `web/mats/*.svg` versionados; PDF/PNG não.
- `dev-tests/` — testes sintéticos do vetorizador (ver `dev-tests/LEIA-ME.md`).
- `firebase.json` — pronto para Firebase Hosting (pasta `web`).

## Regras de trabalho

- **Versão em 3 lugares, sempre iguais**: `APP_VERSION` em `web/app.js`, `?v=` dos scripts em `web/index.html`, texto "versão ..." do rodapé. Formato `AAAA-MM-DD.N`. Suba a cada publicação (força o celular a pegar o novo).
- O bloco de vetorização fica em `web/app.js` entre `/* VECTOR-BEGIN */` e `/* VECTOR-END */` (funções puras, sem DOM). Os testes carregam esse bloco: rode `node dev-tests/extract_block.js` antes.
- Sem backend e sem cache no service worker (de propósito). Não adicione envio de foto a servidor sem o usuário pedir.
- Ao criar patches por script, use Write + `node arquivo.js` (aspas/crases quebram em heredoc no bash).
- Valide DXF com `ezdxf` (Python) quando mexer em `vectorToDXF`: R12, uma polilinha fechada por peça, arcos como bulge (grupo 42, sinal invertido pelo eixo Y).

## Decisões já tomadas pelo usuário

- Margem de erro aceitável: ≤ **1 mm de fora a fora** na peça; captura automática quando o erro estimado ≤ **0,8%**; uso liberado até **1%**.
- Várias peças por sessão: depois de cada foto pergunta "tem mais moldes?", guarda as fotos no aparelho e envia tudo de uma vez (compartilhar, ZIP, e-mail).
- Vetorização automática ligada por padrão. **Uma linha fechada por peça**, poucos nós (CAD: o usuário seleciona e vê as alças; nada de centenas de pontos).
  Janela interna e linhas de caneta são opcionais. Fita adesiva verde na peça = parte da peça (emenda). Linhas de caneta verde/azul viram camada LINHAS (opção).
- Pontas de aba/ranhura e cantos arredondados = **raio R3 mm**. Há outro local com **"raio mais aberto"** (medido ~8,0–8,7 mm; nominal ainda não confirmado, 8 ou 10).
- **Simetria**: o molde é feito à mão, então o app acha o eixo e impõe simetria exata (metade espelhada). Só aplica se a peça for ≥ 90% simétrica e a correção ≤ 5 mm; senão avisa ("detalhe só de um lado") e mantém. Opções: automática / 2º eixo / forçar / desligada.
- Envio por e-mail: compartilha o .zip pelo app de e-mail do celular; fallback baixa o zip e abre `mailto:`. Sem servidor.

## Impressão do quadro (decidido em 09/11/2026)
- Quadro físico: rígido, fosco, **1000 x 1500 mm**, fundo preto, **com a fita**. Sem linha pontilhada de dobra.
- A gráfica exige **10 mm de folga sem impressão de cada lado**: o arquivo é MENOR que o quadro, **980 x 1480 mm**, centralizado (substitui a ideia anterior de sangria de 1020 x 1520, que a gráfica não quis).
- O perfil `tapete_1000x1500_fita` agora descreve a arte de 980 x 1480 (marcadores em (80,80), (900,80), (900,1400), (80,1400)). Gerar: `node generate_mat.js tapete_1000x1500_fita` + PDF via PyMuPDF (`open(svg).convert_to_pdf()`). `--sangria=N` e `--guia` continuam existindo no gerador.
- A gráfica **não pode alterar o arquivo** (escala 100%, sem "ajustar à página"): a impressão anterior foi mexida (distâncias ~3,5% menores) e a calibração pela fita fica inválida assim.
- Conferir com trena (mesma borda do quadrado branco): ID0→ID1 = 820 mm, ID0→ID3 = 1320 mm. Se não bater, gravar `print_scale` no perfil.
- Perfil `teste_quadro_atual` = quadro impresso errado (só 4 marcadores, 811 x 1302 mm), só para testes; remover quando o quadro novo for validado.

## Ordem de serviço e códigos de peça (web/ordem.js, 28/11/2026)
- Etapa 0 "Ordem": cliente, marca, modelo, versão, ano, obs. Vale para todas as fotos até "Nova ordem" (que também apaga o lote).
- Depois de vetorizar, cada peça (número dentro da peça na imagem) tem: nome, espessura, lado (L/R/U), quantidade, espelhar, vidro (fabricante + modelo + medida), ignorar.
- Regra: quantidade >= 2 com lado L/R marca "espelhar" sozinho (dá para desmarcar); gera um DXF do lado escolhido e outro espelhado, quantidade dividida entre os dois.
- Decisões do usuário: dados digitados/escolhidos no celular (sem IA/OCR); envio pelo celular (sem servidor); cadastros por enquanto no próprio aparelho (localStorage, exportar/importar .json); depois o app será ligado ao site/sistema da AllSets, que já tem os clientes — trocar loadCad()/saveCad().
- Código: o padrão da AllSets já está aplicado (ver seção "Padrão AllSets").
- Pacote (e-mail e .zip): corte_dxf/<CODIGO>.dxf (um por peça, origem 0,0, código GRAVADO DENTRO da peça na camada GRAVACAO — web/gravacao.js: fonte de traço simples (linha única, não depende de fonte no CAM), tamanho/posição automáticos (maior bloco que cabe fora dos furos, horizontal ou vertical, 1–3 linhas, 80% do máximo, folga de meia letra, centralizado na parte mais folgada); se nem 2,5 mm cabe, vai embaixo da peça; prévia em magenta na imagem), fotos/foto_NN.png, resumo.csv (; e BOM, abre no Excel). Assunto: cliente + veículo.
- O código é gerado na hora de enviar com a ordem ATUAL (dá para corrigir o carro depois das fotos).
- Tela das peças (02/12/2026): número DENTRO de cada peça (Gravacao.pontoInterno), toque na peça na imagem abre o painel fixo embaixo (◀ ▶, copiar espessura/vidro da anterior, espessura em todas); lista-resumo com ✓/○; peça selecionada em amarelo.
- Exportações extras na tela de resultado: foto com contornos (JPG), SVG com a foto embutida, DXF + foto (.zip) com LEIA-ME de como anexar (IMAGEATTACH em 0,0). DXF com IMAGE embutida (R2000) NÃO foi feito: precisa de objetos com handles e não dá para testar aqui.

## Lista de peças, carros e pasta do carro (03/12/2026, versão 2026-12-03.1)
- Lista oficial NOVA de **65 peças** enviada pelo usuário (substitui a de 62 do ALLCAD; a numeração mudou). Em `web/allsets-padroes.js` (`ALLSETS_PADROES_VERSAO`): `cod` = base (+L/R se par), `codU` = código quando é única/central (PBSC, SAIA, TAPT), `cod` vazio = "A definir" (itens 33 e 34) → sai `XXXX` e o envio avisa. Ao mudar a lista, suba `ALLSETS_PADROES_VERSAO`: o app troca as peças oficiais no aparelho e mantém as digitadas à mão (sem nº).
- `ALLSETS_CARROS`: base inicial de marcas/modelos (escolhida por mim, não pela AllSets); o que for digitado e não existir entra no cadastro.
- Campos com lista + filtro (`attachCombo` em ordem.js): peça, cliente, marca, modelo (só da marca escolhida), versão, vidro. Filtra pelo COMEÇO das palavras ou pelo código. Substituiu os `<datalist>`.
- Pasta do carro: as fotos guardadas = um carro (a ordem atual). O .zip tem uma pasta `MARCA_MODELO_ANO_PREFIXO/` com `fotos/<PREFIXO>_foto_1de3.jpg`, `corte_dxf/`, `resumo.csv`. Dois botões: "fotos + arquivos de corte" e "só as fotos" (`ordemPackage(items, "tudo"|"fotos")`). O e-mail continua saindo pelo compartilhar do celular (sem servidor): o usuário ainda escolhe o app de e-mail.
- `style.css` agora também tem `?v=` (antes ficava em cache).

## Leitura por IA, dobras, moldura (03/12/2026, versões 2026-12-03.5 a .8)
- Linhas de caneta = marcação de DOBRA: saem sempre RETAS (`inkRetas` em app.js: reta de mínimos quadrados; quina > 4 mm vira 2 trechos).
- DXF da foto inteira tem a camada MOLDURA (borda do quadro + 4 marcadores com cruz no centro), só referência. "DXF + foto" e "SVG com foto" usam `fotoSoQuadro` (sem a faixa da régua de 25 mm), então os cantos da imagem = cantos da MOLDURA. O .zip "DXF + foto" traz `anexar_foto.scr` (AutoCAD: -IMAGEATTACH foto.jpg em 0,0, fator = largura W, DRAWORDER atrás; arrastar o .scr na janela) e a foto vai com JFIF sem unidade (`jpegSemDpi`), para o AutoCAD não usar DPI (versão 2026-12-04.1; o usuário usa AutoCAD). Escala no CAD: usar o centro dos marcadores (1320 mm vertical, 820 horizontal), nunca a régua de 100 mm.
- Leitura por IA (o usuário escolheu IA na nuvem): `web/leitura-ia.js` recorta cada peça da FOTO ORIGINAL (`currentResult.amostra` = srcData + Hinv + lente), marca furos F# e dobras D# em ciano e manda para `servidor-leitura/` (Cloudflare Worker, SDK da Anthropic, `claude-opus-5-5` com saída estruturada e fallback). Lê a etiqueta padrão AllSets (PDF do usuário: FABRICANTE, ANO, MODELO, PEÇA, QTD, CÓDIGO, ESPESSURA, LADO, VIDRO, DATA), o ângulo de cada dobra e a medida de cada furo (os furos são uma marca + número escrito, NÃO o tamanho real). Preenche só campos vazios; furo vira círculo no diâmetro lido; ângulo vira TEXT na camada LINHAS. `holder.leituraIA` reaplica tudo se o vetor for refeito. Só funciona antes de guardar a foto no lote (a foto original não vai para o lote).
- Para ligar: o USUÁRIO cria a chave da Anthropic e a conta Cloudflare e roda os comandos de `servidor-leitura/LEIA-ME.md`; depois `LEITURA_IA_URL` em `web/leitura-ia.js` recebe o endereço do Worker. Nunca digitar chaves por ele.

## Padrão AllSets (ALLCAD, 02/12/2026)
- Material de referência veio do pendrive: `ALLCAD_importado/` (NO .gitignore, repositório é público; análise completa em `ALLCAD_importado/ANALISE_INTEGRACAO_MOLDEFLAT.md`). Não executar os .bat/.ps1/.cs de lá.
- Código da peça de aço: `<PREFIXO> <ESP×10> <NN><PEÇA><L|R> 00`, ex. `SON25 25 01COAL 00` (web/ordem.js, CODE_TEMPLATE_DEFAULT). NN segue a ORDEM DA LISTA OFICIAL (62 peças, web/allsets-padroes.js), L e R consecutivos, começa em "Nº inicial". Prefixo = digitado ou (3 primeiras letras do código do modelo + 2 últimos dígitos do ano de lançamento; sem carro: CAR26) — pedido do usuário em 03/12/2026, versão 2026-12-03.3. Molde = L (Diego tira do lado esquerdo), R = espelho.
- Suporte de vidro: `<PREFIXO> 10 <NN>SV<D|T><L|R> 00 <16|22> - <MARCA>` (template separado, usado quando a peça é marcada como vidro).
- FASE 2 FEITA (02/12/2026): `web/regularizar.js` = port do `Regularize.cs` (retas + arcos tangentes, R3→R2, retângulo perfeito nos recortes, furos Ø8/10/12/13/16). Ligado em `buildVectorView` (app.js, `regularizarLoops`), checkbox "Geometria estilo João" (padrão ligado). Desvio medido ANTES dos raios de canto; se passar de 4 mm mantém o contorno traçado. R3 em ponta aguda encurta a ponta (~2 mm a 74°, ~5,6 mm a 41°): é a regra do João. Teste: `dev-tests/test_regularizar.js`. Ainda sem alívio Ø2 nem dobras (fase 3).
- PRÓXIMAS FASES: 3 = dobras (tinta verde → camada 2, só dentro do material) e alívio Ø2; 4 = saída DXF 2010 em LINE/ARC soltos com camadas `0`/`2`/`ALLSETS - Gravação`. Decisões pendentes do usuário: código dentro da peça como TEXTO (padrão deles) ou TRAÇO (hoje).
- Lista oficial tem códigos repetidos (CPD nos itens 32 e 35; CPT nos 33 e 36) e o item 04 sem espessura: perguntar.

## Máquinas e publicação (atualizado 11/12/2026)
- Em 11/12/2026 o projeto passou, por pendrive, para a máquina do **João**, que agora cuida do MoldeFlat. Por decisão do Renato, **o João pode publicar tudo que precisar** (não precisa pedir aprovação ao Renato a cada versão). A máquina anterior deixa de publicar. Antes de mexer, rode `git pull`.
- (Histórico: em 03/12/2026 o projeto já tinha sido transferido uma vez por pendrive.)
- Publicar = `git push origin main` (GitHub Actions → GitHub Pages: https://renatomiguelmgc-beep.github.io/MoldeFlat/). SEMPRE conferir o resultado: o deploy já falhou 2 vezes por erro passageiro do GitHub; nesse caso, `git commit --allow-empty` + push. Conferência: o rodapé do site mostra a versão nova.
- Testes de ponta a ponta no navegador: ver `dev-tests/LEIA-ME.md` (`make_synthetic_ordem.js` + `harness_ordem.js`, servidor na RAIZ do projeto e abrir `/web/`; para pular o login no teste local o harness já cuida).

## Furos em vermelho e medição do quadro (16/12/2026, versão 2026-12-16.1)
- Regra do usuário: **tudo que está circulado em VERMELHO na peça é furo, com o diâmetro do círculo desenhado.** `extractRedHoles` / `fitRedCircle` (bloco VECTOR de `web/app.js`): acha traço fino e escuro dentro da peça, ajusta círculo (Hough + Kasa) e só aceita se o traço tem tom vermelho (na foto a caneta fina vira quase cinza, por isso a cor é medida ao redor) e Ø >= 8 mm (números/rabiscos vermelhos menores ficam de fora). Ligado sempre; entra em `buildVectorView` como furo (`red: true`) e vai ao DXF na camada FURO. Se o furo também foi vazado no papel, vale o da foto. O "estilo João" ainda arredonda para 8/10/12/13/16 (até 1,5 mm); Ø20 passa direto. Teste: `node dev-tests/test_red_holes.js foto_corrigida.jpg` (achou os 9 furos da peça teste: 5 x Ø20, 16, 12, 10, 8).
- Medição do quadro: `python dev-tests/medir_quadro.py foto_corrigida.jpg pasta_saida` (usa `dev-tests/ribbon_cells.js`) gera `relatorio_quadro.html` + CSV: tamanho/centro dos 4 marcadores, distâncias entre centros e desvio de cada borda da fita contra o projeto. 1ª medição (foto de 16/12/2026): marcadores até 0,9 mm do tamanho, centros até 1,1 mm, distâncias até 1,1 mm, fita média 0,47 mm e pior 2,2 mm (lado esquerdo).
- Peça teste: `materiais/PECA_TESTE_900x550/` (DXF + LEIA-ME). Recortes (janela, rasgo, D) precisam ser recortados de verdade.

## Pendências

- O botão de baixar DXF sumiu no celular de um usuário (não reproduzido; há faixa de erro na tela e vetorização com fallback sem arcos).
- Confirmar raio nominal do "raio mais aberto"; medir o tapete 90x120 impresso e calibrar `print_scale`; validar com peça física real (≤ 1 mm) e a simetria com peças reais.
- Possíveis melhorias (não pedidas): retificar bordas onduladas de peça cortada à mão, README mais completo.
- Migração para o domínio da AllSets: `MIGRACAO_ALLSETS.md` (domínio ainda não informado; Firebase novo ainda não criado).
- Quadro novo impresso (98 x 148): CONFERIDO com trena em 03/12/2026 (bordas externas: 920 horizontal, 1424 vertical, 1696 diagonal) → `print_scale` {x: 1, y: 1.0028} no perfil (versão 2026-12-03.9). A fita De Bruijn também é esticada (`buildRibbonCells` em lib/ribbon.js monta pelo perfil nominal e escala). Falta validar com peça de medida conhecida. Desenho para conferência: `molde flat/medidas_quadro.pdf`.
- Comparar a geometria estilo João com um desenho real do João da mesma peça (meta: desvio médio ≤ 1 mm).
- Leitura por IA LIGADA (03/12/2026, versão .10): Worker `moldeflat-leitura` na conta Cloudflare do Renato (`https://moldeflat-leitura.estoque-de-vidros.workers.dev`), chave da Anthropic guardada lá como secret. Ainda não testada com foto real de letra de mão. Para mexer no servidor, quem roda `npx.cmd wrangler login` precisa de acesso a essa conta Cloudflare (no PowerShell desta máquina `npx` puro é bloqueado; usar `npx.cmd`).
- Versão **2026-12-04.1** (script `anexar_foto.scr` + foto sem DPI no .zip "DXF + foto") está COMMITADA mas **não publicada** (no ar: 2026-12-03.10).
- Escala x Audaces (07/12/2026): comparando com o desenho do Natan sobre a foto do Audaces (BYD Song Pro), o formato bate (desvio médio 0,2 / 1,0 / 1,6 mm), mas a peça de ~761 mm saiu 2,7 mm MENOR no MoldeFlat (0,35%). A referência também tem incerteza (foto de 1,77 mm/px escalada à mão). Pedido ao usuário e sem resposta: medir com trena o molde de papel dessa peça. Se der ~763, aumentar `print_scale` ~0,35%; se ~761, o app está certo. Imagem: `molde flat/comparacao_audaces.png`. O deslocamento foto x desenho no CAD era a foto escalada à mão (0,623 em vez de 0,618 mm/px), não erro do app.
