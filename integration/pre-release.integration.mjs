import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright';
import { completeSetup } from '../pilot-local/app.mjs';
import { connectPilot, installSchema } from '../pilot-local/database.mjs';
import { seedCatalog } from '../pilot-local/seed-catalog.mjs';
import { hashToken } from '../src/security.js';
import { createApp } from '../src/server.js';
import { ageReleaseFixture } from './contract-release-fixture.mjs';

const contractPath = '/api/pc04/contratacoes';
const queuePath = '/api/financeiro/contratacoes';
const planningFilter = 'PRE_LIBERADAS_E_AGUARDANDO_PAGAMENTO';

test('Pré-liberação no Portal: Gestor e Coordenador publicam previsão e Financeiro registra a baixa', {
  skip: process.env.PRE_RELEASE_SQL_TESTS !== 'YES', timeout: 300_000,
}, async t => {
  const sqlServer = 'localhost\\SQLEXPRESS';
  const database = 'JETTA_CONTROL_B3_TEST_' + randomBytes(6).toString('hex');
  const cfg = {
    server: sqlServer, database, port: 0, host: '127.0.0.1',
    driver: 'ODBC Driver 18 for SQL Server', trust: true, token: randomBytes(32).toString('hex'),
    mfaRequired: false, pc01: true, pc02: true, pc03: true, pc04: true, pc05: true, fin01: true,
  };
  const password = randomBytes(20).toString('hex') + 'aA1!';
  const master = await connectPilot('master', sqlServer);
  let created = false;
  let db, server, browser;
  try {
    const [identity] = await master.query("SELECT CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) MachineName");
    assert.equal(identity.MachineName.toLowerCase(), hostname().toLowerCase());
    await master.query(`CREATE DATABASE [${database}]`);
    created = true;
    db = await connectPilot(database, sqlServer);
    await installSchema(db, randomBytes(32).toString('hex'), { test: true });
    const token = randomBytes(32).toString('hex');
    await db.beginTransaction();
    try {
      await seedCatalog(db);
      await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome) VALUES(1,'${hashToken(token)}','admin@example.test',N'Admin sintético')`);
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    await completeSetup(cfg, { token, password });
    await db.query(`INSERT Cadastro.Deposito(Codigo,Nome,CentroCusto,Rua,Numero,Bairro,Cidade,Estado,CEP) VALUES
      ('N',N'Depósito Norte','CC-N',N'Rua Norte','1',N'Centro',N'Campinas','SP','13010000'),
      ('S',N'Depósito Sul','CC-S',N'Rua Sul','2',N'Centro',N'Santos','SP','11010000');
      INSERT Cadastro.TipoServico(Nome) VALUES(N'Diária');
      INSERT Cadastro.Prestador(Nome,CPF) VALUES(N'Prestador sintético','12345678901');
      INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(1,1,1);`);
    server = createApp(cfg).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    cfg.port = server.address().port;
    const origin = `http://127.0.0.1:${cfg.port}`;
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined) });

    const call = async (context, route, body, expected = 200) => {
      const response = await context.request.fetch(route, { method: body ? 'POST' : 'GET', data: body });
      const raw = await response.text();
      const statuses = Array.isArray(expected) ? expected : [expected];
      assert.ok(statuses.includes(response.status()), `${body ? 'POST' : 'GET'} ${route} retornou ${response.status()} (esperado ${statuses.join(' ou ')}): ${raw}`);
      return JSON.parse(raw);
    };
    const login = async email => {
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { Origin: origin, 'x-jetta-request': 'web' } });
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await call(context, '/api/auth/login', { email, senha: password });
      return context;
    };
    const admin = await login('admin@example.test');
    const actor = async (name, role, deposits) => {
      const email = `${name}@example.test`;
      const user = await call(admin, '/api/pc01/usuarios', { nome: name, email, funcoes: [role], depositos: deposits, ativo: true, senha: password }, 201);
      return { context: await login(email), id: Number(user.usuarioId) };
    };
    // The real IP limiter sees all browser personas and API assertions as one client.
    const waitForBudget = async requests => {
      const response = await admin.request.get('/api/health');
      const budget = /remaining=(\d+), reset=(\d+)/.exec(response.headers().ratelimit || '');
      assert.ok(budget, 'O servidor local deve anunciar seu orçamento de requisições.');
      if (Number(budget[1]) < requests) await delay(Number(budget[2]) * 1000 + 1000);
    };
    const manager = await actor('gestor-norte', 'GESTOR', [1]);
    const otherManager = await actor('gestor-sul', 'GESTOR', [2]);
    const coordinator = await actor('coordenador', 'COORDENADOR', [1]);
    const otherCoordinator = await actor('coordenador-sul', 'COORDENADOR', [2]);
    const director = await actor('diretor', 'DIRETOR', [1]);
    const finance = await actor('financeiro', 'FINANCEIRO', []);

    const pageErrors = [];
    const open = async (actor, hash) => {
      const page = await actor.context.newPage();
      page.setDefaultTimeout(12_000);
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(`/#${hash}`);
      await page.locator('#dashboard').waitFor();
      return page;
    };
    const mutation = async (page, route, click) => {
      const pending = page.waitForResponse(response => new URL(response.url()).pathname === route && response.request().method() === 'POST');
      await click();
      const response = await pending;
      assert.equal(response.status(), 200, await response.text());
      return response.json();
    };
    const waitText = async (page, selector, text) => {
      await page.locator(selector).filter({ hasText: text }).waitFor();
    };
    const create = async (day, valor) => (await call(admin, contractPath, {
      depositoId: 1, prestadorId: 1, tipoServicoId: 1, gestorId: manager.id, dataServico: day,
      inicioPrevisto: day + 'T08:00', fimPrevisto: day + 'T12:00', valor, motivo: 'Contratação sintética retroativa',
    }, 201)).resultado;
    const action = (actor, contract, name, data = {}, status = 200) => call(actor.context,
      `${contractPath}/${contract.ContratacaoId}/${name}`, { versao: Number(contract.Versao), ...data }, status);

    const baselineDay = '2026-11-01';
    let baseline = await create(baselineDay, '480.00');
    baseline = (await action(coordinator, baseline, 'horarios', {
      entradaReal: baselineDay + 'T08:00', saidaReal: baselineDay + 'T12:00', motivo: 'Horários reais sintéticos',
    })).resultado;
    await ageReleaseFixture(db, baseline.ContratacaoId);
    await action(coordinator, baseline, 'conferir');
    const day = '2026-11-02';
    const target = await create(day, '300.00');
    const id = String(target.ContratacaoId);
    const operational = `${contractPath}/${id}`;
    const financial = `${queuePath}/${id}`;
    const queue = filter => call(finance.context, queuePath + '?situacao=' + filter);
    const batch = () => call(finance.context, `/api/financeiro/recibos/previa?inicio=${day}&fim=${day}`);
    await action(otherManager, target, 'pre-liberar', {}, 404);
    await action(otherCoordinator, target, 'pre-liberar', {}, 404);
    await action(finance, target, 'pre-liberar', {}, 403);
    assert.equal((await call(coordinator.context, operational)).podePreLiberar, true);
    assert.equal((await call(director.context, operational)).podePreLiberar, false);
    assert.equal((await action(director, target, 'pre-liberar', {}, 403)).erro, 'PRE_LIBERACAO_SEM_PERMISSAO');
    assert.equal((await call(admin, operational)).podePreLiberar, false);
    await action({ context: admin }, target, 'pre-liberar', {}, 404);
    assert.deepEqual((await queue(planningFilter)).registros.map(row => String(row.ContratacaoId)), [String(baseline.ContratacaoId)]);

    await waitForBudget(52);

    const managerPage = await open(manager, `contratacoes/${id}/resumo`);
    const operationalDialog = managerPage.locator('#pc04Dialog');
    const estimated = await mutation(managerPage, operational + '/pre-liberar', () =>
      operationalDialog.getByRole('button', { name: 'Pré-liberar', exact: true }).click());
    await operationalDialog.getByRole('button', { name: 'Retirar pré-liberação', exact: true }).waitFor();
    const headerBadges = operationalDialog.locator('.pc04-dialog-header .pc04-status');
    assert.deepEqual(await headerBadges.allTextContents(), ['Aberto', 'Pré-liberado']);
    await operationalDialog.getByRole('button', { name: 'Fechar contratação', exact: true }).click();
    const statusCell = managerPage.locator(`#pc04Page tr[data-contract="${id}"] [data-column="situacao"]`);
    await statusCell.getByText('Pré-liberado', { exact: true }).waitFor();
    const rowBadges = statusCell.locator('.pc04-status');
    assert.deepEqual(await rowBadges.allTextContents(), ['Aberto', 'Pré-liberado']);
    const openBadge = await rowBadges.first().boundingBox();
    const forecastBadge = await rowBadges.last().boundingBox();
    assert.ok(forecastBadge.y >= openBadge.y + openBadge.height);
    const operationDetail = await call(manager.context, operational);
    assert.equal(operationDetail.registro.Status, 'ABERTA');
    assert.equal(operationDetail.registro.Situacao, 'PRE_LIBERADA');
    assert.equal(operationDetail.registro.EntradaReal, null);
    assert.equal(operationDetail.registro.SaidaReal, null);
    assert.equal((await queue('PRE_LIBERADO')).registros.length, 1);
    assert.equal((await queue('AGUARDANDO_PAGAMENTO')).registros.length, 1);
    const preview = await call(finance.context, financial);
    assert.equal(preview.registro.Situacao, 'PRE_LIBERADO');
    assert.equal(preview.registro.ValorExibido, '300.00');
    assert.equal(preview.registro.ValorLiberado, null);

    const financePage = await open(finance, 'pagamentos');
    const targetRow = financePage.locator(`#fin01Rows tr[data-contract="${id}"]`);
    await targetRow.getByText('Pré-liberado', { exact: true }).waitFor();
    await waitText(financePage, '#fin01ShownValue', /780,00/);
    await waitText(financePage, '#fin01EstimatedValue', /300,00/);
    await waitText(financePage, '#fin01PendingValue', /480,00/);
    assert.equal(await financePage.locator('#fin01Filters [name="situacao"]').inputValue(), planningFilter);
    assert.equal(await targetRow.getByRole('checkbox').count(), 0);
    assert.equal(await targetRow.getByRole('button', { name: /Gerar recibo/ }).count(), 0);
    const openFinancialDetail = () => targetRow.getByRole('button', { name: `Detalhes da contratação ${target.Numero}` }).click();
    await openFinancialDetail();
    const financeDetail = financePage.locator('#fin01Detail');
    await financeDetail.getByText('Pré-liberado', { exact: true }).waitFor();
    assert.equal(await financeDetail.getByRole('button', { name: /Gerar recibo|Confirmar pagamento integral/ }).count(), 0);
    await financeDetail.getByRole('button', { name: 'Fechar detalhes', exact: true }).click();
    assert.equal((await call(finance.context, financial + '/recibo', {}, 404)).erro, 'CONTRATACAO_INDISPONIVEL');
    assert.equal((await batch()).quantidade, 0);

    const pdf = await PDFDocument.create();
    pdf.addPage().drawText('Comprovante assinado sintético para teste local');
    const attachment = { name: 'recibo-sintetico.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
    await call(finance.context, financial + '/pagamento', { reciboId: 1, baixaAnteriorId: null,
      arquivo: { nome: attachment.name, tipo: attachment.mimeType, conteudoBase64: attachment.buffer.toString('base64') } }, [404, 409]);
    const [before] = await db.query('SELECT (SELECT COUNT(*) FROM Financeiro.ContratacaoRecibo) Recibos, (SELECT COUNT(*) FROM Financeiro.ContratacaoBaixa) Baixas');
    assert.equal(Number(before.Recibos), 0);
    assert.equal(Number(before.Baixas), 0);
    await action(manager, estimated.resultado, 'conferir', {}, 403);
    assert.equal((await action(coordinator, estimated.resultado, 'conferir', {}, 409)).erro, 'HORARIOS_REAIS_OBRIGATORIOS');
    t.diagnostic('Gestor do depósito publicou R$ 300,00 de previsão. Total da fila de R$ 780,00. Recibo individual, lote e baixa indisponíveis.');

    await waitForBudget(58);
    const coordinatorPage = await open(coordinator, `contratacoes/${id}/horarios`);
    const coordinatorDialog = coordinatorPage.locator('#pc04Dialog');
    const hoursButton = coordinatorDialog.getByRole('button', { name: 'Salvar horários manuais', exact: true });
    await hoursButton.waitFor();
    await coordinatorDialog.getByLabel('Entrada real — Data', { exact: true }).fill(day);
    await coordinatorDialog.getByLabel('Entrada real — Hora', { exact: true }).fill('08:00');
    await coordinatorDialog.getByLabel('Motivo dos horários manuais', { exact: true }).fill('Entrada real sintética');
    const entry = await mutation(coordinatorPage, operational + '/horarios', () => hoursButton.click());
    await waitText(coordinatorPage, '#pc04Message', /Entrada manual registrada/);
    assert.equal((await action(coordinator, entry.resultado, 'conferir', {}, 409)).erro, 'HORARIOS_REAIS_OBRIGATORIOS');
    await coordinatorDialog.getByLabel('Saída real — Data', { exact: true }).fill(day);
    await coordinatorDialog.getByLabel('Saída real — Hora', { exact: true }).fill('12:00');
    await coordinatorDialog.getByLabel('Motivo dos horários manuais', { exact: true }).fill('Saída real sintética');
    const hours = await mutation(coordinatorPage, operational + '/horarios', () => hoursButton.click());
    await waitText(coordinatorPage, '#pc04Message', /Horários manuais registrados/);
    assert.equal((await action(coordinator, hours.resultado, 'conferir', {}, 409)).erro, 'PRAZO_MINIMO_LIBERACAO');
    assert.equal((await call(finance.context, financial)).registro.Situacao, 'PRE_LIBERADO');
    await ageReleaseFixture(db, id);
    await coordinatorDialog.getByRole('button', { name: 'Fechar contratação', exact: true }).click();
    await coordinatorPage.locator(`#pc04Page tr[data-contract="${id}"]`).getByRole('button', { name: 'Editar', exact: true }).click();
    await coordinatorDialog.getByRole('button', { name: 'Conferir e liberar para pagamento', exact: true }).click();
    await mutation(coordinatorPage, operational + '/conferir', () =>
      coordinatorDialog.getByRole('button', { name: 'Confirmar liberação', exact: true }).click());

    const released = (await queue(planningFilter)).registros.filter(row => String(row.ContratacaoId) === id);
    assert.equal(released.length, 1);
    assert.equal(released[0].Situacao, 'AGUARDANDO_PAGAMENTO');
    assert.equal(released[0].ValorLiberado, '300.00');
    assert.equal((await batch()).quantidade, 1);

    await waitForBudget(42);
    await financePage.reload();
    await targetRow.getByText('Aguardando pagamento', { exact: true }).waitFor();
    await waitText(financePage, '#fin01ShownValue', /780,00/);
    await waitText(financePage, '#fin01PendingValue', /780,00/);
    assert.equal(await targetRow.count(), 1);
    assert.equal(await targetRow.getByRole('checkbox').count(), 1);
    await mutation(financePage, financial + '/recibo', () => targetRow.getByRole('button', { name: /Gerar recibo/ }).click());
    assert.equal((await call(finance.context, financial)).registro.Situacao, 'RECIBO_GERADO');

    await financeDetail.getByText('Recibo gerado', { exact: true }).waitFor();
    await financeDetail.getByLabel('Recibo assinado', { exact: true }).setInputFiles(attachment);
    await mutation(financePage, financial + '/pagamento', () => financeDetail.getByRole('button', { name: 'Confirmar pagamento integral', exact: true }).click());
    await financeDetail.getByText('Pago', { exact: true }).waitFor();
    assert.equal((await call(finance.context, financial)).registro.Situacao, 'PAGO');
    const settlement = await call(finance.context, financial + '/pagamento');
    assert.equal(settlement.pagamento.Valor, '300.00');
    assert.equal(settlement.anexos.length, 1);
    assert.equal(settlement.anexos[0].Nome, attachment.name);

    const pending = await create('2026-11-03', '80.00');
    const forecast = (await action(coordinator, pending, 'pre-liberar')).resultado;
    const revised = (await action(manager, forecast, 'revisar', { valor: '80.25', motivo: 'Acordo sintético atualizado' })).resultado;
    assert.equal((await queue('PRE_LIBERADO')).registros[0].ValorExibido, '80.25');
    const withdrawn = (await action(coordinator, revised, 'retirar-pre-liberacao')).resultado;
    assert.equal(withdrawn.Status, 'ABERTA');
    assert.deepEqual((await queue('PRE_LIBERADO')).registros, []);
    const estimatedAgain = (await action(manager, withdrawn, 'pre-liberar')).resultado;
    await action(manager, estimatedAgain, 'cancelar', { motivo: 'Cancelamento sintético' });
    assert.deepEqual((await queue('PRE_LIBERADO')).registros, []);
    await t.test('pré-liberada entra no Financeiro sem batidas e recebe saída pelo tablet depois do pagamento', async () => {
      await waitForBudget(52);
      cfg.pontoAposLiberacao = true;
      const [clock] = await db.query(`SELECT CONVERT(varchar(16),DATEADD(minute,-5,h.Local),126) Entrada,
        CONVERT(varchar(16),DATEADD(hour,1,h.Local),126) SaidaPrevista
        FROM (SELECT CONVERT(datetime2(0),SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time') Local) h`);
      let contract = (await call(admin, contractPath, {
        depositoId: 1, prestadorId: 1, tipoServicoId: 1, gestorId: manager.id, inicioPrevisto: clock.Entrada,
        fimPrevisto: clock.SaidaPrevista, valor: '98.50', motivo: 'Contratação sintética para validar ponto pendente',
      }, 201)).resultado;
      await ageReleaseFixture(db, contract.ContratacaoId);
      assert.equal((await action(coordinator, contract, 'conferir', {}, 409)).erro, 'HORARIOS_REAIS_OBRIGATORIOS');
      contract = (await action(manager, contract, 'pre-liberar')).resultado;
      const contractUrl = `${contractPath}/${contract.ContratacaoId}`;
      const financeUrl = `${queuePath}/${contract.ContratacaoId}`;
      const releasePage = await open(coordinator, `contratacoes/${contract.ContratacaoId}/resumo`);
      const dialog = releasePage.locator('#pc04Dialog');
      await dialog.getByRole('button', { name: 'Conferir e liberar para pagamento', exact: true }).click();
      await dialog.getByText(/ponto faltante poderá ser completado após o pagamento/).waitFor();
      const response = await mutation(releasePage, contractUrl + '/conferir', () =>
        dialog.getByRole('button', { name: 'Confirmar liberação', exact: true }).click());
      contract = response.resultado;
      const releaseVersion = contract.Versao;
      assert.equal(contract.VersaoLiberacaoSemPonto, releaseVersion);
      assert.equal(contract.Status, 'LIBERADA');
      assert.equal(contract.EntradaReal, null);
      assert.equal(contract.SaidaReal, null);
      assert.equal((await call(finance.context, financeUrl)).registro.Situacao, 'AGUARDANDO_PAGAMENTO');
      const {recibo} = await call(finance.context, financeUrl + '/recibo', {});
      assert.equal(recibo.VersaoOrigem, releaseVersion);
      const paymentBody = { reciboId: recibo.ReciboId, baixaAnteriorId: null,
        arquivo: { nome: attachment.name, tipo: attachment.mimeType, conteudoBase64: attachment.buffer.toString('base64') } };
      const paid = await call(finance.context, financeUrl + '/pagamento', paymentBody);
      assert.equal(paid.pagamento.Valor, '98.50');
      assert.equal((await call(finance.context, financeUrl)).registro.Situacao, 'PAGO');
      const hours = await action(manager, contract, 'horarios', { entradaReal: clock.Entrada, motivo: 'Entrada confirmada após o pagamento' });
      assert.equal(hours.resultado.HorarioSolicitado, true);
      const pending = (await call(coordinator.context, '/api/pc04/horarios-pendentes')).registros;
      const request = pending.find(item => item.ContratacaoId === contract.ContratacaoId);
      assert.ok(request);
      contract = (await action(coordinator, hours.resultado, `horarios/${request.SolicitacaoId}/decidir`, { aprovar: true })).resultado;
      assert.equal(contract.EntradaOrigem, 'MANUAL');
      assert.equal(contract.SaidaReal, null);
      const changedEntry = clock.Entrada.slice(0,10) + 'T00:00';
      if(changedEntry!==clock.Entrada)assert.equal((await action(coordinator, contract, 'horarios', {
        entradaReal: changedEntry, motivo: 'Tentativa de substituir hora gravada',
      }, 409)).erro, 'PONTO_REGISTRADO_PRESERVADO');
      assert.equal((await action(coordinator, contract, 'revisar', { valor: '100.00', motivo: 'Tentativa de ajuste' }, 409)).erro, 'CONTRATACAO_LIBERADA_BLOQUEADA');
      const {link} = await call(coordinator.context, '/api/pc05/links-apontamento/1/gerar', {});
      const linkKey = new URLSearchParams(link.split('#')[1]).get('chave');
      const registerPoint=async body=>{
        const response=await fetch(origin+'/api/pc05/apontamento',{method:'POST',headers:{Origin:origin,'x-jetta-request':'web',Authorization:'Bearer '+linkKey,'Content-Type':'application/json'},body:JSON.stringify({codigo:'1234',...body})});
        const result=await response.json();
        assert.equal(response.status,result.confirmarTipo?409:200,JSON.stringify(result));
        return result;
      };
      const punch=await registerPoint({requisicaoId:randomUUID()});
      const recorded=punch.confirmarTipo?await registerPoint({requisicaoId:punch.requisicaoId,tipo:'SAIDA'}):punch;
      assert.equal(recorded.tipo,'SAIDA');
      const final = (await call(coordinator.context, contractUrl)).registro;
      assert.equal(final.Situacao, 'PAGO');
      assert.equal(final.EntradaOrigem, 'MANUAL');
      assert.equal(final.SaidaOrigem, 'TOKEN');
      assert.equal(final.ValorLiberado, '98.50');
      assert.equal(final.VersaoLiberacaoSemPonto, releaseVersion);
      assert.ok(final.Versao > releaseVersion);
      assert.equal(Number((await call(finance.context, financeUrl)).registro.ReciboCompativel), 1);
      assert.equal((await call(finance.context, financeUrl + '/recibo', {})).recibo.ReciboId, recibo.ReciboId);
      assert.equal((await call(finance.context, financeUrl + '/pagamento', paymentBody)).pagamento.BaixaId, paid.pagamento.BaixaId);
      await releasePage.close();
    });
    assert.deepEqual(pageErrors, []);
    t.diagnostic('Coordenador registrou entrada e saída e liberou após o prazo. Total de R$ 780,00 sem duplicação. Financeiro emitiu recibo e confirmou baixa de R$ 300,00 com anexo sintético.');
  } finally {
    await browser?.close();
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await db?.close();
    if (created) await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]`);
    await master.close();
  }
});
