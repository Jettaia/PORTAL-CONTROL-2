import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import fs from 'node:fs';

test('financeiro mostra centro de custo na fila e no filtro, preservando seleção e ausência',async t=>{
 const app=express();
 app.get('/fixture',(_req,res)=>res.send('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fin01.css"><main><section id="fin01Page"></section></main><script src="/fin01.js"></script>'));
 app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage();page.setDefaultTimeout(4000);const errors=[],queries=[];page.on('pageerror',e=>errors.push(e.message));
 const depositos=[{DepositoId:1,Nome:'Depósito Norte',CentroCusto:'CC-001 <Norte>'},{DepositoId:2,Nome:'Depósito sem centro',CentroCusto:null}];
 await page.route('**/api/financeiro/**',async route=>{
  const url=new URL(route.request().url());assert.equal(route.request().method(),'GET');
  if(url.pathname.endsWith('/catalogo'))return route.fulfill({json:{depositos,prestadores:[{PrestadorId:4,Nome:'Pessoa teste'}],podeOperar:true}});
  queries.push(url.search);const id=url.searchParams.get('depositoId');
  await route.fulfill({json:{registros:depositos.filter(d=>!id||String(d.DepositoId)===id).map(d=>({ContratacaoId:d.DepositoId,Numero:d.DepositoId,Prestador:'Pessoa teste',Deposito:d.Nome,CentroCusto:d.CentroCusto,Tipo:'Carga',ValorLiberado:'250.00',Situacao:'AGUARDANDO_PAGAMENTO'})),proximaPagina:null,podeOperar:true}});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
 await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));
 await page.locator('#fin01Rows tr[data-contract]').first().waitFor();
 assert.equal((await page.locator('.fin01-order').innerText()).trim(),'· Número da contratação crescente');
 const depot=page.getByLabel('Depósito',{exact:true});
 assert.equal(await depot.locator('option[value="1"]').textContent(),'Depósito Norte · CC-001 <Norte>');
 assert.equal(await depot.locator('option[value="2"]').textContent(),'Depósito sem centro');
 assert.equal(await page.getByLabel('Prestador',{exact:true}).locator('option[value="4"]').textContent(),'Pessoa teste');
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});
  assert.equal(await page.locator('#fin01Rows tr[data-contract="1"] td').nth(2).locator('small').textContent(),'Depósito Norte · CC-001 <Norte>');
  assert.equal(await page.locator('#fin01Rows tr[data-contract="2"] td').nth(2).locator('small').textContent(),'Depósito sem centro');
  await depot.selectOption('1');await page.waitForFunction(()=>document.querySelectorAll('#fin01Rows tr[data-contract]').length===1);
  assert.equal(new URLSearchParams(queries.at(-1)).get('depositoId'),'1');
  fs.mkdirSync('artifacts/fin01-cost-center',{recursive:true});await page.screenshot({path:`artifacts/fin01-cost-center/${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('#fin01Rows tr[data-contract]').length===2);
  assert.equal(new URLSearchParams(queries.at(-1)).has('depositoId'),false);
 }
 assert.deepEqual(errors,[]);
});
