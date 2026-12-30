import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import {productionConfig} from '../production/config.mjs';
import {createProductionApp} from '../production/app.mjs';
import {buildAssets} from '../production/build-assets.mjs';

for(const basePath of ['/chapa','/prestadores'])test(`produção: frontend real mantém ${basePath} e envia login sem exigir sessão ou MFA`,async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'chapa-browser-'));buildAssets(temp,basePath);
 const cfg={...productionConfig({server:'chapa-db',port:3211,database:'JETTA_CONTROL_PILOTO_LOCAL',pilotInstance:'a'.repeat(64),token:'b'.repeat(64),mfaKey:'c'.repeat(64),sqlAuth:{user:'JettaChapaRuntime',password:'synthetic-secret-32-characters-long'},trustedProxy:'10.203.88.2/32',publicOrigin:'https://app.jettatransportes.com.br',basePath}),trustedProxy:'loopback',publicRoot:temp};
 const server=createProductionApp(cfg).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 let browser;
 try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
  const page=await browser.newPage(),errors=[],escaped=[],responses=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==cfg.publicOrigin||(url.pathname!==basePath&&!url.pathname.startsWith(basePath+'/'))){escaped.push(url.pathname);await route.abort();return;}
   const result=await new Promise((resolve,reject)=>{
    const req=http.request('http://127.0.0.1:'+server.address().port+url.pathname+url.search,{method:request.method(),headers:{...request.headers(),host:new URL(cfg.publicOrigin).host,'x-forwarded-proto':'https'}},res=>{
     const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
    });req.on('error',reject);req.end(request.postDataBuffer());
   });
   responses.push([url.pathname,result.status]);
   const headers={...result.headers};delete headers['transfer-encoding'];delete headers.connection;delete headers['content-length'];
   await route.fulfill({status:result.status,headers,body:result.body});
  });
  const sessionResponse=page.waitForResponse(r=>new URL(r.url()).pathname===basePath+'/api/auth/me');
  await page.goto(cfg.publicOrigin+basePath+(basePath==='/chapa'?'/':''));
  await page.locator('#loginForm').waitFor({state:'visible'});
  await sessionResponse;
  assert.equal(await page.locator('#loginForm').isVisible(),true);
  await page.locator('#accessRequestOpen').click();
  assert.equal(await page.locator('#accessRequestDialog').isVisible(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(escaped,[]);
  assert.ok(responses.some(([p,s])=>p===basePath+'/api/auth/me'&&s===401));
  assert.equal(responses.filter(([p,s])=>!p.startsWith(basePath+'/api/')&&s!==200).length,0);
  // Real login submit must reach server validation before any MFA lookup.
  await page.locator('#accessRequestCancel').click();
  await page.locator('#email').fill('qa-nonexistent@chapa.invalid');
  await page.locator('#senha').fill('x'.repeat(1025));
  const beforeSubmit=responses.length;
  await page.locator('#loginForm button[type="submit"]').click();
  await page.waitForFunction(()=>{const m=document.getElementById('loginMsg').textContent;return m&&m!=='Autenticando...';});
  assert.equal(await page.locator('#loginMsg').textContent(),'Dados invalidos');
  assert.ok(responses.slice(beforeSubmit).some(([p,s])=>p===basePath+'/api/auth/login'&&s===400));
  assert.equal(responses.slice(beforeSubmit).filter(([p])=>p===basePath+'/api/mfa/status').length,0);
  const beforeProtected=responses.length;
  const blocked=await page.evaluate(async prefix=>{try{await window.jettaProtectedFetch(prefix+'/api/pc01/usuarios',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});return false;}catch(error){return error.message==='Login necessario';}},basePath);
  assert.equal(blocked,true,'escrita protegida continua exigindo a verificação de sessão/MFA');
  assert.ok(responses.slice(beforeProtected).some(([p,s])=>p===basePath+'/api/mfa/status'&&s===401));
  assert.equal(responses.slice(beforeProtected).filter(([p])=>p===basePath+'/api/pc01/usuarios').length,0);

  if(basePath==='/prestadores'){
   // The first form submission already counted. Use invalid payloads to exercise the HTTP limit without SQL.
   const statuses=await page.evaluate(async prefix=>{
    const statuses=[];
    for(let i=0;i<11;i++){
     const response=await fetch(prefix+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json','x-jetta-request':'web'},body:'{}'});
     statuses.push(response.status);
    }
    return statuses;
   },basePath);
   assert.deepEqual(statuses,Array(11).fill(400));

   const verifyLoginWait=async(policy,maximumSeconds)=>{
    await page.locator('#senha').fill('x'.repeat(1025));
    const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname===basePath+'/api/auth/login');
    await page.locator('#loginForm button[type="submit"]').click();
    const response=await responsePromise;
    assert.equal(response.status(),429);
    assert.equal(response.headers()['ratelimit-policy'],policy);
    const wait=Number(response.headers()['retry-after']);
    assert.ok(wait>0&&wait<=maximumSeconds);
    await page.waitForFunction(()=>document.getElementById('loginMsg').textContent.startsWith('Muitas solicitações.'));
    const message=await page.locator('#loginMsg').textContent();
    const duration=/^Muitas solicitações\. Tente novamente em (?:(\d+) minutos?(?: e )?)?(?:(\d+) segundos?)?\.$/.exec(message);
    assert.ok(duration,message);
    assert.equal(Number(duration[1]||0)*60+Number(duration[2]||0),wait);
   };
   await verifyLoginWait('12;w=900',900);

   const apiStatus=await page.evaluate(async prefix=>{
    for(let i=0;i<90;i++){
     const response=await fetch(prefix+'/api/health',{cache:'no-store'});
     if(response.status!==200)return response.status;
    }
   },basePath);
   assert.equal(apiStatus,429);
   await verifyLoginWait('90;w=60',60);
  }

 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true});}
});
