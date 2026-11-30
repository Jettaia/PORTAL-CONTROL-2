# Link de apontamento por depósito

## As Is

A operação PC05 usa pareamento e cookie do navegador. A tela pode voltar para a autorização após perder a conexão.

## To Be

O gestor disponibiliza em /prestadores um endereço reutilizável por depósito, que abre o teclado do CPF em qualquer aparelho. A autorização é conferida a cada registro.

## Requisitos e critérios de aceite

1. Gestão por depósito ativo e autorizado. Um gestor pode gerar, substituir e revogar o link do próprio depósito. O centro de custo é exibido a partir do cadastro. Um gestor de outro depósito, financeiro ou visitante não pode emitir ou revogar o link.
2. Uso sem pareamento. O endereço abre o teclado com quatro dígitos em contexto novo sem cookie, após recarga e em telas de celular e computador. Indisponibilidade temporária permite tentar novamente.
3. Substituição e revogação. Após confirmar a operação, o servidor nega imediatamente status e apontamento com a chave anterior. O novo link funciona e os registros existentes são preservados.
4. Escopo. O servidor aceita apenas contratações do depósito vinculado, mesmo se outro depósito tiver o mesmo centro de custo. A API de apontamento não retorna dados administrativos ou pessoais. Os registros identificam o depósito e continuam sujeitos às regras de horários e tentativas.
5. Compatibilidade. Os tablets pareados continuam no fluxo legado durante a transição.

## Teste principal de regressão

`$env:JETTA_B3_RUN_SQL_TESTS='YES'; node --test integration/tablets-multidepot.integration.mjs`. A API real deve falhar inicialmente ao emitir o link e, depois da alteração, persistir a emissão e rejeitar a chave antiga após substituição e revogação. O fluxo usa SQL Server e HTTP em banco descartável.

## Plano de testes

Exercitar perfil gestor autorizado, outro gestor, financeiro e visitante. Conferir escopo, persistência e auditoria no SQL, inclusive após tentativa sem autorização. Testar a página real em Edge headless, com os assets de /prestadores e contextos sem cookie.

## Plano de implementação

1. Adicionar testes HTTP/SQL e de navegação. Confirmar a falha inicial.
2. Adicionar a migração, a gestão do link e a validação por depósito em status/apontamento.
3. Integrar a gestão na aba Tablets e o link ao teclado existente.
4. Executar o teste principal e as regressões adjacentes.

## Resultado

- RED confirmado no SQL e HTTP reais. A emissão respondeu 404 antes de existir a rota.
- GREEN no SQL Server descartável, com Edge headless. Abertura e recarga sem cookies em desktop, celular e tablet, recuperação após indisponibilidade, restrição ao depósito mesmo com centro de custo compartilhado e recusa de gestão por visitante, financeiro e gestor fora do depósito.
- A rotação recusou a chave anterior em status e apontamento, inclusive numa aba já aberta. Uma falha de auditoria preservou a chave anterior. O novo endereço aceitou um apontamento. Revogação e invalidação no ensaio de recuperação recusaram as respectivas chaves. O histórico permaneceu no banco de teste.
- O limite de tentativas bloqueou temporariamente o apontamento, com retomada após a janela. O pareamento legado e o apontamento em múltiplos depósitos passaram na regressão SQL. Os dois bancos de teste foram removidos.
- A revisão independente encontrou uma referência legada inválida no filtro de escopo. A referência foi corrigida e a revisão final não apontou falhas materiais. Serena e Lad estavam indisponíveis no catálogo.
- A migração e o código foram validados localmente. A publicação usa o procedimento do ambiente.

## Publicação em 30/11/2026

- Release 20261130T122509Z-pc05-depot-links publicada em /prestadores sobre a imagem anterior verificada. O backup novo foi cifrado e passou no CHECKSUM/VERIFYONLY antes da mudança. A imagem anterior foi guardada para retorno.
- A primeira tentativa SQL reverteu integralmente por QUOTED_IDENTIFIER no sqlcmd. A segunda aplicou a migração 47 e confirmou chave primária por depósito, índice único e permissões da conta restrita.
- A regressão isolada registrou 535 de 536 aprovados no lote. O único timeout, no teste da prévia local, passou na repetição individual. Os cenários de rotação, revogação, isolamento e apontamento passaram com SQL descartável. Os testes de exclusão simultaneamente editados no checkout compartilhado ficaram fora do pacote publicado.
- HTTPS confirmou página, assets, listagem de links autenticada, tablets e contratações. A chave desconhecida recebeu 401 e a tela pública mostrou link indisponível sem pedir pareamento. A sessão temporária e a instância candidata foram removidas. A emissão e rotação funcional utilizaram dados descartáveis.
- Foi observado um HTTP 502 durante a troca da API. As verificações seguintes, inclusive três requisições consecutivas, retornaram HTTP 200. SQL, /chapa e Caddy mantiveram os contêineres anteriores à promoção.
