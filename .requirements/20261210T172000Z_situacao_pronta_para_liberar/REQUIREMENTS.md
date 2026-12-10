# Como funciona hoje

A consulta já filtra as contratações prontas para liberação. A tabela e o detalhe ainda mostram essas contratações como abertas.

# Resultado esperado

1. Exibir **Pronta para liberar** na tabela e no detalhe quando a contratação corresponder ao critério de prontidão do perfil atual. Manter a situação gravada e a liberação manual.
2. Incluir a situação no filtro e na contagem operacionais. O filtro **Aberta** reúne as abertas que ainda não estão prontas. A exportação identifica as contratações prontas pelo mesmo nome.

# Aceite e testes

- A interface mostra a situação, o selo e a contagem, e permite filtrar e abrir a contratação. Um Gestor pode consultar a situação e continua sem o comando de liberação.
- Com SQL local descartável e autenticação real, verificar lista, filtro, detalhe e exportação para uma contratação pronta, uma pendente e uma liberada. Conferir o prazo para Coordenador e Diretor e o isolamento entre depósitos.
- A regressão principal usa `integration/pc04.integration.mjs` e `tests/pc04-release-selection-ui.test.mjs`. Antes do ajuste, a API retorna `ABERTA` e a interface não reconhece o rótulo novo. Após o ajuste, a API e a interface distinguem a situação sem alterar o fluxo de liberação.

# Implementação

Reutilizar o predicado SQL da fila de liberação nas leituras e no filtro. Aplicar o rótulo nos componentes existentes da interface e nos relatórios. Executar as regressões focadas antes e depois.

# Validação local

- Antes da implementação, a API devolveu `ABERTA` para o Diretor em um caso pronto e a tela não encontrou o selo da situação. Após a implementação, os testes de Contratações e de liberação antecipada passaram com autenticação real e SQL Express descartável.
- A integração de Excel e PDF passou com o rótulo novo no Excel e com a expectativa de total alinhada à regra existente de exclusão de canceladas. A integração de baixa financeira também passou, preservando a situação Pago.
- Passaram seis testes de navegador, 112 testes de serviço e exportação e a verificação de sintaxe. O piloto local respondeu com HTTP 200 para a página e os recursos atualizados.
