# Quantidades por etapa no resumo diário

## Como está

No período com vários dias, cada linha recolhida mostra data, quantidade prevista e subtotal. As situações aparecem ao expandir a linha.

## Como deve funcionar

A linha de cada dia também informa quantas diárias aguardam entrada, estão em serviço ou estão concluídas. Pendências e cancelamentos aparecem quando existem no dia.

## Requisitos e aceite

1. Usar a mesma classificação dos cartões. Mostrar as três etapas principais, inclusive quando a contagem for zero.
2. Exibir pendências e cancelamentos com ocorrência. Cancelamentos ficam fora da quantidade prevista, mas aparecem na sua própria contagem.
3. Usar os registros do dia para as quantidades, como no subtotal. A busca ainda filtra os cartões. As quantidades ficam legíveis com a linha recolhida em desktop e celular.

## Regressão principal

O teste existente de UI em integration/diarias-ui.test.mjs monta um dia com todas as situações, valida os números antes de abrir a linha e depois confere a busca e o layout. Deve falhar inicialmente porque a linha não tem os indicadores.

## Validação e implementação

Rodar a regressão antes e depois. Reaproveitar a classificação atual para compor os números e testar no navegador com larguras de desktop e celular. Rodar também o teste adjacente da consulta de diárias.

## Evidências

- O teste falhou antes da implementação pela ausência dos indicadores no resumo recolhido.
- Depois da implementação, `node --test integration/diarias-ui.test.mjs tests/diarias-list.test.mjs` passou 2 de 2 testes. As capturas do resumo recolhido foram conferidas em 1531 e 390 px.
- Os arquivos JavaScript e CSS servidos pelo portal local foram comparados com os arquivos do checkout.

## Produção

- Publicação em 02/12/2026, revisão `66ecae0`, no endereço `/prestadores/`.
- Validação anterior à troca. 536 testes de regressão, 7 testes do piloto, sintaxe, navegador com o prefixo de produção e consulta por período em SQL descartável aprovados.
- A candidata privada respondeu com saúde `UP` e os dois arquivos esperados. Após um HTTP 502 transitório durante a troca da API, a verificação HTTPS confirmou a saúde do portal, a igualdade de hash dos arquivos publicados e a recusa de consultas sem sessão.
