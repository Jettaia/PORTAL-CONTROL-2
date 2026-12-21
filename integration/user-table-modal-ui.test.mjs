import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import fs from 'node:fs';import {chromium} from 'playwright';
// Real portal UI, synthetic HTTP only. No operational accounts are changed.
test('usuários A: digitação, filtros, popups, cadastro, acessos, senha e sessão',async t=>{
 const app=express();app.use(express.static('public'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
 const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(5000);const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
 let fail=false,hold=false,release;const users=[{UsuarioId:1,Nome:'Ana Admin',Email:'ana@example.test',Perfil:'ADMIN',Ativo:true,FuncoesJson:'[{"Codigo":"PC01_ADMIN"}]',DepositosJson:'[{"DepositoId":1}]'},{UsuarioId:2,Nome:'Bruno Costa',Email:'bruno@example.test',Perfil:'GESTOR',Ativo:true,FuncoesJson:'[{"Codigo":"PC01_GESTOR"}]',DepositosJson:'[{"DepositoId":1}]'}];let requests=[{SolicitacaoId:7,Nome:'Carla Teste',Email:'carla@example.test'},{SolicitacaoId:8,Nome:'Daniel Teste',Email:'daniel@example.test'}];
 await page.route('**/pc01.js',async route=>{
  await page.waitForFunction(()=>window.jettaAccount?.perfil==='ADMIN');
  await route.continue();
 });
 await page.route('**/api/**',async route=>{const req=route.request(),p=new URL(req.url()).pathname;
  if(p==='/api/auth/me')return route.fulfill({json:{usuario:{id:1,nome:'Ana Admin',perfil:'ADMIN',funcoes:['ADMIN'],pc01:true},mfa:{necessarioParaAcoesSensiveis:false}}});
  if(p==='/api/mfa/status')return route.fulfill({json:{enabled:false}});
  if(p==='/api/pc01/usuarios'&&req.method()==='GET')return route.fulfill({json:{usuarios:users,depositos:[{DepositoId:1,Nome:'Guarulhos',CentroCusto:'CC-001',Ativo:true},{DepositoId:2,Nome:'Campinas',CentroCusto:'CC-002',Ativo:false}]}});
  if(p==='/api/pc01/solicitacoes'&&req.method()==='GET')return route.fulfill({json:{solicitacoes:requests}});
  if(p.startsWith('/api/pc01/')&&req.method()!=='GET'){
   const body=req.postDataJSON();writes.push({path:p,method:req.method(),body});if(fail)return route.fulfill({status:409,json:{erro:'EMAIL_DUPLICADO'}});if(hold)await new Promise(r=>release=r);
   if(p.endsWith('/senha'))return route.fulfill({json:{sessoesRevogadas:true}});
   if(p.endsWith('/recusar'))requests=requests.filter(r=>String(r.SolicitacaoId)!==p.split('/')[4]);
   else if(req.method()==='DELETE'){const id=Number(p.split('/').at(-1));users.splice(users.findIndex(u=>u.UsuarioId===id),1);}
   else{const id=req.method()==='PUT'?Number(p.split('/').at(-1)):users.length+1;const row={UsuarioId:id,Nome:body.nome,Email:body.email,Ativo:body.ativo,Perfil:body.funcoes[0],FuncoesJson:JSON.stringify(body.funcoes.map(Codigo=>({Codigo:'PC01_'+Codigo}))),DepositosJson:JSON.stringify(body.depositos.map(DepositoId=>({DepositoId})))};const old=users.find(u=>u.UsuarioId===id);if(old)Object.assign(old,row);else users.push(row);if(p.endsWith('/aprovar'))requests=requests.filter(r=>String(r.SolicitacaoId)!==p.split('/')[4]);}
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{registros:[],podeEditar:true}});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'domcontentloaded',timeout:30000});await page.locator('#dashboard').waitFor({state:'visible'});await page.locator('[data-page=usuarios]').click();
 await page.locator('#pc01Search').waitFor();await page.locator('#pc01Users tbody tr').first().waitFor();const search=page.locator('#pc01Search'),modal=page.locator('#pc01AccountDialog');
 const userTable=page.getByRole('region',{name:'Usuários cadastrados',exact:true});
 const userScrollbar=page.getByRole('slider',{name:'Rolagem horizontal · Usuários cadastrados',exact:true});
 await userScrollbar.waitFor({state:'hidden'});
 await page.setViewportSize({width:390,height:500});
 await userScrollbar.waitFor();await userScrollbar.press('End');
 assert.ok(await userTable.evaluate(element=>element.scrollLeft>0));
 await page.setViewportSize({width:1440,height:1000});await userScrollbar.waitFor({state:'hidden'});
 assert.equal(await page.locator('#pc01RoleFilter').getByRole('option',{name:'Diretor',exact:true}).count(),1);
 await search.focus();await search.pressSequentially('bruno',{delay:30});assert.equal(await search.inputValue(),'bruno');assert.equal(await page.locator('#pc01Users tbody tr').count(),1);
 await search.evaluate(e=>e.setSelectionRange(2,2));await search.press('X');assert.equal(await search.inputValue(),'brXuno');await search.press('Backspace');assert.equal(await search.inputValue(),'bruno');
 await page.getByRole('button',{name:'Editar Bruno Costa',exact:true}).click();await modal.waitFor();assert.equal(await page.locator('#pc01PasswordRow').isVisible(),false);
 await page.locator('#pc01Nome').fill('Bruno Revisado');fail=true;await page.locator('#pc01Save').click();await modal.getByText('Este e-mail já está cadastrado.',{exact:true}).waitFor();assert.equal(await page.locator('#pc01Nome').inputValue(),'Bruno Revisado');
 fail=false;await page.locator('#pc01Save').click();await modal.waitFor({state:'hidden'});await page.getByText('Conta salva. As sessões anteriores foram encerradas.',{exact:true}).waitFor();assert.equal(writes.at(-1).method,'PUT');assert.equal(writes.at(-1).body.senha,undefined);
 await search.fill('');await page.locator('#pc01New').click();await modal.waitFor();assert.equal(await modal.locator('[name=deposito][value="2"]').isDisabled(),true);
 await page.locator('#pc01Nome').fill('Nova Conta');await page.locator('#pc01Email').fill('nova@example.test');await page.locator('#pc01Password').fill('Senha!123');await modal.getByLabel('Diretor',{exact:true}).check();await modal.locator('[name=deposito][value="1"]').check();await page.locator('#pc01Save').click();await modal.waitFor({state:'hidden'});assert.equal(writes.at(-1).method,'POST');assert.deepEqual(writes.at(-1).body.funcoes,['DIRETOR']);assert.equal(await page.locator('#pc01Password').inputValue(),'');
 await page.locator('#pc01RequestsOpen').click();await page.getByRole('button',{name:'Aprovar Carla Teste',exact:true}).click();await modal.waitFor();assert.equal(await page.locator('#pc01Nome').getAttribute('readonly')!==null,true);assert.equal(await page.locator('#pc01Ativo').isDisabled(),true);
 await page.locator('#pc01Password').fill('Senha!123');await modal.locator('[name=funcao][value=GESTOR]').check();await page.locator('#pc01Save').click();await modal.waitFor({state:'hidden'});assert.equal(writes.at(-1).path,'/api/pc01/solicitacoes/7/aprovar');
 await page.getByRole('button',{name:'Editar Bruno Revisado',exact:true}).click();await page.locator('#pc01PasswordOpen').click();const pwd=page.locator('#pc01PasswordDialog');await pwd.waitFor();await page.locator('#pc01NewPassword').fill('Outra!123');await page.locator('#pc01ConfirmPassword').fill('Outra!123');await page.locator('#pc01PasswordSave').click();await pwd.getByText('Senha alterada. As sessões anteriores dessa conta foram encerradas.',{exact:true}).waitFor();assert.equal(writes.at(-1).path,'/api/pc01/usuarios/2/senha');assert.equal(await page.locator('#pc01NewPassword').inputValue(),'');await page.locator('#pc01PasswordDialogClose').click();
 await page.locator('#pc01Cancel').click();
 await page.locator('#pc01RequestsOpen').click();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Recusar Daniel Teste',exact:true}).click();await page.getByText('Solicitação recusada.',{exact:true}).waitFor();assert.equal(writes.at(-1).path,'/api/pc01/solicitacoes/8/recusar');
 fs.mkdirSync('artifacts/user-table',{recursive:true});await page.screenshot({path:'artifacts/user-table/desktop.png',fullPage:true});
 await page.locator('#pc01New').click();for(const width of [1440,390]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`artifacts/user-table/modal-${width}.png`,fullPage:true});assert.equal(await modal.evaluate(e=>e.scrollWidth>e.clientWidth),false);}await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});
 await page.getByRole('button',{name:'Editar Ana Admin',exact:true}).click();assert.equal(await page.locator('#pc01Delete').isDisabled(),true);await page.locator('#pc01Cancel').click();
 await page.getByRole('button',{name:'Editar Nova Conta',exact:true}).click();const beforeDelete=writes.length;page.once('dialog',d=>d.dismiss());await page.locator('#pc01Delete').click();assert.equal(writes.length,beforeDelete);assert.equal(await modal.isVisible(),true);
 page.once('dialog',d=>d.accept());await page.locator('#pc01Delete').click();await page.getByText('Conta excluída. O histórico foi preservado.',{exact:true}).waitFor();assert.equal(writes.at(-1).method,'DELETE');assert.equal(await page.getByRole('button',{name:'Editar Nova Conta',exact:true}).count(),0);
 await page.getByRole('button',{name:'Editar Bruno Revisado',exact:true}).click();hold=true;const before=writes.length;await page.locator('#pc01Save').click();await page.locator('#pc01Form').evaluate(f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));for(let i=0;!release&&i<100;i++)await new Promise(r=>setTimeout(r,10));assert.equal(writes.length,before+1);
 await page.evaluate(()=>{document.getElementById('dashboard').hidden=true;window.jettaAccount=null;window.dispatchEvent(new CustomEvent('jetta:auth',{detail:null}));});assert.equal(await modal.isVisible(),false);const pending=page.waitForResponse(r=>r.request().method()==='PUT');release();await pending;assert.equal(await page.locator('#pc01Users tbody tr').count(),0);assert.deepEqual(errors,[]);
});
