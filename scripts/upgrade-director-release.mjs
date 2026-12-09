import fs from 'node:fs';
import {targetGuard} from '../pilot-local/build-schema.mjs';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify} from '../pilot-local/recovery.mjs';
import {directorReleaseReady,pilotConfig} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const config=JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json',import.meta.url),'utf8'));
const cfg=pilotConfig(config);
if(!/^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i.test(cfg.server)||!cfg.pc04)throw Error('A migração exige o piloto local com Contratações habilitadas.');

const db=await connectPilot(cfg.database,cfg.server);
try{
 await verifyPilotDatabase(cfg,db);
 if(!await directorReleaseReady(db)){
  await backupAndVerify(config);
  await db.beginTransaction();
  try{
   for(const file of ['director-release.sql','early-release-outcome.sql']){
    const sql=fs.readFileSync(new URL('../pilot-local/'+file,import.meta.url),'utf8')
     .replace('/*PILOT_GUARD*/',`IF NOT (${targetGuard}) THROW 55900,N'Destino do piloto recusado',1;`);
    for(const batch of sql.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
   }
   if(!await directorReleaseReady(db))throw Error('Esquema de liberação antecipada incompleto.');
   await db.commit();
  }catch(error){try{await db.rollback();}catch{}throw error;}
 }
 console.log('Migração de Diretor e liberação antecipada pronta.');
}finally{await db.close();}
