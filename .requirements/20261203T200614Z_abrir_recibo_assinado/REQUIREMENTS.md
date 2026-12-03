# As Is

O link **Abrir recibo** na tabela do Financeiro abre o recibo gerado pelo portal, inclusive quando existe uma baixa ativa com recibo assinado.

# To Be

Em uma contratação **Paga**, o link da tabela abre em nova aba o arquivo assinado vinculado à baixa ativa.

# Requirements

1. Direcionar o link das contratações pagas ao arquivo ativo, incluindo substituições registradas depois de carregar a tabela.
2. Exibir o arquivo enviado no navegador com o tipo original e exigir a sessão e o escopo de acesso da contratação.
3. Preservar a consulta do recibo emitido antes da baixa e o download de versões no detalhe.

# Acceptance Criteria

1. Ao clicar em **Abrir recibo** numa linha paga, a aba aponta para o recibo da baixa ativa.
2. A API retorna o conteúdo original em modo de visualização e sem cache. Após substituição, a mesma URL serve o novo arquivo. Sem baixa ativa ou acesso à contratação, a API não entrega o arquivo.
3. A linha **Recibo gerado** abre a impressão. O endpoint de versões históricas continua entregando downloads.

# Principal Regression Test

Execute `node --test integration/fin01-model-a-ui.test.mjs`. No Edge, a linha paga encaminha hoje para a impressão e deve passar a encaminhar para o recibo assinado em nova aba.

# Testing Plan

Execute também `$env:FIN03_SQL_TESTS='YES'; node --test integration/fin03.integration.mjs` em SQL Express descartável. Confira os bytes retornados, o acesso por perfil, a substituição e o desfazimento.

# Implementation Plan

1. Provar a regressão na tabela e no endpoint autenticado.
2. Criar a consulta do arquivo da baixa ativa e servir o conteúdo inline.
3. Direcionar as linhas pagas à nova URL e repetir os testes.

# Validation

O teste da tabela falhou antes do ajuste porque o link da linha paga abria a impressão. Depois do ajuste, passaram seis testes focados, incluindo a abertura em nova aba no Edge. A integração autenticada FIN03 passou em SQL Express descartável e confirmou o conteúdo, o escopo de acesso, a substituição e o desfazimento. Um PDF sintético abriu no visualizador do Edge com os cabeçalhos da rota. O piloto local reiniciou e serviu o script atualizado com HTTP 200. A rota do recibo exigiu sessão, com HTTP 401 no acesso anônimo.
