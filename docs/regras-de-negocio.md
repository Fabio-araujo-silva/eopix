# Regras de negócio do eopix

Cada regra aqui foi decidida em conversa com o Fabio antes de virar código. Quando uma
regra muda, a data e o motivo ficam registrados.

## Princípios (01/12/2026)

- O cérebro do app é o estudo do consumo diário de cada pessoa.
- Quatro cérebros respondem "posso?": **orçamento** (cabe no mês), **padrão próprio**
  (comparado com o seu normal), **mesada do dia** (um número que sobe e desce) e **troca**
  (o que você deixa de ter).
- **O app nunca diz não. Só sugere.**

## O "seu normal" (03/12/2026)

- Usa os dois: o app mede o que você faz (mediana das últimas semanas, por hábito) e você
  pode fixar uma meta por hábito. Com meta, a sugestão compara com ela; sem meta, com o real.

## De onde vêm os dados (03/12/2026)

- Tentar a Pluggy. O **Meu Pluggy** é grátis pra ler os próprios dados: cada pessoa liga os
  bancos em meu.pluggy.ai e o eopix lê pelo conector MeuPluggy. Falta confirmar se uso por
  amigos ainda conta como pessoal nos termos deles.

## Acesso (03/12/2026)

| Regra | Decisão |
|---|---|
| Como se entra | Só com Google, pelo login da vitrine fabio-araujo. Vale pro Fabio também. |
| Quem pode usar | O Fabio e amigos numa allowlist de e-mails. |
| Quem mexe na allowlist | Só o admin, na tela `/admin`. Admins vêm da variável `EOPIX_ADMINS`, nunca do banco. |
| Fora da lista | Vê "o eopix ainda é fechado" e pode pedir acesso. O pedido aparece no `/admin` e é liberado com um toque. |
| Pedir de novo | Não duplica nem muda a data do pedido. |
| Recusar | Tira da fila; a pessoa pode pedir de novo. |
| Remover da lista | A pessoa perde o acesso, mas os dados dela ficam. |
| Liberar antes de a pessoa entrar | Pode: o e-mail entra na lista e vale no primeiro login. |
| O que o admin vê | Como no Pierre: só e-mails, pedidos e último uso. Nenhuma tela mostra gasto de outra pessoa. A página `/privacidade` explica isso. |

## Publicação (03/12/2026)

- Repositório público. Subdomínio `eopix-fabio-araujo.vercel.app` na vitrine.
- **Todo push na `main` publica** (Vercel ligada ao GitHub).
