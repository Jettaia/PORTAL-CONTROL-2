import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {connectPilot,installSchema} from '../pilot-local/database.mjs';
import {seedCatalog} from '../pilot-local/seed-catalog.mjs';
import {completeSetup} from '../pilot-local/app.mjs';
import {createApp} from '../src/server.js';
import {hashToken} from '../src/security.js';

test('Diretor supervisiona todos os depósitos e só Coordenador pede liberação antecipada',{
 skip:process.env.COORDINATOR_SQL_TESTS!=='YES',timeout:300000
},async()=>{
 const sqlServer=process.env.COORDINATOR_SQL_SERVER;
 assert.match(sqlServer||'',/^(?:localhost|\.)(?:\\[A-Za-z0-9_]+)?$/);
 const database='JETTA_CONTROL_B3_TEST_'+crypto.randomBytes(6).toString('hex');
 const cfg={server:sqlServer,database,host:'127.0.0.1',port:0,driver:'ODBC Driver 18 for SQL Server',trust:true,token:crypto.randomBytes(32).toString('hex'),mfaRequired:false,pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,fin01:true};
 const master=await connectPilot('master',sqlServer);let db,server;
 try{
  await master.query(`CREATE DATABASE [${database}]`);
  db=await connectPilot(database,sqlServer);
  await installSchema(db,crypto.randomBytes(32).toString('hex'),{test:true});
  await seedCatalog(db);
  const senha='SyntheticOnly!Pass123',token=crypto.randomBytes(32).toString('hex');
  await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome) VALUES(1,'${hashToken(token)}','admin@example.test',N'Admin sintético')`);
  await completeSetup(cfg,{token,password:senha});
  await db.query(`INSERT Cadastro.Deposito(Codigo,Nome,CentroCusto,Rua,Numero,Bairro,Cidade,Estado,CEP) VALUES
   ('A',N'Depósito A','CC-A',N'Rua A','1',N'Centro',N'Campinas','SP','13010000'),
   ('B',N'Depósito B','CC-B',N'Rua B','2',N'Centro',N'Campinas','SP','13010000');
   INSERT Cadastro.TipoServico(Nome) VALUES(N'Diária');
   INSERT Cadastro.Prestador(Nome,CPF) VALUES(N'Prestador Teste','12345678901');
   INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(1,2,1);`);
  server=createApp(cfg).listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  cfg.port=server.address().port;const origin=`http://127.0.0.1:${cfg.port}`;
  async function call(path,cookie,body,expected=200){
   const response=await fetch(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'x-jetta-request':'web','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const data=await response.json();
   assert.equal(response.status,expected,`${path}: ${JSON.stringify(data)}`);
   return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const login=async name=>(await call('/api/auth/login',null,{email:name+'@example.test',senha})).cookie;
  const admin=await login('admin');
  async function createActor(name,funcoes,depositos){
   const {data}=await call('/api/pc01/usuarios',admin,{nome:name,email:name+'@example.test',funcoes,depositos,ativo:true,senha},201);
   return {id:Number(data.usuarioId),cookie:await login(name)};
  }
  const director=await createActor('diretor',['DIRETOR'],[1]);
  const mixed=await createActor('diretor-coordenador',['DIRETOR','COORDENADOR'],[2]);
  const coordinator=await createActor('coordenador',['COORDENADOR'],[2]);
  const manager=await createActor('gestor',['GESTOR'],[2]);
  assert.equal((await call('/api/auth/me',director.cookie)).data.usuario.perfil,'DIRETOR');
  assert.deepEqual((await call('/api/depositos/permitidos',director.cookie)).data.depositos.map(d=>Number(d.DepositoId)),[1]);
  await call('/api/pc01/usuarios',director.cookie,null,403);
  assert.equal((await call('/api/financeiro/catalogo',director.cookie)).data.podeOperar,true);

  const date=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
  async function create(offset){
   const day=date(offset);
   const {data}=await call('/api/pc04/contratacoes',manager.cookie,{depositoId:2,prestadorId:1,tipoServicoId:1,gestorId:manager.id,inicioPrevisto:day+'T08:00',fimPrevisto:day+'T14:00',valor:'100.00'},201);
   return {day,contract:data.resultado,path:`/api/pc04/contratacoes/${data.resultado.ContratacaoId}`};
  }
  const first=await create(2);
  const hours=await call(first.path+'/horarios',manager.cookie,{versao:Number(first.contract.Versao),entradaReal:first.day+'T08:00',saidaReal:first.day+'T14:00',motivo:'Horários confirmados'});
  const approvals=(await call('/api/pc04/horarios-pendentes',director.cookie)).data.registros;
  const request=approvals.find(row=>String(row.ContratacaoId)===String(first.contract.ContratacaoId));assert.ok(request);
  const approved=(await call(first.path+'/horarios/'+request.SolicitacaoId+'/decidir',director.cookie,{versao:Number(hours.data.resultado.Versao),aprovar:true})).data.resultado;
  const versao=Number(approved.Versao);
  const detail=(await call(first.path,director.cookie)).data;
  assert.equal(detail.podeOperar,false);assert.equal(detail.podeLiberar,true);
  await call(first.path+'/revisar',director.cookie,{versao,valor:'110.00',motivo:'Fora dos vínculos'},404);
  assert.equal((await call(first.path+'/conferir',coordinator.cookie,{versao},409)).data.erro,'PRAZO_MINIMO_LIBERACAO');
  const justification={versao,motivo:'Pagamento necessário antes do prazo'};
  for(const actor of [admin,director.cookie,mixed.cookie,manager.cookie])await call(first.path+'/solicitar-liberacao-antecipada',actor,justification,403);
  await call(first.path+'/solicitar-liberacao-antecipada',coordinator.cookie,justification,201);
  await call(first.path+'/solicitar-liberacao-antecipada',coordinator.cookie,justification,409);
  const notifications=async actor=>(await call('/api/notificacoes',actor)).data.registros.filter(row=>row.Tipo==='LIBERACAO');
  const outcomes=async actor=>(await call('/api/notificacoes',actor)).data.registros.filter(row=>row.Tipo==='LIBERACAO_RESULTADO');
  const [notice]=await notifications(director.cookie);assert.ok(notice);
  assert.equal((await notifications(admin)).length,1);
  assert.equal((await notifications(coordinator.cookie)).length,0);
  assert.equal((await notifications(manager.cookie)).length,0);
  await call('/api/notificacoes/'+notice.Id+'/lida',coordinator.cookie,{},404);
  await call('/api/notificacoes/'+notice.Id+'/lida',director.cookie,{});
  const decision=first.path+'/liberacao-antecipada/'+notice.SolicitacaoId+'/decidir';
  await call(decision,coordinator.cookie,{versao,aprovar:true},403);
  const released=(await call(decision,director.cookie,{versao,aprovar:true})).data.resultado;
  assert.equal(released.Status,'LIBERADA');assert.equal(Number(released.ConferidoPor),director.id);
  const [accepted]=await outcomes(coordinator.cookie);
  assert.equal(accepted?.Status,'APROVADA');assert.equal(accepted.Lida,false);
  assert.equal((await outcomes(manager.cookie)).length,0);
  await call('/api/notificacoes/'+accepted.Id+'/lida',manager.cookie,{},404);
  await call('/api/notificacoes/'+accepted.Id+'/lida',coordinator.cookie,{});
  assert.equal((await outcomes(coordinator.cookie))[0].Lida,true);
  await call(decision,admin,{versao,aprovar:true},409);

  const later=await create(3);
  const logged=(await call(later.path+'/horarios',coordinator.cookie,{versao:Number(later.contract.Versao),entradaReal:later.day+'T08:00',saidaReal:later.day+'T14:00',motivo:'Registro conferido'})).data.resultado;
  const laterVersion=Number(logged.Versao);
  const second=(await call(later.path+'/solicitar-liberacao-antecipada',coordinator.cookie,{versao:laterVersion,motivo:'Pedido de teste'},201)).data.resultado;
  const denyPath=later.path+'/liberacao-antecipada/'+second.SolicitacaoId+'/decidir';
  const denied=(await call(denyPath,admin,{versao:laterVersion,aprovar:false})).data.resultado;
  assert.equal(denied.Status,'ABERTA');
  assert.equal((await call(later.path,coordinator.cookie)).data.liberacaoAntecipada.Status,'NEGADA');
  const declined=(await outcomes(coordinator.cookie)).find(row=>String(row.SolicitacaoId)===second.SolicitacaoId);
  assert.equal(declined?.Status,'NEGADA');assert.equal(declined.Lida,false);
  await call(denyPath,director.cookie,{versao:laterVersion,aprovar:true},409);
  const renewed=(await call(later.path+'/solicitar-liberacao-antecipada',coordinator.cookie,{versao:laterVersion,motivo:'Novo pedido de teste'},201)).data.resultado;
  const revised=(await call(later.path+'/revisar',coordinator.cookie,{versao:laterVersion,valor:'110.00',motivo:'Alteração após pedido'})).data.resultado;
  const currentVersion=Number(revised.Versao);
  await call(later.path+'/liberacao-antecipada/'+renewed.SolicitacaoId+'/decidir',director.cookie,{versao:currentVersion,aprovar:true},409);
  await db.query(`UPDATE Operacao.Contratacao SET CriadoEmUtc=DATEADD(minute,-299,SYSUTCDATETIME()) WHERE ContratacaoId=${logged.ContratacaoId}`);
  await call(later.path+'/conferir',coordinator.cookie,{versao:currentVersion},409);
  const deniedRelease=await call(later.path+'/conferir',manager.cookie,{versao:currentVersion},403);
  assert.equal(deniedRelease.data.erro,'LIBERACAO_SEM_PERMISSAO');
  const managerDetail=(await call(later.path,manager.cookie)).data;
  assert.equal(managerDetail.podeOperar,true);
  assert.equal(managerDetail.podeLiberar,false);
  assert.equal(managerDetail.registro.Situacao,'ABERTA');
  assert.equal((await call(later.path,coordinator.cookie)).data.registro.Situacao,'ABERTA');
  assert.equal((await call(later.path,director.cookie)).data.registro.Situacao,'PRONTAS_PARA_LIBERAR');
  assert.equal((await call('/api/pc04/catalogo',manager.cookie)).data.podeLiberar,false);
  assert.equal((await call('/api/pc04/contratacoes',manager.cookie)).data.podeLiberar,false);
  const ready=(await call('/api/pc04/contratacoes?situacao=PRONTAS_PARA_LIBERAR',director.cookie)).data.registros;
  assert.equal(ready.find(row=>String(row.ContratacaoId)===String(logged.ContratacaoId))?.Situacao,'PRONTAS_PARA_LIBERAR');
  const coordinatorReady=(await call('/api/pc04/contratacoes?situacao=PRONTAS_PARA_LIBERAR',coordinator.cookie)).data.registros;
  assert.ok(!coordinatorReady.some(row=>String(row.ContratacaoId)===String(logged.ContratacaoId)));
  assert.equal((await call(later.path+'/conferir',director.cookie,{versao:currentVersion})).data.resultado.Status,'LIBERADA');

  const local=await create(4);
  const localReady=(await call(local.path+'/horarios',coordinator.cookie,{versao:Number(local.contract.Versao),entradaReal:local.day+'T08:00',saidaReal:local.day+'T14:00',motivo:'Registro conferido'})).data.resultado;
  const directRequest=(await call(local.path+'/solicitar-liberacao-antecipada',coordinator.cookie,{versao:Number(localReady.Versao),motivo:'Pedido antes da liberação direta'},201)).data.resultado;
  const earlyAdmin=(await call(local.path+'/conferir',admin,{versao:Number(localReady.Versao)})).data.resultado;
  assert.equal(earlyAdmin.Status,'LIBERADA');assert.equal(Number(earlyAdmin.ConferidoPor),1);
  const directOutcome=(await outcomes(coordinator.cookie)).find(row=>String(row.SolicitacaoId)===directRequest.SolicitacaoId);
  assert.equal(directOutcome?.Status,'APROVADA');

  const matured=await create(5);
  const maturedReady=(await call(matured.path+'/horarios',coordinator.cookie,{versao:Number(matured.contract.Versao),entradaReal:matured.day+'T08:00',saidaReal:matured.day+'T14:00',motivo:'Registro conferido'})).data.resultado;
  await db.query(`UPDATE Operacao.Contratacao SET CriadoEmUtc=DATEADD(hour,-5,SYSUTCDATETIME()) WHERE ContratacaoId=${maturedReady.ContratacaoId}`);
  assert.equal((await call(matured.path,coordinator.cookie)).data.registro.Situacao,'PRONTAS_PARA_LIBERAR');
  const coordinatorRelease=(await call(matured.path+'/conferir',coordinator.cookie,{versao:Number(maturedReady.Versao)})).data.resultado;
  assert.equal(coordinatorRelease.Status,'LIBERADA');
  assert.equal(Number(coordinatorRelease.ConferidoPor),coordinator.id);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  if(db)await db.close();
  if((await master.query(`SELECT DB_ID('${database}') Id`))[0].Id)await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;DROP DATABASE [${database}]`);
  await master.close();
 }
});
