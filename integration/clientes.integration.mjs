import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import {completeSetup, createPilotApp} from '../pilot-local/app.mjs';
import {connectPilot, installSchema} from '../pilot-local/database.mjs';
import {seedCatalog} from '../pilot-local/seed-catalog.mjs';
import {hashToken} from '../src/security.js';

test('clientes: cadastro e vínculos independentes através da API e do SQL', {
  skip: process.env.CLIENTES_SQL_TESTS !== 'YES',
}, async () => {
  const serverName = process.env.CLIENTES_SQL_SERVER;
  assert.match(serverName || '', /^(localhost|\.)(\\[A-Za-z0-9_]+)?$/);
  const hex = size => randomBytes(size).toString('hex');
  const database = `JETTA_CONTROL_B3_TEST_${hex(6)}`;
  const cfg = {
    server: serverName, database, host: '127.0.0.1', port: 0, token: hex(32),
    driver: 'ODBC Driver 18 for SQL Server', trust: true, mfaRequired: false,
    pc01: true, pc02: true, pc03: true, pc04: true, fin01: true, clientes: true, contratacaoContexto: true,
  };
  const password = `${hex(18)}Aa1!`;
  const token = hex(32);
  const master = await connectPilot('master', serverName);
  let created = false;
  let app;
  let db;
  try {
    await master.query(`CREATE DATABASE [${database}]`);
    created = true;
    db = await connectPilot(database, serverName);
    await installSchema(db, hex(32), {test: true});
    await db.beginTransaction();
    await seedCatalog(db);
    await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome)
      VALUES(1,'${hashToken(token)}',N'admin@example.test',N'Admin Teste');
      INSERT Cadastro.Deposito(Codigo,Nome,CentroCusto,Rua,Numero,Bairro,Cidade,Estado,CEP,Ativo) VALUES
      ('QA-A',N'Depósito A','QA-1','Rua A','1','Centro','Campinas','SP','13010000',1),
      ('QA-B',N'Depósito B','QA-2','Rua B','2','Centro','Campinas','SP','13010000',1),
      ('QA-C',N'Depósito C','QA-3','Rua C','3','Centro','Campinas','SP','13010000',0);`);
    await db.commit();
    await completeSetup(cfg, {token,password});

    app = createPilotApp(cfg).listen(0, cfg.host);
    await new Promise((resolve, reject) => { app.once('listening', resolve); app.once('error', reject); });
    cfg.port = app.address().port;
    const origin = `http://${cfg.host}:${cfg.port}`;
    const call = async (route, {cookie, body, method = body ? 'POST' : 'GET', from = origin} = {}) => {
      const response = await fetch(origin + route, {
        method,
        headers: {'Content-Type': 'application/json', 'x-jetta-request': 'web', Origin: from, ...(cookie ? {Cookie:cookie} : {})},
        ...(body ? {body: JSON.stringify(body)} : {}),
      });
      const json = await response.json().catch(() => null);
      return {status: response.status, json, cookie: response.headers.get('set-cookie')?.split(';')[0]};
    };
    const login = async email => {
      const result = await call('/api/auth/login', {body:{email, senha:password}});
      assert.equal(result.status, 200, JSON.stringify(result.json));
      assert.ok(result.cookie);
      return result.cookie;
    };
    const admin = await login('admin@example.test');
    const base = '/api/clientes';
    const post = body => call(base, {cookie:admin, body});
    const [a, b, c] = (await db.query("SELECT DepositoId FROM Cadastro.Deposito WHERE Codigo LIKE 'QA-%' ORDER BY Codigo")).map(row => String(row.DepositoId));
    const depot = id => `${base}/depositos/${id}`;
    const managerEmail = 'gestor@example.test';
    const managerCreate = await call('/api/pc01/usuarios', {cookie:admin, body:{
      nome:'Gestor Teste', email:managerEmail, funcoes:['GESTOR'], depositos:[Number(a)], ativo:true, senha:password,
    }});
    assert.equal(managerCreate.status, 201, JSON.stringify(managerCreate.json));
    const manager = await login(managerEmail);

    const customer = await post({nome:'  Logística   Horizonte '});
    assert.equal(customer.status, 201, 'O cadastro de Clientes deve existir e aceitar apenas o nome');
    const {id} = customer.json;
    assert.equal(customer.json.nome, 'Logística Horizonte');
    assert.equal((await post({nome:'logística horizonte'})).status, 409);
    assert.equal((await post({nome:'Teste', cnpj:'123'})).status, 400);
    assert.equal((await post({nome:'   '})).status, 400);
    assert.equal((await call(base)).status, 401);
    assert.equal((await call(base, {cookie:admin, from:'http://example.test', body:{nome:'Origem recusada'}})).status, 403);
    assert.deepEqual((await call(base, {cookie:manager})).json, {registros:[], podeEditar:false});
    assert.equal((await call(base, {cookie:manager, body:{nome:'Sem permissão'}})).status, 403);

    const link = (depotId, ativo, cookie = admin) => call(`${depot(depotId)}/${id}`, {method:'PUT', cookie, body:{ativo}});
    assert.deepEqual((await call(depot(a), {cookie:admin})).json.disponiveis, [{id,nome:'Logística Horizonte'}]);
    assert.equal((await link(c,true)).status, 409);
    assert.equal((await link(a,true,manager)).status, 403);
    const concurrent = await Promise.all([link(a,true), link(a,true), link(b,true)]);
    assert.deepEqual(concurrent.map(result => result.status), [200,200,200]);
    assert.equal(Number((await db.query('SELECT COUNT(*) N FROM Cadastro.ClienteDeposito'))[0].N), 2);
    assert.equal((await call(depot(b), {cookie:manager})).status, 403);
    assert.deepEqual((await call(depot(a), {cookie:manager})).json.registros, [{id,nome:'Logística Horizonte',ativo:true}]);
    assert.deepEqual((await call(depot(a), {cookie:manager})).json.disponiveis, []);
    assert.deepEqual((await call(base, {cookie:manager})).json.registros[0].depositos.map(row => row.id), [a]);

    await db.query("CREATE TRIGGER Seguranca.ClientesTestAudit ON Seguranca.Auditoria AFTER INSERT AS THROW 51000,N'Falha de auditoria sintética',1;");
    try {
      assert.equal((await link(a,false)).status, 503);
      assert.equal((await call(depot(a), {cookie:admin})).json.registros[0].ativo, true);
    } finally {
      await db.query('DROP TRIGGER Seguranca.ClientesTestAudit');
    }
    assert.equal((await call(`${base}/${id}`, {method:'PUT',cookie:admin,body:{nome:'Horizonte Sul'}})).status, 200);
    assert.equal((await link(a,false)).status, 200);
    assert.equal((await link(a,false)).status, 200);
    const records = (await call(base, {cookie:admin})).json.registros;
    assert.deepEqual(records, [{id,nome:'Horizonte Sul',depositos:[
      {id:a,nome:'Depósito A',ativo:false}, {id:b,nome:'Depósito B',ativo:true},
    ]}]);
    assert.equal((await link(a,true)).status, 200);
    assert.deepEqual((await call(depot(a), {cookie:admin})).json.registros, [{id,nome:'Horizonte Sul',ativo:true}]);
    const history = await db.query("SELECT Acao FROM Seguranca.Auditoria WHERE Entidade=N'ClienteDeposito' ORDER BY AuditoriaId");
    assert.deepEqual(history.map(row => row.Acao).sort(), ['CLIENTE_ENCERRAR','CLIENTE_REATIVAR','CLIENTE_VINCULAR','CLIENTE_VINCULAR']);

    const otherClient = (await post({nome:'Cliente exclusivo de B'})).json.id;
    assert.equal((await call(`${depot(b)}/${otherClient}`, {method:'PUT',cookie:admin,body:{ativo:true}})).status, 200);
    const [actor] = await db.query("SELECT UsuarioId FROM Seguranca.Usuario WHERE Email=N'gestor@example.test'");
    const [provider] = await db.query("INSERT Cadastro.Prestador(Nome,CPF) OUTPUT inserted.PrestadorId VALUES(N'Prestador sintético','75900000008')");
    const [type] = await db.query("INSERT Cadastro.TipoServico(Nome) OUTPUT inserted.TipoServicoId VALUES(N'Atividade sintética para clientes')");
    await db.query(`INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(${provider.PrestadorId},${a},${actor.UsuarioId})`);
    const day = new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date(Date.now()+86400000));
    const contractUrl = '/api/pc04/contratacoes';
    const contract = {depositoId:a,gestorId:String(actor.UsuarioId),prestadorId:String(provider.PrestadorId),tipoServicoId:String(type.TipoServicoId),inicioPrevisto:`${day}T08:00`,fimPrevisto:`${day}T17:00`,valor:'125.00'};
    const createContract = value => call(contractUrl, {cookie:manager,body:{...contract,...value}});
    const observation = '  Reforço na expedição\nSolicitação do cliente.  ';
    for (const [input, code] of [
      [{observacao:observation}, 'CLIENTE_OBRIGATORIO'],
      [{clienteIds:[],observacao:observation}, 'CLIENTE_OBRIGATORIO'],
      [{clienteId:id}, 'MOTIVO_CONTRATACAO_OBRIGATORIO'],
      [{clienteId:id,observacao:''}, 'MOTIVO_CONTRATACAO_OBRIGATORIO'],
      [{clienteId:id,observacao:'  \n  '}, 'MOTIVO_CONTRATACAO_OBRIGATORIO'],
    ]) {
      const rejected = await createContract(input);
      assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
      assert.equal(rejected.json.erro, code);
    }
    assert.equal(Number((await db.query('SELECT COUNT(*) N FROM Operacao.Contratacao'))[0].N), 0);
    const saved = await createContract({clienteId:id,observacao:observation});
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    assert.equal(String(saved.json.resultado.ClienteId), id);
    const contractId = saved.json.resultado.ContratacaoId;
    const getContract = async () => (await call(`${contractUrl}/${contractId}`, {cookie:manager})).json.registro;
    const catalog = (await call('/api/pc04/catalogo', {cookie:manager})).json;
    assert.deepEqual(catalog.clientes.map(row => [String(row.ClienteId),String(row.DepositoId)]), [[id,a]]);
    assert.equal((await getContract()).Cliente, 'Horizonte Sul');
    assert.equal((await getContract()).Observacao, observation.trim());
    assert.equal((await createContract({clienteId:otherClient,observacao:observation})).json.erro, 'CLIENTE_SEM_VINCULO_ATIVO');
    assert.equal((await link(a,false)).status, 200);
    assert.equal((await createContract({clienteId:id,observacao:observation})).json.erro, 'CLIENTE_SEM_VINCULO_ATIVO');
    assert.equal((await getContract()).Cliente, 'Horizonte Sul');
    assert.equal((await createContract({clienteId:id,observacao:'x'.repeat(801)})).json.erro, 'OBSERVACAO_INVALIDA');
    assert.equal(Number((await db.query('SELECT COUNT(*) N FROM Operacao.Contratacao'))[0].N), 1);
    const nextDay = new Date(`${day}T12:00:00Z`);nextDay.setUTCDate(nextDay.getUTCDate()+1);
    const next = nextDay.toISOString().slice(0,10);
    cfg.contratacaoContexto = false;
    const withoutContext = await createContract({inicioPrevisto:`${next}T08:00`,fimPrevisto:`${next}T17:00`});
    cfg.contratacaoContexto = true;
    assert.equal(withoutContext.status, 201, JSON.stringify(withoutContext.json));
    const legacyDetails = (await call(`${contractUrl}/${withoutContext.json.resultado.ContratacaoId}`, {cookie:manager})).json.registro;
    assert.equal(legacyDetails.Cliente ?? null, null);
    assert.equal(legacyDetails.Observacao ?? null, null);

    cfg.contratacaoClientesMultiplos = true;
    const second = (await post({nome:'Cliente adicional de A'})).json.id;
    assert.equal((await call(`${depot(a)}/${second}`, {method:'PUT',cookie:admin,body:{ativo:true}})).status, 200);
    assert.equal((await link(a,true)).status, 200);
    nextDay.setUTCDate(nextDay.getUTCDate()+1);
    const multiDay=nextDay.toISOString().slice(0,10);
    const multiPeriod={inicioPrevisto:`${multiDay}T08:00`,fimPrevisto:`${multiDay}T17:00`};
    const mixed = await createContract({...multiPeriod,clienteIds:[id,otherClient],observacao:observation});
    const multiple = await createContract({...multiPeriod,clienteIds:[id,Number(id),second],observacao:observation});
    assert.equal(multiple.status, 201, JSON.stringify(multiple.json));
    assert.equal(mixed.status, 409, JSON.stringify(mixed.json));
    assert.equal(mixed.json.erro, 'CLIENTE_SEM_VINCULO_ATIVO');
    const multiId=multiple.json.resultado.ContratacaoId;
    const getIds = row => row.Clientes.map(client=>String(client.ClienteId)).sort();
    assert.deepEqual(getIds(multiple.json.resultado), [id,second].sort());
    const selected = (await call(`${contractUrl}/${multiId}`, {cookie:manager})).json.registro;
    assert.deepEqual(getIds(selected), [id,second].sort());
    assert.deepEqual(getIds(await getContract()), [id]);
  } finally {
    try {
      if (app) await new Promise(resolve => app.close(resolve));
      if (db) await db.close();
      if (created) await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]`);
    } finally {
      await master.close();
    }
  }
});
