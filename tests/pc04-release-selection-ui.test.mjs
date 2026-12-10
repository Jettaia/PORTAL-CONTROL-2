import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';

test('PC04 libera somente as contratações conferidas na prévia e mostra conflitos por item',async t=>{
 const app=express();
 app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>server.close());
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'pt-BR'});
 page.setDefaultTimeout(4000);
 const errors=[],writes=[];
 page.on('pageerror',error=>errors.push(error.message));
 const base={DepositoId:1,Deposito:'Depósito A',DataServico:'2026-12-03',Status:'ABERTA',EntradaReal:'2026-12-03T22:15',SaidaReal:'2026-12-04T06:05',Valor:'0.10',Versao:7};
 const rows=[{Valor:'1200.20'},{},{SaidaReal:null},{HorarioPendenteId:8},{Status:'LIBERADA'},{Status:'CANCELADA'},{PagoEmUtc:'2026-12-04T10:00'},{LiberacaoBloqueada:true},{Valor:'0.40'},{},{}]
  .map((overrides,index)=>({...base,ContratacaoId:index+1,Numero:index+1,Prestador:'Prestador '+(index+1),...overrides}));
 let operational=true,manager=false,holdWrite;
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  let body={registros:[]};
  if(url.pathname==='/api/auth/me'){
   const role=operational?(manager?'GESTOR':'COORDENADOR'):'FINANCEIRO';
   body={usuario:{id:1,nome:'Usuário teste',perfil:role,funcoes:[role],pc04:true},mfa:{necessarioParaAcoesSensiveis:false}};
  }
  if(url.pathname==='/api/mfa/status')body={enabled:false};
  if(url.pathname==='/api/pc04/catalogo')body={podeOperar:operational,podeLiberar:operational&&!manager,depositos:[]};
  if(url.pathname==='/api/pc04/contratacoes'){
   const nextPage=url.searchParams.has('antes');
   const situation=url.searchParams.get('situacao');
   const cancelled=situation==='CANCELADA';
   const pageRows=nextPage?rows.slice(10):rows.slice(0,10);
   let records=pageRows;
   if(cancelled)records=rows.filter(row=>row.Status==='CANCELADA');
   if(situation==='PRONTAS_PARA_LIBERAR')records=pageRows.filter(row=>[1,2,9,10,11].includes(row.ContratacaoId)&&row.Status==='ABERTA');
   body={podeOperar:operational,podeLiberar:operational&&!manager,registros:records,proximaPagina:nextPage||cancelled?null:'1'};
  }
  if(url.pathname==='/api/pc04/contratacoes/1'&&req.method()==='GET')body={registro:rows[0],podeOperar:operational,podeLiberar:operational&&!manager};
  const match=/^\/api\/pc04\/contratacoes\/(\d+)\/conferir$/.exec(url.pathname);
  if(req.method()==='POST'&&match){
   const id=Number(match[1]);
   writes.push([id,req.postDataJSON()]);
   if(holdWrite)await holdWrite;
   if(id===2)return route.fulfill({status:409,json:{erro:'REGISTRO_ALTERADO_ATUALIZE'}});
   const row=rows.find(item=>item.ContratacaoId===id);
   row.Status='LIBERADA';
   body={ok:true,resultado:row};
  }
  await route.fulfill({json:body});
 });
 const url=`http://127.0.0.1:${server.address().port}/#contratacoes`;
 await page.goto(url);
 const checkbox=id=>page.getByRole('checkbox',{name:new RegExp('^Selecionar contratação '+id+'(?: |$)')});
 const selectAll=page.getByRole('columnheader').getByRole('checkbox',{name:'Selecionar todas as contratações elegíveis da página'});
 const release=page.getByRole('button',{name:/Liberar selecionadas para pagamento/});
 await selectAll.waitFor();
 assert.equal(await release.isDisabled(),true);
 await checkbox(1).check();
 assert.equal(await selectAll.evaluate(input=>input.indeterminate),true);
 await selectAll.click();
 assert.equal(await selectAll.isChecked(),true);
 assert.equal(await selectAll.evaluate(input=>input.indeterminate),false);
 for(const id of [1,2,9,10])assert.equal(await checkbox(id).isChecked(),true);
 for(const id of [3,4,5,6,7,8]){
  assert.equal(await checkbox(id).isDisabled(),true);
  assert.equal(await checkbox(id).isChecked(),false);
 }
 assert.match(await release.innerText(),/\(4\)$/);
 await selectAll.uncheck();
 for(const id of [1,2,9,10])assert.equal(await checkbox(id).isChecked(),false);
 assert.equal(await release.isDisabled(),true);
 await selectAll.check();
 await page.getByRole('button',{name:'Próxima página'}).click();
 await checkbox(11).waitFor();
 assert.equal(await selectAll.isChecked(),false);
 assert.equal(await release.isDisabled(),true);
 await selectAll.check();
 assert.equal(await checkbox(11).isChecked(),true);
 assert.match(await release.innerText(),/\(1\)$/);
 await page.getByRole('button',{name:'Primeira página'}).click();
 await page.getByRole('button',{name:/Canceladas/}).click();
 await checkbox(1).waitFor({state:'detached'});
 assert.equal(await selectAll.isDisabled(),true);
 assert.equal(await selectAll.isChecked(),false);
 await page.getByRole('button',{name:/Canceladas/}).click();
 await checkbox(1).check();
 await checkbox(2).check();
 const draftSearch=page.getByRole('searchbox',{name:'Buscar prestador ou número'});
 await draftSearch.fill('Prestador');
 await draftSearch.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#pc04Message')?.textContent==='Página atualizada.');
 assert.equal(await release.isDisabled(),true);
 assert.equal(await selectAll.evaluate(input=>input.indeterminate),false);
 const situation=page.getByRole('combobox',{name:'Filtrar por Situação'});
 await situation.getByRole('option',{name:'Pronta para liberar',exact:true}).waitFor({state:'attached'});
 const filtered=page.waitForResponse(r=>{
  const url=new URL(r.url());
  return url.pathname==='/api/pc04/contratacoes'&&url.searchParams.get('situacao')==='PRONTAS_PARA_LIBERAR'&&url.searchParams.get('prestador')==='Prestador';
 });
 await situation.selectOption({label:'Pronta para liberar'});
 await filtered;
 await checkbox(3).waitFor({state:'detached'});
 assert.equal(await checkbox(4).count(),0);
 await selectAll.check();
 await checkbox(10).uncheck();
 assert.equal(await selectAll.evaluate(input=>input.indeterminate),true);
 await release.click();
 const dialog=page.getByRole('dialog',{name:'Prévia da liberação'});
 await dialog.getByText('R$ 1.200,70',{exact:true}).waitFor();
 const previewRow=dialog.getByRole('row',{name:/Prestador 1/});
 assert.match(await previewRow.innerText(),/Depósito A/);
 assert.match(await previewRow.innerText(),/03\/12\/2026 22:15/);
 assert.match(await previewRow.innerText(),/04\/12\/2026 06:05/);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await dialog.getByRole('button',{name:'Voltar',exact:true}).click();
 assert.deepEqual(writes,[]);
 assert.equal(await checkbox(1).isChecked(),true);
 await page.setViewportSize({width:1440,height:1000});
 await release.click();
 const confirm=dialog.getByRole('button',{name:'Confirmar liberação'});
 await confirm.dblclick();
 const result=page.getByRole('dialog',{name:'Resultado da liberação'});
 await result.getByText('2 de 3 contratações liberadas.',{exact:true}).waitFor();
 assert.match(await result.getByRole('row',{name:/Prestador 2/}).innerText(),/alterou a contratação/);
 assert.deepEqual(writes,[[1,{versao:7}],[2,{versao:7}],[9,{versao:7}]]);
 await result.getByRole('button',{name:'Fechar'}).click();
 assert.equal(await checkbox(1).count(),0);
 assert.equal(await checkbox(9).count(),0);
 assert.equal(await situation.inputValue(),'PRONTAS_PARA_LIBERAR');
 assert.equal(await release.isDisabled(),true);

 rows[0].Status='ABERTA';
 await page.getByRole('button',{name:'Atualizar consulta'}).click();
 await checkbox(1).check();
 await checkbox(2).check();
 await release.click();
 let finishWrite;
 holdWrite=new Promise(resolve=>finishWrite=resolve);
 const first=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/1/conferir'));
 await confirm.click();
 await first;
 const aborted=page.waitForEvent('requestfailed',{predicate:r=>r.method()==='POST'&&r.url().endsWith('/1/conferir')});
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('jetta:auth')));
 await aborted;
 finishWrite();
 assert.deepEqual(writes,[[1,{versao:7}],[2,{versao:7}],[9,{versao:7}],[1,{versao:7}]]);
 assert.equal(await dialog.isVisible(),false);

 operational=false;
 await page.goto(url.replace('/#','/?consulta=financeiro#'));
 await page.getByText('Consulta financeira: somente contratações liberadas.').waitFor();
 assert.equal(await release.count(),0);
 assert.equal(await selectAll.count(),0);
 assert.equal(await situation.getByRole('option',{name:'Pronta para liberar',exact:true}).count(),0);
 assert.equal(await checkbox(2).count(),0);

 operational=true;manager=true;rows[0].Status='ABERTA';rows[0].PrazoMinimoCumprido=1;rows[0].Situacao='PRONTAS_PARA_LIBERAR';
 await page.goto(url.replace('/#','/?consulta=gestor#'));
 await page.getByRole('button',{name:'Nova contratação',exact:true}).waitFor();
 assert.equal(await release.count(),0);
 assert.equal(await selectAll.count(),0);
 await page.getByRole('row').filter({has:page.getByRole('button',{name:'Prestador 1',exact:true})}).getByText('Pronta para liberar',{exact:true}).waitFor();
 const readyCount=page.locator('.pc04-page-counts button').filter({hasText:'Prontas para liberar'});
 assert.equal(await readyCount.locator('b').innerText(),'1');
 await readyCount.click();
 await page.waitForFunction(()=>document.querySelector('[data-pc04-filter=situacao]')?.value==='PRONTAS_PARA_LIBERAR');
 await situation.getByRole('option',{name:'Pronta para liberar',exact:true}).waitFor({state:'attached'});
 await page.getByRole('button',{name:'Prestador 1',exact:true}).click();
 const managerDetail=page.getByRole('dialog',{name:'Contratação #1'});
 await managerDetail.getByRole('tab',{name:'Valor',exact:true}).waitFor();
 await managerDetail.locator('.pc04-dialog-header').getByText('Pronta para liberar',{exact:true}).waitFor();
 assert.equal(await managerDetail.getByRole('button',{name:'Conferir e liberar para pagamento',exact:true}).count(),0);
 await managerDetail.getByRole('tab',{name:'Valor',exact:true}).click();
 assert.ok(await managerDetail.getByRole('button',{name:'Revisar valor',exact:true}).isEnabled());
 assert.deepEqual(errors,[]);
});

