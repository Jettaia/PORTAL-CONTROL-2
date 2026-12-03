# As Is

A liberação é confirmada no detalhe de cada contratação. O Financeiro permite selecionar registros da lista para gerar recibos.

# To Be

Em Operação → Contratações, selecionar manualmente as contratações elegíveis da página, conferir horários e valores na prévia e confirmar a liberação em lote.

# Requirements

1. Habilitar seleção para o acesso operacional e para contratações abertas, com entrada e saída reais e sem aprovação pendente. Limpar a seleção quando a consulta mudar.
2. Mostrar número, prestador, depósito, entrada e saída reais com data, valor individual e total exato. Permitir voltar à seleção antes de gravar.
3. Após confirmação, aplicar a liberação individual usando a versão exibida. Atualizar a consulta e mostrar o resultado por contratação.

# Acceptance Criteria

1. Registros liberados, pagos, cancelados, com horários incompletos ou pendentes ficam fora da seleção. A consulta financeira não oferece seleção. A seleção é limpa ao trocar de página, alterar filtros, atualizar a consulta ou trocar de sessão.
2. A prévia soma os valores em centavos, mostra o dia da saída em serviços noturnos e pode ser fechada sem enviar liberações.
3. Somente os IDs e versões conferidos são enviados. Um conflito deixa o item pendente para nova conferência, os sucessos aparecem como liberados e uma troca de sessão interrompe novas requisições.

# Principal Regression Test

`node --test tests/pc04-release-selection-ui.test.mjs` abre a página real no Edge, seleciona registros sintéticos, revisa e confirma. O teste deve falhar antes da implementação pela ausência da seleção.

# Testing Plan

Exercitar seleção, prévia e resultado no navegador, com verificação dos payloads. Rodar as regressões adjacentes de Contratações e a integração da liberação individual em SQL local descartável.

# Implementation Plan

1. Adicionar seleção na tabela e prévia em diálogo com os padrões da página. Validar no navegador.
2. Confirmar por meio da rota existente, apresentar os resultados e atualizar a tabela. Validar o fluxo no navegador e o contrato da rota no SQL descartável.

# Validation

- O teste no Edge falhou pela ausência do primeiro seletor antes da implementação. Depois, passou com prévia em desktop e celular, cancelamento sem escrita, total em centavos, conflito parcial e interrupção após troca de sessão.
- A integração no SQL Express descartável confirmou a liberação, a recusa por versão e escopo e o registro único no histórico. O recorte adjacente executado em série passou com 116 testes.
- O piloto em `127.0.0.1:3211` respondeu com o JavaScript e o CSS novos. As liberações de teste usaram dados sintéticos.
