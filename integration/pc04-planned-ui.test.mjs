import test from 'node:test';
import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
test('PC04 UI: criação individual e em bloco, resumo e edição da previsão',async()=>{
const app=express();app.use(express.static('public'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
let browser,browserServer;
try{
 browserServer=await chromium.launchServer({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true,host:'127.0.0.1'});browser=await chromium.connect(browserServer.wsEndpoint());
 const page=await browser.newPage({viewport:{width:1440,height:960}});page.setDefaultTimeout(8000);let created=false;const requests=[],errors=[];
 const evidence='artifacts/pc04-contexto-'+Date.now();
 await page.clock.setFixedTime(new Date('2026-11-05T15:00:00Z'));
 page.on('pageerror',e=>errors.push(e.message));
 const row={ContratacaoId:999,Numero:999,DepositoId:1,PrestadorId:1,TipoServicoId:1,Prestador:'Prestador sintético',Deposito:'Depósito sintético',Tipo:'Descarga',DataServico:'2026-11-05',InicioPrevisto:'2026-11-05T08:00',FimPrevisto:'2026-11-05T18:00',Valor:'100.00',Status:'ABERTA',Versao:1,GestorResponsavelId:1,GestorResponsavel:'Administrador sintético',CriadoPor:1};
 const preview={valor:'150.55',total:'301.10',confirmacao:'a'.repeat(64),prestadores:[{id:'1',nome:'Prestador sintético',sobreposicao:true},{id:'2',nome:'Auxiliar sintético',sobreposicao:false}]};
 let batchAttempts=0,batchId;
 await page.route('**/api/**',async route=>{
 const req=route.request(),p=new URL(req.url()).pathname.replace(/^\/chapa/,'');requests.push(req.method()+' '+p);let body={};let status=200;
 if(p==='/api/auth/me')body={usuario:{id:1,nome:'ADM sintético',perfil:'ADMIN',funcoes:['ADMIN'],pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,fin01:true},mfa:{necessarioParaAcoesSensiveis:false}};
 else if(p==='/api/conta')body={pc01:true,pc04:true,pc05:true,fin01:true};
 else if(p==='/api/mfa/status')body={enabled:false,enrolled:false,verified:false,stepUp:false};
 else if(p==='/api/pc04/catalogo')body={depositos:[{DepositoId:1,Nome:'Depósito sintético',CentroCusto:'CC-01'},{DepositoId:2,Nome:'Outro depósito'}],contratacaoContexto:true,limitePrestadoresPorBloco:50,tipos:[{TipoServicoId:1,Nome:'Descarga'}],prestadores:[
  {PrestadorId:1,Nome:'Prestador sintético',CPF:'00000000000',DepositoId:1},
  {PrestadorId:2,Nome:'Auxiliar sintético',CPF:'11111111111',DepositoId:1},
  {PrestadorId:3,Nome:'Outro prestador',CPF:'22222222222',DepositoId:2}
 ],gestores:[{UsuarioId:1,Nome:'Administrador sintético',DepositoId:1}],podeOperar:true,podeAprovarHorarios:true};
 else if(p==='/api/pc04/horarios-pendentes')body={registros:[]};
 else if(p==='/api/pc05/status')body={pc05:true};
 else if(p==='/api/pc04/media')body={media:null,quantidade:0,minimo:3};
 else if(p==='/api/pc04/contratacoes/bloco/previa'){
  const b=req.postDataJSON();assert.deepEqual(b.prestadorIds,['1','2']);assert.equal(b.valor,'150.55');assert.equal(b.observacao,undefined);body=preview;
 }
 else if(p==='/api/pc04/contratacoes/bloco'){
  const b=req.postDataJSON();assert.deepEqual(b.prestadorIds,['1','2']);assert.equal(b.valor,'150.55');
  if(++batchAttempts===1){
   batchId=b.blocoId;assert.match(batchId,/^[a-f0-9-]{36}$/);
   assert.equal(b.confirmacao,preview.confirmacao);
   status=409;body={erro:'PREVIA_BLOCO_ALTERADA',previa:{...preview,confirmacao:'b'.repeat(64)}};
  }else{
   assert.equal(b.blocoId,batchId);assert.equal(b.confirmacao,'b'.repeat(64));
   status=201;body={ok:true,resultado:{valor:'150.55',total:'301.10',registros:[
    {ContratacaoId:'1000',Numero:'1000',Prestador:'Prestador sintético'},
    {ContratacaoId:'1001',Numero:'1001',Prestador:'Auxiliar sintético'}
   ]}};
  }
 }
 else if(p==='/api/pc04/contratacoes'&&req.method()==='POST'){const b=req.postDataJSON();assert.equal(b.inicioPrevisto,'2026-11-05T08:00');for(const key of ['dataServico','clienteId','clienteIds','observacao'])assert.equal(Object.hasOwn(b,key),false,key);created=true;body={ok:true,resultado:row};status=201;}
 else if(p==='/api/pc04/contratacoes')body={registros:created?[row]:[],proximaPagina:null};
 else if(p==='/api/pc04/contratacoes/999/previstos'){const b=req.postDataJSON();assert.equal(b.versao,row.Versao);row.InicioPrevisto=b.inicioPrevisto;row.FimPrevisto=b.fimPrevisto;row.DataServico=b.inicioPrevisto.slice(0,10);row.Versao++;body={ok:true,resultado:row};}
 else if(p==='/api/pc04/contratacoes/999')body={registro:row,eventos:[],podeOperar:true,pc05:true};
 await route.fulfill({status,json:body});
 });
 await page.goto(process.env.PC04_FEEDBACK_URL||`http://127.0.0.1:${server.address().port}`);await page.locator('#dashboard').waitFor({state:'visible'});
 await page.locator('#mainNav summary').filter({hasText:'Operação'}).click();await page.locator('[data-page=contratacoes]').click();
 await page.getByRole('button',{name:'Nova contratação',exact:true}).click();
 await page.getByRole('button',{name:'Criar contratação',exact:true}).waitFor();
 const modal=page.locator('#pc04Dialog');
 assert.equal(await modal.getByText(/^Clientes?$/).count(),0);
 const reason=modal.getByLabel('Motivo da contratação',{exact:true});
 const submit=modal.getByRole('button',{name:'Criar contratação',exact:true});
 const createRequest='POST /api/pc04/contratacoes';
 assert.equal(await reason.evaluate(el=>el.required),false);
 await page.getByRole('combobox',{name:'Prestador',exact:true}).fill('Prestador');await page.locator('#pc04ProviderOptions').getByRole('option').first().click();
 for(const [name,value]of [['tipoServicoId','1'],['gestorId','1']])await page.locator('#pc04_'+name).selectOption(value);
 for(const [name,date,time]of [['inicioPrevisto','2026-11-05','08:00'],['fimPrevisto','2026-11-05','18:00']]){await page.locator('#pc04_'+name+'_date').fill(date);await page.locator('#pc04_'+name+'_time').fill(time);}await page.locator('#pc04_valor').fill('100,00');
 await modal.getByText('Sem base para comparação',{exact:false}).waitFor();
 fs.mkdirSync(evidence,{recursive:true});
 for(const width of [1440,783,390]){
  await page.setViewportSize({width,height:width===783?774:960});
  await page.evaluate(()=>document.fonts.ready);
  const fits=await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  assert.equal(fits,true);
  await reason.scrollIntoViewIfNeeded();
  await modal.screenshot({path:evidence+'/cadastro-'+width+'.png',animations:'disabled'});
 }
 await page.setViewportSize({width:1440,height:960});
 await submit.click();
 await page.getByText('Contratação criada.',{exact:true}).waitFor();
 assert.equal(requests.filter(request=>request===createRequest).length,1);
 assert.equal(await modal.getByText(/^Clientes?$/).count(),0);
 assert.equal(await page.locator('#pc04_dataServico').count(),0);
 const summary=page.locator('#pc04Detail .pc04-summary');
 assert.equal(await modal.locator('.pc04-summary-primary dt').filter({hasText:/^Motivo da contratação$/}).count(),0);
 assert.equal(await summary.locator('dt').filter({hasText:/^Depósito$/}).count(),1);
 assert.equal(await summary.locator('dt').filter({hasText:/^Atividade$/}).count(),1);
 assert.equal(await summary.locator('dt').filter({hasText:'Depósito / atividade'}).count(),0);
 await page.getByRole('tab',{name:'Horários',exact:true}).click();
 const edit=page.locator('#pc04Detail section').filter({has:page.getByRole('heading',{name:'Horários previstos',exact:true})});
 await edit.getByLabel('Entrada prevista — Data',{exact:true}).fill('2026-11-06');await edit.getByLabel('Entrada prevista — Hora',{exact:true}).fill('22:00');
 await edit.getByLabel('Saída prevista — Data',{exact:true}).fill('2026-11-07');await edit.getByLabel('Saída prevista — Hora',{exact:true}).fill('06:00');
 await edit.getByRole('button',{name:'Salvar horários previstos',exact:true}).click();
 await page.getByText('Horários previstos atualizados.',{exact:true}).waitFor();
 assert.equal(row.DataServico,'2026-11-06');
 assert.ok((await summary.textContent()).includes('2026-11-06 22:00'));
 assert.deepEqual(errors,[]);
 fs.mkdirSync('artifacts/pc04-planned',{recursive:true});
 await page.locator('#pc04Detail').screenshot({path:'artifacts/pc04-planned/desktop.png'});
 await page.setViewportSize({width:390,height:844});
 await page.locator('#pc04Detail').screenshot({path:'artifacts/pc04-planned/mobile.png'});
 assert.equal(await edit.getByRole('button',{name:'Salvar horários previstos',exact:true}).isVisible(),true);
 assert.ok(requests.includes('POST /api/pc04/contratacoes/999/previstos'));

 await modal.getByRole('button',{name:'Fechar contratação',exact:true}).click();
 await page.getByRole('button',{name:'Nova contratação',exact:true}).click();
 await modal.getByRole('radio',{name:'Em bloco',exact:true}).check();
 const team=modal.getByRole('group',{name:'Prestadores',exact:true});
 const findProvider=team.getByLabel('Buscar por nome ou CPF');
 assert.equal(await team.getByText('Outro prestador',{exact:true}).count(),0);
 await findProvider.fill('Prestador sintético');
 await team.getByRole('checkbox',{name:/Prestador sintético/}).check();
 await findProvider.fill('111.111.111-11');
 await team.getByRole('checkbox',{name:/Auxiliar sintético/}).check();
 await findProvider.clear();
 assert.equal(await team.getByRole('checkbox',{name:/Prestador sintético/}).isChecked(),true);
 assert.equal(await team.getByRole('checkbox',{name:/Auxiliar sintético/}).isChecked(),true);
 for(const [name,value]of [['tipoServicoId','1'],['gestorId','1']])await page.locator('#pc04_'+name).selectOption(value);
 for(const [name,time]of [['inicioPrevisto','08:00'],['fimPrevisto','18:00']]){
  await page.locator('#pc04_'+name+'_date').fill('2026-11-07');await page.locator('#pc04_'+name+'_time').fill(time);
 }
 await modal.getByLabel('Valor por prestador (R$)',{exact:true}).fill('150,55');
 await modal.screenshot({path:evidence+'/bloco-mobile.png',animations:'disabled'});
 await modal.getByRole('button',{name:'Conferir bloco',exact:true}).click();
 await modal.getByRole('heading',{name:'Conferir 2 contratações'}).waitFor();
 assert.equal(await modal.getByText('2 × R$ 150,55 por prestador = R$ 301,10',{exact:true}).isVisible(),true);
 assert.equal(await modal.getByText('Horário sobreposto',{exact:true}).count(),1);
 assert.equal(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await modal.getByRole('button',{name:'Voltar e editar'}).click();
 assert.equal(await team.getByRole('checkbox',{name:/Prestador sintético/}).isChecked(),true);
 assert.equal(await modal.getByLabel('Valor por prestador (R$)',{exact:true}).inputValue(),'150,55');
 await modal.getByRole('button',{name:'Conferir bloco',exact:true}).click();
 const saveBatch=modal.getByRole('button',{name:'Criar 2 contratações',exact:true});
 await page.setViewportSize({width:1440,height:960});
 await saveBatch.waitFor();await modal.screenshot({path:evidence+'/conferencia-bloco.png',animations:'disabled'});
 await saveBatch.click();
 await modal.getByText('Os horários mudaram desde a conferência.',{exact:false}).waitFor();
 await saveBatch.click();
 await modal.getByRole('heading',{name:'2 contratações criadas.',exact:true}).waitFor();
 assert.equal(await modal.getByText('#1001 · Auxiliar sintético',{exact:true}).isVisible(),true);
 await modal.getByRole('button',{name:'Voltar às contratações',exact:true}).click();
 assert.equal(await modal.isVisible(),false);
 assert.equal(batchAttempts,2);
 assert.deepEqual(errors,[]);
}finally{if(browser)for(const context of browser.contexts())await context.close();await browserServer?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
