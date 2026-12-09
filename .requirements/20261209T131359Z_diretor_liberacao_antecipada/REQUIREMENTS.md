# Diretor e liberação antecipada de contratações

## Estado atual

O Coordenador atua nos depósitos vinculados. O Admin supervisiona todos os depósitos. A conferência individual e a seleção em lote usam a mesma rota de liberação após os horários reais e a resolução de pendências.

## Estado esperado

1. Admin pode cadastrar e editar o perfil Diretor. O Diretor pode aprovar ou recusar horários e liberar contratações em qualquer depósito. As demais operações seguem os vínculos.
2. A liberação normal exige cinco horas completas desde a criação da contratação, usando o relógio do banco. Os horários e demais validações existentes continuam obrigatórios.
3. Somente o Coordenador pode solicitar uma exceção para contratação elegível de depósito vinculado, com justificativa.
4. A solicitação chega no sininho de Admin e Diretor. Ambos podem aprovar e liberar na mesma transação ou recusar. Uma solicitação vencida, decidida ou associada a versão anterior não permite liberação antecipada.

## Aceite

1. O login retorna Diretor. Ele supervisiona fora do vínculo e recebe bloqueio ao tentar editar ou administrar usuários nesse cenário.
2. A API rejeita a liberação antes do prazo inclusive para Admin. Na primeira oportunidade a partir das cinco horas, a liberação normal funciona.
3. A API bloqueia outros perfis e solicitações repetidas. A interface oferece a ação somente para Coordenador elegível.
4. A notificação e a decisão são restritas aos aprovadores. A aprovação libera com a identificação do decisor e uma decisão concorrente ou repetida não altera o resultado.

## Teste principal

`integration/director-release.integration.mjs` exercita SQL descartável, login, cadastro, operações e notificações pela API. Antes da alteração, o cadastro do Diretor retorna função inválida e a conferência prematura é aceita.

## Plano de testes e implementação

1. Registrar regressão real antes da implementação.
2. Provisionar o catálogo, gravar o perfil e separar a supervisão global da autorização para as demais operações.
3. Centralizar a trava na rota de conferência usada pela liberação individual e em lote. Persistir e decidir solicitações com revalidação da versão.
4. Integrar a interface e o sininho às permissões retornadas pela API e rodar as regressões próximas.

## Verificação

- A regressão autenticada falhou inicialmente com `FUNCOES_INVALIDAS` ao cadastrar Diretor. Depois, o teste passou com criação e login reais, supervisão de outro depósito, recusa de edição fora do vínculo, bloqueio antes das cinco horas, aprovação e recusa da exceção, solicitação desatualizada e liberação normal após o prazo.
- No navegador, a seleção em lote bloqueou a contratação antes do prazo. O Coordenador enviou a justificativa e o Diretor abriu a solicitação pelo sininho e a aprovou. O teste de cadastro também criou a conta com a função Diretor após restaurar a sessão antes do carregamento dos scripts de Usuários.
- O piloto local recebeu a migração 52 com backup verificado. Após reiniciar, a página carregou com a função Diretor e a nova rota respondeu HTTP 401 sem sessão.
