# Cadastro de clientes e vínculos por depósito

## Como funciona hoje

Cadastros reúne Depósitos e Prestadores. O portal ainda não registra clientes atendidos nem seus vínculos com depósitos.

## Resultado esperado

Clientes tem um cadastro central por nome. Em cada depósito, a pessoa autorizada consulta e gerencia os atendimentos vinculados. O mesmo cliente pode estar ativo em mais de um depósito.

## Requisitos e aceite

1. Exibir **Clientes** em Cadastros. Cadastrar e corrigir o nome, consultar os depósitos em que o cliente foi vinculado e rejeitar nomes repetidos, sem campo de CNPJ.
2. Exibir **Clientes atendidos** em cada depósito. Vincular um cliente existente uma vez por depósito, encerrar e reativar o vínculo sem alterar outros depósitos. Vínculo encerrado continua consultável.
3. Administrador responsável pelo catálogo pode gerenciar clientes e vínculos. A consulta operacional preserva os depósitos autorizados e os demais papéis ficam sem acesso ao recurso conforme as permissões existentes.
4. Preservar os componentes, cores e identidade do portal. Provar cadastro e vínculo com o banco SQL isolado e a interface em desktop e viewport estreito. Aplicar a migração aditiva ao piloto local com backup verificado.

## Regressão principal

Teste HTTP autenticado com banco SQL descartável. Antes da mudança, o fluxo de Clientes falha por ausência da rota. Depois, cria e relê um cliente, vincula em dois depósitos, encerra um vínculo e confirma a independência, a unicidade e o escopo.

## Verificação

Executar o caso principal e as regressões adjacentes de depósitos, rodar o fluxo real da interface com dados sintéticos e capturar as duas entradas com a cascata do portal. Verificar o catálogo local após a migração por meio de leitura.

## Ordem de implementação

1. Criar a prova HTTP e registrar a falha esperada.
2. Implementar persistência e autorização, integrar o schema e rodar a prova.
3. Integrar a interface aos fluxos de Clientes e Depósitos, com provas de interação e aparência.
4. Revisar, migrar e ativar o runtime local após as verificações.

## Resultado local e verificação

- A ação **Clientes atendidos** fica no cartão de cada depósito. O catálogo central permite editar o nome e consultar vínculos ativos e encerrados.
- O nome é normalizado em Unicode e nos espaços. A unicidade ignora maiúsculas e minúsculas. O administrador-raiz gerencia o catálogo. Gestor e coordenador consultam os vínculos dos depósitos autorizados.
- `node --test integration/clientes.integration.mjs` passou com `CLIENTES_SQL_TESTS=YES` e `CLIENTES_SQL_SERVER=localhost\SQLEXPRESS` em um banco descartável. Antes da implementação, a criação retornava HTTP 404. A execução positiva cobriu cadastro sem CNPJ, duplicidade, origens e papéis, vínculos concorrentes em dois depósitos, encerramento, reativação e reversão da escrita em falha de auditoria.
- `node --test pilot-local/unit.test.mjs tests/pc02.test.mjs tests/pc03.test.mjs tests/depot-legacy.test.mjs tests/sql-runtime.test.mjs` passou com 55 casos. `node --test tests/depot-legacy.test.mjs tests/pc04-depots-ui.test.mjs` passou com 6 casos, com cobertura compartilhada de depósitos legados.
- `node integration/clientes-ui.visual.mjs` passou no Edge com a interface do portal e respostas HTTP de fixture. A rodada `artifacts/clientes-visual/final-v3` registra o cadastro, a listagem e os vínculos no tema claro em 1440 × 960 e 390 × 960, incluindo erro de duplicidade no celular, reativação e nome de cliente com 149 caracteres. A rodada `final-v2` mostra o seletor de clientes disponíveis para vincular. Base Git `68737dd` com alterações locais. UI `clientes.js` SHA-256 `d55d27006dc5bbc24d1f27c4dc3c9c916d9783238ca80220516a00ba8610d824`, CSS SHA-256 `3579619537131f35529cce0b9114d4ac68260a1ca378b1c12d8925b79b002d09`.
- Revisões independentes do backend e da aparência sem achados materiais. O veredito visual `ship` combina o seletor de `final-v2` com o formulário, conflito e reativação de `final-v3`. Serena e LAD não estavam expostos nesta sessão.
- `node scripts/upgrade-clientes.mjs` aplicou a migração 49 ao piloto local, com backup verificado e conteúdo das 79 tabelas anteriores preservado. A reexecução reconheceu o esquema já aplicado. Após reinício, a sessão de administrador abriu Clientes e Clientes atendidos no piloto e as listas carregaram. O pedido sem sessão recebeu HTTP 401.
