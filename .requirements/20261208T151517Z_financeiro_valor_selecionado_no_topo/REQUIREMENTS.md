# As Is

O valor das contratações selecionadas aparece no rodapé do Financeiro.

# To Be

O mesmo valor também aparece ao lado de “Gerar recibos selecionados”, acima da tabela.

# Requirements

1. Exibir “Valor selecionado” junto ao botão enquanto houver contratações marcadas, usando o mesmo subtotal do rodapé.
2. Aplicar a mudança no piloto local.

# Acceptance Criteria

1. Ao marcar, desmarcar, selecionar todas ou carregar mais linhas, o topo e o rodapé mostram a mesma soma. Ambos somem quando a seleção termina. O texto fica legível ao lado do botão em telas estreitas.
2. O piloto local serve os recursos HTML, CSS e JavaScript atualizados da tela.

# Principal Regression Test

O teste de seleção da tela no Edge falha antes da mudança porque o subtotal está ausente na barra de ações. Depois, confirma o valor nos dois pontos com dados sintéticos, inclusive em tela estreita.

# Testing Plan

Rodar o teste de seleção e as regressões adjacentes da barra de ações, recibos, exportação e permissões. Conferir desktop e celular e verificar os recursos servidos pelo piloto local.

# Implementation Plan

1. Estender o teste existente e executar a regressão antes da mudança.
2. Agrupar o subtotal e o botão, atualizar a soma nos dois locais e reexecutar os testes.

# Validation

- O teste de seleção falhou inicialmente porque a barra de ações não mostrava o subtotal. O teste da barra completa depois detectou o rótulo recortado em 390 px.
- Após os ajustes, cinco regressões de navegador passaram. A conferência no piloto local validou o botão e os dois totais em 1536, 1024, 390 e 320 px, com dados sintéticos.
- O piloto local retornou HTTP 200 para os dois recursos atualizados e serviu os mesmos bytes dos arquivos locais.
