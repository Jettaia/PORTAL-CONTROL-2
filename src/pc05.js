import crypto from 'node:crypto';
import {withDb,intLiteral,nvarcharLiteral as s} from './auth-db.js';
import {localSupervisorSql,roleSql} from './access-policy.js';
import {hashToken,newToken} from './security.js';
import {PlanningError} from './b3.js';
import {transaction,event,canCompleteReleasedTime} from './pc04.js';

const fail=(message,status=400)=>{throw new PlanningError(message,status);};
const id=value=>{if(!/^[1-9]\d*$/.test(String(value)))fail('IDENTIFICADOR_INVALIDO');try{return intLiteral(value);}catch{fail('IDENTIFICADOR_INVALIDO');}};
const keys=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail('CAMPOS_INVALIDOS');};
const strong=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const hash=(cfg,code)=>{if(!strong(cfg.token))throw Error('PC05 exige chave privada de 256 bits');return crypto.createHmac('sha256',cfg.token).update('PC05:'+code).digest('hex');};
function pairingVerifier(cfg,value){
 if(typeof value!=='string')fail('AUTORIZACAO_TABLET_INVALIDA',401);
 const raw=value.trim();
 // Existing long pairing codes remain valid only within their original five minutes.
 if(strong(raw))return hashToken(raw);
 if(!/^(?:\d{9}|\d{3}-\d{3}-\d{3})$/.test(raw))fail('AUTORIZACAO_TABLET_INVALIDA',401);
 return hash(cfg,'PAIR:'+raw.replaceAll('-',''));
}
async function newPairing(db,cfg){
 for(let attempt=0;attempt<10;attempt++){
  const digits=String(crypto.randomInt(1000000000)).padStart(9,'0'),digest=hash(cfg,'PAIR:'+digits);
  const exists=await db.query(`SELECT TabletId FROM Operacao.TabletPC05 WITH(UPDLOCK,HOLDLOCK) WHERE PareamentoHash='${digest}' AND ExcluidoEmUtc IS NULL AND RevogadoEmUtc IS NULL AND AtivadoEmUtc IS NULL AND PareamentoExpiraEmUtc>SYSUTCDATETIME()`);
  if(!exists.length)return {code:digits.replace(/(\d{3})(\d{3})(\d{3})/,'$1-$2-$3'),hash:digest};
 }
 fail('OPERACAO_OCUPADA',409);
}
const utc=value=>String(value).replace(/Z$/,'')+'Z';
const after=(value,now)=>value&&Date.parse(utc(value))>Date.parse(utc(now));
const future=(now,minutes)=>new Date(Date.parse(utc(now))+minutes*60000).toISOString();
async function time(db){return (await db.query("SELECT CONVERT(varchar(23),SYSUTCDATETIME(),126) AgoraUtc,CONVERT(varchar(19),CAST(SYSUTCDATETIME() AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS datetime2(0)),126) AgoraLocal"))[0];}
const issuerActive=alias=>`EXISTS(SELECT 1 FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${alias}.EmissorId AND u.Ativo=1 AND ((${roleSql('u.UsuarioId','ADMIN')} AND u.Perfil='ADMIN') OR (${roleSql('u.UsuarioId','GESTOR')} OR ${localSupervisorSql('u.UsuarioId')})))`;
const issuerDepotScope=(issuerSql,alias='c')=>`EXISTS(SELECT 1 FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${issuerSql} AND u.Ativo=1 AND ((${roleSql('u.UsuarioId','ADMIN')} AND u.Perfil='ADMIN') OR ((${roleSql('u.UsuarioId','GESTOR')} OR ${localSupervisorSql('u.UsuarioId')}) AND EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito ud WITH(HOLDLOCK) WHERE ud.UsuarioId=${issuerSql} AND ud.DepositoId=${alias}.DepositoId AND ud.RevogadoEmUtc IS NULL))))`;
async function audit(db,actor,entityId,action,details={},entity='TabletPC05'){await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson) VALUES(N'${entity}',${id(entityId)},${s('PC05_'+action,40)},${id(actor)},${s(JSON.stringify(details),'max')})`);}
async function tabletTx(cfg,fn){return withDb(cfg,async db=>{
 await db.query('SET NOCOUNT ON;SET XACT_ABORT ON;SET LOCK_TIMEOUT 5000;SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');await db.beginTransaction();
 try{const lock=(await db.query("DECLARE @r int;EXEC @r=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;SELECT @r R;"))[0];if(!lock||!Number.isInteger(Number(lock.R))||Number(lock.R)<0)fail('OPERACAO_OCUPADA',409);const result=await fn(db,await time(db));await db.commit();return result;}catch(e){try{await db.rollback();}catch{}throw e;}
});}
const dates="CONVERT(varchar(23),t.ExpiraEmUtc,126) ExpiraEmUtc,CONVERT(varchar(23),t.PareamentoExpiraEmUtc,126) PareamentoExpiraEmUtc,t.RevogadoEmUtc,t.AtivadoEmUtc";
// Primary link remains readable by legacy clients; additional links expand it.
const tabletLinks=(alias='t')=>`(SELECT ${alias}.DepositoId DepositoId WHERE ${alias}.DepositoId IS NOT NULL UNION SELECT td.DepositoId FROM Operacao.TabletPC05Deposito td WHERE td.TabletId=${alias}.TabletId)`;
const activeLink=(alias='t')=>`EXISTS(SELECT 1 FROM ${tabletLinks(alias)} links JOIN Cadastro.Deposito f ON f.DepositoId=links.DepositoId WHERE f.Ativo=1)`;
const linkedContract=tablet=>`EXISTS(SELECT 1 FROM Operacao.TabletPC05 tx WHERE tx.TabletId=${id(tablet)} AND EXISTS(SELECT 1 FROM ${tabletLinks('tx')} links JOIN Cadastro.Deposito f ON f.DepositoId=links.DepositoId AND f.Ativo=1 WHERE links.DepositoId=c.DepositoId))`;
function tabletDepots(body){
 keys(body,['nome','depositoId','depositos']);
 if(Object.hasOwn(body,'depositos')&&Object.hasOwn(body,'depositoId'))fail('CAMPOS_INVALIDOS');
 const values=Object.hasOwn(body,'depositos')?body.depositos:[body.depositoId];
 if(!Array.isArray(values)||!values.length||values.length>100)fail('CAMPOS_INVALIDOS');
 const depots=values.map(id);if(new Set(depots.map(String)).size!==depots.length)fail('CAMPOS_INVALIDOS');return depots;
}
async function saveExtraDepots(db,tablet,depots){
 await db.query(`DELETE FROM Operacao.TabletPC05Deposito WHERE TabletId=${id(tablet)}`);
 if(depots.length>1)await db.query(`INSERT Operacao.TabletPC05Deposito(TabletId,DepositoId) VALUES${depots.slice(1).map(d=>'('+id(tablet)+','+d+')').join(',')}`);
}
async function authorizedTablet(db,raw,now){
 if(!strong(raw))fail('AUTORIZACAO_TABLET_INVALIDA',401);
 const t=(await db.query(`SELECT t.TabletId,t.DepositoId,t.EmissorId,t.Falhas,${dates} FROM Operacao.TabletPC05 t WITH(UPDLOCK,HOLDLOCK) WHERE t.ExcluidoEmUtc IS NULL AND t.SessaoHash='${hashToken(raw)}' AND ${issuerActive('t')} AND ${activeLink()}`))[0];
 if(!t||!t.DepositoId||t.RevogadoEmUtc||!t.AtivadoEmUtc||(t.ExpiraEmUtc!==null&&!after(t.ExpiraEmUtc,now.AgoraUtc))||Number(t.Falhas)>=5)fail('AUTORIZACAO_TABLET_INVALIDA',401);return t;
}
function open(row){if(!canCompleteReleasedTime(row)&&(row.Status!=='ABERTA'||row.PagoEmUtc||Number(row.LiberacaoBloqueada)===1))fail('CONTRATACAO_FECHADA',409);if(row.HorarioPendenteId)fail('HORARIOS_PENDENTES_APROVACAO',409);}

export async function issue(){fail('GERACAO_TOKEN_DESATIVADA',410);}
const depotScope=(actor,user,alias='f')=>user.admin?'1=1':`EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito ud WHERE ud.UsuarioId=${id(actor)} AND ud.DepositoId=${alias}.DepositoId AND ud.RevogadoEmUtc IS NULL)`;
const tabletScope=(actor,user)=>user.admin?'1=1':`((t.DepositoId IS NULL AND t.EmissorId=${id(actor)}) OR (t.DepositoId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ${tabletLinks()} links WHERE NOT EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito ud WHERE ud.UsuarioId=${id(actor)} AND ud.DepositoId=links.DepositoId AND ud.RevogadoEmUtc IS NULL))))`;
function tabletName(value){if(typeof value!=='string'||!value.trim()||value.trim().length>80)fail('NOME_INVALIDO');return value.trim();}
async function checkDepot(db,actor,user,depot){if(!(await db.query(`SELECT f.DepositoId FROM Cadastro.Deposito f WITH(HOLDLOCK) WHERE f.DepositoId=${id(depot)} AND f.Ativo=1 AND ${depotScope(actor,user)}`)).length)fail('DEPOSITO_INDISPONIVEL',404);}
async function managedTablet(db,actor,user,tabletId){const r=(await db.query(`SELECT t.TabletId,t.EmissorId,t.DepositoId,t.RevogadoEmUtc FROM Operacao.TabletPC05 t WITH(UPDLOCK,HOLDLOCK) WHERE t.TabletId=${id(tabletId)} AND t.ExcluidoEmUtc IS NULL AND ${tabletScope(actor,user)}`))[0];if(!r)fail('TABLET_INDISPONIVEL',404);return r;}
export async function pair(cfg,actor,session,body){
 const depots=tabletDepots(body),name=tabletName(body.nome),depot=depots[0];
 return transaction(cfg,actor,session,true,async(db,user)=>{
  const now=await time(db),expires=future(now.AgoraUtc,5);for(const value of depots)await checkDepot(db,actor,user,value);const pairing=await newPairing(db,cfg);
  const row=(await db.query(`INSERT Operacao.TabletPC05(Nome,EmissorId,DepositoId,PareamentoHash,PareamentoExpiraEmUtc,ExpiraEmUtc) OUTPUT inserted.TabletId VALUES(${s(name,80)},${id(actor)},${depot},'${pairing.hash}',CONVERT(datetime2(3),${s(expires.slice(0,-1),30)},126),NULL)`))[0];
  if(!row)throw Error('Tablet não persistido');if(depots.length>1)await saveExtraDepots(db,row.TabletId,depots);await audit(db,actor,row.TabletId,'PAREAR',{depositos:depots.map(String)});return {ok:true,tabletId:row.TabletId,pareamento:pairing.code,expiraEmUtc:expires};
 });
}
export async function tablets(cfg,actor){return transaction(cfg,actor,null,false,async(db,user)=>{
 if(!user.operational)fail('PERMISSAO_NEGADA',403);
 const valid=`t.RevogadoEmUtc IS NULL AND t.DepositoId IS NOT NULL AND ${activeLink()} AND t.Falhas<5 AND ${issuerActive('t')} AND (t.ExpiraEmUtc IS NULL OR t.ExpiraEmUtc>SYSUTCDATETIME())`;
 const registros=await db.query(`SELECT t.TabletId,t.Nome,t.DepositoId,f.Nome Deposito,f.CentroCusto,
 CASE WHEN t.RevogadoEmUtc IS NOT NULL THEN 'REVOGADO' WHEN t.DepositoId IS NULL THEN 'SEM_DEPOSITO' WHEN t.Falhas>=5 OR NOT (${activeLink()}) OR NOT (${issuerActive('t')}) THEN 'BLOQUEADO'
 WHEN t.AtivadoEmUtc IS NOT NULL AND t.SessaoHash IS NOT NULL AND (t.ExpiraEmUtc IS NULL OR t.ExpiraEmUtc>SYSUTCDATETIME()) THEN 'ATIVO'
 WHEN t.PareamentoHash IS NOT NULL AND t.PareamentoExpiraEmUtc>SYSUTCDATETIME() THEN 'PENDENTE' ELSE 'CODIGO_EXPIRADO' END Estado,
 CASE WHEN ${valid} AND t.AtivadoEmUtc IS NOT NULL AND t.SessaoHash IS NOT NULL THEN 1 ELSE 0 END Ativo,
 CONVERT(varchar(23),t.CriadoEmUtc,126) CriadoEmUtc,CONVERT(varchar(23),t.AtivadoEmUtc,126) AtivadoEmUtc,
 (SELECT f2.DepositoId,f2.Nome,f2.CentroCusto FROM ${tabletLinks()} links JOIN Cadastro.Deposito f2 ON f2.DepositoId=links.DepositoId ORDER BY f2.Nome FOR JSON PATH) DepositosJson
 FROM Operacao.TabletPC05 t LEFT JOIN Cadastro.Deposito f ON f.DepositoId=t.DepositoId WHERE t.ExcluidoEmUtc IS NULL AND ${tabletScope(actor,user)} ORDER BY t.TabletId DESC`);
 for(const row of registros){row.Depositos=JSON.parse(row.DepositosJson||'[]');delete row.DepositosJson;}
 const depositos=await db.query(`SELECT f.DepositoId,f.Nome,f.CentroCusto FROM Cadastro.Deposito f WHERE f.Ativo=1 AND ${depotScope(actor,user)} ORDER BY f.Nome`);return {registros,depositos};
});}
export async function rePair(cfg,actor,session,tabletId,body){keys(body,[]);id(tabletId);return transaction(cfg,actor,session,true,async(db,user)=>{
 const now=await time(db),r=await managedTablet(db,actor,user,tabletId);if(!r.DepositoId)fail('DEPOSITO_OBRIGATORIO');await checkDepot(db,actor,user,r.DepositoId);const extras=await db.query(`SELECT DepositoId FROM Operacao.TabletPC05Deposito WHERE TabletId=${id(tabletId)}`);for(const extra of extras)await checkDepot(db,actor,user,extra.DepositoId);
 const expires=future(now.AgoraUtc,5),pairing=await newPairing(db,cfg);
 await db.query(`UPDATE Operacao.TabletPC05 SET EmissorId=${id(actor)},SessaoHash=NULL,AtivadoEmUtc=NULL,RevogadoEmUtc=NULL,Falhas=0,ExpiraEmUtc=NULL,PareamentoHash='${pairing.hash}',PareamentoExpiraEmUtc=CONVERT(datetime2(3),${s(expires.slice(0,-1),30)},126) WHERE TabletId=${id(tabletId)}`);
 await audit(db,actor,tabletId,'REPAREAR');return {ok:true,tabletId,pareamento:pairing.code,expiraEmUtc:expires};
});}
export async function updateTablet(cfg,actor,session,tabletId,body){const depots=tabletDepots(body),name=tabletName(body.nome),depot=depots[0];id(tabletId);return transaction(cfg,actor,session,true,async(db,user)=>{
 await time(db);await managedTablet(db,actor,user,tabletId);for(const value of depots)await checkDepot(db,actor,user,value);
 await db.query(`UPDATE Operacao.TabletPC05 SET Nome=${s(name,80)},DepositoId=${depot},SessaoHash=NULL,PareamentoHash=NULL,AtivadoEmUtc=NULL,ExpiraEmUtc=NULL,Falhas=0 WHERE TabletId=${id(tabletId)}`);
 await saveExtraDepots(db,tabletId,depots);await audit(db,actor,tabletId,'CADASTRO',{depositos:depots.map(String)});return {ok:true,tabletId};
});}
export async function revoke(cfg,actor,session,tabletId,body){keys(body,[]);id(tabletId);return transaction(cfg,actor,session,true,async(db,user)=>{
 await time(db);await managedTablet(db,actor,user,tabletId);
 await db.query(`UPDATE Operacao.TabletPC05 SET RevogadoEmUtc=COALESCE(RevogadoEmUtc,SYSUTCDATETIME()),SessaoHash=NULL,PareamentoHash=NULL WHERE TabletId=${id(tabletId)}`);await audit(db,actor,tabletId,'REVOGAR');return {ok:true};
});}
export async function deleteTablet(cfg,actor,session,tabletId,body){keys(body,[]);id(tabletId);return transaction(cfg,actor,session,true,async(db,user)=>{
 if(!user.admin&&!user.coordinator)fail('SOMENTE_ADM',403);
 const row=await managedTablet(db,actor,user,tabletId);
 await db.query(`UPDATE Operacao.TabletPC05 SET ExcluidoEmUtc=SYSUTCDATETIME(),RevogadoEmUtc=COALESCE(RevogadoEmUtc,SYSUTCDATETIME()),SessaoHash=NULL,PareamentoHash=NULL WHERE TabletId=${id(tabletId)} AND ExcluidoEmUtc IS NULL`);
 await audit(db,actor,tabletId,'EXCLUIR',{revogadoNaExclusao:!row.RevogadoEmUtc});return {ok:true};
});}
const linkEntity='LinkApontamentoPC05';
const deriveDepotLink=(cfg,depot,seed)=>hash(cfg,'LINK_APONTAMENTO:'+depot+':'+seed);
const depotLinkUrl=(cfg,raw)=>`${cfg.production?'/prestadores':cfg.basePath||''}/tablet-pc05.html#chave=${raw}`;

