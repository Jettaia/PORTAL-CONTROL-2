# As Is
A fila financeira mostra apenas o nome do depósito. O catálogo do filtro não seleciona CentroCusto; a listagem já o retorna.

# To Be
Exibir o centro de custo vinculado ao depósito na fila financeira e nas opções do filtro de depósito, localmente.

# Requirements
1. Exibir nome do depósito e centro de custo na listagem e no filtro.
2. Preservar IDs, filtros, permissões, valores e pagamentos; quando não houver centro de custo, manter apenas o nome.

# Acceptance Criteria
1. Com centro de custo, ambas as superfícies mostram `Depósito · código` como texto seguro (exemplo: `Floripa · CC-20`), conforme ajuste solicitado pelo usuário.
2. Selecionar o depósito continua enviando depositoId; limpar restaura todos autorizados. Prestadores não recebem sufixo. Campos ausentes não exibem undefined/null.

# Principal Regression Test
`node --test tests/fin01-cost-center-ui.test.mjs`: navegador headless com JS/CSS reais e API controlada, verifica rótulos e seleção/limpeza. Deve falhar antes porque o centro de custo não aparece.

# Testing Plan
Teste do catálogo real com adaptador ODBC controlado verifica projeção de CentroCusto e preservação do escopo. UI cobre centro de custo, ausência, texto especial, seleção e limpeza em desktop/mobile. Regressão adjacente: exportações financeiras.

# Implementation Plan
1. Escrever e executar regressão red.
2. Acrescentar projeção ao catálogo e sufixo textual local à UI.
3. Executar green, regressões adjacentes e inspecionar captura focal.

# Ambiente
Serena e Lad não estão disponíveis no inventário desta sessão. Portal Control usa HTML/JS próprio; não é a UI do ERP Jetta coberta por Nosso Design. Sem dependências novas ou alterações em APIs de terceiros.

# Resultado
Aplicado localmente em public/fin01.js e src/fin01.js. Red: os dois testes novos falharam pela ausência do centro de custo. Green: `node --test tests/fin01-cost-center.test.mjs tests/fin01-cost-center-ui.test.mjs tests/fin01-export.test.mjs tests/fin01-export-artifacts.test.mjs` passou 7/7. Sintaxe dos dois arquivos validada. Captura desktop inspecionada em artifacts/fin01-cost-center/1440.png; execução UI também cobriu largura 390. Prova usa JS/CSS reais com dados/API controlados e adaptador SQL controlado; não certifica sessão autenticada/banco real. Sem push/deploy.
