# As Is

A lista de Contratações permite marcar uma contratação elegível por vez para a prévia de liberação.

# To Be

Adicionar uma caixa no cabeçalho para marcar ou desmarcar as contratações elegíveis da página atual.

# Requirements

1. Aplicar a seleção a todas as linhas elegíveis da página com os filtros aplicados.
2. Manter a caixa sincronizada com a seleção manual e as mudanças de consulta.

# Acceptance Criteria

1. Marcar a caixa inclui somente itens elegíveis e visíveis na página. Desmarcá-la limpa a seleção. A prévia representa exatamente a seleção resultante.
2. A caixa fica parcialmente marcada quando só parte dos itens elegíveis está selecionada, desabilitada na ausência de elegíveis e ausente no acesso de consulta financeira. A seleção é limpa ao trocar de página ou aplicar filtros.

# Principal Regression Test

`node --test tests/pc04-release-selection-ui.test.mjs` valida a ação no Edge, a prévia e os registros enviados. Antes da mudança, o teste falha pela ausência da caixa no cabeçalho.

# Testing and Implementation Plan

Ampliar o cenário de seleção no teste existente, reutilizar a regra de elegibilidade das linhas no cabeçalho e rodar a prova e as regressões de paginação, filtros e layout.

# Validation

O teste falhou pela ausência da caixa antes da mudança. Depois, passaram os três testes de navegador da seleção, dos filtros e do layout. O JavaScript atualizado respondeu com HTTP 200 no piloto local.
