# Permissão de liberação para pagamento

## As Is

O Gestor usa a mesma autorização de operação para editar e liberar contratações no depósito vinculado.

## To Be

Somente Coordenador, Diretor e Admin liberam contratações para pagamento. Gestor segue operando as contratações no escopo atual.

## Requisitos e aceitação

1. A API de conferência retorna HTTP 403 ao Gestor, inclusive com a contratação pronta. Os demais perfis autorizados respeitam a regra de cinco horas e os respectivos escopos.
2. A tela de Contratações esconde a liberação individual, a seleção em lote e o filtro de prontas para liberar do Gestor. Criar, consultar e editar continuam disponíveis conforme o vínculo.
3. O pedido de antecipação segue disponível ao Coordenador. Diretor e Admin decidem o pedido.

## Teste principal

A integração `integration/director-release.integration.mjs` testa a tentativa de liberação direta pelo Gestor autenticado no depósito da contratação após completar o prazo. O servidor antes aceita a liberação com HTTP 200. A resposta esperada é HTTP 403 e a contratação continua aberta.

## Plano

1. Registrar a regressão HTTP e definir a capacidade de liberar separada da capacidade de operar.
2. Usar a capacidade no servidor, na lista e no detalhe. Testar a ausência dos controles pelo navegador.
3. Validar os perfis autorizados, o escopo e o fluxo de antecipação. Reiniciar o piloto local e verificar a rota.

## Evidências

- No SQL descartável, o teste principal recebeu HTTP 200 como Gestor antes da correção. Após o ajuste, a mesma chamada recebeu HTTP 403 e os fluxos de Coordenador, Diretor e Admin passaram.
- O navegador confirmou que o Gestor perde a liberação individual e em lote e pode revisar o valor de uma contratação aberta.
- O piloto local foi reiniciado com backup verificado. O portal retornou HTTP 200 e a rota retornou HTTP 401 sem sessão.
