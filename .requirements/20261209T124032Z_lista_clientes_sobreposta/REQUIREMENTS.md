# Lista de clientes sobreposta na contratação

## Como funciona hoje

Abrir a seleção de **Clientes** aumenta a altura da primeira linha do formulário e empurra os campos seguintes.

## Resultado esperado

Abrir a lista sobre os campos abaixo, mantendo o lugar deles e as escolhas já feitas.

## Requisitos e aceite

1. A lista aparece abaixo do seletor, sobre o campo seguinte, sem alterar a posição do formulário em desktop e celular.
2. As caixas de seleção permanecem clicáveis. Fechar com Escape ou interagir com outro campo fecha a lista, preservando os clientes marcados.

## Regressão e plano de testes

1. Ampliar `node --test integration/pc04-planned-ui.test.mjs` para medir a posição dos campos e verificar qual elemento está por cima. A prova falha antes no deslocamento dos campos.
2. Reaproveitar o padrão de lista sobreposta do seletor de Prestador. Rodar o fluxo e inspecionar o formulário a 1440, 783 e 390 px.
3. Abrir a versão atualizada no piloto, preservando o rascunho em uso.

## Resultado

- A regressão falhou antes porque abrir a lista deslocava o campo seguinte. Depois, a posição foi preservada e a lista ficou acima do campo em 1440 × 960, 783 × 774 e 390 × 960. O roteiro também confirma fechamento por Escape, foco ou clique em outro campo, mantém as escolhas e conclui a criação na fixture. Passou junto com a prova de modelo A.
- Capturas inspecionadas em `artifacts/pc04-contexto-1796820094586`. O piloto abriu a lista sobreposta e manteve os dois clientes marcados no formulário.
