# Servidor de leitura (IA) do MoldeFlat

Lê o que está escrito à mão nos moldes de papel: a **etiqueta padrão AllSets**, o **ângulo de cada dobra**
(+135, -135…) e a **medida de cada furo** (8, 10, 12, 18 mm…). O app manda um recorte de cada peça. Este
servidor confere o login do app (Firebase) e pede a leitura ao Claude (`claude-opus-5-5`). A resposta volta
como JSON estruturado.

Roda grátis no **Cloudflare Workers**, dentro do plano gratuito. Cada leitura é cobrada pela Anthropic
por uso: são alguns centavos por foto com 10 a 15 peças.

## Ligar pela primeira vez (uma vez só)

Você mesmo cria as contas e digita as chaves; ninguém mais precisa vê-las.

1. **Chave da Anthropic.** Entre em https://console.anthropic.com, coloque créditos em *Billing* e crie
   uma chave em *API Keys*. Guarde a chave; ela começa com `sk-ant-`.
2. **Conta na Cloudflare.** Crie uma conta grátis em https://dash.cloudflare.com.
3. **Publicar o servidor.** No PowerShell, rode:
   ```
   cd "C:\Users\Dell\Desktop\projetos claude\molde flat\projeto\digitalizador-moldes-cnc\servidor-leitura"
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler deploy
   ```
   - `login` abre o navegador para você entrar na Cloudflare.
   - `secret put` pede a chave da Anthropic. Cole a chave e tecle Enter. Ela fica guardada só na Cloudflare.
   - `deploy` mostra no fim o endereço do servidor, algo como `https://moldeflat-leitura.<sua-conta>.workers.dev`.
4. **Ligar no app.** Copie esse endereço para `LEITURA_IA_URL` no topo de `web/leitura-ia.js` e publique o app.

## Segurança

- Só atende quem está logado no MoldeFlat. Ele confere o token do Firebase a cada pedido.
- Só aceita pedidos vindos do site do app (`ALLOWED_ORIGINS` no `wrangler.toml`).
- A chave da Anthropic nunca vai para o GitHub nem para o celular.
- Para limitar o gasto, defina um teto mensal no console da Anthropic (*Limits*).

## Mudar alguma coisa

- As instruções de leitura ficam em `INSTRUCOES`, em `src/index.ts`. Os campos devolvidos estão no esquema `Leitura`.
- Depois de mudar, rode `npx tsc --noEmit` para conferir os tipos e `npx wrangler deploy` para publicar.
