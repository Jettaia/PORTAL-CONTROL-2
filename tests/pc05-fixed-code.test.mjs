import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import odbc from 'odbc';
import crypto from 'node:crypto';
import {mountTokens} from '../src/pc05-routes.js';

const clock={AgoraUtc:'2026-11-16T15:00:00.000',AgoraLocal:'2026-11-16T12:00:00'};
const tablet={TabletId:5,DepositoId:1,EmissorId:1,Falhas:0,AtivadoEmUtc:clock.AgoraUtc,ExpiraEmUtc:null};
const row={ContratacaoId:7,DepositoId:1,DataServico:'2026-11-16',InicioPrevisto:'2026-11-16T12:00:00',FimPrevisto:'2026-11-16T17:00:00',EntradaReal:null,SaidaReal:null,Status:'ABERTA',Versao:1};
const exitRow={...row,InicioPrevisto:'2026-11-16T08:00:00',FimPrevisto:'2026-11-16T12:00:00'};
const requestId='11111111-1111-4111-8111-111111111111',digest=crypto.createHmac('sha256','a'.repeat(64)).update('PC05:0123').digest('hex');
test('PC05 código CPF fixo: HTTP, estado, escopo, duplicação e auditoria',async t=>{
 const app=express();app.set('trust proxy','loopback');app.use(express.json());let number=0;
 mountTokens(app,{pc01:true,pc02:true,pc03:true,pc04:true,pc05:true,token:'a'.repeat(64)},{session:(q,r,next)=>{q.user={id:1};next();},sameOrigin:(q,r,next)=>q.get('origin')==='http://local.test'?next():r.sendStatus(403)});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 async function run({matches=[row],now=clock,device=tablet,body={codigo:'0123'},status=200,inspect,check,path='tablet/apontar',previous,confirming=false,duplicate=false,failAudit=false}){
  const queue=path==='tablet/apontar'?[[],[{R:0}],[now],[device]]:[],sql=[];let writes=0,rollback=0;
  if(path==='tablet/apontar'&&device&&device.Falhas<5){
   if(!/^\d{4}$/.test(body.codigo))queue.push([]);
   else{
    if(body.requisicaoId)queue.push(previous?[previous]:[]);
    if(!previous&&!body.tipo||confirming){
     queue.push(matches);
     if(matches.length!==1||duplicate){if(matches.length!==1||body.requisicaoId)queue.push([]);}
     else if(confirming&&!body.tipo)queue.push([]);
     else if(status===200||failAudit){
      queue.push([],[],failAudit?Error('audit unavailable'):[]);
      if(body.requisicaoId&&!failAudit)queue.push([]);
     }
    }else if(previous&&body.codigo!=='0123')queue.push([]);
   }
  }
  t.mock.method(odbc,'connect',async()=>({query:async q=>{sql.push(q);if(q.startsWith('UPDATE Operacao.Contratacao SET'))writes++;assert.ok(queue.length,'SQL inesperado '+q);const out=queue.shift();if(out instanceof Error)throw out;return out;},beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>rollback++,close:async()=>{}}));
  try{const response=await fetch(`http://127.0.0.1:${server.address().port}/api/pc05/${path}`,{method:'POST',headers:{'content-type':'application/json',origin:'http://local.test',cookie:'jetta_pc05_tablet='+'b'.repeat(64),'x-forwarded-for':'192.0.2.'+(++number)},body:JSON.stringify(body)}),out=await response.json();assert.equal(response.status,status,JSON.stringify(out));assert.equal(queue.length,0);check?.(out);inspect?.({sql,writes,rollback});}finally{t.mock.restoreAll();}
 }
 await t.test('prefixo com zero registra entrada sem emissão e sem expor pessoa',()=>run({check:o=>assert.deepEqual(o,{ok:true,mensagem:'Token aceito',tipo:'ENTRADA'}),inspect:({sql,writes})=>{assert.equal(writes,1);assert.ok(!sql.some(q=>q.includes('ContratacaoToken')));assert.match(sql.find(q=>q.startsWith('SELECT TOP(2)')),/3000310032003300/);assert.match(sql.find(q=>q.startsWith('UPDATE Operacao.Contratacao SET')),/EntradaReal=.*EntradaOrigem='TOKEN'/);assert.match(sql.find(q=>q.includes('INSERT Operacao.ContratacaoEvento')),/4300500046005f004600490058004f00/);}}));
 for(const EntradaReal of [null,'2026-11-16T08:00:00'])await t.test('saída pela janela com entrada '+(EntradaReal?'manual':'faltando'),()=>run({matches:[{...exitRow,EntradaReal}],check:o=>assert.equal(o.tipo,'SAIDA'),inspect:({sql})=>{const q=sql.find(q=>q.startsWith('UPDATE Operacao.Contratacao SET'));assert.match(q,/SaidaReal=.*SaidaOrigem='TOKEN'/);assert.doesNotMatch(q,/Valor=|LiberadoEmUtc=/);}}));
 const recentEntry={...row,EntradaReal:'2026-11-16T11:59:55',EntradaOrigem:'TOKEN'};
 await t.test('repetição imediata não transforma entrada em saída',()=>run({duplicate:true,matches:[recentEntry],inspect:({writes})=>assert.equal(writes,0)}));
 await t.test('repetição imediata com id próprio persiste recibo sem criar saída',()=>run({duplicate:true,body:{codigo:'0123',requisicaoId:requestId},matches:[recentEntry],inspect:({sql,writes})=>{assert.equal(writes,0);assert.ok(sql.some(q=>q.startsWith('INSERT Seguranca.Auditoria')));assert.ok(!sql.some(q=>q.startsWith('INSERT Operacao.ContratacaoEvento')));}}));
 await t.test('saída no dia seguinte',()=>run({matches:[{...exitRow,InicioPrevisto:'2026-11-15T22:00:00',EntradaReal:'2026-11-15T22:00:00'}]}));
 const pending={Acao:'PC05_CONFIRMAR_TIPO',DetalhesJson:JSON.stringify({codigoHash:digest,contratacaoId:'7',versao:1,horarioLocal:'2026-11-16T11:59:55',instanteUtc:'2026-11-16T14:59:55'})};
 for(const InicioPrevisto of ['2026-11-16T08:00:00','2026-11-16T11:00:00'])await t.test('batida ambígua pede tipo sem gravar horário '+InicioPrevisto,()=>run({
  body:{codigo:'0123',requisicaoId:requestId},matches:[{...row,InicioPrevisto,FimPrevisto:InicioPrevisto.includes('T11:')?'2026-11-16T13:00:00':row.FimPrevisto}],
  confirming:true,status:409,check:o=>assert.deepEqual(o,{confirmarTipo:true,requisicaoId:requestId,opcoes:['ENTRADA','SAIDA']}),inspect:({writes})=>assert.equal(writes,0)
 }));
 await t.test('confirmação grava com o instante da primeira batida',()=>run({body:{codigo:'0123',requisicaoId:requestId,tipo:'SAIDA'},previous:pending,confirming:true,check:o=>assert.equal(o.tipo,'SAIDA'),inspect:({sql})=>{
  const update=sql.find(q=>q.startsWith('UPDATE Operacao.Contratacao SET'));assert.match(update,/SaidaReal=/);
  assert.ok(update.includes(Buffer.from('2026-11-16T11:59:55','utf16le').toString('hex')));
 }}));
 await t.test('tipo sem confirmação pendente é recusado',()=>run({body:{codigo:'0123',requisicaoId:requestId,tipo:'SAIDA'},status:409,check:o=>assert.equal(o.erro,'CONFIRMACAO_PONTO_EXPIRADA')}));
 await t.test('confirmação expirada não grava mesmo com código válido',()=>run({now:{...clock,AgoraUtc:'2026-11-16T15:02:00'},body:{codigo:'0123',requisicaoId:requestId,tipo:'SAIDA'},previous:pending,status:409,check:o=>assert.equal(o.erro,'CONFIRMACAO_PONTO_EXPIRADA')}));
 for(const matches of [[],[row,{...row,ContratacaoId:8}]])await t.test('ausência/coincidência não aponta pessoa arbitrária '+matches.length,()=>run({matches,status:409,inspect:({writes})=>assert.equal(writes,0)}));
 for(const codigo of ['123','12345','12345678','abcd','01;3'])await t.test('formato recusado '+codigo,()=>run({body:{codigo},status:409}));
 await t.test('consulta mantém tablet, escopo, datas e pendências',()=>run({inspect:({sql})=>{const q=sql.find(q=>q.startsWith('SELECT TOP(2)'));for(const p of [/TabletPC05Deposito/,/ud.UsuarioId=1/,/ud.RevogadoEmUtc IS NULL/,/hs.Status='PENDENTE'/,/c.Status='ABERTA'/,/c.SaidaReal IS NULL/,/DATEADD\(day,-1/])assert.match(q,p);}}));
 await t.test('emissão antiga desativada',()=>run({path:'contratacoes/7/tokens',body:{versao:1,tipo:'ENTRADA'},status:410}));
 const replay={Acao:'PC05_APONTAR',DetalhesJson:JSON.stringify({codigoHash:digest,tipo:'SAIDA'})};
 await t.test('retry após saída devolve sucesso sem nova consulta/escrita',()=>run({body:{codigo:'0123',requisicaoId:requestId},previous:replay,inspect:({sql,writes})=>{assert.equal(writes,0);assert.ok(!sql.some(q=>q.startsWith('SELECT TOP(2)')));}}));
 await t.test('request id não pode trocar código',()=>run({body:{codigo:'0124',requisicaoId:requestId},previous:replay,status:409,inspect:({writes})=>assert.equal(writes,0)}));
 await t.test('auditoria falha reverte horário',()=>run({failAudit:true,status:503,inspect:({rollback})=>assert.equal(rollback,1)}));
 await t.test('quinta tentativa inválida bloqueia aparelho',()=>run({device:{...tablet,Falhas:4},matches:[],status:401}));
 await t.test('requisição forjada não chega ao banco',async()=>{t.mock.method(odbc,'connect',()=>assert.fail('SQL indevido'));const r=await fetch(`http://127.0.0.1:${server.address().port}/api/pc05/tablet/apontar`,{method:'POST',headers:{origin:'http://forged.test','content-type':'application/json'},body:JSON.stringify({codigo:'0123'})});assert.equal(r.status,403);t.mock.restoreAll();});
});
