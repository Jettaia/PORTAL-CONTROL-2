# As Is

O filtro Situação mostra todas as contratações abertas juntas. A seleção para liberação já diferencia as elegíveis dentro da página.

# To Be

Em Contratações, incluir **Prontas para liberar** no filtro Situação para encontrar as elegíveis antes de marcar todas na página.

# Requirements

1. Filtrar no servidor antes da paginação, combinando a situação com os demais filtros e os depósitos autorizados.
2. Incluir somente contratações abertas, com entrada e saída reais, sem aprovação de horários pendente, sem bloqueio de liberação e sem pagamento.
3. Usar a mesma consulta filtrada nas exportações e manter a seleção por página.

# Acceptance Criteria

1. A caixa do cabeçalho marca as contratações elegíveis exibidas. A consulta financeira permanece restrita às liberações de seu escopo.
2. Horários incompletos ou pendentes impedem a entrada no resultado. Ao liberar uma contratação, ela sai dessa consulta.
3. Paginação, filtros de período e depósito e exportação consultam o mesmo conjunto elegível. A exportação identifica o filtro pelo nome exibido.

# Testing and Implementation Plan

Ampliar o fluxo existente no Edge e a integração autenticada de Contratações com SQL descartável. Executar ambos antes da mudança, implementar a opção e o filtro SQL compartilhado e repetir os testes junto às regressões de filtros e exportação.

# Validation

Antes da mudança, o Edge não encontrava a opção e a API retornava `FILTRO_INVALIDO`. Após a mudança, passaram os 105 testes do recorte de Contratações e exportação e a integração autenticada no SQL Express descartável. O piloto local reiniciou e serviu a página e o script atualizado com HTTP 200.
