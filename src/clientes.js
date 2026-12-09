import {Router} from 'express';
import {localSupervisorSql,roleSql} from './access-policy.js';
import {intLiteral, nvarcharLiteral, withDb} from './auth-db.js';
import {PlanningError} from './b3.js';
import {assertMfa} from './b4.js';

const fail = (message, status = 400) => { throw new PlanningError(message, status); };
const yes = value => value === true || value === 1 || value === 1n || value === '1';
const customer = row => ({id: String(row.ClienteId), nome: row.Nome});

function id(value) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) fail('Identificador inválido.');
  return intLiteral(value);
}

function field(body, key) {
  if (!body || Object.keys(body).length !== 1 || !Object.hasOwn(body, key)) fail('Confira os campos enviados.');
  return body[key];
}

async function access(db, actor) {
  const row = (await db.query(`SELECT CASE WHEN u.Perfil='ADMIN' AND ${roleSql(actor, 'ADMIN')} THEN 1 ELSE 0 END Admin,
    CASE WHEN ${roleSql(actor, 'GESTOR')} OR ${localSupervisorSql(actor)} THEN 1 ELSE 0 END Operacao
    FROM Seguranca.Usuario u WHERE u.UsuarioId=${actor} AND u.Ativo=1`))[0];
  if (!yes(row?.Admin) && !yes(row?.Operacao)) fail('Você não tem acesso ao cadastro de clientes.', 403);
  return yes(row.Admin);
}

function depotScope(actor, admin) {
  return admin ? '1=1' : `EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito s
    WHERE s.UsuarioId=${actor} AND s.DepositoId=d.DepositoId AND s.RevogadoEmUtc IS NULL)`;
}

async function readDepot(db, depot, scope) {
  const row = (await db.query(`SELECT d.Ativo FROM Cadastro.Deposito d WHERE d.DepositoId=${depot} AND ${scope}`))[0];
  if (!row) fail('Depósito indisponível para este usuário.', 403);
  return yes(row.Ativo);
}

async function list(cfg, actor) {
  return withDb(cfg, async db => {
    const admin = await access(db, actor);
    const rows = await db.query(`SELECT c.ClienteId,c.Nome,v.DepositoId,v.DepositoNome,v.Ativo
      FROM Cadastro.Cliente c LEFT JOIN (
        SELECT cd.ClienteId,d.DepositoId,d.Nome DepositoNome,cd.Ativo
        FROM Cadastro.ClienteDeposito cd JOIN Cadastro.Deposito d ON d.DepositoId=cd.DepositoId
        WHERE ${depotScope(actor, admin)}
      ) v ON v.ClienteId=c.ClienteId
      ${admin ? '' : 'WHERE v.DepositoId IS NOT NULL'}
      ORDER BY c.Nome,c.ClienteId,v.DepositoNome,v.DepositoId`);
    const records = new Map();
    for (const row of rows) {
      const item = customer(row);
      if (!records.has(item.id)) records.set(item.id, {...item, depositos: []});
      if (row.DepositoId != null) records.get(item.id).depositos.push({
        id: String(row.DepositoId), nome: row.DepositoNome, ativo: yes(row.Ativo),
      });
    }
    return {registros: [...records.values()], podeEditar: admin};
  });
}

async function listByDepot(cfg, actor, depot) {
  return withDb(cfg, async db => {
    const admin = await access(db, actor);
    const scope = depotScope(actor, admin);
    const depositoAtivo = await readDepot(db, depot, scope);
    const records = await db.query(`SELECT c.ClienteId,c.Nome,cd.Ativo FROM Cadastro.ClienteDeposito cd
      JOIN Cadastro.Cliente c ON c.ClienteId=cd.ClienteId JOIN Cadastro.Deposito d ON d.DepositoId=cd.DepositoId
      WHERE d.DepositoId=${depot} AND ${scope} ORDER BY cd.Ativo DESC,c.Nome,c.ClienteId`);
    const available = admin && depositoAtivo ? await db.query(`SELECT c.ClienteId,c.Nome FROM Cadastro.Cliente c
      WHERE NOT EXISTS(SELECT 1 FROM Cadastro.ClienteDeposito cd WHERE cd.DepositoId=${depot} AND cd.ClienteId=c.ClienteId)
      ORDER BY c.Nome,c.ClienteId`) : [];
    return {
      registros: records.map(row => ({...customer(row), ativo: yes(row.Ativo)})),
      disponiveis: available.map(customer), podeEditar: admin, depositoAtivo,
    };
  });
}

