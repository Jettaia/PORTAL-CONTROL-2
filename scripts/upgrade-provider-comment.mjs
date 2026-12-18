import fs from 'node:fs';
import crypto from 'node:crypto';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify} from '../pilot-local/recovery.mjs';
import {pilotConfig,providerCommentsReady} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const privateConfig=JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json',import.meta.url),'utf8'));
const cfg=pilotConfig(privateConfig);
if(!/^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i.test(cfg.server)||!cfg.pc03)throw Error('A atualização exige o piloto local com Prestadores habilitado.');

const file='56-provider-comment.sql';
const manifest=JSON.parse(fs.readFileSync(new URL('../pilot-local/sql/manifest.json',import.meta.url),'utf8'));
const sql=fs.readFileSync(new URL('../pilot-local/sql/'+file,import.meta.url),'utf8');
if(crypto.createHash('sha256').update(sql).digest('hex')!==manifest.files.find(item=>item.file===file)?.sha256)throw Error('Integridade da migração divergente.');

const db=await connectPilot(cfg.database,cfg.server);
try{
 await verifyPilotDatabase(cfg,db);
 if(!await providerCommentsReady(cfg,db)){
  await backupAndVerify(privateConfig);
  await db.beginTransaction();
  try{
   await db.query("DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource='JettaControl.PC03',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000; IF @r<0 THROW 55991,N'Prestadores ocupados',1;");
   for(const batch of sql.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
   if(!await providerCommentsReady(cfg,db))throw Error('A tabela de comentários não foi criada.');
   await db.commit();
  }catch(error){await db.rollback();throw error;}
 }
 console.log('Comentários de prestador disponíveis no banco do piloto local.');
}finally{await db.close();}
