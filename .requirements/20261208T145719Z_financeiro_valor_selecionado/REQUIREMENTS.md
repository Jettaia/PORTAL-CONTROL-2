# As Is

O rodapé do Financeiro exibe o valor total e o pendente das contratações carregadas. A seleção já é usada para gerar recibos em lote.

# To Be

O rodapé também mostra o valor liberado das contratações selecionadas.

# Requirements

1. Exibir “Valor selecionado” em reais enquanto houver linhas marcadas, ao lado dos totais atuais.
2. Recalcular ao marcar ou desmarcar linhas, incluindo a seleção pelo cabeçalho. Usar as contratações marcadas entre todas as linhas carregadas.

# Acceptance Criteria

1. Com uma ou mais linhas marcadas, o subtotal corresponde à soma de “Valor liberado”, incluindo os centavos. Os totais da lista continuam acompanhando os registros carregados.
2. Carregar mais preserva o subtotal da seleção anterior. Desmarcar todas ou limpar a seleção pelos controles existentes remove o subtotal.

# Principal Regression Test

O comando node --test tests/fin01-selection-ui.test.mjs executa os cliques no Edge com a interface real e dados sintéticos. Antes da mudança, o subtotal está ausente após marcar uma linha. Depois, o teste verifica a soma e as transições de seleção.

# Testing Plan

Verificar no fluxo existente a seleção individual, a seleção pelo cabeçalho, a paginação, a desmarcação e a limpeza. Conferir o rodapé em desktop e celular e executar a regressão adjacente de filtros e permissões.

# Implementation Plan

1. Estender o teste existente e confirmar a falha pela ausência do subtotal.
2. Exibir o subtotal no rodapé e atualizá-lo junto aos controles da seleção. Reexecutar o teste e verificar o recurso servido pelo piloto local.

# Validation

- O teste de seleção falhou antes da implementação pela ausência do subtotal após marcar uma linha.
- Quatro testes de navegador passaram depois da implementação. O recorte cobre seleção, filtros, exportação e permissões. As imagens do teste de seleção foram conferidas em desktop e celular com dados sintéticos.
- O piloto local em 127.0.0.1:3211 retornou HTTP 200 para o JavaScript atualizado, com conteúdo idêntico ao arquivo local.