export function listDepotLinks(cfg,actor){
 return transaction(cfg,actor,null,false,async(db,user)=>{
  if(!user.operational)fail('PERMISSAO_NEGADA',403);
  const depositos=await db.query(`SELECT f.DepositoId,f.Nome,f.CentroCusto,
   CASE WHEN l.ChaveHash IS NOT NULL THEN 1 ELSE 0 END LinkEmitido,
   CASE WHEN l.ChaveHash IS NOT NULL AND ${issuerDepotScope('l.EmissorId','f')} THEN 1 ELSE 0 END LinkAtivo
   FROM Cadastro.Deposito f LEFT JOIN Operacao.LinkApontamentoPC05 l ON l.DepositoId=f.DepositoId
   WHERE f.Ativo=1 AND ${depotScope(actor,user)} ORDER BY f.Nome`);
  return {depositos:depositos.map(row=>({...row,LinkEmitido:Number(row.LinkEmitido)===1,LinkAtivo:Number(row.LinkAtivo)===1}))};
 });
}

export function readDepotLink(cfg,actor,session,depotId,body){
 keys(body,[]);
 const depot=id(depotId);
 return transaction(cfg,actor,session,true,async(db,user)=>{
  await checkDepot(db,actor,user,depot);
  const row=(await db.query(`SELECT l.SementeChave,l.ChaveHash FROM Operacao.LinkApontamentoPC05 l
   WHERE l.DepositoId=${depot} AND l.ChaveHash IS NOT NULL AND ${issuerDepotScope('l.EmissorId','l')}`))[0];
  if(!row)fail('LINK_APONTAMENTO_INDISPONIVEL',404);
  // A legacy hash or an installation key change cannot recover the published address.
  const raw=strong(row.SementeChave)?deriveDepotLink(cfg,depot,row.SementeChave):null;
  return {ok:true,link:raw&&hashToken(raw)===row.ChaveHash?depotLinkUrl(cfg,raw):null};
 });
}

