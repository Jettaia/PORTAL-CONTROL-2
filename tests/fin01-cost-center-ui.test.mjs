import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import fs from 'node:fs';

test('financeiro mostra centro de custo e clientes da contratação em colunas próprias',async t=>{
 const app=express();
 app.get('/fixture',(_req,res)=>res.send('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fin01.css"><link rel="stylesheet" href="/pilot-design.css"><main id="dashboard"><section id="fin01Page" class="view-section"></section></main><script src="/fin01.js"></script>'));
 app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage();page.setDefaultTimeout(4000);const errors=[],queries=[];page.on('pageerror',e=>errors.push(e.message));
 const depositos=[{DepositoId:1,Nome:'Depósito Norte',CentroCusto:'CC-001 <Norte>'},{DepositoId:2,Nome:'Depósito sem centro',CentroCusto:null}];
 const clientes=[{Nome:'Ágora & Filhos'},{Nome:'Mercado <Sul>'},{Nome:'DistribuidoraInternacionalComNomeSemEspaços'}];
 let podeOperar=true;
 await page.route('**/api/financeiro/**',async route=>{
  const url=new URL(route.request().url());assert.equal(route.request().method(),'GET');
  if(url.pathname.endsWith('/catalogo'))return route.fulfill({json:{depositos,prestadores:[{PrestadorId:4,Nome:'Pessoa teste'}],podeOperar:true}});
  queries.push(url.search);const id=url.searchParams.get('depositoId');
  const registros=url.searchParams.has('numero')?[]:depositos.filter(d=>!id||String(d.DepositoId)===id).map(d=>({ContratacaoId:d.DepositoId,Numero:d.DepositoId,Prestador:'Pessoa teste',Deposito:d.Nome,CentroCusto:d.CentroCusto,Clientes:d.DepositoId===1?clientes:[],Tipo:'Carga',ValorLiberado:'250.00',Situacao:'AGUARDANDO_PAGAMENTO'}));
  await route.fulfill({json:{registros,proximaPagina:null,podeOperar}});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
 await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));
 await page.locator('#fin01Rows tr[data-contract]').first().waitFor();
 assert.equal((await page.locator('.fin01-order').innerText()).trim(),'· Número da contratação crescente');
 const depot=page.getByLabel('Depósito',{exact:true});
 assert.equal(await depot.locator('option[value="1"]').textContent(),'Depósito Norte · CC-001 <Norte>');
 assert.equal(await depot.locator('option[value="2"]').textContent(),'Depósito sem centro');
 assert.equal(await page.getByLabel('Prestador',{exact:true}).locator('option[value="4"]').textContent(),'Pessoa teste');
 const table=page.locator('.fin01-queue');
 const headings=await table.getByRole('columnheader').allTextContents();
 const providerColumn=headings.indexOf('Prestador / depósito');
 const costCenterColumn=headings.indexOf('Centro de custo');
 const clientsColumn=headings.indexOf('Clientes');
 assert.equal(costCenterColumn,providerColumn+1,'centro de custo tem coluna própria após prestador / depósito');
 assert.equal(clientsColumn,costCenterColumn+1,'clientes têm coluna própria após centro de custo');
 const cells=id=>table.locator(`tr[data-contract="${id}"] td`);
 for(const width of [1440,1024,390,320,1440]){
  await page.setViewportSize({width,height:900});
  assert.equal(await cells(1).nth(providerColumn).locator('small').textContent(),'Depósito Norte');
  assert.equal(await cells(1).nth(costCenterColumn).textContent(),'CC-001 <Norte>');
  assert.deepEqual((await cells(1).nth(clientsColumn).innerText()).split('\n'),clientes.map(c=>c.Nome));
  assert.equal(await cells(2).nth(costCenterColumn).textContent(),'—');
  assert.equal(await cells(2).nth(clientsColumn).textContent(),'—');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.ok(await table.evaluate(el=>el.scrollWidth<=el.clientWidth),`a fila cabe em ${width}px`);
  assert.ok(await cells(1).evaluateAll(items=>items.every(el=>getComputedStyle(el).textAlign==='center'&&el.scrollWidth<=el.clientWidth)),`células centralizadas e sem recorte em ${width}px`);
  assert.ok(await table.getByRole('columnheader').evaluateAll(items=>items.every(el=>getComputedStyle(el).textAlign==='center')));
  if(width<=390){
   assert.equal(await cells(1).nth(clientsColumn).evaluate(el=>getComputedStyle(el,'::before').content), '"Clientes" / ""');
   assert.ok(await table.getByRole('checkbox',{name:'Selecionar todas as contratações carregadas'}).isVisible());
   assert.ok(await table.getByRole('button',{name:'Detalhes da contratação 1'}).isVisible());
  }
  await depot.selectOption('1');await page.waitForFunction(()=>document.querySelectorAll('#fin01Rows tr[data-contract]').length===1);
  assert.equal(new URLSearchParams(queries.at(-1)).get('depositoId'),'1');
  fs.mkdirSync('artifacts/fin01-cost-center',{recursive:true});await page.screenshot({path:`artifacts/fin01-cost-center/${width}.png`,fullPage:true});
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('#fin01Rows tr[data-contract]').length===2);
  assert.equal(new URLSearchParams(queries.at(-1)).has('depositoId'),false);
 }
 for(const operator of [true,false]){
  podeOperar=operator;
  await page.getByLabel('Número da contratação').fill('999');
  await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
  const empty=table.getByRole('cell',{name:'Nenhuma contratação encontrada para os filtros informados.'});
  await page.getByRole('status').getByText('Consulta atualizada.').waitFor();
  await empty.waitFor();
  assert.equal(Number(await empty.getAttribute('colspan')),await table.getByRole('columnheader').count());
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await cells(1).first().waitFor();
 }
 assert.deepEqual(errors,[]);
});
