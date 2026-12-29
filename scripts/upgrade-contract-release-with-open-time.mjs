import fs from 'node:fs';
import crypto from 'node:crypto';
import net from 'node:net';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify} from '../pilot-local/recovery.mjs';
import {assertContractPreReleaseReady,contractOpenTimeReady,pilotConfig} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const config=JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json',import.meta.url),'utf8'));
const cfg=pilotConfig(config);
if(!/^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i.test(cfg.server)||!cfg.fin01)throw Error('A migração exige o piloto local com Contratações e Financeiro habilitados.');

const file='59-contract-release-with-open-time.sql';
const manifest=JSON.parse(fs.readFileSync(new URL('../pilot-local/sql/manifest.json',import.meta.url),'utf8'));
const sql=fs.readFileSync(new URL('../pilot-local/sql/'+file,import.meta.url),'utf8');
if(crypto.createHash('sha256').update(sql).digest('hex')!==manifest.files.find(item=>item.file===file)?.sha256)throw Error('Integridade da migração divergente.');

const db=await connectPilot(cfg.database,cfg.server);
try{
 await verifyPilotDatabase(cfg,db);
 await assertContractPreReleaseReady(cfg,db);
 if(!await contractOpenTimeReady(db)){
  const listening=await new Promise((resolve,reject)=>{
   const socket=net.connect({host:cfg.host,port:cfg.port});
   socket.once('connect',()=>{socket.destroy();resolve(true);});
   socket.once('error',error=>error.code==='ECONNREFUSED'?resolve(false):reject(error));
  });
  if(listening)throw Error('Encerre o piloto local antes de aplicar a migração 59.');
  await backupAndVerify(config);
  await db.beginTransaction();
  try{
   for(const batch of sql.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
   if(!await contractOpenTimeReady(db))throw Error('A migração 59 não deixou as restrições validadas.');
   await db.commit();
  }catch(error){try{await db.rollback();}catch{}throw error;}
 }
 console.log('Migração de liberação com ponto em aberto pronta.');
}finally{await db.close();}
