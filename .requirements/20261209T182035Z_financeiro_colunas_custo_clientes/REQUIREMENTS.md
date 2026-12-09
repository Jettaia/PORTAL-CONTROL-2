# As Is

O Financeiro mostra o centro de custo junto do depósito e a fila não apresenta os clientes da contratação.

# To Be

A tabela de Financeiro → Financeiro apresenta “Centro de custo” e “Clientes” em colunas próprias, ao lado de “Prestador / depósito”.

# Requirements

1. Exibir o centro de custo da contratação na coluna dedicada.
2. Exibir os nomes dos clientes selecionados na contratação, incluindo vínculos antigos de cliente único.
3. Aplicar e validar a alteração no piloto local.

# Acceptance Criteria

1. A célula de prestador e depósito mostra seus respectivos nomes. O código aparece na coluna “Centro de custo”.
2. Contratações com um ou vários clientes exibem os respectivos nomes. Campos sem dados usam “—”. A consulta mantém uma linha por contratação.
3. O piloto local serve a alteração. A tabela continua navegável em desktop e celular.

# Principal Regression Test

`node --test tests/fin01-cost-center-ui.test.mjs` valida a fila renderizada no navegador. Antes da mudança, falha pela ausência das colunas. A integração `FIN01_SQL_TESTS=YES` valida a lista autenticada com SQL Server, incluindo vínculos atuais, antigos e ausentes.

# Testing Plan

Executar os testes de navegador e SQL antes e depois, seguidos pelas regressões existentes de seleção, recibos e exportação.

# Implementation Plan

1. Incluir os clientes selecionados na consulta paginada e validar sua resposta autenticada.
2. Renderizar as duas colunas e validar em desktop e celular.
3. Atualizar o piloto local e verificar os recursos servidos.

# Validation

- Antes da mudança, o navegador falhou pela ausência da coluna de centro de custo e a integração SQL falhou pela ausência de `Clientes` na resposta.
- Após a mudança, passaram os sete testes focados, a integração HTTP autenticada com SQL Server e a regressão visual de recibos.
- O piloto em `127.0.0.1:3211` foi reiniciado e serviu os recursos atualizados. A navegação pelo menu e a rolagem da tabela foram verificadas com registros sintéticos.
