# Migrar tablets pareados para `/prestadores/`

## Estado atual

Os tablets pareados em `/chapa/` têm um cookie seguro e limitado à API desse prefixo. O mesmo banco valida sessões nos dois endereços. A página antiga continua disponível.

## Estado esperado

Cada tablet com uma sessão antiga válida pode abrir o endereço novo no mesmo navegador e continuar usando o pareamento existente. Liberar primeiro em um tablet físico, com retorno pelo endereço antigo.

## Requisitos e critérios de aceite

1. Validar o cookie antigo no fluxo existente e emitir seu equivalente limitado à API de `/prestadores/`. A sessão nova passa pela consulta de status antes de abrir a página operacional. A sessão antiga segue válida para retorno.
2. Recusar requisições de migração de outra origem, sessões administrativas e sessões de tablet inválidas. Ausência de autorização mantém o link para a página antiga.
3. Restringir o piloto ao link de teste e manter os demais tablets em `/chapa/`. Preparar a liberação geral reversível para depois da confirmação no aparelho físico.

## Teste de regressão principal

`py -3 production/test-edge-config.py` exige as rotas controladas de piloto e generalização, inexistentes no início. Exercitar também o Caddy real e o SQL com um tablet temporário e um perfil de navegador novo com cookie somente em `/chapa/`. Confirmar a transição, ausência de chamada de pareamento e acesso pelos dois caminhos.

## Plano de testes

- Validar a configuração Caddy, a origem, a chave do piloto, a recusa sem sessão, a sessão antiga e a nova no navegador.
- Confirmar que o piloto preserva os links antigos e que a liberação geral ainda permite abrir o endereço antigo para voltar.
- Demonstrar o piloto num dos aparelhos físicos antes da liberação geral.

## Ordem de implantação

1. Preparar a página de migração e a validação das duas configurações do Caddy.
2. Publicar somente o piloto e testar com um tablet temporário sem alterar os tablets operacionais.
3. Confirmar em um tablet físico e liberar a migração para os demais. Manter o retorno para `/chapa/`.

## Evidência do piloto

- O teste de configuração falhou inicialmente pela ausência da migração. Os 6 testes passaram após a implementação. O Caddy validou os snapshots restrito e geral e publicou somente o restrito.
- Chromium com perfil de tablet, HTTPS e o SQL de produção validou um tablet temporário. A sessão antiga abriu o teclado em `/prestadores/`, sem chamada de pareamento. A abertura pelo endereço antigo continuou funcionando. Origem incorreta, ausência de sessão, sessão administrativa e sessão revogada foram recusadas. O registro temporário foi removido.
- O usuário confirmou que um tablet físico abriu o teclado em `/prestadores/` sem pedir código. A liberação geral foi ativada em 30/11/2026. No teste em produção após a virada, um tablet temporário com cookie apenas de `/chapa/` migrou a partir do link antigo, abriu o teclado e voltou pela URL de retorno. O registro temporário foi removido. Os demais aparelhos entram no fluxo ao abrir ou recarregar o link antigo.
