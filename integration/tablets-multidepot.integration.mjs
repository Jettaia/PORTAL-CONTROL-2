// Actual authenticated HTTP and SQL, restricted to a newly created disposable database.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {chromium} from 'playwright';
import {buildAssets} from '../production/build-assets.mjs';
import {connectPilot,installSchema} from '../pilot-local/database.mjs';
import {invalidateRecoveredAccess} from '../pilot-local/recovered-access.mjs';
import {seedCatalog} from '../pilot-local/seed-catalog.mjs';
import {completeSetup} from '../pilot-local/app.mjs';
import {createApp} from '../src/server.js';
import {hashToken} from '../src/security.js';
import {targetGuard} from '../pilot-local/build-schema.mjs';

test('tablet multidepósito: persistência, escopo completo e consumo em todos os vínculos',{
 skip:process.env.JETTA_B3_RUN_SQL_TESTS!=='YES',timeout:240000
},async t=>{
 const sqlServer=process.env.JETTA_B3_SQL_SERVER||'localhost\\SQLEXPRESS';
 assert.match(sqlServer,/^(?:localhost|\.)(?:\\[A-Za-z0-9_]+)?$/);
 const database='JETTA_CONTROL_B3_TEST_'+crypto.randomBytes(6).toString('hex');
 assert.match(database,/^JETTA_CONTROL_B3_TEST_[a-f0-9]{12}$/);
 const cfg={server:sqlServer,database,host:'127.0.0.1',port:0,driver:'ODBC Driver 18 for SQL Server',trust:true,token:crypto.randomBytes(32).toString('hex'),mfaRequired:false,pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,pc08:true,pc10:true,pc11:true};
 const master=await connectPilot('master',sqlServer);let db,server,assets;
 const closeServer=async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));server=null;}};
 try{
  await master.query(`CREATE DATABASE [${database}]`);db=await connectPilot(database,sqlServer);
  const instance=crypto.randomBytes(32).toString('hex');
  await installSchema(db,instance,{test:true});await seedCatalog(db);
  const email='admin@example.test',password='SyntheticOnly!Pass123',setupToken=crypto.randomBytes(32).toString('hex');
  await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome) VALUES(1,'${hashToken(setupToken)}','${email}',N'Admin sintético')`);
  await completeSetup(cfg,{token:setupToken,password});
  const legacyPair=crypto.randomBytes(32).toString('hex'),legacySession=crypto.randomBytes(32).toString('hex');
  const legacy=(await db.query(`INSERT Operacao.TabletPC05(Nome,EmissorId,PareamentoHash,SessaoHash,PareamentoExpiraEmUtc,ExpiraEmUtc,AtivadoEmUtc) OUTPUT inserted.TabletId VALUES(N'Tablet legado sem depósito',1,'${hashToken(legacyPair)}','${hashToken(legacySession)}',DATEADD(minute,5,SYSUTCDATETIME()),DATEADD(hour,8,SYSUTCDATETIME()),SYSUTCDATETIME())`))[0].TabletId;
  const migrate=async()=>{
   const sql=fs.readFileSync(new URL('../pilot-local/tablets-permanent.sql',import.meta.url),'utf8').replace('/*PILOT_GUARD*/',`IF NOT (${targetGuard}) THROW 55900,N'Destino recusado',1;`);
   await db.beginTransaction();try{for(const batch of sql.split(/^\s*GO\s*$/im).filter(s=>s.trim()))await db.query(batch);await db.commit();}catch(e){try{await db.rollback();}catch{}throw e;}
  };
  await migrate();await migrate();
  assert.equal((await db.query(`SELECT Nome,DepositoId FROM Operacao.TabletPC05 WHERE TabletId=${legacy}`))[0].DepositoId,null);
  assets=fs.mkdtempSync(path.join(os.tmpdir(),'prestadores-links-'));
  buildAssets(assets,'/prestadores');
  const prefix='/prestadores',prefixedCfg={...cfg,basePath:prefix,publicRoot:assets};
  const start=async()=>{
   const app=express();app.use(prefix,createApp(prefixedCfg));app.use(createApp(cfg));
   server=app.listen(cfg.port,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
   cfg.port=prefixedCfg.port=server.address().port;
  };
  await start();const origin=`http://127.0.0.1:${cfg.port}`;
  const request=async(path,cookie,body,headers={})=>{
   // A fresh connection also exercises reopening the server without reusing a dead keep-alive socket.
   const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Connection:'close','x-jetta-request':'web','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
   return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],setCookie:r.headers.get('set-cookie')};
  };
  const expect=async(path,cookie,body,status=200)=>{const r=await request(path,cookie,body);assert.equal(r.status,status,path+': '+JSON.stringify(r.data));return r.data;};
  const login=async mail=>{const r=await request('/api/auth/login',null,{email:mail,senha:password});assert.equal(r.status,200,JSON.stringify(r.data));assert.ok(r.cookie);return r.cookie;};
  const admin=await login(email),depotBody={nome:'Depósito A',centroCusto:'CC-A',rua:'Rua Um',numero:'10',bairro:'Centro',cidade:'Campinas',estado:'SP',cep:'13010-000'};
  const depotA=(await expect('/api/b24a/depositos',admin,depotBody,201)).resultado;
  const depotB=(await expect('/api/b24a/depositos',admin,{...depotBody,nome:'Depósito B',centroCusto:'CC-B'},201)).resultado;
  const aId=Number(depotA.DepositoId),bId=Number(depotB.DepositoId),actors={};
  for(const [name,role,depot] of [['gestorA','GESTOR',aId],['gestorB','GESTOR',bId],['financeiro','FINANCEIRO',aId]]){
   const created=await expect('/api/pc01/usuarios',admin,{nome:name,email:name+'@example.test',funcoes:[role],depositos:[depot],ativo:true,senha:password},201);
   actors[name]={id:Number(created.usuarioId),cookie:await login(name+'@example.test')};
  }
  const a=actors.gestorA.cookie,b=actors.gestorB.cookie,finance=actors.financeiro.cookie;
  const base='/api/pc05/tablets',tabletStatus='/api/pc05/tablet/status',activate='/api/pc05/tablet/habilitar',point='/api/pc05/tablet/apontar';

  const multi=await expect(base,admin,{nome:'Compartilhado',depositos:[aId,bId]});
  const mid=Number(multi.tabletId);
  const row=(await expect(base,admin)).registros.find(r=>Number(r.TabletId)===mid);
  assert.deepEqual(row.Depositos.map(d=>Number(d.DepositoId)).sort(),[aId,bId].sort());
  for(const cookie of [a,b]){
   assert.equal((await expect(base,cookie)).registros.some(r=>Number(r.TabletId)===mid),false);
   for(const action of ['cadastro','pareamento','revogar'])await expect(base+'/'+mid+'/'+action,cookie,action==='cadastro'?{nome:'Ataque',depositos:[aId]}:{},404);
  }
  const count=async()=>Number((await db.query('SELECT COUNT(*) N FROM Operacao.TabletPC05'))[0].N),before=await count();
  for(const depositos of [[],[aId,aId],[0],[aId,'1 OR 1=1']])await expect(base,admin,{nome:'Inválido',depositos},400);
  await expect(base,a,{nome:'Fora',depositos:[aId,bId]},404);
  await expect(base,admin,{nome:'Ambíguo',depositoId:aId,depositos:[aId,bId]},400);
  assert.equal(await count(),before);
  const activated=await request(activate,null,{pareamento:multi.pareamento});assert.equal(activated.status,200);const cookie=activated.cookie;
  const [planned]=await db.query(`SELECT CONVERT(varchar(16),h.Local,126) Inicio,CONVERT(varchar(16),DATEADD(hour,4,h.Local),126) Fim
   FROM (SELECT CONVERT(datetime2(0),SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time') Local) h`);
  const service=(await expect('/api/b24a/servicos',admin,{nome:'Diária compartilhada',descricao:''},201)).resultado;
  const issueFor=async(depot,actor,cpf)=>{
   const provider=(await expect('/api/b24a/chapas',admin,{nome:'Prestador '+cpf,cpf,telefone:'',cnpj:'',depositos:[depot]},201)).resultado;
   const contract=(await expect('/api/pc04/contratacoes',actor.cookie,{depositoId:depot,prestadorId:Number(provider.PrestadorId),tipoServicoId:Number(service.TipoServicoId),gestorId:actor.id,inicioPrevisto:planned.Inicio,fimPrevisto:planned.Fim,valor:'100.00'},201)).resultado;
   return {contract,code:{codigo:cpf.slice(0,4)}};
  };
  const ca=await issueFor(aId,actors.gestorA,'11122233344'),cb=await issueFor(bId,actors.gestorB,'22233344455');
  await expect(point,cookie,{codigo:ca.code.codigo});await expect(point,cookie,{codigo:cb.code.codigo});
  for(const c of [ca,cb])assert.equal(Number((await db.query("SELECT JSON_VALUE(DetalhesJson,'$.tabletId') TabletId FROM Operacao.ContratacaoEvento WHERE Acao='TOKEN_USAR' AND ContratacaoId="+c.contract.ContratacaoId))[0].TabletId),mid);
  const depotC=(await expect('/api/b24a/depositos',admin,{...depotBody,nome:'Depósito C',centroCusto:'CC-C'},201)).resultado,cId=Number(depotC.DepositoId);
  const cc=await issueFor(cId,{id:1,cookie:admin},'33344455566');
  await expect(point,cookie,{codigo:cc.code.codigo},409);
  assert.equal((await db.query('SELECT EntradaReal ConsumidoEmUtc FROM Operacao.Contratacao WHERE ContratacaoId='+cc.contract.ContratacaoId))[0].ConsumidoEmUtc,null);
  const inactive=await issueFor(bId,actors.gestorB,'44455566677');
  await db.query('UPDATE Cadastro.Deposito SET Ativo=0 WHERE DepositoId='+bId);
  await expect(point,cookie,{codigo:inactive.code.codigo},409);
  await expect(tabletStatus,cookie); // the active A link keeps the device usable
  await db.query('UPDATE Cadastro.Deposito SET Ativo=1 WHERE DepositoId='+bId);
  await db.query('UPDATE Operacao.TabletPC05 SET EmissorId='+actors.gestorA.id+' WHERE TabletId='+mid);
  await expect(point,cookie,{codigo:inactive.code.codigo},409); // issuer has no current B scope
  assert.equal((await db.query('SELECT EntradaReal ConsumidoEmUtc FROM Operacao.Contratacao WHERE ContratacaoId='+inactive.contract.ContratacaoId))[0].ConsumidoEmUtc,null);
  await db.query('UPDATE Operacao.TabletPC05 SET EmissorId=1 WHERE TabletId='+mid);
  await db.query("CREATE TRIGGER Seguranca.TabletMultiTestFail ON Seguranca.Auditoria AFTER INSERT AS BEGIN IF EXISTS(SELECT 1 FROM inserted WHERE Acao=N'PC05_CADASTRO') THROW 55998,N'Falha sintetica de auditoria',1;END");
  await expect(base+'/'+mid+'/cadastro',admin,{nome:'Falha revertida',depositos:[aId]},503);
  await db.query('DROP TRIGGER Seguranca.TabletMultiTestFail');
  const unchanged=(await expect(base,admin)).registros.find(r=>Number(r.TabletId)===mid);assert.equal(unchanged.Nome,'Compartilhado');assert.equal(unchanged.Depositos.length,2);await expect(tabletStatus,cookie);
  await expect(base+'/'+mid+'/cadastro',admin,{nome:'Somente A',depositos:[aId]});await expect(tabletStatus,cookie,undefined,401);
  const final=(await expect(base,a)).registros.find(r=>Number(r.TabletId)===mid);assert.deepEqual(final.Depositos.map(d=>Number(d.DepositoId)),[aId]);
  const sql=fs.readFileSync(new URL('../pilot-local/tablets-multidepot.sql',import.meta.url),'utf8').replace('/*PILOT_GUARD*/','IF NOT ('+targetGuard+") THROW 55900,N'Destino recusado',1;");
  await expect(base,admin,{nome:'Preservar vínculos',depositos:[aId,bId]});
  const snapshot=async()=>JSON.stringify({tablets:Array.from(await db.query('SELECT * FROM Operacao.TabletPC05 ORDER BY TabletId')),links:Array.from(await db.query('SELECT * FROM Operacao.TabletPC05Deposito ORDER BY TabletId,DepositoId'))},(_k,v)=>typeof v==='bigint'?String(v):v),beforeMigration=await snapshot();
  await db.beginTransaction();try{for(let i=0;i<2;i++)for(const batch of sql.split(/^\s*GO\s*$/im).filter(s=>s.trim()))await db.query(batch);await db.commit();}catch(e){await db.rollback();throw e;}
  assert.equal(await snapshot(),beforeMigration);

  await t.test('link por depósito abre sem cookies, reaparece para copiar e invalida a chave anterior',async()=>{
   const links=prefix+'/api/pc05/links-apontamento',point=prefix+'/api/pc05/apontamento';
   const generate=depot=>links+'/'+depot+'/gerar';
   const find=depot=>links+'/'+depot+'/consultar';
   const revoke=depot=>links+'/'+depot+'/revogar';
   const key=link=>new URLSearchParams(new URL(link,origin).hash.slice(1)).get('chave');
   const use=(link,body,route=body===undefined?point+'/status':point)=>request(route,null,body,{Authorization:'Bearer '+key(link)});

   await db.query("UPDATE Cadastro.Deposito SET CentroCusto='CC-A' WHERE DepositoId="+bId);
   // Rehearse the upgrade with a pre-existing hash-only deployment in our disposable database.
   await db.query('ALTER TABLE Operacao.LinkApontamentoPC05 DROP COLUMN SementeChave');
   const legacyKey=crypto.randomBytes(32).toString('hex');
   const legacyLink=prefix+'/tablet-pc05.html#chave='+legacyKey;
   await db.query(`INSERT Operacao.LinkApontamentoPC05(DepositoId,EmissorId,ChaveHash)
    VALUES(${bId},${actors.gestorB.id},'${hashToken(legacyKey)}')`);
   const migrateCopy=fs.readFileSync(new URL('../pilot-local/sql/48-pc05-depot-link-copy.sql',import.meta.url),'utf8');
   await db.beginTransaction();
   try{
    for(let attempt=0;attempt<2;attempt++){
     for(const batch of migrateCopy.split(/^\s*GO\s*$/im).filter(batch=>batch.trim()))await db.query(batch);
    }
    await db.commit();
   }catch(error){await db.rollback();throw error;}
   assert.equal((await use(legacyLink)).status,200);
   assert.deepEqual(await expect(find(bId),b,{}),{ok:true,link:null});

   await expect(generate(aId),null,{},401);
   await expect(generate(aId),finance,{},403);
   await expect(generate(aId),b,{},404);
   const first=(await expect(generate(aId),a,{})).link;
   assert.match(first,/^\/prestadores\/tablet-pc05\.html#chave=[a-f0-9]{64}$/);
   await expect(find(aId),null,{},401);
   await expect(find(aId),finance,{},403);
   await expect(find(aId),b,{},404);
   assert.equal((await request(find(aId),a,{}, {Origin:'https://externo.invalid'})).status,403);
   assert.equal((await expect(find(aId),a,{})).link,first);
   prefixedCfg.mfaRequired=true;
   try{assert.equal((await expect(find(aId),a,{},403)).erro,'MFA_RECENTE_OBRIGATORIO');}
   finally{prefixedCfg.mfaRequired=false;}
   assert.deepEqual((await expect(links,b)).depositos.map(d=>Number(d.DepositoId)),[bId]);
   const listed=await expect(links,a);
   assert.equal(Number(listed.depositos[0].DepositoId),aId);
   assert.equal(listed.depositos[0].CentroCusto,'CC-A');
   assert.equal(listed.depositos[0].LinkAtivo,true);
   assert.equal(JSON.stringify(listed).includes(key(first)),false);
   await expect(revoke(aId),b,{},404);
   assert.equal((await request(point+'/status')).status,401);
   assert.equal((await use(first,undefined,prefix+'/api/auth/me')).status,401);
   const saved=(await db.query('SELECT ChaveHash,SementeChave FROM Operacao.LinkApontamentoPC05 WHERE DepositoId='+aId))[0];
   assert.equal(saved.ChaveHash,hashToken(key(first)));
   assert.match(saved.SementeChave,/^[a-f0-9]{64}$/);
   assert.notEqual(saved.SementeChave,key(first));
   const status=await use(first);
   assert.equal(status.status,200);assert.deepEqual(status.data,{ok:true});assert.equal(status.setCookie,null);
   assert.equal((await use(first,{codigo:inactive.code.codigo})).status,409);
   assert.equal((await db.query('SELECT EntradaReal FROM Operacao.Contratacao WHERE ContratacaoId='+inactive.contract.ContratacaoId))[0].EntradaReal,null);

   const secondContract=await issueFor(aId,actors.gestorA,'55566677788');
   const nextContract=await issueFor(aId,actors.gestorA,'66677788899');
   await db.query("CREATE TRIGGER Seguranca.DepotLinkTestFail ON Seguranca.Auditoria AFTER INSERT AS BEGIN IF EXISTS(SELECT 1 FROM inserted WHERE Acao=N'PC05_LINK_GERAR') THROW 55998,N'Falha sintetica de auditoria',1;END");
   try{await expect(generate(aId),a,{},503);}
   finally{await db.query('DROP TRIGGER Seguranca.DepotLinkTestFail');}
   assert.equal((await use(first)).status,200);
   const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
   try{
    const desktop=await browser.newContext({viewport:{width:1440,height:900}});
    const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const openClock=async(context,link)=>{
     const page=await context.newPage();page.setDefaultTimeout(8000);
     await page.goto(origin+link);
     await page.locator('#operation').waitFor({state:'visible'});
     assert.equal(await page.locator('#pairForm').isVisible(),false);
     assert.deepEqual(await context.cookies(),[]);
     return page;
    };
    const oldPage=await openClock(desktop,first);
    const offline=await desktop.newPage();
    await offline.route('**/apontamento/status',route=>route.abort(),{times:1});
    await offline.goto(origin+first);
    await offline.getByRole('button',{name:'Tentar novamente'}).click();
    await offline.locator('#operation').waitFor({state:'visible'});
    assert.equal(await offline.locator('#pairForm').isVisible(),false);
    await offline.close();
    await oldPage.reload();await oldPage.locator('#operation').waitFor({state:'visible'});
    const client=await openClock(mobile,first);
    await client.locator('#code').fill(secondContract.code.codigo);
    await client.locator('#submit').click();
    await client.getByText('Entrada registrada',{exact:true}).waitFor();

    const manager=await browser.newContext({viewport:{width:390,height:844}});
    await manager.grantPermissions(['clipboard-read','clipboard-write'],{origin});
    await manager.addCookies([{name:a.split('=')[0],value:a.split('=')[1],url:origin}]);
    const dashboard=await manager.newPage();dashboard.setDefaultTimeout(8000);
    await dashboard.goto(origin+prefix+'/#tablets');
    await dashboard.getByRole('button',{name:'Links de apontamento',exact:true}).click();
    const managerDialog=dashboard.getByRole('dialog',{name:'Links de apontamento'});
    await managerDialog.getByLabel('Depósito',{exact:true}).selectOption(String(aId));
    assert.match(await managerDialog.getByLabel('Depósito',{exact:true}).locator('option:checked').innerText(),/CC-A/);
    const linkField=managerDialog.getByLabel('Link gerado',{exact:true});
    await linkField.waitFor({state:'visible'});
    assert.equal(await linkField.inputValue(),origin+first);
    await managerDialog.getByRole('button',{name:'Fechar links de apontamento'}).click();
    assert.equal(await dashboard.locator('#tabletLinksUrl').inputValue(),'');
    await dashboard.reload();
    await dashboard.getByRole('button',{name:'Links de apontamento',exact:true}).click();
    await managerDialog.getByLabel('Depósito',{exact:true}).selectOption(String(aId));
    await linkField.waitFor({state:'visible'});
    assert.equal(await linkField.inputValue(),origin+first);
    await managerDialog.getByRole('button',{name:'Copiar link',exact:true}).click();
    await managerDialog.getByText('Link copiado.',{exact:true}).waitFor();
    assert.equal(await dashboard.evaluate(()=>navigator.clipboard.readText()),origin+first);
    dashboard.once('dialog', dialog=>dialog.accept());
    await managerDialog.getByRole('button',{name:'Gerar novo link',exact:true}).click();
    await linkField.waitFor({state:'visible'});
    const second=new URL(await linkField.inputValue());
    assert.equal(second.origin,origin);
    const link=second.pathname+second.hash;
    assert.notEqual(link,first);
    assert.equal((await expect(find(aId),a,{})).link,link);

    assert.equal((await use(first)).status,401);
    assert.equal((await use(first,nextContract.code)).status,401);
    assert.equal((await db.query('SELECT EntradaReal FROM Operacao.Contratacao WHERE ContratacaoId='+nextContract.contract.ContratacaoId))[0].EntradaReal,null);
    await oldPage.locator('#code').fill(secondContract.code.codigo);
    await oldPage.locator('#submit').click();
    await oldPage.getByText('Link de apontamento indisponível. Solicite o link atual ao gestor.',{exact:true}).waitFor();
    assert.equal(await oldPage.locator('#pairForm').isVisible(),false);
    const tablet=await browser.newContext({viewport:{width:768,height:1024},isMobile:true,hasTouch:true});
    const newPage=await openClock(tablet,link);
    await newPage.locator('#code').fill(nextContract.code.codigo);
    await newPage.locator('#submit').click();
    await newPage.getByText('Entrada registrada',{exact:true}).waitFor();
    assert.ok((await db.query('SELECT EntradaReal FROM Operacao.Contratacao WHERE ContratacaoId='+nextContract.contract.ContratacaoId))[0].EntradaReal);
    assert.equal(await managerDialog.evaluate(dialog=>dialog.scrollWidth>dialog.clientWidth),false);

    const audit=(await db.query("SELECT JSON_VALUE(DetalhesJson,'$.depositoId') DepositoId FROM Operacao.ContratacaoEvento WHERE Acao='TOKEN_USAR' AND ContratacaoId="+secondContract.contract.ContratacaoId));
    assert.deepEqual(audit.map(row=>Number(row.DepositoId)),[aId]);
    assert.ok((await db.query('SELECT EntradaReal FROM Operacao.Contratacao WHERE ContratacaoId='+secondContract.contract.ContratacaoId))[0].EntradaReal);

    for(let attempt=1;attempt<=10;attempt++){
     const result=await use(link,{codigo:'0000'});
     assert.equal(result.status,attempt===10?429:409);
    }
    assert.equal((await use(link)).status,200);
    assert.equal((await use(link,nextContract.code)).status,429);
    await db.query('UPDATE Operacao.LinkApontamentoPC05 SET JanelaFalhasEmUtc=DATEADD(minute,-2,SYSUTCDATETIME()) WHERE DepositoId='+aId);
    assert.equal((await use(link,{codigo:'0000'})).status,409);

    dashboard.once('dialog', dialog=>dialog.accept());
    await managerDialog.getByRole('button',{name:'Revogar link',exact:true}).click();
    await managerDialog.getByText('Link revogado.',{exact:true}).waitFor();
    assert.equal(await linkField.isVisible(),false);
    await expect(find(aId),a,{},404);
    assert.equal((await db.query('SELECT SementeChave FROM Operacao.LinkApontamentoPC05 WHERE DepositoId='+aId))[0].SementeChave,null);
    assert.equal((await use(link)).status,401);
    assert.equal((await use(link,{codigo:secondContract.code.codigo})).status,401);
    const recovered=(await expect(generate(aId),a,{})).link;
    assert.equal((await use(recovered)).status,200);
    await invalidateRecoveredAccess(db,instance);
    assert.equal((await use(recovered)).status,401);
    assert.equal((await db.query('SELECT SementeChave FROM Operacao.LinkApontamentoPC05 WHERE DepositoId='+aId))[0].SementeChave,null);
   }finally{await browser.close();}
  });
 }finally{
  await closeServer();if(assets)fs.rmSync(assets,{recursive:true,force:true});if(db){try{await db.rollback();}catch{}await db.close();}
  try{if((await master.query(`SELECT DB_ID('${database}') Id`))[0].Id)await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;DROP DATABASE [${database}]`);assert.equal((await master.query(`SELECT DB_ID('${database}') Id`))[0].Id,null);t.diagnostic(`Banco descartável removido: ${database}`);}finally{await master.close();}
 }
});