async function mutate(cfg, actor, token, change) {
  return withDb(cfg, async db => {
    await db.query('SET NOCOUNT ON; SET XACT_ABORT ON; SET LOCK_TIMEOUT 5000; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');
    await db.beginTransaction();
    try {
      if (!await access(db, actor)) fail('Somente um administrador pode gerenciar clientes e vínculos.', 403);
      await assertMfa(db, actor, token, cfg);
      const [lock] = await db.query(`DECLARE @result int;
        EXEC @result=sys.sp_getapplock @Resource='JettaControl.Clientes',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
        SELECT @result Result;`);
      if (!lock || Number(lock.Result) < 0) fail('O cadastro está ocupado. Tente de novo.', 409);
      const result = await change(db);
      await db.commit();
      return result;
    } catch (error) {
      try { await db.rollback(); } catch { /* SQL Server may already have rolled back. */ }
      throw error;
    }
  });
}

function audit(db, actor, entity, customerId, action, details) {
  return db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson)
    VALUES(N'${entity}',${customerId},N'CLIENTE_${action}',${actor},${nvarcharLiteral(JSON.stringify(details), 'max')})`);
}

async function save(cfg, actor, token, body, target) {
  const value = field(body, 'nome');
  const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
  if (!name || name.length > 150) fail('Informe um nome de cliente com até 150 caracteres.');
  const literal = nvarcharLiteral(name, 150);
  return mutate(cfg, actor, token, async db => {
    const previous = target && (await db.query(`SELECT Nome FROM Cadastro.Cliente WHERE ClienteId=${target}`))[0];
    if (target && !previous) fail('Cliente não encontrado.', 404);
    if (previous?.Nome === name) return {id:target, nome:name};
    const duplicates = await db.query(`SELECT ClienteId FROM Cadastro.Cliente WHERE Nome=${literal}${target ? ` AND ClienteId<>${target}` : ''}`);
    if (duplicates.length) fail('Já existe um cliente com esse nome.', 409);
    const [row] = await db.query(target
      ? `UPDATE Cadastro.Cliente SET Nome=${literal} OUTPUT inserted.ClienteId,inserted.Nome WHERE ClienteId=${target}`
      : `INSERT Cadastro.Cliente(Nome) OUTPUT inserted.ClienteId,inserted.Nome VALUES(${literal})`);
    const result = customer(row);
    await audit(db, actor, 'Cliente', intLiteral(result.id), target ? 'RENOMEAR' : 'CADASTRAR', {antes: previous?.Nome ?? null, nome: name});
    return result;
  });
}

async function setLink(cfg, actor, token, depot, target, body) {
  const active = field(body, 'ativo');
  if (typeof active !== 'boolean') fail('Informe a situação do vínculo.');
  return mutate(cfg, actor, token, async db => {
    const depotActive = await readDepot(db, depot, '1=1');
    const [row] = await db.query(`SELECT ClienteId,Nome FROM Cadastro.Cliente WHERE ClienteId=${target}`);
    if (!row) fail('Cliente não encontrado.', 404);
    const [previous] = await db.query(`SELECT Ativo FROM Cadastro.ClienteDeposito WHERE DepositoId=${depot} AND ClienteId=${target}`);
    const result = {...customer(row), ativo: active};
    if (previous && yes(previous.Ativo) === active) return result;
    if (active && !depotActive) fail('Ative o depósito para vincular clientes.', 409);
    if (!previous && !active) fail('Vínculo não encontrado.', 404);
    await db.query(previous
      ? `UPDATE Cadastro.ClienteDeposito SET Ativo=${active ? 1 : 0} WHERE DepositoId=${depot} AND ClienteId=${target}`
      : `INSERT Cadastro.ClienteDeposito(DepositoId,ClienteId,Ativo) VALUES(${depot},${target},1)`);
    const action = previous ? (active ? 'REATIVAR' : 'ENCERRAR') : 'VINCULAR';
    await audit(db, actor, 'ClienteDeposito', target, action, {depositoId: depot, ativo: active});
    return result;
  });
}

export function mountClientes(app, cfg, {session, sameOrigin}) {
  if (!cfg.clientes) return;
  const routes = Router();
  const respond = (handler, success = 200) => async (req, res) => {
    try {
      res.status(success).json(await handler(req, intLiteral(req.user.id)));
    } catch (error) {
      const known = error instanceof PlanningError;
      const message = error.message === 'SESSAO_INVALIDA' ? 'Entre novamente para continuar.' : error.message;
      res.status(known ? error.status : 503).json({erro: known ? message : 'Cadastro de clientes indisponível. Tente novamente.'});
    }
  };
  routes.get('/', session, respond((req, actor) => list(cfg, actor)));
  routes.get('/depositos/:depot', session, respond((req, actor) => listByDepot(cfg, actor, id(req.params.depot))));
  routes.post('/', sameOrigin, session, respond((req, actor) => save(cfg, actor, req.rawSession, req.body), 201));
  routes.put('/:client', sameOrigin, session, respond((req, actor) => save(cfg, actor, req.rawSession, req.body, id(req.params.client))));
  routes.put('/depositos/:depot/:client', sameOrigin, session, respond((req, actor) =>
    setLink(cfg, actor, req.rawSession, id(req.params.depot), id(req.params.client), req.body)));
  app.use('/api/clientes', routes);
}
