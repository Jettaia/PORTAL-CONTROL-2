import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';

test('Contratações: Gestor vê, filtra e consulta a situação Pago', {timeout:60000}, async()=>{
 const app=express();app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 let browser;
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(8000);
  const queries=[],financeRequests=[];
  const contract={ContratacaoId:1,Numero:101,Prestador:'Serviço conferido',Deposito:'Unidade A',Valor:'100.00',Status:'LIBERADA',Situacao:'LIBERADA',Versao:3};
  await page.route('**/api/**',async route=>{
   const {pathname,searchParams}=new URL(route.request().url());let body={registros:[]};
   if(pathname.startsWith('/api/financeiro/'))financeRequests.push(pathname);
   if(pathname==='/api/auth/me')body={usuario:{id:2,nome:'Gestor de teste',perfil:'GESTOR',pc01:true,pc04:true,fin01:true}};
   if(pathname==='/api/pc04/catalogo')body={depositos:[],prestadores:[],tipos:[],gestores:[],podeOperar:true};
   if(pathname==='/api/pc04/contratacoes'){
    const situation=searchParams.get('situacao');queries.push(situation);
    body={registros:!situation||situation===contract.Situacao?[contract]:[],podeOperar:true};
   }
   if(pathname==='/api/pc04/contratacoes/1')body={registro:contract,podeOperar:true,eventos:[]};
   await route.fulfill({json:body});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/#contratacoes`,{waitUntil:'domcontentloaded'});
  const row=page.getByRole('row').filter({hasText:'Serviço conferido'}),refresh=page.getByRole('button',{name:'Atualizar consulta'});
  await row.getByText('Liberada',{exact:true}).waitFor();
  contract.Situacao='PAGO';
  await refresh.click();
  const paidBadge=row.getByText('Pago',{exact:true});await paidBadge.waitFor();
  assert.equal(await row.getByText('Liberada',{exact:true}).count(),0);
  assert.equal(await paidBadge.evaluate(el=>el.classList.contains('pc04-status--pago')),true);
  const counter=page.locator('.pc04-page-counts button').filter({hasText:'Pagas'});
  assert.equal(await counter.locator('b').innerText(),'1');
  await counter.click();
  const situation=page.locator('.pc04-situation-picker');
  await page.waitForFunction(()=>document.querySelector('.pc04-situation-picker input[value=PAGO]')?.checked);
  assert.equal(queries.at(-1),'PAGO');
  await situation.locator('summary').click();
  assert.deepEqual(await situation.locator('.pc04-checkbox-choices label').allTextContents(),['Aberta','Pré-liberada','Pronta para liberar','Liberada','Pago','Cancelada']);
  await situation.locator('summary').press('Escape');
  await row.getByRole('button',{name:'Serviço conferido'}).click();
  await page.locator('#pc04Dialog .pc04-dialog-header').getByText('Pago',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Fechar contratação'}).click();
  contract.Situacao='LIBERADA';
  await refresh.click();await row.waitFor({state:'hidden'});
  await situation.locator('summary').click();
  await situation.getByRole('checkbox',{name:'Pago',exact:true}).uncheck();
  await situation.getByRole('checkbox',{name:'Liberada',exact:true}).check();
  await situation.getByRole('button',{name:'Aplicar situações'}).click();
  await row.getByText('Liberada',{exact:true}).waitFor();
  assert.equal(queries.at(-1),'LIBERADA');assert.deepEqual(financeRequests,[]);
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
});
