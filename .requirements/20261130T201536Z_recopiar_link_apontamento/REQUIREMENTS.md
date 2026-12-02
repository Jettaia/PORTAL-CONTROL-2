# Copiar novamente o link de apontamento

## As Is

A gestão de Tablets mostra o endereço apenas na emissão. O banco retém só o hash de verificação, que não recupera o endereço emitido.

## To Be

Selecionar o depósito na janela Links de apontamento carrega o endereço ativo e mostra o mesmo campo e controle Copiar link da geração, inclusive após sair e retornar.

## Requisitos e critérios de aceite

1. O endereço copiado deve ser idêntico ao emitido e reaparecer ao reabrir ou recarregar a tela. A consulta nunca gira o link.
2. A chave persistente não fica em texto aberto no banco nem na listagem. A consulta exige sessão, origem e acesso operacional ao depósito. A proteção MFA vigente é reaproveitada.
3. A substituição entrega somente o novo endereço. Revogar remove o acesso e impede recuperar o link. A tela limpa o endereço ao sair ou trocar o depósito.
4. A migração preserva a validade dos links antigos guardados apenas como hash. Para esses endereços, a tela informa a necessidade de gerar um novo se o gestor precisar copiá-lo pelo portal.

## Teste principal

`$env:JETTA_B3_RUN_SQL_TESTS='YES'; node --test integration/tablets-multidepot.integration.mjs`. Antes da implementação, a consulta por depósito não existe. Depois, SQL Server e navegador comprovam reapresentação do mesmo endereço e a cópia após reabrir.

## Plano

Adicionar testes de consulta, escopo, clipboard e transição. Aplicar migração aditiva, recuperar apenas a chave do depósito selecionado, reutilizar o campo atual e atualizar a etapa de cópia do guia. Verificar banco novo, compatibilidade, estado revogado e repetição do fluxo em navegador.

## Resultado

- RED observado no HTTP real. A rota de consulta por depósito ainda retornava 404.
- GREEN com SQL Server descartável e Edge headless. A consulta recuperou o mesmo endereço após fechar e recarregar. O botão copiou o valor exato. Gestor fora do escopo, financeiro, visitante, origem externa e sessão sem MFA recente quando exigido foram recusados.
- A migração 48 foi aplicada duas vezes sobre uma linha anterior que tinha somente o hash. O link antigo continuou válido. Revogação e recuperação eliminaram a semente, e a rotação bloqueou a chave anterior.
- Banco novo, pareamento legado, guia e 28 testes adjacentes passaram. Revisão independente concluída sem achados materiais. A validação foi local.

## Publicação em 30/11/2026

- Release 20261130T204352Z-recopiar-link-apontamento publicada em /prestadores após backup criptografado verificado. A migração 48 foi aplicada em transação e a comparação dos hashes confirmou a preservação dos endereços existentes.
- O navegador acessou o HTTPS oficial com gestor temporário restrito a um depósito de teste. O endereço emitido reapareceu idêntico após fechar e reabrir a janela e após recarregar a página. Copiar link transferiu o mesmo endereço. O teclado abriu em navegador sem sessão, e o endereço foi recusado após revogação. Depósito, usuário, credencial e sessão temporários foram removidos.
- Um probe recebeu HTTP 502 durante a troca da API. O fluxo em navegador e três checagens finais retornaram normalmente. A imagem anterior foi preservada para retorno.
