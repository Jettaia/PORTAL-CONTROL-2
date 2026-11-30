# Publicação do Portal Control em `/prestadores/`

## Estado atual

O Caddy encaminha `/chapa/` para a API de produção. A aplicação, os arquivos gerados e a sessão são configurados para esse prefixo. Na verificação anterior, `/prestadores/` respondeu com um redirecionamento permanente para `/prestadores`.

## Estado esperado

Publicar o Portal Control em `/prestadores/` com a versão de produção do banco e das regras de negócio. Manter uma volta por configuração do Caddy durante a transição.

## Requisitos e critérios de aceite

1. Abrir `/prestadores` e `/prestadores/` com HTTP 200. Carregar arquivos, guia, tablet e API sob o novo prefixo. O acesso anônimo às APIs protegidas continua recusado.
2. Usar cookie seguro e restrito a `/prestadores`, com nome distinto. A instância antiga continua aceitando suas sessões e seus próprios arquivos e APIs.
3. Redirecionar temporariamente os links de navegação antigos, incluindo páginas HTML e parâmetros, durante a virada. Manter chamadas da API e arquivos do endereço antigo disponíveis para abas e integrações ativas. Manter o link direto do tablet antigo atendido em `/chapa/` enquanto houver tablets pareados nesse endereço.
4. Preparar e validar as configurações de publicação em paralelo, virada e volta. A volta atende `/chapa/` diretamente e encaminha a navegação em `/prestadores/` para a página equivalente antiga, sem redirecionamento recíproco.

## Teste de regressão principal

`node --test tests/chapa-production.test.mjs` e `node --test integration/chapa-production-browser.test.mjs` exercitam a entrada HTTP e o navegador com os arquivos gerados. Devem falhar inicialmente ao montar `/prestadores`, hoje recusado pela configuração, e passar para os dois prefixos após a mudança.

## Plano de testes

- Validar os dois prefixos, a política de sessão, a recusa anônima e os arquivos no runner Node existente.
- Exercitar o Caddy com os modos paralelo, virada e volta por HTTP. Conferir 302, caminho, parâmetros, ausência de cache e continuidade dos recursos antigos.
- Antes da virada, verificar as duas URLs em produção, a sessão e consultas autorizadas pelo runtime. Após a virada, repetir essas verificações e registrar o estado da transição.

## Ordem de implantação

1. Parametrizar servidor e geração de arquivos e executar os testes HTTP e de navegador.
2. Preparar, validar e ensaiar as configurações do Caddy com a instância antiga disponível.
3. Publicar a nova instância em paralelo, validar e ativar o redirecionamento de navegação.
4. Manter a instância antiga durante a transição. Retirar somente após verificar o uso residual de API, arquivos e tablets no prefixo antigo.

## Evidência da virada

- O teste HTTP inicial falhou com `Configuração de produção inválida` ao montar `/prestadores`. Os 6 testes direcionados de HTTP e navegador e os 4 testes da configuração do Caddy passaram após a mudança.
- A regressão completa de `tests/` e `integration/` passou com 536 testes e nenhum skip usando `--test-concurrency=3`. A primeira execução com paralelismo padrão teve 9 timeouts de navegador, que passaram também na repetição serial. A checagem de sintaxe e os 7 testes de infraestrutura do piloto passaram.
- Em 30/11/2026, login com credencial de teste, consulta autenticada de contratações, bloqueio por permissão, isolamento de cookies e logout foram validados em ambos os prefixos, antes e depois da virada. Conta e sessões temporárias removidas após cada teste.
- O retorno foi ensaiado em produção antes da virada. Durante a recarga final, 24 verificações HTTPS seguiram o link antigo e receberam HTTP 200. A verificação externa confirmou o 302 sem cache, caminho e parâmetros preservados e acesso direto ao tablet antigo.
- A instância antiga foi mantida. A consulta de produção encontrou 9 tablets pareados antes de `/prestadores/` e com sessão vigente após a virada.
