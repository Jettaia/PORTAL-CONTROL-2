# Como está

O Financeiro envia um PDF por análise. A prévia identifica páginas por QR Code, texto ou OCR e permite confirmar os pagamentos selecionados.

# Como fica

O operador seleciona um ou vários PDFs e confere os recibos em uma prévia, com o nome e a numeração das páginas do arquivo de origem.

# Requisitos e aceite

1. Selecionar vários PDFs de uma vez e analisar cada arquivo pelo processamento existente. Duas páginas de número 1 em arquivos diferentes devem mostrar suas próprias imagens.
2. Conservar os limites de recursos por importação. Informar qual PDF falhou na leitura e permitir corrigir a seleção.
3. Exigir conferência e seleção explícita. Descarte não cria baixa. Confirmar e reler anexos formados pelas páginas selecionadas de cada arquivo, impedindo páginas de arquivos diferentes no mesmo recibo e duplicação de uma contratação.
4. Conservar o envio individual e a autorização da importação.

# Regressão principal

`$env:FIN03_IMPORT_SQL_TESTS='YES'; node --test integration/fin03-import.integration.mjs` em PowerShell. Em RED, a tela existente rejeita a seleção de múltiplos arquivos. Em GREEN, Playwright e SQL Express descartável devem demonstrar seleção, imagens, descarte, baixa e anexo de origem correta.

# Plano de teste e implementação

1. Estender as provas integradas de navegador/SQL e o teste de UI isolada.
2. Aceitar um conjunto limitado de PDFs na mesma prévia e identificar o arquivo e a página de origem até a geração dos anexos.
3. Ajustar seleção, mensagens e conferência na tela existente. Rodar a regressão integrada e as suítes focadas de UI, upload e processamento.

# Validação local

- RED confirmado no piloto sintético. Playwright recusou dois arquivos no seletor de PDF único.
- GREEN integrado, 1/1, Edge headless com SQL Express descartável. Diretor conferiu arquivos e descartou sem escrita. Financeiro registrou a baixa a partir do segundo PDF. O anexo relido continha a página original 1, identificada pelo QR da contratação esperada. Perfil Gestor recebeu 403. Limite acumulado de páginas, PDF inválido e mistura de PDFs rejeitados. A suíte confirmou a remoção do banco sintético.
- `node --test tests/fin03-import.test.mjs tests/receipt-upload.test.mjs integration/fin03-import-ui.test.mjs integration/fin01-model-a-ui.test.mjs integration/guide-ui.test.mjs` passou 9/9. Após o ajuste do prazo de análise, as suítes de PDF e upload passaram novamente (6/6).
- `node scripts/check-all.mjs` verificou 847 arquivos sem falhas. Revisão independente sem achados materiais após ampliar a prova do anexo do segundo PDF.
- Piloto local recarregado pelo iniciador documentado, com backup verificado. Novo processo conectado à porta 3211, com saúde HTTP 200, seletor múltiplo servido e HTTP 401 na prévia sem sessão. Os testes autenticados usaram somente dados sintéticos.
