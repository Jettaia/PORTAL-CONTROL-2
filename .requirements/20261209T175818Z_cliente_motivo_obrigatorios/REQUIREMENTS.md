# Cliente e motivo obrigatórios na contratação

## As Is

No formulário e na API do PC04, cliente e observação são opcionais. O formulário usa o rótulo Observação.

## To Be

O piloto local exige pelo menos um cliente do depósito e um motivo preenchido para criar uma contratação.

## Requirements

1. Exigir pelo menos um cliente do depósito selecionado.
2. Exigir texto no campo Motivo da contratação. Exibir o mesmo rótulo no resumo.
3. Aplicar primeiro no piloto local e preservar o acesso às contratações anteriores.

## Acceptance Criteria

- O formulário e a API rejeitam a criação sem cliente ou com motivo ausente, vazio ou formado somente por espaços.
- É possível criar uma contratação com cliente vinculado e motivo válido, com suporte à seleção múltipla disponível.
- As contratações existentes, inclusive as que não possuem cliente ou motivo, continuam consultáveis.

## Testing Plan

- SQL de integração para criação válida, campos obrigatórios, vínculos e consulta legada.
- Formulário no navegador para validar os campos e o rótulo no cadastro e no resumo.
- Verificação HTTP do piloto local após iniciar com as alterações.

## Implementation Plan

1. Cobrir as criações inválidas no teste de integração.
2. Aplicar a validação na API usando o contexto de cliente já presente.
3. Ajustar o formulário e o resumo, validando com o teste de navegador.
4. Subir e conferir o piloto local.
