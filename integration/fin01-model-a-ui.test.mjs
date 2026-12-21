import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import {chromium} from 'playwright';

test('FIN01 modelo A: filtros automáticos, toolbar real, recibo oficial, modal e sessão',async()=>{
 const app=express();app.use(express.static('public'));
 app.get('/fixture',(_q,r)=>r.send('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/jc-refinado.css"><link rel="stylesheet" href="/fin01.css"><link rel="stylesheet" href="/fin03-import.css"><link rel="stylesheet" href="/pilot-tokens.css"><link rel="stylesheet" href="/pilot-design.css"><main id="dashboard"><section id="fin01Page" class="view-section panel"></section></main><script src="/fin01.js"></script><script src="/fin03-import.js"></script></html>'));
 const signedPath='/api/financeiro/contratacoes/3/pagamento/recibo';
 const signedImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVQImWNgAAAAAgAB9HFkpgAAAABJRU5ErkJggg==','base64');
 app.get(signedPath,(_q,r)=>r.type('png').set('Content-Disposition','inline').send(signedImage));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1531,height:764}});page.setDefaultTimeout(2500);const requests=[],errors=[];let operator=true,hold,held,detailError=false;
 const records=[{ContratacaoId:1,Numero:101,Prestador:'Carlos Eduardo Ferreira de Albuquerque',Deposito:'Centro de Distribuição Metropolitano',Tipo:'Carga e descarga de mercadorias',DataServico:'2026-11-09',ValorLiberado:'1250.00',LiberadoEmUtc:'2026-11-10T12:30:00',Situacao:'AGUARDANDO_PAGAMENTO'}, {ContratacaoId:2,Numero:102,Prestador:'Maria Santos',Deposito:'Depósito Norte',Tipo:'Conferência',DataServico:'2026-11-10',ValorLiberado:'280.00',LiberadoEmUtc:'2026-11-11T12:30:00',Situacao:'RECIBO_GERADO',ReciboId:12}];
 records.push({...records[1],ContratacaoId:3,Numero:103,Prestador:'João Lima',Situacao:'PAGO',ReciboId:13});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/financeiro/**',async route=>{const u=new URL(route.request().url());assert.equal(route.request().method(),'GET');
 if(u.pathname.endsWith('/catalogo'))return route.fulfill({json:{depositos:[{DepositoId:1,Nome:'Depósito Norte'}],prestadores:[{PrestadorId:2,Nome:'Maria Santos'}],podeOperar:operator}});
 if(u.pathname.endsWith('/pagamento'))return route.fulfill({json:{pagamento:null,anexos:[],historico:[],podeOperar:operator}});
 if(/\/contratacoes\/\d+$/.test(u.pathname))return route.fulfill(detailError?{status:503,json:{erro:'Consulta indisponível'}}:{json:{registro:{...records[1],Cidade:'Campinas',Estado:'SP',LiberadoPor:'Gestor responsável',DataEmissao:'2026-11-11'},podeOperar:operator}});
 requests.push(u);if(u.searchParams.get('numero')==='999'){held?.();await new Promise(r=>hold=r);}
 const status=u.searchParams.get('situacao'),allowed=status==='PRE_LIBERADAS_E_AGUARDANDO_PAGAMENTO'?['PRE_LIBERADO','AGUARDANDO_PAGAMENTO']:[status];
 return route.fulfill({json:{registros:records.filter(r=>!status||allowed.includes(r.Situacao)),proximaPagina:null,podeOperar:operator}}).catch(()=>{});});
 await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));await page.locator('#fin01Rows tr[data-contract]').waitFor();
 const status=page.locator('[name=situacao]');
 await status.selectOption('PAGO');
 const signedLink=page.getByRole('link',{name:'Abrir recibo da contratação 103',exact:true});await signedLink.waitFor();
 assert.equal(await signedLink.getAttribute('href'),signedPath);
 const [popup]=await Promise.all([page.waitForEvent('popup'),signedLink.click()]);
 await popup.waitForLoadState();
 assert.equal(new URL(popup.url()).pathname,signedPath);
 await popup.locator('img').waitFor();
 await popup.close();
 await status.selectOption('RECIBO_GERADO');await page.waitForFunction(()=>document.querySelector('#fin01Rows')?.textContent.includes('Maria Santos'));
 assert.equal(requests.at(-1).searchParams.get('situacao'),'RECIBO_GERADO');assert.equal(await page.locator('#fin01Rows tr[data-contract]').count(),1);
 for(const [name,value]of [['depositoId','1'],['prestadorId','2'],['inicio','2026-11-01'],['fim','2026-11-12']]){const count=requests.length,response=page.waitForResponse(r=>new URL(r.url()).searchParams.get(name)===value);const input=page.locator(`[name=${name}]`);if(name.endsWith('Id'))await input.selectOption(value);else await input.fill(value);await response;assert.ok(requests.length>count);assert.equal(requests.at(-1).searchParams.get(name),value);}
 await page.locator('[name=numero]').fill('102');await page.waitForResponse(r=>new URL(r.url()).searchParams.get('numero')==='102');
 const toolbar=page.locator('.fin01-toolbar');assert.ok(await toolbar.getByRole('button',{name:'Importar recibos assinados',exact:true}).isVisible());assert.ok(await toolbar.getByRole('button',{name:'Gerar recibos do período',exact:true}).isVisible());
 await page.getByRole('checkbox',{name:'Selecionar contratação 102',exact:true}).check();
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  const selectionButton=toolbar.getByRole('button',{name:'Gerar recibos selecionados (1)',exact:true});
  assert.ok(await selectionButton.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'O texto do botão cabe na barra com todas as ações em '+width+' px');
  await toolbar.getByText(/^Valor selecionado/).waitFor();
 }
 await page.getByRole('checkbox',{name:'Selecionar contratação 102',exact:true}).uncheck();
 await page.setViewportSize({width:1531,height:764});
 const link=page.getByRole('link',{name:'Abrir recibo da contratação 102'});assert.equal(await link.getAttribute('href'),'/api/financeiro/contratacoes/2/recibo/impressao');
 await page.getByRole('button',{name:'Detalhes da contratação 102',exact:true}).click();await page.locator('#fin01DetailDialog[open]').waitFor();await page.locator('#fin01Detail').getByText('Gestor responsável',{exact:true}).first().waitFor();await page.locator('.fin03-payment').getByRole('heading',{name:'Pagamento e evidências',exact:true}).waitFor();
 const evidence='artifacts/financeiro-fixed-'+Date.now();fs.mkdirSync(evidence,{recursive:true});const modal=page.locator('#fin01DetailDialog');
 for(const viewport of [{width:1531,height:764},{width:390,height:844}]){await page.setViewportSize(viewport);const frame=await modal.boundingBox(),header=modal.locator('.fin01-detail-heading'),top=(await header.boundingBox()).y,body=modal.locator('.fin01-detail-body'),scroller=await body.count()?body:modal;await scroller.evaluate(e=>e.scrollTop=e.scrollHeight);assert.ok(await scroller.evaluate(e=>e.scrollTop>0),'conteúdo longo realmente rolado');assert.ok(Math.abs((await header.boundingBox()).y-top)<1,'cabeçalho permanece fixo');assert.deepEqual(await modal.boundingBox(),frame);const close=await modal.getByRole('button',{name:'Fechar detalhes',exact:true}).boundingBox();assert.ok(close.y>=0&&close.y+close.height<=viewport.height);await page.screenshot({path:`${evidence}/scrolled-${viewport.width}.png`});await scroller.evaluate(e=>e.scrollTop=0);}
 const loadedFrame=await modal.boundingBox();await page.keyboard.press('Escape');assert.equal(await modal.getAttribute('open'),null);
 detailError=true;await page.getByRole('button',{name:'Detalhes da contratação 102',exact:true}).click();await page.locator('#fin01Detail').getByText('Consulta indisponível',{exact:true}).waitFor();assert.deepEqual(await modal.boundingBox(),loadedFrame,'erro não redimensiona janela');await page.screenshot({path:`${evidence}/error-390.png`});await page.getByRole('button',{name:'Fechar detalhes',exact:true}).click();assert.equal(await page.locator('#fin01DetailDialog').getAttribute('open'),null);detailError=false;
 await page.locator('[name=fim]').fill('2026-10-01');await page.locator('#fin01Message').getByText('O fim do período deve ser igual ou posterior ao início.',{exact:true}).waitFor();const count=requests.length;await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();assert.equal(requests.length,count);
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await page.locator('#fin01Rows').getByText(records[0].Prestador,{exact:true}).waitFor();
 for(const width of [1531,390]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const filterBox=await page.locator('#fin01Filters').boundingBox(),tableBox=await page.locator('.fin01-scroll').first().boundingBox();assert.ok(filterBox.y+filterBox.height<=tableBox.y);}
 const sent=new Promise(r=>held=r);await page.locator('[name=numero]').fill('999');await sent;await page.evaluate(()=>window.dispatchEvent(new Event('jetta:auth')));hold();await page.waitForTimeout(100);assert.equal(await page.locator('#fin01Rows tr[data-contract]').count(),0);
 operator=false;await page.evaluate(()=>window.dispatchEvent(new Event('jetta:fin01')));await page.locator('#fin01Rows tr[data-contract]').waitFor();assert.equal(await page.locator('#fin03ImportStart').isVisible(),false);assert.equal(await page.locator('#fin02BatchStart').isVisible(),false);
 await page.locator('[name=numero]').fill('123');await page.evaluate(()=>{document.querySelector('#fin01Page').hidden=true;});const before=requests.length;await page.waitForTimeout(450);assert.equal(requests.length,before);assert.deepEqual(errors,[]);
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
