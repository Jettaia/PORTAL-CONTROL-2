# Como está

O leitor abre as páginas digitalizadas em memória. O PDF original de 25 páginas é legível sem limite de memória, mas a análise falha quando o leitor fica sujeito ao limite de 512 MiB.

# Resultado esperado

Importar o PDF inteiro em um único envio, exibindo as 25 páginas na ordem e mantendo a identificação por QR, texto ou OCR. Preservar a prévia, os limites da importação e a seleção manual antes de qualquer baixa.

# Aceite e testes

1. Reproduzir a falha do leitor com o PDF original e limite local de memória para os processos de análise.
2. Ler as 25 páginas com o limite aplicado e conferir identificação e ordem. Verificar o leitor em subprocesso e no modo padrão do piloto local. O documento permanece no computador e o teste não cria pagamentos.
3. Rodar as suítes de leitura e importação e aplicar o ajuste ao piloto local. Validar a interface com banco sintético caso sejam necessárias identidades ou registros para testar a importação.

# Implementação

Medir o pico do leitor atual. Liberar os recursos de renderização assim que possível e limitar o trabalho de cada processo, conforme a prova de memória. Repetir o caso real e preservar numeração, regras de segurança e separação de anexos.

# Validação local

- RED com o PDF original e limite de 512 MiB aplicado aos processos pelo Windows. A versão anterior retornou `PDF_INVALIDO` durante a leitura.
- GREEN no modo de subprocesso com limite de 400 MiB (pico medido de 374 MiB) e no modo padrão do piloto com limite de 512 MiB (pico de 366 MiB). Os dois reconheceram 25 QR Codes em 25 páginas, na ordem.
- Um único envio do PDF original pela API autenticada retornou HTTP 200 em cerca de 21 segundos, com 25 páginas por QR. Imagens da primeira e da última páginas foram verificadas. Descarte confirmado, sem baixa ou anexo, e banco SQL de ensaio removido.
- Nove testes focados de interface, upload e leitor e a integração FIN03 SQL passaram. A verificação de sintaxe examinou 847 arquivos sem falhas. Piloto local reiniciado com backup verificado e HTTP 200.
