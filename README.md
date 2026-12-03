# eopix

Finanças por hábito. Abra o app, veja se o pão de queijo da tarde cabe no seu dia e toque no +.

O eopix estuda o seu consumo do dia a dia e sugere. Ele nunca diz não.
As regras de negócio, decididas uma a uma, estão em [docs/regras-de-negocio.md](docs/regras-de-negocio.md).

No ar em https://eopix-fabio-araujo.vercel.app (fechado pra amigos: entre com Google e peça acesso).

## Rodar

```bash
npm install
cp .env.exemplo .env   # ponha seu e-mail Google em EOPIX_ADMINS
npm run dev            # http://localhost:5270
npm test
```

Sem `DATABASE_URL`, o banco local é um PGlite gravado em `.dados/`.

## Mapa

| Caminho | O que é |
|---|---|
| `web/` | O app (React + Vite). `conta.ts` fala com o login da vitrine e com a API; `dados.ts` guarda lançamentos e categorias com escrita otimista; `telas/` tem cada tela (`Comecar.tsx` é a primeira entrada; `Habitos.tsx`, o 1 toque). |
| `servidor/api.js` | A API inteira; `api/rota.js` é a função da Vercel que chama ela. |
| `servidor/acesso.js` | Regras de quem entra (allowlist, admin, pedidos). |
| `servidor/categorias.js` | Os 12 grupos fixos (escolha/essencial) e as categorias de cada pessoa. |
| `servidor/lancamentos.js` | O "+": gravar, listar o mês com as somas, apagar com desfazer. |
| `servidor/habitos.js` | Hábitos: detecção do que se repete, hora e valor de sempre pela mediana, meta da semana. |
| `servidor/http.js` | Erro, resposta JSON, leitura do corpo e rotas com parâmetros. |
| `servidor/banco.js` | Postgres e migração. |
| `servidor/verificar-login.mjs` | Confere o token do login com Google da vitrine. |
| `test/` | Testes da API contra Postgres em memória. |

## Publicar

Todo push na `main` publica na Vercel. O build está no `vercel.json`.

Variáveis em produção: `DATABASE_URL` (Neon) e `EOPIX_ADMINS`.

## Licença

MIT
