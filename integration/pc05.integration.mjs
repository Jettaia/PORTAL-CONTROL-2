// Opt-in real HTTP/auth/SQL proof. Uses only a newly created disposable local database.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import odbc from 'odbc';
import {connectPilot,installSchema} from '../pilot-local/database.mjs';
import {seedCatalog} from '../pilot-local/seed-catalog.mjs';
import {completeSetup} from '../pilot-local/app.mjs';
import {createApp} from '../src/server.js';
import {hashToken} from '../src/security.js';
import {list as listContracts} from '../src/pc04.js';
import {chromium} from 'playwright';
import {ageReleaseFixture} from './contract-release-fixture.mjs';
import {manualEntryOnlyReady} from '../pilot-local/runtime-config.mjs';

function mockPointClock(t,readLocal){
 const connect=odbc.connect.bind(odbc);
 return t.mock.method(odbc,'connect',async(...args)=>{
  const connection=await connect(...args),query=connection.query.bind(connection);
  connection.query=(sql,...parameters)=>{
   if(!sql.startsWith('SELECT CONVERT(varchar(23),SYSUTCDATETIME(),126) AgoraUtc,'))return query(sql,...parameters);
   const local=readLocal();
   return query(`SELECT CONVERT(varchar(23),DATEADD(hour,3,CONVERT(datetime2(3),'${local}',126)),126) AgoraUtc,'${local}' AgoraLocal`);
  };
  return connection;
 });
}

