# Tutorial de links de apontamento

## As Is

O tutorial de Tablets apresenta o pareamento por código como fluxo principal. O portal já oferece link reutilizável e revogável por depósito.

## To Be

O tutorial de Tablets orienta o uso do link, com cinco capturas reais de treinamento e o layout atual do guia. A orientação sobre aparelhos pareados fica nas dúvidas comuns.

## Requisitos e critérios de aceite

1. Explicar geração, cópia, abertura direta do teclado do CPF, substituição e revogação. Usar os rótulos da interface e explicar a vinculação ao depósito e o efeito sobre o link anterior.
2. Reutilizar a estrutura e os destaques laranja do guia. Cada etapa tem captura correspondente com legenda, ampliação e impressão. A ajuda contextual de Tablets leva ao tutorial atualizado.
3. Usar dados de treinamento e endereço ilustrativo nas capturas. Conferir leitura em desktop e celular.

## Teste principal

`node --test integration/guide-ui.test.mjs`. Falha inicialmente por ainda listar o pareamento como tutorial principal. Depois valida conteúdo, capturas, ajuda contextual, ampliação e impressão no navegador.

## Plano

Adicionar asserções do conteúdo ao teste existente, capturar os estados da interface real servida localmente com dados sintéticos, inserir o tutorial e validar o guia e os assets do portal.

## Resultado

- RED confirmou o título e o fluxo antigo no ponto de entrada real do guia. GREEN passou no teste do guia e nos quatro testes de assets/produção.
- Cinco capturas novas com dados de treinamento foram conferidas no guia renderizado em desktop, tablet e celular. A captura de seleção abre com o nome do depósito legível no celular. Navegação contextual, ampliação e impressão passaram.
- Guia publicado em /prestadores na release 20261130T175313Z-guia-tablets-links. JavaScript e cinco imagens conferidos por hash no HTTPS. A ajuda contextual e as imagens também foram verificadas em navegador, com identidade de treinamento interceptada localmente. A publicação não exigiu migração.
