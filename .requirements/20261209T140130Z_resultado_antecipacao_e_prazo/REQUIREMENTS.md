# Resultado de antecipação e prazo por função

## As Is

Diretor e Admin recebem a solicitação, mas o Coordenador não recebe o resultado no sininho. Todas as liberações sem solicitação aguardam cinco horas.

## To Be

1. O Coordenador que fez o pedido recebe um aviso de aprovação ou recusa no sininho. A notificação abre a contratação e tem leitura própria.
2. Admin e Diretor podem liberar contratações prontas antes das cinco horas, individualmente e em lote. O Coordenador continua sujeito ao prazo e aos vínculos. Gestor não libera.
3. Uma liberação direta antecipada por Admin ou Diretor conclui a solicitação pendente daquela versão, se houver, para que o solicitante também receba o resultado.

## Aceitação e plano

- Provar a falha inicial e exercitar o fluxo de aprovação e recusa com HTTP autenticado e SQL descartável. Conferir que somente o solicitante vê seu aviso.
- Cobrir a liberação direta antes do prazo por Admin e Diretor, a proteção de cinco horas para Coordenador, a exclusão do Gestor e a seleção em lote de registros elegíveis.
- Preservar leituras anteriores, validar o sininho e aplicar a migração com backup no piloto local.

## Evidências

- No SQL descartável, o aviso de aprovação não aparecia para o solicitante antes da alteração. Depois, aprovação, recusa, leitura individual e liberação fora do prazo para Diretor e Admin passaram na integração autenticada.
- O navegador confirmou a seleção em lote antes do prazo para Diretor e a abertura da contratação pelo aviso de resultado do Coordenador.
- A migração 53 foi aplicada com backup verificado. O piloto reiniciou e serviu a interface atualizada de Contratações e do sininho.
