# Cliente e observação na nova contratação

## Como funciona hoje

Nova contratação usa o catálogo operacional de Depósitos, Prestadores, Atividades e Gestores. Os vínculos de clientes são cadastrados por depósito em Cadastros.

## Resultado esperado

Selecionar um cliente atendido no depósito escolhido e escrever a observação com o motivo da contratação. Ambos ficam disponíveis no resumo da contratação.

## Requisitos e aceite

1. Mostrar **Cliente** ao lado de Depósito. Listar vínculos ativos do depósito dentro do escopo do operador, limpar a seleção ao trocar de depósito e sinalizar quando não houver cliente disponível.
2. Aceitar **Observação** em texto livre de até 800 caracteres. Salvar cliente e observação na própria transação e reler no resumo operacional, incluindo depois do encerramento do vínculo em Cadastros.
3. Os dois campos são opcionais para permitir contratações sem cliente associado e compatibilidade com registros anteriores. A API recusa um cliente de outro depósito e vínculos encerrados. A justificativa retroativa continua sendo um campo distinto.
4. Preservar a identidade visual existente e verificar os novos campos a 390 e 1440 px. Aplicar ao piloto a migração aditiva com backup verificado e preservação das tabelas anteriores.

## Regressão principal

`node --test integration/pc04-planned-ui.test.mjs` prova o formulário real e deve falhar antes no seletor de Cliente. `node --test integration/clientes.integration.mjs` com SQL Express isolado deve falhar antes no POST com os dois campos. O teste real valida escopo, vínculo, detalhe e compatibilidade.

## Etapas e plano de testes

1. Executar os testes novos contra o fluxo anterior. Implementar a migração, a projeção do catálogo e a persistência do contexto. Executar a prova de SQL isolado.
2. Ajustar o formulário e o resumo, executar a prova de navegador e inspecionar as capturas. Conferir os testes adjacentes de contratação e troca de depósito.
3. Aplicar a migração ao piloto local e conferir a disponibilidade dos campos na aba aberta pelo usuário.

## Resultado e verificação

- No SQL Express descartável, o POST retornava `CAMPOS_INVALIDOS` antes e passou depois. `integration/clientes.integration.mjs` comprovou cadastro e releitura com texto multilinha, catálogo por escopo, recusa do vínculo encerrado e de outro depósito, observação longa demais e criação com campos omitidos.
- O Playwright comprovou troca de depósito, limpeza da seleção, bloqueio do seletor sem vínculos, envio dos campos e exibição no resumo. As capturas inspecionadas a 1440 e 390 px estão em `artifacts/pc04-contexto-1796819099374`, com dados sintéticos. As provas de modelo A e transferência também passaram.
- `node --test tests/pc04.test.mjs tests/pc04-depot-change.test.mjs` passou com 110 casos. Alterações confinadas à criação e consulta operacional do contexto registrado.
- A migração local preservou 81 tabelas anteriores com backup verificado. O piloto reiniciou e o formulário atualizado foi aberto na sessão autenticada com os campos novos e clientes disponíveis no depósito inicial.
