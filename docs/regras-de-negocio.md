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

## O "+" e as categorias (03/12/2026)

| Regra | Decisão |
|---|---|
| O que um lançamento guarda | Valor em centavos (maior que zero), descrição (até 70 caracteres), categoria, data **e hora** (a hora alimenta os hábitos) e, opcional, a forma de pagamento. |
| Data | Começa em "agora". Não pode ser no futuro. |
| Categorias | 12 grupos fixos (como o Pierre, batendo com o que vem do banco) + categorias próprias dentro deles, ex.: "Pão de queijo" em Alimentação. |
| Escolha × essencial | Cada grupo já vem marcado (Lazer = escolha, Mercado = essencial). Você troca quando quiser, no grupo ou numa categoria sua. Só gasto de **escolha** entra na mesada do dia. |
| Forma de pagamento | Pix, débito, crédito ou dinheiro. Opcional. O + já sugere a última usada naquela categoria. Serve pra casar com o banco depois. |
| Apagar | Some da tela na hora, com 5 s de "desfazer". No banco fica marcado como apagado por 30 dias e depois some de vez. |
| Repetir o envio | Cada lançamento nasce com um identificador no aparelho: mandar de novo (rede ruim) não duplica. |
| Apagar uma categoria sua | Os lançamentos dela ficam no grupo; nada some. |

## Hábitos e primeira entrada (03/12/2026)

| Regra | Decisão |
|---|---|
| Como nasce um hábito | O app detecta sozinho: a mesma categoria 3 vezes ou mais em 2 semanas, perto da mesma hora. Ele pergunta "virou hábito?" e você confirma ou recusa. |
| Hábito que você já conhece | Dá pra cadastrar na primeira entrada (e depois), sem esperar 2 semanas. |
| O + de 1 toque | Aparece de 1 h antes a 1 h depois do horário típico do hábito. Um toque grava direto com o valor de sempre (a mediana) e mostra "desfazer" por 5 s; pra mudar o valor, toque no gasto depois. |
| Meta de um hábito | Em **vezes por semana** ("até 3 sorvetes por semana"). O valor vem da mediana. É opcional. |
| Primeira entrada | Um passo a passo curto: hábitos que você já sabe, revisar escolha × essencial, quanto pode gastar de escolha no mês e as metas dos hábitos. Tudo pulável. |
| "3 vezes" conta dias | Três cafés no mesmo dia não são hábito: são 3 **dias diferentes** em 2 semanas, a até 1 h da mesma hora. |
| Hora e valor de sempre | Saem dos seus lançamentos: a hora é a mediana das vezes que caíram juntas (com 3 ou mais); o valor é a mediana das últimas 10 vezes. O que você informou na primeira entrada só vale enquanto não há dado. |
| "Foi só uma vez" | O app não pergunta de novo sobre aquela categoria por 30 dias. |
| Hábito que você cadastra | Vira uma categoria sua (ou usa a que já tem o mesmo nome), e é nela que o 1 toque lança. |
| Semana da meta | De segunda a domingo, no fuso de São Paulo. Passar da meta não fica vermelho: a barra fica cheia e o texto diz quanto passou. |
| Pausar e encerrar | Pausado some do 1 toque mas fica na lista; encerrado some. Os lançamentos ficam sempre. |

## Publicação (03/12/2026)

- Repositório público. Subdomínio `eopix-fabio-araujo.vercel.app` na vitrine.
- **Todo push na `main` publica** (Vercel ligada ao GitHub).
