import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import fs from 'node:fs';

test('financeiro seleciona contratações, preserva paginação e emite somente recibos escolhidos',async t=>{
 const app=express();
 app.get('/',(_req,res)=>res.send('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/fin01.css"><link rel="stylesheet" href="/pilot-tokens.css"><link rel="stylesheet" href="/pilot-design.css"><main id="dashboard"><section id="fin01Page"></section></main><script src="/fin01.js"></script>'));
 app.use(express.static('public'));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage();page.setDefaultTimeout(4000);const errors=[],issued=[],printed=[];
 page.on('pageerror',e=>errors.push(e.message));
 let allowed=true,fail=true,hold=null,release,finished;
 const rows=[1,2,3,4].map(id=>({ContratacaoId:id,Numero:id,Prestador:'Pessoa '+id,Deposito:'Depósito teste',Tipo:'Carga',ValorLiberado:'250.00',Situacao:id===2?'RECIBO_GERADO':'AGUARDANDO_PAGAMENTO',ReciboId:id===2?22:null}));
 await page.route('**/api/financeiro/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.pathname.endsWith('/catalogo'))return route.fulfill({json:{depositos:[],prestadores:[],podeEmitirRecibo:allowed}});
  if(url.pathname.endsWith('/recibos/impressao')){printed.push(req.postDataJSON().contratacaoIds);return route.fulfill({contentType:'text/html',body:'<h1>Recibos selecionados</h1>'});}
  if(req.method()==='POST'){
   const id=Number(/contratacoes\/(\d+)\/recibo$/.exec(url.pathname)?.[1]);assert.ok(id);issued.push(id);
   assert.deepEqual(req.postDataJSON(),{});assert.equal(req.headers()['x-jetta-request'],'web');
   if(hold===id)await new Promise(r=>release=r);
   if(id===3&&fail)return route.fulfill({status:409,json:{erro:'RECIBO_INDISPONIVEL'}});
   rows[id-1].ReciboId=id+20;rows[id-1].Situacao='RECIBO_GERADO';await route.fulfill({json:{recibo:{ReciboId:id+20}}});finished?.();return;
  }
  const more=url.searchParams.has('cursor');return route.fulfill({json:{registros:more?rows.slice(2):rows.slice(0,2),proximaPagina:more?null:'next',podeEmitirRecibo:allowed}});
 });
 const enter=async()=>{await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));await page.locator('#fin01Rows tr[data-contract]').first().waitFor();};
 const generate=page.getByRole('button',{name:/Gerar recibos selecionados/});
 await enter();assert.equal(await generate.isEnabled(),false);
 await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).check();
 await page.getByRole('button',{name:'Carregar mais',exact:true}).click();await page.getByRole('checkbox',{name:'Selecionar contratação 4',exact:true}).waitFor();
 assert.equal(await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).isChecked(),true);
 await page.getByRole('checkbox',{name:'Selecionar todas as contratações carregadas',exact:true}).check();
 await page.getByRole('checkbox',{name:'Selecionar contratação 4',exact:true}).uncheck();
 assert.equal(await page.getByRole('checkbox',{name:'Selecionar todas as contratações carregadas',exact:true}).evaluate(e=>e.indeterminate),true);
 fs.mkdirSync('artifacts/fin01-selection',{recursive:true});
 await page.screenshot({path:'artifacts/fin01-selection/selected-desktop.png',fullPage:true});
 await generate.click();await page.getByRole('heading',{name:'Resultado da geração',exact:true}).waitFor();
 await page.getByText('Consulta atualizada.',{exact:true}).waitFor();assert.deepEqual(issued,[1,3]);
 assert.match(await page.locator('#fin02Batch').innerText(),/Já emitido/);assert.match(await page.locator('#fin02Batch').innerText(),/Falha/);
 assert.equal(await generate.isEnabled(),false);
 const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'Imprimir recibos gerados',exact:true}).click();const popup=await popupPromise;
 await popup.getByRole('heading',{name:'Recibos selecionados',exact:true}).waitFor();assert.deepEqual(printed,[['1','2']]);await popup.close();
 await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).check();
 await page.getByLabel('Número da contratação',{exact:true}).fill('4');assert.equal(await generate.isEnabled(),false);
 await page.getByText('Consulta atualizada.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Carregar mais',exact:true}).click();await page.getByRole('checkbox',{name:'Selecionar contratação 3',exact:true}).waitFor();
 await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).check();
 await page.locator('#fin01Page').evaluate(e=>e.hidden=true);await page.locator('#fin01Page').evaluate(e=>e.hidden=false);
 assert.equal(await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).isChecked(),false);
 assert.equal(await generate.isEnabled(),false);
 await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));await page.getByText('Consulta atualizada.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Carregar mais',exact:true}).click();await page.getByRole('checkbox',{name:'Selecionar contratação 3',exact:true}).waitFor();
 fail=false;hold=3;
 await page.getByRole('checkbox',{name:'Selecionar contratação 3',exact:true}).check();await page.getByRole('checkbox',{name:'Selecionar contratação 4',exact:true}).check();
 const request=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/3/recibo'));await generate.click();await request;
 assert.equal(await generate.isEnabled(),false);
 const delivered=new Promise(r=>finished=r);await page.evaluate(()=>window.dispatchEvent(new Event('jetta:auth')));release();
 await delivered;await page.evaluate(()=>new Promise(requestAnimationFrame));
 assert.deepEqual(issued,[1,3,3]);assert.equal(await page.getByRole('checkbox').count(),0);
 allowed=false;await enter();assert.equal(await generate.isVisible(),false);assert.equal(await page.getByRole('checkbox').count(),0);
 allowed=true;await enter();await page.setViewportSize({width:390,height:844});
 await page.getByRole('checkbox',{name:'Selecionar contratação 1',exact:true}).check();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'artifacts/fin01-selection/selected-mobile.png',fullPage:true});assert.deepEqual(errors,[]);
});
