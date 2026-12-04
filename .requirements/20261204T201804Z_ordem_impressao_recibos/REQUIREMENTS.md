# Ordem dos recibos na impressão em lote

## Estado atual

A impressão segue a ordem dos identificadores enviados pela tela.

## Resultado esperado

O documento impresso ou salvo em PDF agrupa os recibos em ordem alfabética de prestador e em ordem cronológica dentro de cada grupo. A prévia e a geração seguem a ordem atual.

## Requisitos

1. Aplicar a ordenação na rota de impressão compartilhada pelos lotes do período e das contratações selecionadas.
2. Agrupar pelo cadastro do prestador, independentemente do depósito. Ordenar os grupos pelo nome em português do Brasil.
3. Ordenar pelo dia do serviço e, no mesmo dia, pelo número da contratação. Usar os IDs como desempate estável.

## Critérios de aceitação

1. A tela envia a sequência atual e a janela de impressão mostra as páginas na nova sequência.
2. Nomes acentuados ficam na ordem alfabética esperada, recibos do mesmo prestador ficam juntos e homônimos são agrupados por cadastro.
3. O recibo de data anterior vem primeiro e a contratação 2 vem antes da 11 no mesmo dia. Cada recibo ocupa uma página.

## Regressão principal

Executar `node --test integration/fin02-batch-layout-ui.test.mjs`. O teste aciona a impressão pela interface e confere a sequência entregue no documento. Antes do ajuste, a sequência segue os IDs enviados pela tela.

## Plano de testes

Executar a regressão antes e depois do ajuste e conferir os fluxos adjacentes de geração por período e por seleção.

## Implementação

Ordenar os recibos dentro do serviço de impressão e reaproveitar a renderização existente.
