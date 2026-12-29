import {ageReleaseFixture} from './contract-release-fixture.mjs';
// Opt-in, disposable SQL only. Never opens the installed pilot or JETTA_CONTROL.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {snapshot} from '../pilot-local/recovery.mjs';
import {targetGuard} from '../pilot-local/build-schema.mjs';
import {connectPilot,installSchema} from '../pilot-local/database.mjs';
import {seedCatalog} from '../pilot-local/seed-catalog.mjs';
import {completeSetup} from '../pilot-local/app.mjs';
import {createApp} from '../src/server.js';
import {hashToken} from '../src/security.js';
import {encryptedSecret} from '../src/mfa-b2b.js';
import {hotp} from '../src/totp.js';
import {nvarcharLiteral as s} from '../src/auth-db.js';
import {exportData as exportContracts,list as listContracts} from '../src/pc04.js';



test('PC-04: criação, concorrência, horários, conferência, revisão e cancelamento SQL real',{skip:process.env.PC04_SQL_TESTS!=='YES'?'Requer PC04_SQL_TESTS=YES e PC04_SQL_SERVER local explícito.':false},async t=>{
 const sqlServer=process.env.PC04_SQL_SERVER;
 assert.match(sqlServer||'',/^(?:localhost|\.)(?:\\[A-Za-z0-9_]+)?$/,'Instância local explícita obrigatória');
 const database='JETTA_CONTROL_B3_TEST_'+crypto.randomBytes(6).toString('hex');
 const cfg={server:sqlServer,database,host:'127.0.0.1',port:0,driver:'ODBC Driver 18 for SQL Server',trust:true,token:crypto.randomBytes(32).toString('hex'),pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,pc08:true,pc10:true,b41:true,b32:true,b33:true,b34:false};
 const envKeys=['JETTA_MFA_KEY_HEX','JETTA_MFA_REQUIRE_PRIVILEGED','JETTA_MFA_ENFORCE_CRITICAL'],previous=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
 process.env.JETTA_MFA_KEY_HEX=crypto.randomBytes(32).toString('hex');process.env.JETTA_MFA_REQUIRE_PRIVILEGED='true';process.env.JETTA_MFA_ENFORCE_CRITICAL='true';
 let db,server,created=false;
 try{
  const master=await connectPilot('master',sqlServer);try{await master.query(`CREATE DATABASE [${database}]`);created=true;}finally{await master.close();}
  db=await connectPilot(database,sqlServer);await installSchema(db,crypto.randomBytes(32).toString('hex'),{test:true});
  const setup=crypto.randomBytes(32).toString('hex'),password=crypto.randomBytes(24).toString('base64')+'aA1!';
  await db.beginTransaction();await seedCatalog(db);await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome) VALUES(1,'${hashToken(setup)}',N'admin@example.test',N'ADM Teste')`);await db.commit();
  await completeSetup(cfg,{token:setup,password});await assert.rejects(()=>completeSetup(cfg,{token:setup,password}));
  await db.query("INSERT Cadastro.Deposito(Codigo,Nome,CentroCusto,Rua,Numero,Bairro,Cidade,Estado,CEP) VALUES('A',N'Depósito A','CC-A',N'Rua A','1',N'Centro',N'Campinas','SP','13010000'),('B',N'Depósito B','CC-B',N'Rua B','2',N'Centro',N'Campinas','SP','13010000');INSERT Cadastro.TipoServico(Nome) VALUES(N'Serviço teste');INSERT Cadastro.Prestador(Nome,CPF) VALUES(N'Prestador Teste','00000000001');");
  server=createApp(cfg).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));cfg.port=server.address().port;const base=`http://127.0.0.1:${cfg.port}`;
  const call=async(path,{cookie,body,method=body?'POST':'GET'}={})=>fetch(base+path,{method,headers:{'Content-Type':'application/json',Origin:base,'x-jetta-request':'web',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const login=async email=>{const r=await call('/api/auth/login',{body:{email,senha:password}});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0],secret=crypto.randomBytes(20),cipher=encryptedSecret(secret),uid=(await db.query(`SELECT UsuarioId FROM Seguranca.Usuario WHERE Email=${s(email)}`))[0].UsuarioId;
   await db.query(`INSERT Seguranca.MfaTotp(UsuarioId,SegredoCifrado,VersaoChave,ConfirmadoEmUtc) VALUES(${uid},0x${cipher.toString('hex')},1,SYSUTCDATETIME())`);
   assert.equal((await call('/api/mfa/verify',{cookie,body:{code:hotp(secret,Math.floor(Date.now()/30000)),purpose:'STEPUP'}})).status,200);return cookie;};
  const admin=await login('admin@example.test');
  const createUser=async(email,branch)=>{const r=await call('/api/pc01/usuarios',{cookie:admin,body:{nome:'Gestor Teste',email,funcoes:['GESTOR'],depositos:[branch],ativo:true,senha:password}});assert.equal(r.status,201);return login(email);};
  const a=await createUser('a@example.test',1),b=await createUser('b@example.test',2);
  const financeResponse=await call('/api/pc01/usuarios',{cookie:admin,body:{nome:'Financeiro Teste',email:'finance@example.test',funcoes:['FINANCEIRO'],depositos:[1,2],ativo:true,senha:password}});assert.equal(financeResponse.status,201);
  const finance=await login('finance@example.test');
  const linked=await call('/api/b24a/chapas',{cookie:a,body:{nome:'Pessoa PC04',cpf:'12345678901',telefone:'',cnpj:'',depositos:[1]}});assert.equal(linked.status,201);
  const provider=(await linked.json()).resultado.PrestadorId;
  await db.query(`INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(${provider},2,1)`);
  const aId=Number((await db.query("SELECT UsuarioId FROM Seguranca.Usuario WHERE Email=N'a@example.test'"))[0].UsuarioId),bId=Number((await db.query("SELECT UsuarioId FROM Seguranca.Usuario WHERE Email=N'b@example.test'"))[0].UsuarioId);
  const root='/api/pc04/contratacoes';
  const dateInBrasilia=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
  const testStart=Date.now();
  const [plannedDay,serviceDay,nextDay,paymentDay,cancellationDay]=[1,2,3,4,5].map(days=>dateInBrasilia.format(testStart+days*86400000));
  const body={depositoId:1,gestorId:aId,prestadorId:Number(provider),tipoServicoId:1,inicioPrevisto:serviceDay+'T22:00',fimPrevisto:nextDay+'T06:00',valor:'125.50'};
  const post=(cookie,suffix,data)=>call(root+suffix,{cookie,body:data});
  const expectStatus=async(response,status)=>{const raw=await response.text();assert.equal(response.status,status,raw);return JSON.parse(raw);};
  const readyFilter='PRONTAS_PARA_LIBERAR';
  const readyIds=async(cookie,filters={})=>{
   const query=new URLSearchParams({situacao:readyFilter,...filters});
   const list=await expectStatus(await call(root+'?'+query,{cookie}),200);
   return list.registros.map(record=>String(record.ContratacaoId));
  };
  await expectStatus(await post(undefined,'',body),401);
  await expectStatus(await post(finance,'',body),403);
  await expectStatus(await post(b,'',body),403);
  const existing=(await expectStatus(await post(a,'',body),201)).resultado;
  await db.query('ALTER TABLE Operacao.Contratacao ADD CONSTRAINT UQ_PC04_PrestadorData UNIQUE(PrestadorId,DataServico)');
  const migrationSql=fs.readFileSync(new URL('../pilot-local/contract-planning.sql',import.meta.url),'utf8').replace('/*PILOT_GUARD*/',`IF NOT (${targetGuard}) THROW 55900,N'Destino recusado',1;`),beforeUpgrade=await snapshot(db);
  await db.beginTransaction();try{for(const batch of migrationSql.split(/^\s*GO\s*$/im).filter(s=>s.trim()))await db.query(batch);assert.deepEqual(await snapshot(db),beforeUpgrade);await db.commit();}catch(e){await db.rollback();throw e;}
  const creations=await Promise.all([a,b].map((cookie,i)=>post(cookie,'',{...body,depositoId:i+1,gestorId:i===0?aId:bId})));
  assert.deepEqual(creations.map(r=>r.status).sort(),[201,201]);
  const createdRows=await Promise.all(creations.map(async r=>(await r.json()).resultado));
  assert.notEqual(String(createdRows[0].ContratacaoId),String(createdRows[1].ContratacaoId));
  let row=createdRows[0];
  assert.equal(Number(row.GestorResponsavelId),Number(row.DepositoId)==1?aId:bId);
  const owner=row.DepositoId==1?a:b,other=row.DepositoId==1?b:a,id=row.ContratacaoId,number=row.Numero;
  t.diagnostic(`Criação concorrente permitida: depósito ${row.DepositoId}; sequência e conclusão validadas nesse depósito`);
  const detail=async cookie=>expectStatus(await call(root+'/'+id,{cookie}),200);
  await expectStatus(await call(root+'/'+id,{cookie:other}),404);
  const planned={inicioPrevisto:plannedDay+'T21:00',fimPrevisto:serviceDay+'T05:00'};
  await expectStatus(await post(finance,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),403);
  await expectStatus(await post(other,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),404);
  await db.query(`INSERT Operacao.ContratacaoToken(ContratacaoId,Tipo,CodigoHash,EmissorId,ExpiraEmUtc) VALUES(${id},'ENTRADA','${hashToken(crypto.randomBytes(20))}',${aId},DATEADD(hour,1,SYSUTCDATETIME()))`);
  row=(await expectStatus(await post(owner,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),200)).resultado;
  assert.equal((await detail(owner)).registro.InicioPrevisto,planned.inicioPrevisto);
  assert.equal(row.DataServico,plannedDay);
  assert.equal(Number((await db.query(`SELECT COUNT(*) N FROM Operacao.ContratacaoToken WHERE ContratacaoId=${id} AND InvalidadoEmUtc IS NOT NULL`))[0].N),1);
  const filtered=await expectStatus(await call(root+'?dataServico='+plannedDay,{cookie:owner}),200);assert.ok(filtered.registros.some(r=>String(r.ContratacaoId)===String(id)));

  await expectStatus(await post(owner,'/'+id+'/previstos',{versao:Number(row.Versao)-1,...planned}),409);
  await expectStatus(await post(admin,'/'+id+'/previstos',{versao:Number(row.Versao),...planned,fimPrevisto:planned.inicioPrevisto}),400);
  row=(await expectStatus(await post(admin,'/'+id+'/previstos',{versao:Number(row.Versao),inicioPrevisto:serviceDay+'T20:00',fimPrevisto:nextDay+'T06:00'}),200)).resultado;
  assert.equal(row.DataServico,serviceDay);
  assert.deepEqual(await readyIds(owner),[]);
  await expectStatus(await post(admin,'/'+id+'/conferir',{versao:Number(row.Versao)}),409);
  await expectStatus(await post(finance,'/'+id+'/horarios',{versao:Number(row.Versao),entradaReal:serviceDay+'T22:00',saidaReal:nextDay+'T03:00',motivo:'Registro esquecido'}),403);
  // Inactivation and unlink must not prevent completion of existing agreements.
  await db.query(`UPDATE Cadastro.Prestador SET Ativo=0 WHERE PrestadorId=${provider};UPDATE Cadastro.PrestadorDeposito SET RevogadoEmUtc=SYSUTCDATETIME() WHERE PrestadorId=${provider};UPDATE Cadastro.Deposito SET Ativo=0 WHERE DepositoId=${row.DepositoId};UPDATE Cadastro.TipoServico SET Ativo=0 WHERE TipoServicoId=1;`);
  row=(await expectStatus(await post(owner,'/'+id+'/horarios',{versao:Number(row.Versao),entradaReal:serviceDay+'T22:00',saidaReal:nextDay+'T03:00',motivo:'Registro esquecido'}),200)).resultado;
  assert.equal(row.Valor,'125.50');assert.equal(row.EntradaReal,null);assert.equal(row.HorarioSolicitado,true);
  const awaitingHours=(await expectStatus(await call(root,{cookie:owner}),200)).registros.find(record=>String(record.ContratacaoId)===String(id));
  assert.deepEqual(awaitingHours.Observacoes,[{tipo:'HORARIO_SOL',motivo:'Registro esquecido'}]);
  assert.deepEqual(await readyIds(owner),[]);
  assert.equal((await detail(owner)).registro.Situacao,'ABERTA');
  await expectStatus(await post(admin,'/'+id+'/conferir',{versao:Number(row.Versao)}),409);
  await expectStatus(await post(owner,'/'+id+'/horarios/'+row.HorarioPendenteId+'/decidir',{versao:Number(row.Versao),aprovar:true}),403);
  await expectStatus(await post(owner,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),409);
  row=(await expectStatus(await post(admin,'/'+id+'/horarios/'+row.HorarioPendenteId+'/decidir',{versao:Number(row.Versao),aprovar:true}),200)).resultado;
  const otherRow=createdRows[1];
  await expectStatus(await post(admin,'/'+otherRow.ContratacaoId+'/horarios',{versao:Number(otherRow.Versao),entradaReal:body.inicioPrevisto,saidaReal:body.fimPrevisto,motivo:'Contratação pronta de outro depósito'}),200);
  await ageReleaseFixture(db,id,otherRow.ContratacaoId);
  const readyScope={depositoId:String(row.DepositoId),inicio:serviceDay,fim:serviceDay};
  assert.deepEqual(await readyIds(owner,readyScope),[String(id)]);
  assert.deepEqual(await readyIds(owner,{antes:String(id)}),[]);
  assert.deepEqual(await readyIds(owner,{inicio:nextDay}),[]);
  assert.deepEqual(await readyIds(other),[String(otherRow.ContratacaoId)]);
  assert.deepEqual(await readyIds(finance),[]);
  const visible=(await expectStatus(await call(root,{cookie:owner}),200)).registros;
  const visibleReady=visible.find(record=>String(record.ContratacaoId)===String(id));
  assert.deepEqual(visibleReady.Observacoes,[{tipo:'HORARIO_APROV',motivo:'Registro esquecido'}]);
  assert.equal(visibleReady.SaidaReal,nextDay+'T03:00');
  assert.equal(visibleReady.SaidaOrigem,'MANUAL');
  assert.equal(visibleReady.Status,'ABERTA');
  assert.equal(visibleReady.Situacao,readyFilter);
  assert.ok(!visible.some(record=>String(record.ContratacaoId)===String(otherRow.ContratacaoId)));
  const openRows=(await expectStatus(await call(root+'?situacao=ABERTA',{cookie:owner}),200)).registros;
  assert.ok(!openRows.some(record=>String(record.ContratacaoId)===String(id)));
  assert.equal((await detail(owner)).registro.Situacao,readyFilter);
  const exported=await exportContracts(cfg,Number(row.GestorResponsavelId),{situacao:readyFilter,...readyScope});
   assert.equal(exported.quantidade,1);
   assert.deepEqual(exported.grupos.flatMap(group=>group.registros.map(record=>record.DataServico)),[serviceDay]);
  assert.match(exported.filtrosTexto,/Prontas para liberar/);
  await expectStatus(await post(owner,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),409);
  assert.equal((await detail(owner)).registro.DataServico,serviceDay);
  const race=await Promise.all(['130.00','140.00'].map(valor=>post(owner,'/'+id+'/revisar',{versao:Number(row.Versao),valor,motivo:'Correção antes da conferência'})));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);row=(await race.find(r=>r.status===200).json()).resultado;
  assert.equal(row.Status,'ABERTA');assert.equal(row.ValorLiberado,null);
  const reviewedVersion=Number(row.Versao);
  const staleRelease=await expectStatus(await post(admin,'/'+id+'/conferir',{versao:reviewedVersion-1}),409);
  assert.equal(staleRelease.erro,'REGISTRO_ALTERADO_ATUALIZE');
  await expectStatus(await post(other,'/'+id+'/conferir',{versao:reviewedVersion}),403);
  await expectStatus(await post(finance,'/'+id+'/conferir',{versao:reviewedVersion}),403);
  row=(await expectStatus(await post(admin,'/'+id+'/conferir',{versao:reviewedVersion}),200)).resultado;
  assert.equal(row.Status,'LIBERADA');assert.equal(row.ValorLiberado,row.Valor);assert.ok(row.LiberadoEmUtc);assert.equal(row.DataServico,body.inicioPrevisto.slice(0,10));assert.equal(Number(row.LiberacaoBloqueada),1);
  assert.deepEqual(await readyIds(owner),[]);
  assert.equal((await detail(owner)).registro.Situacao,'LIBERADA');
  await expectStatus(await post(admin,'/'+id+'/conferir',{versao:reviewedVersion}),409);
  assert.equal((await detail(finance)).registro.Status,'LIBERADA');
  for(const cookie of [owner,admin]){
   await expectStatus(await post(cookie,'/'+id+'/previstos',{versao:Number(row.Versao),...planned}),409);
   await expectStatus(await post(cookie,'/'+id+'/revisar',{versao:Number(row.Versao),valor:'200.00',motivo:'Tentativa após liberação'}),409);
   await expectStatus(await post(cookie,'/'+id+'/cancelar',{versao:Number(row.Versao),motivo:'Tentativa após liberação'}),409);
   await expectStatus(await post(cookie,'/'+id+'/horarios',{versao:Number(row.Versao),entradaReal:serviceDay+'T22:00',saidaReal:nextDay+'T04:00',motivo:'Tentativa após liberação'}),409);
  }
  const wallet=await expectStatus(await call(root,{cookie:finance}),200);assert.ok(wallet.registros.some(r=>String(r.ContratacaoId)===String(id)));
  assert.deepEqual(wallet.registros.find(r=>String(r.ContratacaoId)===String(id)).Observacoes,[]);
  const history=await detail(owner);assert.ok(history.eventos.length>=5);assert.equal(history.eventos.filter(event=>event.Acao==='CONFERIR').length,1);
  await db.query(`UPDATE Cadastro.Prestador SET Ativo=1 WHERE PrestadorId=${provider};UPDATE Cadastro.PrestadorDeposito SET RevogadoEmUtc=NULL WHERE PrestadorId=${provider};UPDATE Cadastro.Deposito SET Ativo=1;UPDATE Cadastro.TipoServico SET Ativo=1;`);
  await expectStatus(await post(a,'',body),201);
  // Numbering is per depot (migration36); the earlier race may have been won by B.
  const next={...body,depositoId:Number(row.DepositoId),gestorId:Number(row.GestorResponsavelId),dataServico:paymentDay,inicioPrevisto:paymentDay+'T08:00',fimPrevisto:paymentDay+'T12:00'};
  let after=(await expectStatus(await post(owner,'',next),201)).resultado;assert.equal(String(after.DepositoId),String(row.DepositoId));assert.ok(BigInt(after.Numero)>BigInt(number));
  after=(await expectStatus(await post(admin,'/'+after.ContratacaoId+'/horarios',{versao:Number(after.Versao),entradaReal:next.inicioPrevisto,saidaReal:next.fimPrevisto,motivo:'Registro manual ADMIN'}),200)).resultado;
  await ageReleaseFixture(db,after.ContratacaoId);
  after=(await expectStatus(await post(admin,'/'+after.ContratacaoId+'/conferir',{versao:Number(after.Versao)}),200)).resultado;
  await db.query(`UPDATE Operacao.Contratacao SET PagoEmUtc=SYSUTCDATETIME() WHERE ContratacaoId=${after.ContratacaoId}`);
  const paid=(await db.query(`SELECT CONVERT(varchar(23),PagoEmUtc,126) PagoEmUtc FROM Operacao.Contratacao WHERE ContratacaoId=${after.ContratacaoId}`))[0].PagoEmUtc;
  await expectStatus(await post(owner,'/'+after.ContratacaoId+'/cancelar',{versao:Number(after.Versao),motivo:'Não deve apagar pagamento'}),409);
  assert.equal((await db.query(`SELECT CONVERT(varchar(23),PagoEmUtc,126) PagoEmUtc FROM Operacao.Contratacao WHERE ContratacaoId=${after.ContratacaoId}`))[0].PagoEmUtc,paid);
  const cancellable=(await expectStatus(await post(a,'',{...body,dataServico:cancellationDay,inicioPrevisto:cancellationDay+'T08:00',fimPrevisto:cancellationDay+'T12:00'}),201)).resultado;
  const cancelled=(await expectStatus(await post(a,'/'+cancellable.ContratacaoId+'/cancelar',{versao:Number(cancellable.Versao),motivo:'Antes da liberação'}),200)).resultado;assert.equal(cancelled.Status,'CANCELADA');
  const snapshotBefore=await snapshot(db),migration=fs.readFileSync(new URL('../pilot-local/contract-planning.sql',import.meta.url),'utf8').replace('/*PILOT_GUARD*/',`IF NOT (${targetGuard}) THROW 55900,N'Destino recusado',1;`);
  for(let i=0;i<2;i++){await db.beginTransaction();try{for(const batch of migration.split(/^\s*GO\s*$/im).filter(s=>s.trim()))await db.query(batch);assert.deepEqual(await snapshot(db),snapshotBefore);await db.commit();}catch(e){await db.rollback();throw e;}}

  await t.test('total da consulta mantém centavos, filtros e escopo em todas as páginas',async()=>{
   const totalDay=dateInBrasilia.format(testStart+6*86400000);
   await db.query(`;WITH Fixture(N) AS (SELECT 1 UNION ALL SELECT N+1 FROM Fixture WHERE N<201)
    INSERT Operacao.Contratacao(Numero,DepositoId,PrestadorId,TipoServicoId,GestorResponsavelId,DataServico,InicioPrevisto,FimPrevisto,Valor,Status,CriadoPor)
    SELECT 100000+N,1,${provider},1,${aId},CONVERT(date,'${totalDay}',23),
     CONVERT(datetime2(0),'${totalDay}T08:00:00',126),CONVERT(datetime2(0),'${totalDay}T12:00:00',126),
     CASE WHEN N=201 THEN 0.20 ELSE 0.10 END,'ABERTA',1 FROM Fixture
    UNION ALL SELECT 100001,2,${provider},1,${bId},CONVERT(date,'${totalDay}',23),
     CONVERT(datetime2(0),'${totalDay}T08:00:00',126),CONVERT(datetime2(0),'${totalDay}T12:00:00',126),75.25,'CANCELADA',1 OPTION (MAXRECURSION 0);`);
   const query=async(cookie,suffix='')=>expectStatus(await call(root+'?dataServico='+totalDay+suffix,{cookie}),200);
   cfg.contratacaoContexto=true;
   await db.query(`INSERT Operacao.ContratacaoContexto(ContratacaoId,Observacao)
    SELECT TOP(1) ContratacaoId,N'Reforço para a operação' FROM Operacao.Contratacao WHERE DataServico='${totalDay}' AND DepositoId=1 ORDER BY ContratacaoId DESC;`);
   const first=await query(a);
   assert.equal(first.registros.length,200);
   assert.equal(first.valorTotal,'20.20');
   assert.equal(first.registros[0].MotivoContratacao,'Reforço para a operação');
   assert.ok(first.proximaPagina);
   const next=await query(a,'&antes='+first.proximaPagina);
   assert.equal(next.registros.length,1);
   assert.equal(next.valorTotal,'20.20');
   const pastEnd=await query(a,'&antes=1');
   assert.deepEqual(pastEnd.registros,[]);
   assert.equal(pastEnd.valorTotal,'20.20');
   assert.equal((await query(admin)).valorTotal,'95.45');
   assert.equal((await query(admin,'&situacao=CANCELADA')).valorTotal,'75.25');
   const panel=await query(admin,'&painel=1');
   assert.equal(panel.valorTotal,'20.20');
   assert.equal(panel.totalCanceladas,1);
   assert.equal(panel.registros.length,200);
   assert.ok(panel.registros.every(row=>row.Status==='ABERTA'));
   const panelNext=await query(admin,'&painel=1&antes='+panel.proximaPagina);
   assert.equal(panelNext.registros.length,1);
   assert.equal(panelNext.registros[0].Status,'ABERTA');
   assert.equal(panelNext.totalCanceladas,1);
   const panelCancelled=await query(admin,'&painel=1&situacao=CANCELADA');
   assert.equal(panelCancelled.totalCanceladas,1);
   assert.deepEqual(panelCancelled.registros.map(row=>row.Status),['CANCELADA']);
   const bothFilters={dataServico:totalDay,painel:'1',situacao:'ABERTA,CANCELADA'};
   const panelBoth=await listContracts(cfg,1,undefined,bothFilters);
   assert.equal(panelBoth.valorTotal,'95.45');
   assert.equal(panelBoth.totalCanceladas,1);
   assert.deepEqual(new Set(panelBoth.registros.map(row=>row.Status)),new Set(['ABERTA','CANCELADA']));
   assert.equal((await listContracts(cfg,aId,undefined,bothFilters)).valorTotal,'20.20');
   const onlyCancelledDepot=await query(admin,'&painel=1&depositoId=2');
   assert.deepEqual(onlyCancelledDepot.registros,[]);
   assert.equal(onlyCancelledDepot.totalCanceladas,1);
   assert.equal((await query(a,'&painel=1')).totalCanceladas,0);
   const report=await exportContracts(cfg,1,{dataServico:totalDay,painel:'1'});
   assert.equal(report.quantidade,201);
   assert.deepEqual(report.gruposCancelados,[]);
   assert.match(report.filtrosTexto,/Todas, exceto canceladas/);
   const reportBoth=await exportContracts(cfg,1,bothFilters);
   assert.equal(reportBoth.quantidade,202);
   assert.equal(reportBoth.total,'20.20');
   assert.equal(reportBoth.gruposCancelados.length,1);
   assert.match(reportBoth.filtrosTexto,/ABERTA, CANCELADA/);
   assert.equal((await query(a,'&depositoId=2')).valorTotal,'0.00');
   assert.equal((await query(finance)).valorTotal,'0.00');
   await db.query(`INSERT Operacao.ContratacaoContexto(ContratacaoId,Observacao) VALUES(${id},N'Contexto restrito à operação');`);
   const financeList=await expectStatus(await call(root,{cookie:finance}),200);
   assert.equal(financeList.registros.find(r=>String(r.ContratacaoId)===String(id)).MotivoContratacao,null);
  });

  await t.test('bloco confere sobreposição, grava todos com o mesmo valor e repete sem duplicar',async()=>{
   // Start a fresh HTTP window for this scenario, which has its own series of requests.
   await new Promise(resolve=>server.close(resolve));
   server=createApp(cfg).listen(cfg.port,'127.0.0.1');
   await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
   const [second]=await db.query("INSERT Cadastro.Prestador(Nome,CPF) OUTPUT inserted.PrestadorId VALUES(N'Zelador de teste','98765432100')");
   await db.query(`INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(${second.PrestadorId},1,${aId})`);
   const day=dateInBrasilia.format(testStart+7*86400000),previousDay=dateInBrasilia.format(testStart+6*86400000);
   const input={depositoId:1,gestorId:aId,tipoServicoId:1,inicioPrevisto:day+'T05:00',fimPrevisto:day+'T12:00',
    valor:'125.55',observacao:'Reforço da operação',prestadorIds:[String(provider),String(second.PrestadorId)]};
   const preview=async data=>expectStatus(await post(a,'/bloco/previa',data),200);
   const count=async()=>Number((await db.query(`SELECT COUNT(*) N FROM Operacao.Contratacao WHERE DataServico='${day}'`))[0].N);
   await expectStatus(await post(undefined,'/bloco/previa',input),401);
   await expectStatus(await post(finance,'/bloco/previa',input),403);
   await expectStatus(await post(b,'/bloco/previa',{...input,gestorId:bId}),403);
   await expectStatus(await post(a,'/bloco/previa',{...input,prestadorIds:[String(provider),String(provider)]}),400);
   const first=await preview(input);
   assert.equal(first.total,'251.10');assert.ok(first.prestadores.every(p=>!p.sobreposicao));
   const request={...input,blocoId:crypto.randomUUID(),confirmacao:first.confirmacao};
   assert.equal(await count(),0);
   await expectStatus(await post(b,'/bloco',{...request,gestorId:bId}),403);
   await expectStatus(await post(a,'',{...body,inicioPrevisto:previousDay+'T22:00',fimPrevisto:day+'T06:00'}),201);
   const conflict=await expectStatus(await post(a,'/bloco',request),409);
   assert.equal(conflict.erro,'PREVIA_BLOCO_ALTERADA');
   assert.deepEqual(conflict.previa.prestadores.filter(p=>p.sobreposicao).map(p=>p.id),[String(provider)]);
   request.confirmacao=conflict.previa.confirmacao;
   await db.query(`UPDATE Cadastro.Prestador SET Ativo=0 WHERE PrestadorId=${second.PrestadorId}`);
   const revoked=await expectStatus(await post(a,'/bloco',request),409);
   assert.deepEqual(revoked.prestadorIds,[String(second.PrestadorId)]);
   assert.equal(await count(),0);
   await db.query(`UPDATE Cadastro.Prestador SET Ativo=1 WHERE PrestadorId=${second.PrestadorId}`);
   await db.query(`CREATE TRIGGER Seguranca.PC04BlocoTest ON Seguranca.Auditoria AFTER INSERT AS
    IF EXISTS(SELECT 1 FROM inserted WHERE Acao='PC04_CRIAR' AND JSON_VALUE(DetalhesJson,'$.dados.prestadorId')='${second.PrestadorId}')
     THROW 51000,N'Falha de auditoria do segundo prestador',1;`);
   try{
    await expectStatus(await post(a,'/bloco',request),503);
    assert.equal(await count(),0,'uma falha no segundo prestador reverte o bloco inteiro');
   }finally{await db.query('DROP TRIGGER Seguranca.PC04BlocoTest');}
   const [saved,replay]=await Promise.all([1,2].map(async()=>expectStatus(await post(a,'/bloco',request),201)));
   assert.deepEqual(replay,saved);
   assert.equal(saved.resultado.registros.length,2);
   assert.equal(saved.resultado.total,'251.10');
   assert.equal(await count(),2);
   const [firstNumber,secondNumber]=saved.resultado.registros.map(r=>BigInt(r.Numero));
   assert.equal(secondNumber,firstNumber+1n);
   for(const record of saved.resultado.registros){
    const detail=await expectStatus(await call(root+'/'+record.ContratacaoId,{cookie:a}),200);
    assert.equal(detail.registro.Valor,'125.55');
    assert.equal(detail.registro.Observacao,input.observacao);
    assert.equal(detail.registro.InicioPrevisto,input.inicioPrevisto);
    assert.equal(detail.registro.FimPrevisto,input.fimPrevisto);
    assert.equal(detail.eventos.filter(e=>e.Acao==='CRIAR').length,1);
   }
   await expectStatus(await post(a,'/bloco',{...request,valor:'25.55'}),409);
   assert.equal(await count(),2);
  });

  await t.test('histórico de problemas no ponto conta a contratação uma vez, por período e escopo',async()=>{
   const [worker]=await db.query("INSERT Cadastro.Prestador(Nome,CPF) OUTPUT inserted.PrestadorId VALUES(N'Prestador para contagem','11100022288')");
   const today=dateInBrasilia.format(testStart),past=dateInBrasilia.format(testStart-45*86400000);
   await db.query(`INSERT Operacao.Contratacao(Numero,DepositoId,PrestadorId,TipoServicoId,GestorResponsavelId,DataServico,
    InicioPrevisto,FimPrevisto,EntradaReal,SaidaReal,EntradaOrigem,SaidaOrigem,Valor,Status,CriadoPor)
    SELECT n,deposito,${worker.PrestadorId},1,CASE WHEN deposito=1 THEN ${aId} ELSE ${bId} END,dia,
     dia+'T08:00:00',dia+'T12:00:00',dia+'T'+entrada,dia+'T'+saida,origem,origem,100,status,1
    FROM (VALUES
     (200001,1,'${today}','07:29:59','12:30:01','TOKEN','ABERTA'),
     (200002,1,'${today}','07:30:00','12:30:00','TOKEN','ABERTA'),
     (200003,1,'${today}','07:00:00','12:45:00','MANUAL','ABERTA'),
     (200004,1,'${today}','07:00:00','12:45:00','TOKEN','CANCELADA'),
     (200005,1,'${past}','07:00:00','12:00:00','TOKEN','ABERTA'),
     (200006,2,'${today}','07:00:00','12:00:00','TOKEN','ABERTA')
    ) AS ponto(n,deposito,dia,entrada,saida,origem,status);`);
   const filters={depositoId:'1',numero:'200001'};
   const counts=async(actor,periodoContagem)=>{
    const {registros:[row]}=await listContracts(cfg,actor,undefined,{...filters,periodoContagem});
    assert.equal(row.PontoForaHorario,1);
    return [row.TotalContratacoesPrestador,row.TotalContratacoesComProblemaPonto];
   };
   assert.deepEqual(await counts(aId,'30'),[3,1]);
   assert.deepEqual(await counts(aId,'90'),[4,2]);
   assert.deepEqual(await counts(1,'90'),[5,3]);
  });

 }finally{
  if(server)await new Promise(r=>server.close(r));if(db)await db.close();
  if(created){const master=await connectPilot('master',sqlServer);try{await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;DROP DATABASE [${database}]`);}finally{await master.close();}}
  for(const key of envKeys)if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];
 }
});
