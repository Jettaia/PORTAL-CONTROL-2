import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';

test('Financeiro: menu e links diretos respeitam o perfil autenticado', {timeout:90000}, async()=>{
 const app=express();app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 let browser;
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
  const origin=`http://127.0.0.1:${server.address().port}`;
  for(const [perfil,funcoes,allowed] of [
   ['GESTOR',['GESTOR'],false],['COORDENADOR',['COORDENADOR'],false],
   ['GESTOR',['GESTOR','FINANCEIRO'],false],['COORDENADOR',['COORDENADOR','FINANCEIRO'],false],
   ['ADMIN',['ADMIN'],true],['FINANCEIRO',['FINANCEIRO'],true],['DIRETOR',['DIRETOR'],true],
  ]){
   const page=await browser.newPage();page.setDefaultTimeout(8000);
   const financeRequests=[];
   await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/auth/me')return route.fulfill({json:{usuario:{id:1,nome:'Conta de teste',perfil,funcoes,fin01:true,pc01:true,pc04:true}}});
    if(path.startsWith('/api/financeiro/'))financeRequests.push(path);
    await route.fulfill({json:{depositos:[],prestadores:[],registros:[],contratacoes:[],totais:{ValorDevido:'0.00',ValorPago:'0.00',Saldo:'0.00'},totalRegistros:0}});
   });
   const menu=page.locator('#mainNav details').filter({has:page.locator('summary').filter({hasText:/^\s*Financeiro\s*$/})});
   const open=async hash=>{
    await page.goto(origin+'/'+hash,{waitUntil:'domcontentloaded'});
    await page.locator('#mainNav').waitFor({state:'visible'});
    await page.waitForFunction(()=>!!window.jettaAccount&&!document.getElementById('dashboard').hidden);
   };
   await open('#pagamentos');
   assert.equal(await menu.isVisible(),allowed,`${perfil}: menu Financeiro`);
   assert.equal(await page.locator('#fin01Page').isVisible(),allowed,`${perfil}: link direto para a fila`);
   if(allowed){
    if(await menu.getAttribute('open')===null)await menu.locator('summary').click();
    await menu.locator('[data-page=extratoprestador]').click();
    await page.locator('#fin05Page').waitFor({state:'visible'});
   }else{
    for(const hash of ['#extratoprestador','#recibos','#ajustes']){
     await open(hash);
     await page.waitForURL('**/#inicio');
     assert.equal(await page.locator('#fin05Page').isVisible(),false);
    }
    const contracts=page.locator('#mainNav [data-page=contratacoes]');
    const operation=page.locator('#mainNav details').filter({has:page.locator('[data-page=contratacoes]')});
    if(await operation.getAttribute('open')===null)await operation.locator('summary').click();
    await contracts.click();
    await page.locator('#pc04Page').waitFor({state:'visible'});
    assert.deepEqual(financeRequests,[]);
   }
   await page.close();
  }
 }finally{
  await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 }
});
