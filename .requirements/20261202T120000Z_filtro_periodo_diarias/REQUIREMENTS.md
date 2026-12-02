# Filtro de período em Diárias

## Como está

A aba consulta uma única data de serviço por depósito e mostra o total previsto e os cartões por situação. A API de Contratações já oferece início e fim inclusivos e paginação por cursor.

## Como deve funcionar

A aba abre em Hoje. A mesma consulta permite selecionar dois limites de data ou usar atalhos. Um único dia abre o quadro de situações. Vários dias mostram um total consolidado e um resumo expansível para cada data com contratações.

## Requisitos

1. Filtrar por data do serviço com os campos De e Até, por depósito, com os atalhos Hoje, Esta semana e Semana passada.
2. Mostrar um total previsto e uma contagem de diárias, com subtotal por dia no período. Canceladas continuam acessíveis e ficam fora dos valores e das quantidades previstas.
3. Mostrar o quadro atual para um dia e permitir abrir cada dia do período para ver os mesmos cartões e suas situações.
4. Buscar por nome ou número em todo o resultado e preservar os totais do depósito. Informar intervalo inválido, resultado vazio e falha de consulta.

## Critérios de aceite

1. As extremidades são inclusivas, todas as páginas usam os mesmos filtros e os atalhos seguem a semana de segunda a domingo em São Paulo.
2. O total do período soma os valores previstos de todos os dias e os subtotais mostram a mesma regra por data.
3. Cada dia do período abre de modo independente. Um dia único mostra o quadro imediatamente e o cartão ainda abre a contratação.
4. A busca exibe somente as ocorrências correspondentes. Um filtro inválido mantém a consulta anterior. Uma falha em qualquer página não publica um total parcial.

## Regressão principal

`node --test integration/diarias-ui.test.mjs` abre a aba real no navegador, escolhe um intervalo, verifica os parâmetros da listagem paginada, os valores consolidados e a abertura dos cartões. A versão inicial falha porque só dispõe de um campo de data. As respostas do backend são controladas para verificar precisamente a paginação e os totais.

## Validação

Rodar a regressão principal antes e depois da alteração, o teste adjacente da listagem de Contratações e a verificação sintática do projeto. Validar interação e largura em desktop e celular.

## Implementação

1. Estender o cenário existente para expressar a transição entre um dia e vários dias, incluindo o caso inválido.
2. Reusar a listagem por intervalo e renderizar o quadro conforme o período aplicado, mantendo valores em centavos.
3. Adaptar os controles e os resumos por dia às larguras já cobertas pelo teste.

## Evidências

- Antes da implementação, o teste de navegador falhou ao procurar o controle De.
- Após a implementação, `node --test integration/diarias-ui.test.mjs tests/diarias-list.test.mjs` passou 2 de 2 testes, com paginação, busca, intervalo inválido, falha intermediária, abertura por teclado e larguras de 1531, 630 e 390 px.
- Capturas com dados de teste em `artifacts/diarias-presenca-1796211043413/`.

## Produção

- Publicação em 02/12/2026, revisão `0261e46`, no endereço `/prestadores/`.
- Validação anterior à troca. Regressão de 536 testes, 7 testes do piloto e 835 arquivos com sintaxe verificada. Fluxo de Diárias no navegador com o prefixo de produção e consulta paginada no SQL descartável aprovados.
- Candidata privada conferida antes da troca. Após um HTTP 502 transitório durante a recriação da API, a verificação HTTPS confirmou saúde `UP`, igualdade de hash dos dois arquivos publicados e HTTP 401 nas consultas sem sessão.