test('PC04 solicita exceção como Coordenador e o Diretor decide pelo sininho',async t=>{
 const app=express();app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{server.closeAllConnections();server.close();});
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},locale:'pt-BR'});
 page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const row={ContratacaoId:11,Numero:11,DepositoId:2,Deposito:'Depósito B',Prestador:'Maria Teste',DataServico:'2026-12-09',Status:'ABERTA',EntradaReal:'2026-12-09T08:00',SaidaReal:'2026-12-09T14:00',Valor:'150.00',Versao:3,PrazoMinimoCumprido:0,LiberacaoDisponivelEmUtc:'2026-12-09T19:30:00Z'};
 let profile='COORDENADOR',exception=null,outcomeRead=false;const writes=[];
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,director=profile==='DIRETOR';
  let body={registros:[]};
  if(path==='/api/auth/me')body={usuario:{id:director?2:1,nome:profile,perfil:profile,funcoes:[profile],pc04:true},mfa:{necessarioParaAcoesSensiveis:false}};
  else if(path==='/api/mfa/status')body={enabled:false};
  else if(path==='/api/pc04/catalogo')body={podeOperar:true,podeLiberar:true,podeLiberarAntesDoPrazo:director,depositos:[],supervisaoGlobal:director};
  else if(path==='/api/pc04/contratacoes')body={podeOperar:true,podeLiberar:true,registros:[row]};
  else if(path==='/api/pc04/contratacoes/11')body={registro:row,podeOperar:!director,podeLiberar:true,podeLiberarAntesDoPrazo:director,podeSolicitarAntecipacao:!director,podeDecidirAntecipacao:director,liberacaoAntecipada:exception};
  else if(path.endsWith('/solicitar-liberacao-antecipada')){
   const input=req.postDataJSON();writes.push(input);exception={SolicitacaoId:5,Status:'PENDENTE',Motivo:input.motivo};body={resultado:row};
  }else if(path.endsWith('/liberacao-antecipada/5/decidir')){
   writes.push(req.postDataJSON());exception.Status='APROVADA';row.Status='LIBERADA';row.Versao++;body={resultado:row};
  }else if(path==='/api/notificacoes'&&exception&&(director||exception.Status==='APROVADA')){
   const Tipo=director?'LIBERACAO':'LIBERACAO_RESULTADO';
   body={naoLidas:outcomeRead?0:1,registros:[{...exception,Id:'5-'+Tipo,Tipo,Lida:outcomeRead,ContratacaoId:11,Numero:11,Prestador:row.Prestador,Deposito:row.Deposito,Solicitante:'Coordenador Teste',CriadoEmUtc:'2026-12-09T17:00:00'}]};
  }else if(path==='/api/notificacoes/5-LIBERACAO_RESULTADO/lida'){
   outcomeRead=true;body={ok:true};
  }
  await route.fulfill({json:body});
 });
 const url=`http://127.0.0.1:${server.address().port}/`;
 await page.goto(url+'#contratacoes');
 const box=page.getByRole('checkbox',{name:/Selecionar contratação 11/});await box.waitFor();assert.ok(await box.isDisabled());
 await page.getByRole('button',{name:'Maria Teste',exact:true}).click();
 const detail=page.getByRole('dialog',{name:'Contratação #11'});
 await detail.getByText(/Liberação normal a partir de/).waitFor();
 assert.ok(await detail.getByRole('button',{name:'Conferir e liberar para pagamento',exact:true}).isDisabled());
 await detail.getByLabel('Justificativa',{exact:true}).fill('Solicitação operacional urgente');
 await detail.getByRole('button',{name:'Solicitar liberação antecipada',exact:true}).click();
 await detail.getByText('Aguardando análise de Diretor ou Admin.').waitFor();
 assert.equal(await detail.getByRole('button',{name:'Aprovar e liberar para pagamento'}).count(),0);
 assert.equal(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);

 profile='DIRETOR';await page.goto(url+'?diretor=1#contratacoes');
 await box.check();
 await page.getByRole('button',{name:/Liberar selecionadas para pagamento/}).click();
 const preview=page.getByRole('dialog',{name:'Prévia da liberação'});
 assert.ok(await preview.getByRole('button',{name:'Confirmar liberação'}).isEnabled());
 await preview.getByRole('button',{name:'Voltar',exact:true}).click();
 await page.locator('#notificationsToggle').click();
 await page.getByRole('button',{name:/Coordenador Teste solicitou liberação antecipada/}).click();
 await detail.getByText('Solicitação operacional urgente').waitFor();
 assert.equal(await detail.getByRole('button',{name:'Solicitar liberação antecipada'}).count(),0);
 await detail.getByRole('button',{name:'Aprovar e liberar para pagamento',exact:true}).click();
 await detail.getByText('Solicitação aprovada e contratação liberada.').waitFor();
 assert.deepEqual(writes,[{versao:3,motivo:'Solicitação operacional urgente'},{versao:3,aprovar:true}]);
 profile='COORDENADOR';await page.goto(url+'?coordenador=1#contratacoes');
 await page.getByRole('button',{name:'Notificações: 1 não lidas',exact:true}).click();
 await page.getByRole('button',{name:/Sua solicitação de liberação antecipada foi aprovada/}).click();
 await detail.getByText('Contratação já liberada para pagamento.',{exact:false}).waitFor();
 assert.equal(outcomeRead,true);
 assert.deepEqual(errors,[]);
});
