# Acesso ao Financeiro por perfil

## Estado atual

Coordenador e Gestor consultam a fila, os recibos e o extrato dos seus depósitos. Coordenador também pode emitir recibos e confirmar pagamentos.

## Resultado esperado

A aba Financeiro, incluindo Extrato, fica disponível ao administrador e ao Financeiro. A regra bloqueia Coordenador e Gestor inclusive com função Financeiro adicional.

## Requisitos

1. Ocultar o menu Financeiro e redirecionar links diretos e antigos para Início para os perfis bloqueados.
2. Proteger a API de consultas, exportações, recibos, anexos, pagamentos e importação.
3. Preservar o acesso financeiro autorizado e a operação de Contratações.

## Critérios de aceitação

1. A sessão de Coordenador ou Gestor redireciona os links sem consultar a API financeira.
2. Requisições autenticadas dos perfis bloqueados recebem HTTP 403 e não geram recibos nem pagamentos.
3. Administrador e Financeiro navegam no módulo. Coordenador e Gestor mantêm Contratações.

## Regressão principal

Executar `node --test integration/finance-access-ui.test.mjs` e `$env:FIN01_SQL_TESTS='YES'; node --test integration/fin01.integration.mjs`. Os testes usam a interface local e a API autenticada com banco sintético. Antes da correção, o menu aparece e a consulta retorna HTTP 200 para o Gestor.

Resultado observado antes do ajuste. O menu estava visível e o endpoint da fila respondeu HTTP 200 para Gestor. Com a alteração, os dois testes passaram. A interface redirecionou os links bloqueados e a API respondeu HTTP 403 sem criar recibos ou baixas.

## Plano de testes

Rodar os regressivos antes e depois da alteração e as suítes adjacentes de fila, extrato, recibos e pagamentos.

## Implementação

Aplicar a restrição nos pontos de entrada do Financeiro e validar os fluxos por perfil.
