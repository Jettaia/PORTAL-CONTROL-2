# As Is
Financeiro ordena por liberação crescente.
# To Be
Ordenar pelo número da contratação crescente, com ID como desempate entre depósitos.
# Requirements
1. Lista e exportações usam número crescente.
2. Paginação mantém a sequência sem perder ou duplicar registros, inclusive números repetidos entre depósitos.
3. Legenda informa a ordem aplicada. Alteração apenas local.
# Acceptance Criteria
1. Números 1, 2, 10 aparecem nessa ordem, independentemente da liberação.
2. Mais de 200 registros em SQL real mantêm ordem e unicidade entre páginas.
3. Tela informa Número da contratação crescente.
# Principal Regression Test
FIN01_SQL_TESTS=YES node --test integration/fin01.integration.mjs: HTTP autenticado e SQL descartável; liberação em ordem divergente deve falhar antes e passar depois. Verificar exportData no mesmo banco.
# Testing Plan
SQL real isolado com duplicação de número entre depósitos; regressão adjacente de exportação e UI. Sem alterações em dados operacionais.
# Implementation Plan
Atualizar regressão e executar red; trocar ORDER BY e cursor para número/ID; atualizar legenda; executar green e verificações adjacentes. Reiniciar piloto pelo sinal oficial e abrir URL local.

# Validation
Red: FIN01_SQL_TESTS=YES node --test integration/fin01.integration.mjs falhou na asserção de ordem numérica (liberação divergente).
Green: mesma integração passou com 207 registros, paginação sem duplicações e exportação consistente.
Adjacentes: 7/7 testes em fin01-cost-center-ui, fin01-cost-center, fin01-export e fin01-export-artifacts. Sintaxe frontend/backend e git diff --check aprovados.
Piloto encerrado via sinal oficial com backup verificado e reiniciado localmente; HTTP 200 e nova legenda servida confirmados.
