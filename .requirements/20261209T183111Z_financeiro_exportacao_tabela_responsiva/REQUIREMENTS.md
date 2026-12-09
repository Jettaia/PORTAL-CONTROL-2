# As Is

O Financeiro exibe centro de custo e clientes na tela. Os dois campos estão ausentes no Excel e no PDF, e a tabela usa largura mínima com rolagem lateral.

# To Be

As duas exportações incluem os campos. A tabela tem cabeçalhos e valores centralizados, colunas compactas e linhas adaptadas às telas estreitas.

# Requirements

1. Incluir “Centro de custo” e “Clientes” nas exportações em Excel e PDF da fila de Financeiro → Financeiro.
2. Centralizar o conteúdo da fila e permitir acesso a todos os campos e ações sem rolagem horizontal.
3. Aplicar a alteração no piloto local.

# Acceptance Criteria

1. Cada contratação aparece uma vez nos arquivos, com o código e os clientes selecionados, incluindo vínculos antigos. Filtros, datas e valores mantêm seus formatos.
2. A tabela desktop cabe na largura disponível. Em telas estreitas, cada contratação reorganiza os campos com rótulos visíveis, preservando a leitura, a seleção e as ações.
3. O piloto é reiniciado e serve a tela e a implementação dos relatórios atualizadas.

# Principal Regression Test

`node --test tests/fin01-cost-center-ui.test.mjs` valida a transição desktop–celular e a ausência de rolagem lateral. `integration/fin01-export.integration.mjs` valida o conteúdo dos dois formatos via HTTP autenticado, com SQL Server local. Antes da mudança, a fila extrapola a largura e os arquivos não trazem as novas colunas.

# Testing Plan

Validar a fila com dados longos e em desktop e celular. Conferir o XLSX e o PDF gerados com clientes ausentes, únicos e múltiplos, além das regressões de exportação e recibos.

# Implementation Plan

1. Acrescentar os campos à consulta e aos formatos existentes e rodar as regressões de exportação.
2. Compactar a tabela e adaptar as linhas à largura disponível, verificando a transição no navegador.
3. Reiniciar o piloto local e verificar a tela servida.

# Validation

- Antes do ajuste, o navegador detectou células desalinhadas e a exportação autenticada não tinha o cabeçalho de centro de custo.
- O teste autenticado com SQL Server conferiu ambos os arquivos e os clientes na contratação 105. A primeira e a última página do PDF foram renderizadas para revisão visual.
- O piloto local reiniciado foi validado pelo menu em larguras de 320 a 1496 px. A fila e as células couberam sem rolagem lateral, com as ações visíveis e a seleção preservada ao redimensionar.
