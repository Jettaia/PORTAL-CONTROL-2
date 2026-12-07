# Situação Pago em Contratações

## Estado atual

Contratações liberadas exibem Liberada mesmo quando há baixa ativa no Financeiro.

## Resultado esperado

Operação → Contratações exibe Pago para a contratação liberada com baixa ativa. Ao desfazer a baixa, a situação volta para Liberada.

## Requisitos

1. Usar a baixa ativa para projetar Pago na lista e no detalhe.
2. Incluir Pago no filtro, na contagem da página e na exportação correspondente.
3. Preservar os estados operacionais gravados e o escopo por depósito.

## Critérios de aceitação

1. Antes da baixa e após a emissão de recibo, a contratação exibe Liberada. Após confirmar o pagamento, exibe Pago. Uma baixa desfeita ou um marcador legado sem baixa ativa não conta como pago.
2. O filtro Pago traz apenas contratações pagas. Liberada mantém as liberadas que aguardam baixa. Excel e PDF usam a situação exibida.
3. Um Gestor consulta a situação pelo mesmo acesso operacional. Um Gestor de outro depósito continua sem acesso à contratação.

## Regressão principal

Executar `node --test integration/pc04-paid-ui.test.mjs` e `$env:FIN03_SQL_TESTS='YES'; node --test integration/fin03.integration.mjs`. O primeiro usa a tela real com respostas simuladas. O segundo cria, libera, emite recibo, confirma e desfaz a baixa via HTTP autenticado e SQL sintético.

Antes do ajuste, a tela manteve Liberada enquanto a API não oferecia a situação operacional. Após o ajuste, os testes confirmaram a baixa ativa, o retorno para Liberada, o isolamento entre depósitos e a opção Pago no filtro da interface.

## Plano de testes

Rodar os dois testes antes e depois. Conferir as regressões de filtros, exportação, permissões e liberação de Contratações.

## Implementação

Projetar o estado pago nas leituras operacionais e reutilizar a apresentação de situação na lista, no detalhe, no filtro e na contagem.