export function changeDepotLink(cfg,actor,session,depotId,body,generate){
 keys(body,[]);
 const depot=id(depotId);
 return transaction(cfg,actor,session,true,async(db,user)=>{
  await checkDepot(db,actor,user,depot);
  if(!generate){
   const changed=await db.query(`UPDATE Operacao.LinkApontamentoPC05 SET ChaveHash=NULL,SementeChave=NULL,Falhas=0,JanelaFalhasEmUtc=NULL
    OUTPUT inserted.DepositoId WHERE DepositoId=${depot} AND ChaveHash IS NOT NULL`);
   if(changed.length)await audit(db,actor,depot,'LINK_REVOGAR',{},linkEntity);
   return {ok:true};
  }
  const seed=newToken(),raw=deriveDepotLink(cfg,depot,seed),digest=hashToken(raw);
  await db.query(`UPDATE Operacao.LinkApontamentoPC05 SET EmissorId=${id(actor)},ChaveHash='${digest}',SementeChave='${seed}',Falhas=0,JanelaFalhasEmUtc=NULL WHERE DepositoId=${depot};
   IF @@ROWCOUNT=0 INSERT Operacao.LinkApontamentoPC05(DepositoId,EmissorId,ChaveHash,SementeChave) VALUES(${depot},${id(actor)},'${digest}','${seed}');`);
  await audit(db,actor,depot,'LINK_GERAR',{},linkEntity);
  return {ok:true,link:depotLinkUrl(cfg,raw)};
 });
}

