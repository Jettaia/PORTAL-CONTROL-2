# Clientes no cartão do depósito

## Como funciona hoje

Cada cartão de Depósitos oferece a ação **Clientes atendidos**, que abre a gestão dos vínculos.

## Resultado esperado

Mostrar os nomes atendidos logo abaixo da ação em cada cartão, mantendo a identidade do portal.

## Requisitos e aceite

1. A lista aparece abaixo de **Clientes atendidos** e mostra apenas vínculos ativos do depósito daquele cartão. Depósito sem vínculo ativo apresenta um estado vazio.
2. Vincular, encerrar e reativar atualiza a lista do cartão, mantendo os demais depósitos independentes e o foco no retorno do diálogo.
3. Usar a API autenticada existente com o mesmo escopo. Nomes longos quebram no cartão sem rolagem horizontal.

## Regressão principal

Executar `node integration/clientes-ui.visual.mjs`. A prova começa no fluxo real de Depósitos, espera o nome no cartão correto e verifica os efeitos das mudanças pelo diálogo. Antes da implementação, o cartão não contém o nome.

## Verificação e implementação

1. Ampliar a prova em navegador e reproduzir a ausência da lista.
2. Renderizar a lista a partir dos vínculos do catálogo, atualizar após gravações e preservar o cartão montado.
3. Rodar o fluxo e as regressões adjacentes. Verificar desktop, viewport móvel e a página do piloto local.

## Resultado

- Antes da mudança, a prova Playwright falhou aguardando o nome no cartão. Depois, confirmou presença abaixo da ação, estado vazio, separação por depósito, atualização ao vincular, encerrar e reativar e foco após fechar o diálogo.
- Inspeção das capturas do cenário sintético em `artifacts/clientes-visual/cartoes-depositos-final`, a 1440 × 960 e 390 × 960. O nome longo quebrou em linhas dentro do cartão.
- As seis regressões de depósitos e os checks de sintaxe passaram. No piloto autenticado, os dois cartões exibiram as listas após atualizar a aba.
