# Trava de contratações retroativas

## As Is

O PC-04 usa a data da entrada prevista como data do serviço. Criar ou alterar essa data pode gravar dias passados. O histórico já registra o autor da operação e apresenta o motivo dos eventos que o incluem.

## To Be

O servidor compara a data do serviço com o dia em Brasília. Somente o admin pode criar uma contratação com data passada ou mudar a data para um dia passado, com justificativa no histórico.

## Requirements

1. Validar na criação e quando a data do serviço mudar pelos horários previstos.
2. Permitir a exceção somente ao admin com motivo obrigatório, registrado no histórico e na auditoria existentes.
3. Orientar a escolha da data no formulário e solicitar a justificativa quando aplicável.

## Acceptance Criteria

1. Gestor e coordenador recebem recusa na API para datas passadas. Hoje e datas futuras são permitidos. Alterar só os horários no mesmo dia de um registro existente não muda a data do serviço.
2. Admin com motivo vazio ou inválido recebe recusa. Com motivo válido, o evento da criação ou edição contém o motivo e o autor.
3. O formulário sinaliza a restrição para os demais perfis e exige o preenchimento do campo quando o admin escolhe uma data retroativa.

## Principal Regression Test

`node --test tests/pc04.test.mjs` chama as rotas HTTP reais com relógio fixo e ODBC controlado. Antes da correção, a rotina tenta gravar a operação que deveria recusar. Depois, o teste verifica o status HTTP, a ausência de escrita nas recusas e os eventos nas gravações permitidas.

## Testing Plan

Cobrir gestor, coordenador e admin, os dois lados da meia-noite em Brasília, a mudança de data e o ajuste sem mudança de dia. Usar o teste integrado local descartável para provar a sessão real e o histórico persistido. Exercitar calendário e justificativa no navegador.

## Implementation Plan

1. Adicionar a regressão HTTP e provar a falha.
2. Aplicar a trava e reutilizar os eventos e a validação de motivo de PC-04. Reexecutar o teste HTTP.
3. Ligar os formulários à permissão validada pelo servidor. Rodar a regressão de navegador e a integração SQL local.

## Evidência de validação

- Regressão HTTP em vermelho antes da correção. A edição retroativa entrou na rotina de gravação em vez de retornar 403.
- Regressão HTTP em verde com 91 casos aprovados. A permissão muda exatamente à meia-noite em Brasília.
- Regressão de navegador em vermelho quando o campo de justificativa estava ausente, seguida de dois testes de fluxo aprovados.
- SQL Server local descartável com `integration/contract-responsibles.integration.mjs` e `integration/pc04.integration.mjs` aprovados. O histórico retornou o motivo e o autor admin em ambas as operações retroativas.
- Suíte geral com três processos de teste simultâneos. 533 casos aprovados, zero falhas e zero casos ignorados.

## Ajuste no período previsto

O formulário aceitava preencher uma saída prevista em data anterior à entrada. A API já recusava o período invertido.

- Na criação e na edição, o calendário de saída usa a data de entrada como mínimo. Alterações na entrada revalidam a saída preenchida.
- No mesmo dia, a hora de saída deve ser posterior à de entrada. O dia seguinte continua disponível para viradas de turno.
- O teste `node --test tests/pc04-hours-ui.test.mjs` reproduz o caso no formulário com a persona coordenador e verifica o envio somente após corrigir o período. A regressão HTTP confere a recusa de períodos invertidos diretamente na API.
- A regressão de navegador falhou antes do ajuste, com a data mínima de saída em 0001-01-01. Após a correção, passaram os 97 testes focais de navegador e HTTP. O piloto local já serve o script atualizado.
