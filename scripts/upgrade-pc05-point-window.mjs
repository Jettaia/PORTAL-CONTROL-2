import fs from 'node:fs';
import crypto from 'node:crypto';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify} from '../pilot-local/recovery.mjs';
import {assertPointWindowReady,pilotConfig,pointWindowReady} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const config=JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json',import.meta.url),'utf8'));
const cfg=pilotConfig(config);
if(!/^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i.test(cfg.server)||!cfg.pc05)throw Error('A migração exige o piloto local com o ponto habilitado.');

const file='60-pc05-point-window.sql';
const manifest=JSON.parse(fs.readFileSync(new URL('../pilot-local/sql/manifest.json',import.meta.url),'utf8'));
const sql=fs.readFileSync(new URL('../pilot-local/sql/'+file,import.meta.url),'utf8');
if(crypto.createHash('sha256').update(sql).digest('hex')!==manifest.files.find(item=>item.file===file)?.sha256)throw Error('Integridade da migração divergente.');

const db=await connectPilot(cfg.database,cfg.server);
try{
 await verifyPilotDatabase(cfg,db);
 if(!await pointWindowReady(db)){
  await backupAndVerify(config);
  await db.beginTransaction();
  try{
   for(const batch of sql.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
   await assertPointWindowReady(cfg,db);
   await db.commit();
  }catch(error){try{await db.rollback();}catch{}throw error;}
 }
 console.log('Migração da janela de ponto pronta.');
}finally{await db.close();}