async function authorizedDepotLink(db,raw,forUpdate){
 const row=(await db.query(`SELECT l.DepositoId,l.EmissorId,
  CASE WHEN l.JanelaFalhasEmUtc>DATEADD(second,-60,SYSUTCDATETIME()) THEN l.Falhas ELSE 0 END Falhas
  FROM Operacao.LinkApontamentoPC05 l ${forUpdate?'WITH(UPDLOCK,HOLDLOCK)':''}
  JOIN Cadastro.Deposito f ON f.DepositoId=l.DepositoId AND f.Ativo=1
  WHERE l.ChaveHash='${hashToken(raw)}' AND ${issuerDepotScope('l.EmissorId','l')}`))[0];
 if(!row)fail('LINK_APONTAMENTO_INVALIDO',401);
 return row;
}

export function statusDepotLink(cfg,raw){
 if(!strong(raw))fail('LINK_APONTAMENTO_INVALIDO',401);
 return withDb(cfg,async db=>{await authorizedDepotLink(db,raw,false);return {ok:true};});
}

export function consumeDepotLink(cfg,raw,body){
 if(!strong(raw))fail('LINK_APONTAMENTO_INVALIDO',401);
 return consumePoint(cfg,raw,body,true);
}

export async function activate(cfg,body){keys(body,['pareamento']);const pairingHash=pairingVerifier(cfg,body.pareamento);return tabletTx(cfg,async(db,now)=>{
 const r=(await db.query(`SELECT t.TabletId,t.DepositoId,t.EmissorId,t.Falhas,${dates} FROM Operacao.TabletPC05 t WITH(UPDLOCK,HOLDLOCK) WHERE t.ExcluidoEmUtc IS NULL AND t.PareamentoHash='${pairingHash}' AND ${issuerActive('t')} AND ${activeLink()}`))[0];
 if(!r||!r.DepositoId||r.RevogadoEmUtc||r.AtivadoEmUtc||!after(r.PareamentoExpiraEmUtc,now.AgoraUtc)||(r.ExpiraEmUtc!==null&&!after(r.ExpiraEmUtc,now.AgoraUtc)))fail('AUTORIZACAO_TABLET_INVALIDA',401);
 const raw=newToken();await db.query(`UPDATE Operacao.TabletPC05 SET SessaoHash='${hashToken(raw)}',PareamentoHash=NULL,AtivadoEmUtc=SYSUTCDATETIME(),ExpiraEmUtc=NULL WHERE TabletId=${id(r.TabletId)}`);await audit(db,r.EmissorId,r.TabletId,'HABILITAR');return {token:raw};
});}
export async function status(cfg,raw){return tabletTx(cfg,async(db,now)=>{await authorizedTablet(db,raw,now);return {ok:true};});}

