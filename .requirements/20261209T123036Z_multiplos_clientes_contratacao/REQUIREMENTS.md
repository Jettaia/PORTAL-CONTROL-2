# Seleção de vários clientes na contratação

## Como funciona hoje

Nova contratação permite informar um cliente atendido pelo depósito e uma observação opcional.

## Resultado esperado

Selecionar e salvar vários clientes atendidos pelo depósito na mesma contratação. A seleção continua opcional.

## Requisitos e aceite

1. Usar caixas de seleção para escolher mais de um cliente. Exibir o total escolhido no campo e limpar todas as escolhas ao trocar de depósito. Um depósito sem vínculos ativos mostra o estado vazio.
2. Validar todos os clientes no servidor antes de salvar. Uma seleção que contenha cliente sem vínculo ativo é inteiramente recusada. IDs repetidos geram um único vínculo.
3. Mostrar todos os clientes no resumo, manter a observação e preservar contratações antigas com cliente único. Usar migração aditiva no piloto local.

## Regressão e plano de verificação

1. `node --test integration/pc04-planned-ui.test.mjs` deve falhar antes ao abrir a seleção múltipla e passar com seleção, limpeza ao trocar de depósito e releitura do resumo. Capturar desktop e celular.
2. `node --test integration/clientes.integration.mjs` com SQL Express descartável deve falhar antes ao enviar a lista e passar com a associação de dois clientes, deduplicação, recusa atômica e releitura de cadastro anterior.
3. Rodar as regressões adjacentes. Aplicar a migração local com backup verificado e inspecionar o formulário atualizado.

## Resultado

- No SQL isolado, a lista de clientes antes retornava HTTP 400. Após a migração 51, dois clientes foram gravados e relidos, com deduplicação e recusa atômica de cliente de outro depósito. A leitura do cliente gravado pelo caminho anterior também passou.
- No Edge, o seletor antes estava ausente. A prova passou com seleção múltipla, limpeza por depósito, Escape, observação e releitura dos dois clientes no resumo. As capturas inspecionadas de 1440 × 960 e 390 × 960 estão em `artifacts/pc04-contexto-1796819743954`. A prova de modelo A e 110 regressões de serviço e transferência passaram.
- O piloto aplicou a migração com backup verificado e preservou 82 tabelas anteriores. O formulário em nova aba mostrou dois clientes selecionáveis, e o cliente previamente marcado foi mantido para o usuário. A aba anterior permaneceu disponível.
