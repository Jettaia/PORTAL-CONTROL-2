# As Is
Financeiro permite emissão individual ou lote por período, sem seleção da lista.
# To Be
Selecionar contratações com checkbox e emitir seus recibos pelo botão Gerar recibos selecionados.
# Requirements
1. Checkbox por contratação e selecionar todas as linhas carregadas, com contador.
2. Emissão apenas dos itens selecionados pela rota individual existente; preservar recibos existentes e apresentar sucesso/falha por contratação.
3. Reutilizar impressão de lote para resultados com recibo. Seleção mantida ao carregar mais e limpa ao alterar filtros, atualizar consulta, sair da tela ou autenticação.
4. Controles disponíveis apenas para quem pode emitir; bloquear duplo clique e suspender próximas emissões se consulta/sessão mudar.
# Acceptance Criteria
1. Selecionar duas linhas emite somente seus IDs; desmarcar exclui da ação.
2. Recibo existente não recebe POST; falha parcial não impede os demais; novo clique após a atualização não reemite recibos existentes.
3. Carregar mais preserva seleção, trocar filtro limpa e impede ação com linhas antigas.
4. Gestor sem permissão não recebe controles de emissão; autenticação removida cancela a sequência.
# Principal Regression Test
node --test tests/fin01-selection-ui.test.mjs executa interface real no Edge com API controlada; antes deve falhar por falta de checkbox; depois verifica seleção, POSTs e resultados.
# Testing Plan
Fluxo UI de seleção, paginação, emissão, impressão, falha parcial, filtros e permissão. Regressões adjacentes de financeiro/recibos e sintaxe.
# Implementation Plan
Escrever teste e obter red. Adicionar controles/estado/estilo e emissão sequencial usando endpoint existente. Rodar green, regressões e validar recursos no servidor local. Nenhum deploy.

# Validation
Red: node --test tests/fin01-selection-ui.test.mjs falhou por ausência do botão de geração dos selecionados.
Green: fluxo no Edge passou com seleção individual/todas, desmarcação, paginação, emissão só dos IDs escolhidos, recibo existente preservado, falha parcial, impressão, limpeza por filtros/saída e cancelamento da sequência na troca de autenticação, ausência de controles sem permissão.
Adjacentes aprovados: 11 testes em fin01-cost-center-ui, fin01-export, fin02-batch/document, fin02-document-ui e fin03-import-ui. Teste principal reexecutado após o ajuste final e aprovado.
Screenshots desktop/mobile em artifacts/fin01-selection, usando dados sintéticos e CSS real. API controlada no teste; nenhuma emissão em dados operacionais para validação. Backend reutiliza endpoint individual existente.
Sintaxe JS e git diff --check aprovados; script local servido com HTTP 200 e novo botão confirmado. Sem deploy.