export function consume(cfg,raw,body){
 return consumePoint(cfg,raw,body,false);
}

const pointWindowSeconds=3600;
const pointConfirmationSeconds=120;
const pointTypes={ENTRADA:'Entrada',SAIDA:'Saida'};
const localMillis=value=>Date.parse(utc(value));
const nearPoint=(now,planned)=>Math.abs(localMillis(now)-localMillis(planned))<=pointWindowSeconds*1000;
const acceptedPoint=tipo=>({ok:true,mensagem:'Token aceito',...(tipo?{tipo}:{})});

async function consumePoint(cfg,raw,body,byDepotLink){
 keys(body,['codigo','requisicaoId','tipo']);
 const {requisicaoId,tipo:confirmedType}=body;
 if(requisicaoId!==undefined&&(typeof requisicaoId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requisicaoId)))fail('CAMPOS_INVALIDOS');
 if(confirmedType!==undefined&&(!requisicaoId||typeof confirmedType!=='string'||!Object.hasOwn(pointTypes,confirmedType)))fail('CAMPOS_INVALIDOS');
 return tabletTx(cfg,async(db,now)=>{
  const t=byDepotLink?await authorizedDepotLink(db,raw,true):await authorizedTablet(db,raw,now);
  const entity=byDepotLink?linkEntity:'TabletPC05',pointId=id(byDepotLink?t.DepositoId:t.TabletId);
  const pointScope=byDepotLink?`c.DepositoId=${pointId}`:linkedContract(pointId);
  const failures=Number(t.Falhas);
  if(byDepotLink&&failures>=10)fail('TENTATIVAS_EXCEDIDAS',429);
  const deny=async()=>{
   if(byDepotLink){
    await db.query(`UPDATE Operacao.LinkApontamentoPC05 SET Falhas=${failures+1}${failures===0?',JanelaFalhasEmUtc=SYSUTCDATETIME()':''} WHERE DepositoId=${pointId}`);
    return failures===9?{erro:'TENTATIVAS_EXCEDIDAS',status:429}:{erro:'TOKEN_INVALIDO',status:409};
   }
   await db.query(`UPDATE Operacao.TabletPC05 SET Falhas=Falhas+1 WHERE TabletId=${pointId}`);
   return failures>=4?{erro:'TABLET_BLOQUEADO',status:401}:{erro:'TOKEN_INVALIDO',status:409};
  };
  if(typeof body.codigo!=='string'||!/^\d{4}$/.test(body.codigo))return deny();
  const codigoHash=hash(cfg,body.codigo);
  const auditPoint=tipo=>requisicaoId&&audit(db,t.EmissorId,pointId,'APONTAR',{codigoHash,requisicaoId,tipo},entity);
  // Replays are scoped to the point and cannot become an exit.
  let pending;
  if(requisicaoId){
   const previous=(await db.query(`SELECT TOP(1) a.Acao,a.DetalhesJson FROM Seguranca.Auditoria a WITH(HOLDLOCK)
    WHERE a.Entidade=N'${entity}' AND a.EntidadeId=${pointId} AND a.Acao IN(N'PC05_APONTAR',N'PC05_CONFIRMAR_TIPO')
    AND JSON_VALUE(a.DetalhesJson,'$.requisicaoId')=${s(requisicaoId,36)} ORDER BY a.AuditoriaId DESC`))[0];
   if(previous){
    const details=JSON.parse(previous.DetalhesJson);
    if(details.codigoHash!==codigoHash)return deny();
    if(previous.Acao==='PC05_APONTAR')return acceptedPoint(details.tipo);
    if(localMillis(now.AgoraUtc)-localMillis(details.instanteUtc)>=pointConfirmationSeconds*1000)fail('CONFIRMACAO_PONTO_EXPIRADA',409);
    pending=details;
   }
  }
  if(confirmedType&&!pending)fail('CONFIRMACAO_PONTO_EXPIRADA',409);
  // Use the instant the code was first submitted, including across a shift boundary.
  const horarioLocal=pending?.horarioLocal||now.AgoraLocal,instanteUtc=pending?.instanteUtc||now.AgoraUtc;
  const local=`CONVERT(datetime2(0),${s(horarioLocal,30)},126)`,day=`CONVERT(date,${local})`;
  const cpf="REPLACE(REPLACE(REPLACE(p.CPF,'.',''),'-',''),' ','')";
  const openTime=cfg.fin01===true&&cfg.pontoAposLiberacao===true;
  const openRelease=openTime?" OR (c.Status='LIBERADA' AND c.VersaoLiberacaoSemPonto IS NOT NULL)":'';
  const matches=await db.query(`SELECT TOP(2) c.ContratacaoId,c.Versao,c.Status,c.PagoEmUtc,c.LiberacaoBloqueada,c.EntradaOrigem,c.SaidaOrigem,
   CONVERT(varchar(19),c.InicioPrevisto,126) InicioPrevisto,CONVERT(varchar(19),c.FimPrevisto,126) FimPrevisto,
   CONVERT(varchar(19),c.EntradaReal,126) EntradaReal,CONVERT(varchar(19),c.SaidaReal,126) SaidaReal${openTime?',c.VersaoLiberacaoSemPonto':''}
   FROM Operacao.Contratacao c WITH(UPDLOCK,HOLDLOCK) JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId
   WHERE LEFT(${cpf},4)=${s(body.codigo,4)} AND LEN(${cpf})=11
   AND ((c.Status='ABERTA' AND c.PagoEmUtc IS NULL AND c.LiberacaoBloqueada=0)${openRelease})
   AND (c.EntradaReal IS NULL OR c.SaidaReal IS NULL)
   AND c.DataServico BETWEEN DATEADD(day,-2,${day}) AND DATEADD(day,1,${day})
   AND (c.DataServico=${day} OR CONVERT(date,c.FimPrevisto)=${day}
    OR (DATEDIFF_BIG(second,c.InicioPrevisto,${local})>=-${pointWindowSeconds} AND DATEDIFF_BIG(second,c.FimPrevisto,${local})<=${pointWindowSeconds})
    OR (c.DataServico=DATEADD(day,-1,${day}) AND c.EntradaReal<=${local}))
   ${pending?`AND c.ContratacaoId=${id(pending.contratacaoId)} AND c.Versao=${id(pending.versao)}`:''}
   AND ${pointScope} AND ${issuerDepotScope(id(t.EmissorId))}
   AND NOT EXISTS(SELECT 1 FROM Operacao.ContratacaoHorarioSolicitacao hs WITH(HOLDLOCK) WHERE hs.ContratacaoId=c.ContratacaoId AND hs.Status='PENDENTE')
   ORDER BY c.ContratacaoId`);
  // A shared prefix never chooses a person arbitrarily or creates another code.
  if(pending&&matches.length!==1)fail('CONFIRMACAO_PONTO_EXPIRADA',409);
  if(matches.length!==1)return deny();const r=matches[0];open(r);
  const options=[];
  if(!r.EntradaReal&&(!r.SaidaReal||horarioLocal<r.SaidaReal))options.push('ENTRADA');
  if(!r.SaidaReal&&(!r.EntradaReal||horarioLocal>r.EntradaReal))options.push('SAIDA');
  const nearEntry=nearPoint(horarioLocal,r.InicioPrevisto),nearExit=nearPoint(horarioLocal,r.FimPrevisto);
  const suggested=nearEntry===nearExit?null:nearEntry?'ENTRADA':'SAIDA';
  let tipo=confirmedType;
  if(tipo&&!options.includes(tipo))fail('TIPO_PONTO_INDISPONIVEL',409);
  if(!tipo&&!pending){
   // A rapid retry at either terminal acknowledges the recent punch.
   for(const [kind,field] of Object.entries(pointTypes)){
    const elapsed=localMillis(horarioLocal)-localMillis(r[field+'Real']);
    if(r[field+'Origem']==='TOKEN'&&elapsed>=0&&elapsed<10000){
     await auditPoint(kind);
     return acceptedPoint(kind);
    }
   }
   if(options.includes(suggested))tipo=suggested;
  }
  if(!tipo){
   if(!options.length)fail('TIPO_PONTO_INDISPONIVEL',409);
   const request=requisicaoId||crypto.randomUUID();
   if(!pending)await audit(db,t.EmissorId,pointId,'CONFIRMAR_TIPO',{
    codigoHash,requisicaoId:request,contratacaoId:String(r.ContratacaoId),versao:r.Versao,horarioLocal,instanteUtc
   },entity);
   return {confirmarTipo:true,requisicaoId:request,opcoes:options};
  }
  const field=pointTypes[tipo];
  await db.query(`UPDATE Operacao.Contratacao SET ${field}Real=${local},${field}Origem='TOKEN',Versao=Versao+1 WHERE ContratacaoId=${id(r.ContratacaoId)}`);
  await event(db,t.EmissorId,r.ContratacaoId,'TOKEN_USAR',{tipo,identificacao:'CPF_FIXO',codigoHash,requisicaoId:requisicaoId||null,...(byDepotLink?{depositoId:pointId}:{tabletId:pointId}),habilitadoPor:String(t.EmissorId),instanteUtc:utc(instanteUtc),horarioLocal});
  await auditPoint(tipo);
  return acceptedPoint(tipo);
 });
}
