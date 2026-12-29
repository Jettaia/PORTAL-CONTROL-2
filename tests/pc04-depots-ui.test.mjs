import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import fs from 'node:fs';

test('Contratações: seleção múltipla, paginação, exportação e todos em desktop/mobile',async t=>{
 const app=express();app.use(express.static('public'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});t.after(()=>browser.close());
 const page=await browser.newPage();page.setDefaultTimeout(4000);const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
 const statuses=['ABERTA','LIBERADA','CANCELADA'];
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let body={registros:[]};
  if(path==='/api/auth/me')body={usuario:{id:1,nome:'Admin',perfil:'ADMIN',funcoes:['ADMIN'],pc04:true},mfa:{necessarioParaAcoesSensiveis:false}};
  if(path==='/api/mfa/status')body={enabled:false};
  if(path==='/api/pc04/catalogo')body={pc04:true,podeOperar:true,depositosFiltro:[1,2,3].map(id=>({DepositoId:id,Nome:'Depósito '+id})),depositos:[],tipos:[],prestadores:[],gestores:[]};
  if(path==='/api/pc04/contratacoes'){
   requests.push(url.searchParams.toString());const ids=(url.searchParams.get('depositoIds')||'1,2,3').split(',');
   const selected=(url.searchParams.get('situacao')||'ABERTA,LIBERADA').split(',');
   const registros=ids.map(id=>({ContratacaoId:Number(id),Numero:id,Prestador:'Pessoa '+id,Deposito:'Depósito '+id,
    Status:statuses[id-1],Valor:'100.00',DataServico:'2026-12-29',InicioPrevisto:'2026-12-29T08:00',FimPrevisto:'2026-12-29T17:00',
    EntradaReal:'2026-12-29T08:35',SaidaReal:'2026-12-29T17:15',EntradaOrigem:'TOKEN',SaidaOrigem:id==='1'?'TOKEN':'MANUAL',PontoForaHorario:1
   })).filter(row=>selected.includes(row.Status));
   body={registros,proximaPagina:url.searchParams.has('antes')?null:'1'};
  }
  if(path.endsWith('/exportar.xlsx')){requests.push(url.searchParams.toString());return route.fulfill({body:'test',contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers:{'Content-Disposition':'attachment; filename="contratacoes.xlsx"'}});}
  await route.fulfill({json:body});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/#contratacoes`);
 const picker=page.locator('.pc04-depot-picker'),situation=page.locator('.pc04-situation-picker');await picker.locator('summary').waitFor();
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});await picker.locator('summary').click();
  const depotName=picker.getByRole('group',{name:'Depósitos'}).getByText('Depósito 1',{exact:true}),depotCheckbox=picker.getByRole('checkbox',{name:'Depósito 1',exact:true});
  await depotName.click();assert.equal(await depotCheckbox.isChecked(),true);
  await depotName.click();assert.equal(await depotCheckbox.isChecked(),false);
  assert.equal(await picker.evaluate(element=>element.open),true);
  await depotName.click();await picker.getByRole('checkbox',{name:'Depósito 2',exact:true}).check();
  await picker.getByRole('button',{name:'Aplicar depósitos',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pc04-depot-picker summary')?.textContent==='2 depósitos selecionados');
  await page.getByRole('region',{name:'Lista de contratações'}).getByText('Pessoa 3',{exact:true}).waitFor({state:'hidden'});
  assert.equal(await page.getByRole('region',{name:'Lista de contratações'}).getByText('Pessoa 3',{exact:true}).count(),0);
  assert.match(requests.at(-1),/depositoIds=1%2C2/);
  await page.getByRole('button',{name:'Próxima página',exact:true}).click();await page.getByRole('button',{name:'Primeira página',exact:true}).waitFor();assert.match(requests.at(-1),/depositoIds=1%2C2/);assert.match(requests.at(-1),/antes=1/);
  await picker.locator('summary').click();assert.equal(await picker.getByRole('checkbox',{name:'Depósito 2',exact:true}).isChecked(),true);
  const bounds=await picker.locator('.pc04-checkbox-options').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width);
  fs.mkdirSync('artifacts/pc04-multiple-depots',{recursive:true});await page.screenshot({path:`artifacts/pc04-multiple-depots/${width}.png`});
  await picker.getByRole('checkbox',{name:'Depósito 1',exact:true}).uncheck();await picker.getByRole('button',{name:'Aplicar depósitos',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.pc04-depot-picker summary')?.textContent==='Depósito 2');assert.equal(new URLSearchParams(requests.at(-1)).get('depositoIds'),'2');
  await page.getByLabel('Exportar contratações').click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar em Excel',exact:true}).click();await download;assert.equal(new URLSearchParams(requests.at(-1)).get('depositoIds'),'2');
  await picker.locator('summary').click();await picker.getByRole('button',{name:'Todos os depósitos',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.pc04-depot-picker summary')?.textContent==='Todos os depósitos');assert.equal(new URLSearchParams(requests.at(-1)).has('depositoIds'),false);await page.getByText('Pessoa 1',{exact:true}).waitFor();
  await situation.locator('summary').click();
  const situationBounds=await situation.locator('.pc04-checkbox-options').boundingBox();
  assert.ok(situationBounds.x>=0&&situationBounds.x+situationBounds.width<=width);
  await situation.getByRole('checkbox',{name:'Aberta',exact:true}).check();
  await situation.getByRole('checkbox',{name:'Cancelada',exact:true}).check();
  assert.equal(new URLSearchParams(requests.at(-1)).has('situacao'),false);
  await situation.getByRole('button',{name:'Aplicar situações'}).click();
  await page.getByText('Pessoa 3',{exact:true}).waitFor();
  assert.equal(await page.getByText('Pessoa 2',{exact:true}).count(),0);
  assert.equal(new URLSearchParams(requests.at(-1)).get('situacao'),'ABERTA,CANCELADA');
  await situation.locator('summary').click();
  assert.equal(await situation.getByRole('checkbox',{name:'Cancelada',exact:true}).isChecked(),true);
  await situation.getByRole('button',{name:'Todas, exceto canceladas',exact:true}).click();
  await page.getByText('Pessoa 2',{exact:true}).waitFor();
  assert.equal(new URLSearchParams(requests.at(-1)).has('situacao'),false);
 }
 for(const width of [320,390,768,1024,1056,1280,1440,1920]){
  await page.setViewportSize({width,height:900});
  const overflow=await page.locator('.pc04-table').evaluate(table=>table.scrollWidth-table.clientWidth);
  assert.ok(overflow<=1,`Tabela deve caber sem rolagem lateral em ${width}px, excesso de ${overflow}px`);
  const alignment=await page.locator('.pc04-table [data-column=horario] .pc04-point-alert').evaluateAll(alerts=>alerts.map(alert=>{
   const date=alert.parentElement;
   const range=document.createRange();range.selectNodeContents(date.firstChild);
   const dateBounds=range.getBoundingClientRect(),alertBounds=alert.getBoundingClientRect();
   const cellBounds=date.parentElement.getBoundingClientRect();
   const intervalBounds=date.nextElementSibling.getBoundingClientRect();
   return alertBounds.left>=dateBounds.right&&alertBounds.right<=cellBounds.right&&
    Math.abs(alertBounds.top+alertBounds.height/2-dateBounds.top-dateBounds.height/2)<=2&&
    intervalBounds.top>=alertBounds.bottom;
  }));
  assert.deepEqual(alignment,[true,true],`Avisos devem ficar ao lado das datas em ${width}px`);
 }
 assert.deepEqual(errors,[]);
});
