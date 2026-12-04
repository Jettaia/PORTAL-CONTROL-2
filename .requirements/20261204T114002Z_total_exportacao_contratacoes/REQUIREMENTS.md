# Total nas exportações de contratações

## As Is

O PDF e o Excel usam um total que soma o valor de todas as linhas exportadas, inclusive as canceladas.

## To Be

O total deve somar apenas os valores das contratações abertas e liberadas. As canceladas devem continuar visíveis com seu valor e situação, conforme os filtros da exportação.

## Requirements

1. Aplicar a regra de soma aos dois formatos.
2. Preservar as linhas e a quantidade da exportação, incluindo as canceladas que correspondem aos filtros.

## Acceptance Criteria

1. Com R$ 120,00 em aberto, R$ 150,25 liberados e R$ 75,50 cancelados, o total nos dois arquivos é R$ 270,25. Com apenas canceladas, o total é R$ 0,00.
2. A exportação mista contém três registros. A linha cancelada conserva o valor de R$ 75,50 e a situação `CANCELADA`.

## Principal Regression Test

`node --test tests/pc04-export.test.mjs` executa o serviço de exportação com dados sintéticos e inspeciona os valores no Excel e no PDF gerados pelos renderizadores reais. Antes da correção, os dois formatos exibem R$ 345,75 e o filtro de canceladas produz R$ 75,50 como total.

## Testing Plan

Executar a regressão principal, os testes de formatação do Excel, os testes de período e os testes de exportação financeira que compartilham os renderizadores.

A regressão reproduziu R$ 345,75 nos dois arquivos e R$ 75,50 com o filtro de canceladas antes da correção. A execução final passou os 26 testes do recorte, incluindo R$ 270,25 nos dois arquivos gerados e R$ 0,00 com o filtro de canceladas.

## Implementation Plan

1. Reproduzir a soma incorreta com registros abertos, liberados e cancelados.
2. Excluir `CANCELADA` apenas da soma no relatório compartilhado e confirmar o resultado nos dois arquivos.
3. Identificar no resumo do PDF de contratações que o total exclui canceladas e verificar os renderizadores adjacentes.
