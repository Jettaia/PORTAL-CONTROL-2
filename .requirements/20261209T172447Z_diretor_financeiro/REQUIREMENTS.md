# Financeiro para o perfil Diretor

## As Is

O menu e as APIs do Financeiro barram quem tem apenas a função Diretor. O serviço também limita os papéis autorizados.

## To Be

Diretor opera o módulo Financeiro em todos os depósitos, com os mesmos recursos do Financeiro.

## Requisitos e aceitação

1. Diretor vê a fila e o Extrato no menu. Relatórios, detalhe e exportações incluem registros de depósitos sem vínculo com a conta.
2. Diretor pode emitir e imprimir recibos, importar recibos assinados, confirmar ou desfazer baixa e substituir anexos. As operações seguem as validações e a auditoria financeiras existentes.
3. Gestor e Coordenador, inclusive combinados com Financeiro, continuam sujeitos aos bloqueios. Diretoria legada e APIs desativadas seguem as regras históricas.

## Teste principal

`integration/fin01.integration.mjs` autentica um Diretor ligado a apenas um depósito e consulta a fila com contratos de dois depósitos, detalhe, extrato e exportação. Antes, a fila retorna HTTP 403. Depois, o Diretor obtém a mesma resposta do Financeiro.

## Plano

- Reproduzir o bloqueio na API e na interface de navegação.
- Adicionar a função nas regras da sessão, do serviço, do escopo e da interface.
- Rodar a regressão de acesso e provar recibos e baixa no SQL descartável.

## Evidência de acesso

- Antes do ajuste, o Diretor recebia HTTP 403 na fila e o menu estava oculto. Após a mudança, a regressão autenticada da fila, do detalhe, do extrato e da exportação passou. A validação de navegação também passou para os perfis autorizados e bloqueados.