test('PC05 CPF fixo: navegador/HTTP/SQL real sem emissão, replay, concorrência e saída',{
 skip:process.env.PC05_SQL_TESTS!=='YES'?'Requer PC05_SQL_TESTS=YES e servidor local explícito':false,timeout:180000
},async t=>{
 const sqlServer=process.env.PC05_SQL_SERVER;assert.match(sqlServer||'',/^(?:localhost|\.)(?:\\[A-Za-z0-9_]+)?$/);
 const database='JETTA_CONTROL_B3_TEST_'+crypto.randomBytes(6).toString('hex');
 const cfg={server:sqlServer,database,host:'127.0.0.1',port:0,driver:'ODBC Driver 18 for SQL Server',trust:true,token:crypto.randomBytes(32).toString('hex'),mfaRequired:false,pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,pc08:true,pc10:true,b32:true,b33:true,b41:true};
 let db,server,pointServer,manualServer,browser,created=false;
 try{
  const master=await connectPilot('master',sqlServer);try{await master.query(`CREATE DATABASE [${database}]`);created=true;}finally{await master.close();}
  db=await connectPilot(database,sqlServer);await installSchema(db,crypto.randomBytes(32).toString('hex'),{test:true});
  const setup=crypto.randomBytes(32).toString('hex'),password=crypto.randomBytes(24).toString('base64')+'aA1!';
  await db.beginTransaction();await seedCatalog(db);await db.query(`INSERT Seguranca.PilotoInicializacao(Id,TokenHash,AdminEmail,AdminNome) VALUES(1,'${hashToken(setup)}',N'admin@example.test',N'ADM Teste')`);await db.commit();await completeSetup(cfg,{token:setup,password});
  // Give independent point exercises a separate HTTP rate limit budget.
  const startApp=async config=>{
   const app=createApp(config).listen(0,'127.0.0.1');
   await new Promise((resolve,reject)=>{app.once('listening',resolve);app.once('error',reject);});
   config.port=app.address().port;
   return app;
  };
  server=await startApp(cfg);
  const base=`http://127.0.0.1:${cfg.port}`;
  const pointCfg={...cfg,port:0};
  pointServer=await startApp(pointCfg);
  const pointOrigin=`http://127.0.0.1:${pointCfg.port}`;
  const manualCfg={...cfg,port:0};
  manualServer=await startApp(manualCfg);
  const manualOrigin=`http://127.0.0.1:${manualCfg.port}`;
  const call=async(path,{cookie,body,linkKey,origin=base}={})=>fetch(origin+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',Origin:origin,'x-jetta-request':'web',...(cookie?{Cookie:cookie}:{}),...(linkKey?{Authorization:`Bearer ${linkKey}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const expect=async(response,status=200)=>{const body=await response.text();assert.equal(response.status,status,body);return JSON.parse(body);};
  const login=await call('/api/auth/login',{body:{email:'admin@example.test',senha:password}});await expect(login);const admin=login.headers.get('set-cookie').split(';')[0];
  const depot=(await expect(await call('/api/b24a/depositos',{cookie:admin,body:{nome:'Depósito CPF',centroCusto:'CC-A',rua:'Rua A',numero:'1',bairro:'Centro',cidade:'Campinas',estado:'SP',cep:'13010000'}}),201)).resultado.DepositoId;
  const service=(await expect(await call('/api/b24a/servicos',{cookie:admin,body:{nome:'Serviço CPF',descricao:''}}),201)).resultado.TipoServicoId;
  const today=(await db.query("SELECT CONVERT(varchar(10),SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time',23) Dia"))[0].Dia;
  const create=async(name,cpf,planned={},origin=base)=>{const p=(await expect(await call('/api/b24a/chapas',{cookie:admin,origin,body:{nome:name,cpf,telefone:'',cnpj:'',depositos:[Number(depot)]}}),201)).resultado;return (await expect(await call('/api/pc04/contratacoes',{cookie:admin,origin,body:{depositoId:Number(depot),gestorId:1,prestadorId:Number(p.PrestadorId),tipoServicoId:Number(service),inicioPrevisto:today+'T00:00',fimPrevisto:today+'T23:59',valor:'125.50',...planned}}),201)).resultado;};
  const contract=await create('Pessoa CPF','01234567890',{inicioPrevisto:today+'T08:00',fimPrevisto:today+'T17:00'}),contractPath='/api/pc04/contratacoes/'+contract.ContratacaoId;
  const detail=()=>call(contractPath,{cookie:admin}).then(expect);assert.equal((await detail()).codigoRegistro,'0123');
  await expect(await call('/api/pc05/contratacoes/'+contract.ContratacaoId+'/tokens',{cookie:admin,body:{versao:1,tipo:'ENTRADA'}}),410);
  const pair=await expect(await call('/api/pc05/tablets',{cookie:admin,body:{nome:'Tablet CPF',depositos:[Number(depot)]}}));
  const activation=await call('/api/pc05/tablet/habilitar',{body:{pareamento:pair.pareamento}});await expect(activation);const tabletCookie=activation.headers.get('set-cookie').split(';')[0];
  const consume=(body,origin=base)=>call('/api/pc05/tablet/apontar',{cookie:tabletCookie,body,origin});
  let tabletTime=today+'T08:00:00';
  const tabletClock=mockPointClock(t,()=>tabletTime);
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
  const context=await browser.newContext(),[name,...values]=tabletCookie.split('=');await context.addCookies([{name,value:values.join('='),url:base}]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let sent;
  page.on('request',r=>{if(r.url().endsWith('/apontar'))sent=r.postDataJSON();});
  await page.goto(base+'/tablet.html');await page.locator('#operation').waitFor({state:'visible'});await page.locator('#code').fill('0123');await page.getByRole('button',{name:'Confirmar código',exact:true}).click();await page.getByText('Entrada registrada',{exact:true}).waitFor();
  assert.ok(sent.requisicaoId);assert.deepEqual(await expect(await consume(sent)),{ok:true,mensagem:'Token aceito',tipo:'ENTRADA'});
  const raceBodies=[1,2].map(()=>({codigo:'0123',requisicaoId:crypto.randomUUID()})),race=await Promise.all(raceBodies.map(body=>consume(body)));for(const r of race)await expect(r);
  let actual=(await detail()).registro;assert.ok(actual.EntradaReal);assert.equal(actual.SaidaReal,null);assert.equal(actual.Valor,'125.50');assert.equal(actual.EntradaOrigem,'TOKEN');
  const count=async()=>Number((await db.query(`SELECT COUNT(*) N FROM Operacao.ContratacaoEvento WHERE ContratacaoId=${contract.ContratacaoId} AND Acao='TOKEN_USAR'`))[0].N);assert.equal(await count(),1);
  // A distinct later submission represents the real exit, rather than transport retry.
  tabletTime=today+'T17:00:00';
  await expect(await consume(raceBodies[0]));assert.equal((await detail()).registro.SaidaReal,null,'Retry tardio de repetição não pode virar saída');
  const exit={codigo:'0123',requisicaoId:crypto.randomUUID()};await expect(await consume(exit));await expect(await consume(exit));await expect(await consume(sent));
  actual=(await detail()).registro;assert.ok(actual.SaidaReal);assert.equal(actual.SaidaOrigem,'TOKEN');assert.equal(actual.Status,'ABERTA');assert.equal(actual.Valor,'125.50');assert.equal(await count(),2);
  assert.equal(Number((await db.query('SELECT COUNT(*) N FROM Operacao.ContratacaoToken'))[0].N),0);
  await create('Coincidência A','45671234567');await create('Coincidência B','45679876543');await expect(await consume({codigo:'4567'}),409);
  assert.equal(Number((await db.query('SELECT COUNT(*) N FROM Operacao.Contratacao WHERE EntradaReal IS NOT NULL'))[0].N),1);
  tabletClock.mock.restore();
  // Real internal detail remains readable without issuing a code.
  const internal=await browser.newContext(),[adminName,...adminValue]=admin.split('=');await internal.addCookies([{name:adminName,value:adminValue.join('='),url:base}]);const ip=await internal.newPage();ip.on('pageerror',e=>errors.push(e.message));
  await ip.goto(base+'/#contratacoes/'+contract.ContratacaoId+'/tokens');await ip.getByRole('textbox',{name:'Código para entrada e saída',exact:true}).waitFor();assert.equal(await ip.getByRole('textbox',{name:'Código para entrada e saída',exact:true}).inputValue(),'0123');
  fs.mkdirSync('artifacts/pc05-fixed-code',{recursive:true});await ip.screenshot({path:'artifacts/pc05-fixed-code/sql-real-internal.png'});await page.screenshot({path:'artifacts/pc05-fixed-code/sql-real-tablet.png'});assert.deepEqual(errors,[]);

  await t.test('link classifica turnos noturnos e confirma batidas ambíguas',async overnight=>{
   const link=(await expect(await call(`/api/pc05/links-apontamento/${depot}/gerar`,{cookie:admin,body:{}}))).link;
   const linkKey=new URLSearchParams(link.split('#')[1]).get('chave');
   const point=async(codigo,status=200,origin=base,choice={})=>expect(await call('/api/pc05/apontamento',{linkKey,origin,body:{codigo,requisicaoId:crypto.randomUUID(),...choice}}),status);
   const endDay='2026-12-15',serviceDay='2026-12-14';
   const overnightContracts=[];
   for(const [cpf,start,end] of [
    ['23451234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['34561234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['56781234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['67891234567',`${serviceDay}T08:00`,`${serviceDay}T17:00`],
    ['78901234567','2026-12-13T22:00',`${serviceDay}T07:00`],
    ['89011234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['89019876543',`${endDay}T08:00`,`${endDay}T17:00`],
    ['90121234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['90131234567',`${serviceDay}T22:00`,`${endDay}T07:00`],
    ['90141234567',`${endDay}T00:10`,`${endDay}T00:45`],
   ]){
    const provider=(await expect(await call('/api/b24a/chapas',{cookie:admin,body:{nome:`Pessoa ${overnightContracts.length}`,cpf,telefone:'',cnpj:'',depositos:[Number(depot)]}}),201)).resultado;
    const contract=(await db.query(`INSERT Operacao.Contratacao(Numero,DepositoId,PrestadorId,TipoServicoId,GestorResponsavelId,DataServico,InicioPrevisto,FimPrevisto,Valor,CriadoPor)
     OUTPUT inserted.ContratacaoId SELECT MAX(Numero)+1,${depot},${provider.PrestadorId},${service},1,'${start.slice(0,10)}','${start}:00','${end}:00',100,1 FROM Operacao.Contratacao WHERE DepositoId=${depot}`))[0];
    overnightContracts.push({code:cpf.slice(0,4),id:contract.ContratacaoId});
   }
   const read=async index=>(await db.query(`SELECT CONVERT(varchar(19),EntradaReal,126) Entrada,CONVERT(varchar(19),SaidaReal,126) Saida,EntradaOrigem,SaidaOrigem,CONVERT(varchar(10),DataServico,23) DataServico
    FROM Operacao.Contratacao WHERE ContratacaoId=${overnightContracts[index].id}`))[0];
   // Keep the real SQL connection, selection and writes. Supply a deterministic clock only.
   let local=`${endDay}T00:00:00`;
   mockPointClock(overnight,()=>local);
   const first=await point(overnightContracts[0].code,409);
   assert.deepEqual(first.opcoes,['ENTRADA','SAIDA']);
   assert.equal((await read(0)).Entrada,null);
   assert.equal((await read(0)).Saida,null);
   await point(overnightContracts[0].code,200,base,{requisicaoId:first.requisicaoId,tipo:'ENTRADA'});
   assert.deepEqual(await read(0),{Entrada:local,Saida:null,EntradaOrigem:'TOKEN',SaidaOrigem:null,DataServico:serviceDay});
   for(const index of [3,4,5])assert.equal((await point(overnightContracts[index].code,409)).erro,'TOKEN_INVALIDO');
   for(const index of [3,4,5,6])assert.equal((await read(index)).Entrada,null);
   local=`${endDay}T05:00:00`;
   const early=await point(overnightContracts[1].code,409);
   await point(overnightContracts[1].code,200,base,{requisicaoId:early.requisicaoId,tipo:'ENTRADA'});
   assert.equal((await read(1)).Entrada,local);
   local=`${endDay}T08:00:00`;
   assert.equal((await point(overnightContracts[2].code)).tipo,'SAIDA');
   assert.equal((await read(2)).Entrada,null);
   assert.equal((await read(2)).Saida,local);
   assert.equal((await point(overnightContracts[0].code)).tipo,'SAIDA');
   assert.equal((await read(0)).Saida,local);
   const missedUrl='/api/pc04/contratacoes/'+overnightContracts[2].id;
   const missedEntry=(await expect(await call(missedUrl,{cookie:admin}))).registro;
   const finished=(await expect(await call(missedUrl+'/horarios',{cookie:admin,body:{
    versao:Number(missedEntry.Versao),entradaReal:`${serviceDay}T22:00`,saidaReal:missedEntry.SaidaReal,motivo:'Entrada confirmada pela supervisão'
   }}))).resultado;
   assert.equal(finished.EntradaOrigem,'MANUAL');
   assert.equal(finished.SaidaOrigem,'TOKEN');
   local=`${serviceDay}T23:50:00`;
   const linkPage=await browser.newPage({viewport:{width:390,height:800}});
   try{
    await linkPage.goto(base+link);
    await linkPage.locator('#code').fill(overnightContracts[9].code);
    await linkPage.getByRole('button',{name:'Confirmar código',exact:true}).click();
    await linkPage.getByRole('heading',{name:'Confirme o tipo de ponto'}).waitFor();
    assert.equal(await linkPage.getByRole('button',{name:'Registrar saída'}).isVisible(),true);
    assert.equal((await read(9)).Entrada,null);
    local=`${serviceDay}T23:50:30`;
    await linkPage.getByRole('button',{name:'Registrar entrada'}).click();
    await linkPage.getByText('Entrada registrada',{exact:true}).waitFor();
    assert.equal((await read(9)).Entrada,`${serviceDay}T23:50:00`);
   }finally{await linkPage.close();}
   const entryAtLimit='/api/pc04/contratacoes/'+overnightContracts[1].id;
   const current=(await expect(await call(entryAtLimit,{cookie:admin}))).registro;
   const firstAdjustment=(await expect(await call(entryAtLimit+'/horarios',{cookie:admin,body:{versao:Number(current.Versao),entradaReal:`${endDay}T05:00`,saidaReal:`${endDay}T07:15`,motivo:'Saída confirmada'}}))).resultado;
   assert.deepEqual(await read(1),{Entrada:`${endDay}T05:00:00`,Saida:`${endDay}T07:15:00`,EntradaOrigem:'TOKEN',SaidaOrigem:'MANUAL',DataServico:serviceDay});
   await expect(await call(entryAtLimit+'/horarios',{cookie:admin,body:{versao:Number(firstAdjustment.Versao),entradaReal:`${endDay}T04:55`,saidaReal:firstAdjustment.SaidaReal,motivo:'Entrada corrigida pela supervisão'}}));
   const recovered=(await listContracts(cfg,1,undefined,{numero:String(current.Numero),depositoId:String(depot)})).registros[0];
   assert.equal(recovered.EntradaOrigem,'MANUAL');
   assert.equal(recovered.EntradaReal,`${endDay}T04:55`);
   assert.equal(recovered.SaidaOrigem,'MANUAL');
   assert.equal(recovered.EntradaApontada,`${endDay}T05:00`);
   assert.equal(recovered.SaidaApontada,null);

   await overnight.test('desvios acima de 30 minutos aparecem na tabela sem bloquear a liberação',async()=>{
    const exact=overnightContracts[7],pending=overnightContracts[8];
    const origin=pointOrigin;
    local=`${serviceDay}T21:30:00`;await point(exact.code,200,origin);
    local=`${serviceDay}T21:29:59`;await point(pending.code,200,origin);
    local=`${endDay}T07:30:00`;await point(exact.code,200,origin);
    local=`${endDay}T07:30:01`;await point(pending.code,200,origin);
    await ageReleaseFixture(db,exact.id,pending.id,overnightContracts[0].id);

    const request=(path,options)=>call(path,{cookie:admin,...options,origin});
    const root='/api/pc04/contratacoes',url=root+'/'+pending.id;
    const load=()=>request(url).then(expect);
    const ready=async()=> (await expect(await request(root+'?situacao=PRONTAS_PARA_LIBERAR'))).registros.map(row=>String(row.ContratacaoId));
    const limit=await expect(await request(root+'/'+exact.id));
    assert.deepEqual(limit.divergenciasPonto,[]);
    let current=await load();
    assert.deepEqual(current.divergenciasPonto.map(p=>[p.batida,p.desvioSegundos,p.justificada]),[['ENTRADA',-1801,false],['SAIDA',1801,false]]);
    assert.equal(current.registro.Situacao,'PRONTAS_PARA_LIBERAR');
    assert.ok((await ready()).includes(String(exact.id)));
    assert.ok((await ready()).includes(String(pending.id)));
    const directUrl=root+'/'+overnightContracts[0].id;
    const direct=await expect(await request(directUrl));
    assert.equal(direct.divergenciasPonto[0].justificada,false);
    await expect(await request(directUrl+'/conferir',{body:{versao:Number(direct.registro.Versao)}}));
    await expect(await request(root+'/'+exact.id+'/justificar-ponto',{body:{versao:Number(limit.registro.Versao),batida:'ENTRADA',motivo:'Chegada dentro da tolerância'}}),409);
    const invalid={versao:Number(current.registro.Versao),batida:'ENTRADA',motivo:'   '};
    await expect(await request(url+'/justificar-ponto',{body:invalid}),400);
    await expect(await request(url+'/justificar-ponto',{cookie:undefined,body:{...invalid,motivo:'Sem sessão'}}),401);
    assert.equal((await load()).registro.Versao,current.registro.Versao);

    ip.setDefaultTimeout(7000);
    await ip.goto(origin+'/#contratacoes/'+pending.id+'/resumo');
    const dialog=ip.locator('#pc04Dialog');
    const release=dialog.getByRole('button',{name:'Conferir e liberar para pagamento',exact:true});
    await release.waitFor();assert.equal(await release.isEnabled(),true);
    await dialog.getByRole('button',{name:'Fechar contratação',exact:true}).click();
    const contractRow=ip.locator('tr[data-contract="'+pending.id+'"]');
    const alert=contractRow.locator('[data-column=horario]').getByRole('img',{name:'Batida com diferença superior a 30 minutos'});
    await alert.waitFor();
    const onTimeRow=ip.locator('tr[data-contract="'+exact.id+'"]');
    assert.equal(await onTimeRow.locator('.pc04-point-alert').count(),0);
    const selection=contractRow.getByRole('checkbox');
    assert.equal(await selection.isEnabled(),true);
    const notes=contractRow.locator('[data-column=observacoes]');
    const label='Justificativa da contratação '+current.registro.Numero;
    const editNote=()=>notes.getByRole('button',{name:/^(?:Adicionar|Editar) justificativa da contratação /}).click();
    const saveNote=async text=>{
     const textarea=notes.getByRole('textbox',{name:label});
     await textarea.fill(text);
     const saved=ip.waitForResponse(response=>response.url().endsWith(url+'/observacao'));
     await notes.getByRole('button',{name:'Salvar',exact:true}).click();
     const response=await saved;
     assert.equal(response.status(),200,await response.text());
     await notes.getByText(text||'Adicionar',{exact:true}).waitFor();
     return (await response.json()).resultado;
    };
    const versao=Number(current.registro.Versao);
    assert.equal(await notes.innerText(),'Adicionar');
    await onTimeRow.locator('[data-column=observacoes]').getByRole('button',{name:/Adicionar justificativa/}).waitFor();
    await editNote();
    const original=await saveNote('Chegada antecipada.');
    await ip.reload();
    await notes.getByText('Chegada antecipada.',{exact:true}).waitFor();
    await editNote();
    assert.equal(await notes.getByRole('textbox',{name:label}).inputValue(),'Chegada antecipada.');
    const edited='Chegada antecipada a pedido da operação.';
    await saveNote(edited);
    await expect(await request(url+'/observacao',{body:{observacaoId:original.id,texto:'Edição desatualizada'}}),409);
    await expect(await request(url+'/observacao',{cookie:undefined,body:{texto:'Sem sessão'}}),401);
    current=await load();
    assert.equal(current.justificativa.texto,edited);
    assert.equal(Number(current.registro.Versao),versao);
    await editNote();
    await saveNote('');
    await selection.check();
    await ip.getByRole('button',{name:'Liberar selecionadas para pagamento (1)',exact:true}).click();
    await ip.getByRole('dialog',{name:'Prévia da liberação'}).getByRole('button',{name:'Confirmar liberação',exact:true}).click();
    await ip.getByText('1 de 1 contratações liberadas.',{exact:true}).waitFor();
    await ip.getByRole('dialog',{name:'Resultado da liberação'}).getByRole('button',{name:'Fechar',exact:true}).click();
    const released=await load();
    assert.equal(released.registro.Status,'LIBERADA');
    await alert.waitFor();
    await editNote();
    const finalNote='A última descarga terminou mais tarde.';
    await saveNote(finalNote);
    const justified=await load();
    assert.equal(justified.registro.Versao,released.registro.Versao);
    assert.equal(justified.registro.ValorLiberado,released.registro.ValorLiberado);
    assert.equal(justified.justificativa.texto,finalNote);
    assert.equal(justified.eventos.filter(e=>e.Acao==='OBSERVACAO').length,4);
    const persisted=await read(8);
    assert.equal(persisted.Entrada,`${serviceDay}T21:29:59`);
    assert.equal(persisted.Saida,`${endDay}T07:30:01`);
    assert.deepEqual(errors,[]);
   });
  });
  await t.test('entrada manual aprovada e lançamento direto deixam a saída para o prestador',async()=>{
   const origin=manualOrigin;
   const session=async(perfil,depositos)=>{
    const email=perfil.toLowerCase()+'@example.test';
    await expect(await call('/api/pc01/usuarios',{cookie:admin,origin,body:{nome:perfil,email,funcoes:[perfil],depositos,ativo:true,senha:password}}),201);
    const response=await call('/api/auth/login',{origin,body:{email,senha:password}});
    await expect(response);return response.headers.get('set-cookie').split(';')[0];
   };
   const manager=await session('GESTOR',[Number(depot)]),finance=await session('FINANCEIRO',[Number(depot)]);
   const [now]=await db.query(`SELECT CONVERT(varchar(16),DATEADD(minute,-2,h.Local),126) Entrada,
    CONVERT(varchar(16),DATEADD(minute,-3,h.Local),126) EntradaDireta,CONVERT(varchar(16),h.Local,126) Saida
    FROM (SELECT CONVERT(datetime2(0),SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time') Local) h`);
   let row=await create('Prestador de entrada manual','87654321098',{inicioPrevisto:now.EntradaDireta,fimPrevisto:now.Saida,motivo:'Contratação de teste'},origin);
   const url='/api/pc04/contratacoes/'+row.ContratacaoId;
   const read=()=>call(url,{cookie:admin,origin}).then(expect);
   const post=(suffix,cookie,body,status=200)=>call(url+suffix,{cookie,origin,body:{versao:Number(row.Versao),...body}}).then(response=>expect(response,status));
   const entry={entradaReal:now.Entrada,motivo:'Entrada conferida pela operação'};

   // Exercise the upgrade with a pending two-punch request in the previous schema.
   assert.equal(await manualEntryOnlyReady(db),true);
   await db.query(`ALTER TABLE Operacao.ContratacaoHorarioSolicitacao DROP CONSTRAINT CK_HorarioSolicitado_Periodo;
    ALTER TABLE Operacao.ContratacaoHorarioSolicitacao ALTER COLUMN SaidaReal datetime2(0) NOT NULL;
    ALTER TABLE Operacao.ContratacaoHorarioSolicitacao WITH CHECK ADD CONSTRAINT CK_HorarioSolicitado_Periodo CHECK(SaidaReal>EntradaReal);`);
   assert.equal(await manualEntryOnlyReady(db),false);
   row=(await post('/horarios',manager,{...entry,saidaReal:now.Saida})).resultado;
   const legacy=(await read()).solicitacoesHorarios;
   assert.equal(legacy[0].SaidaReal,now.Saida);
   const migration=fs.readFileSync(new URL('../pilot-local/sql/57-manual-entry-only.sql',import.meta.url),'utf8');
   await db.beginTransaction();
   try{
    for(const batch of migration.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
    assert.equal(await manualEntryOnlyReady(db),true);
    await db.commit();
   }catch(error){await db.rollback();throw error;}
   assert.deepEqual((await read()).solicitacoesHorarios,legacy);
   row=(await post('/horarios/'+legacy[0].SolicitacaoId+'/decidir',admin,{aprovar:false})).resultado;

   await post('/horarios',finance,entry,403);
   await post('/horarios',manager,{...entry,saidaReal:'2000-01-01T08:00'},400);
   row=(await post('/horarios',manager,entry)).resultado;
   let data=await read();
   const request=data.solicitacoesHorarios.find(item=>item.Status==='PENDENTE');
   assert.equal(request.EntradaReal,entry.entradaReal);assert.equal(request.SaidaReal,null);
   assert.equal(data.registro.EntradaReal,null);
   await expect(await consume({codigo:'8765',requisicaoId:crypto.randomUUID()},origin),409);
   const decision='/horarios/'+request.SolicitacaoId+'/decidir';
   await post(decision,manager,{aprovar:true},403);
   row=(await post(decision,admin,{aprovar:true})).resultado;
   assert.equal(row.EntradaOrigem,'MANUAL');assert.equal(row.SaidaReal,null);assert.equal(row.SaidaOrigem,null);
   assert.equal((await read()).registro.Situacao,'ABERTA');
   const noExit=await post('/conferir',admin,{},409);
   assert.equal(noExit.erro,'HORARIOS_REAIS_OBRIGATORIOS');

   row=(await post('/horarios',admin,{...entry,entradaReal:now.EntradaDireta,saidaReal:null})).resultado;
   assert.equal(row.EntradaReal,now.EntradaDireta);assert.equal(row.SaidaReal,null);
   const link=(await expect(await call('/api/pc05/links-apontamento/'+depot+'/gerar',{cookie:admin,origin,body:{}}))).link;
   const linkKey=new URLSearchParams(link.split('#')[1]).get('chave');
   const prompt=await expect(await call('/api/pc05/apontamento',{linkKey,origin,body:{codigo:'8765',requisicaoId:crypto.randomUUID()}}),409);
   assert.deepEqual(prompt.opcoes,['SAIDA']);
   await expect(await call('/api/pc05/apontamento',{linkKey,origin,body:{codigo:'8765',requisicaoId:prompt.requisicaoId,tipo:'SAIDA'}}));
   data=await read();row=data.registro;
   assert.equal(row.EntradaReal,now.EntradaDireta);assert.equal(row.EntradaOrigem,'MANUAL');
   assert.ok(row.SaidaReal);assert.equal(row.SaidaOrigem,'TOKEN');assert.equal(row.Valor,'125.50');
   assert.equal(row.Situacao,'PRONTAS_PARA_LIBERAR');
   const refused=await post('/horarios',admin,entry,409);
   assert.equal(refused.erro,'SAIDA_REAL_JA_REGISTRADA');
   assert.deepEqual((await read()).registro,row);
   const originalExit=row.SaidaReal;
   row=(await post('/horarios',manager,{...entry,saidaReal:originalExit})).resultado;
   const requestedAdjustment=(await read()).solicitacoesHorarios.find(item=>item.Status==='PENDENTE');
   row=(await post('/horarios/'+requestedAdjustment.SolicitacaoId+'/decidir',admin,{aprovar:true})).resultado;
   assert.equal(row.EntradaReal,entry.entradaReal);
   assert.equal(row.EntradaOrigem,'MANUAL');
   assert.equal(row.SaidaReal,originalExit);
   assert.equal(row.SaidaOrigem,'TOKEN');
   assert.equal((await post('/conferir',admin,{})).resultado.Status,'LIBERADA');
  });
  await expect(await call('/api/pc05/tablets/'+pair.tabletId+'/revogar',{cookie:admin,origin:manualOrigin,body:{}}));
  await expect(await consume({codigo:'0123'},manualOrigin),401);
 }finally{
  if(browser)await browser.close();for(const app of [server,pointServer,manualServer])if(app){app.closeAllConnections();await new Promise(r=>app.close(r));}if(db)await db.close();
  if(created){assert.match(database,/^JETTA_CONTROL_B3_TEST_[a-f0-9]{12}$/);const master=await connectPilot('master',sqlServer);try{await master.query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;DROP DATABASE [${database}]`);}finally{await master.close();}}
 }
});
