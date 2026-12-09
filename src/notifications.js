import {withDb,intLiteral as n} from './auth-db.js';
import {roleSql} from './access-policy.js';
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
function key(value){const match=/^([1-9]\d*)-(SOLICITACAO|RESULTADO|LIBERACAO|LIBERACAO_RESULTADO)$/.exec(value||'');if(!match)fail('IDENTIFICADOR_INVALIDO');try{return {id:n(match[1]),type:match[2]};}catch{fail('IDENTIFICADOR_INVALIDO');}}
async function context(db,actor){
 const uid=n(actor),u=(await db.query(`SELECT CASE WHEN u.Perfil='ADMIN' AND ${roleSql(uid,'ADMIN')} THEN 1 ELSE 0 END Adm,CASE WHEN ${roleSql(uid,'DIRETOR')} THEN 1 ELSE 0 END Diretor,CASE WHEN ${roleSql(uid,'COORDENADOR')} THEN 1 ELSE 0 END Coordenador,CASE WHEN ${roleSql(uid,'GESTOR')} THEN 1 ELSE 0 END Gestor FROM Seguranca.Usuario u WHERE u.UsuarioId=${uid} AND u.Ativo=1`))[0];
 const yes=v=>v===true||Number(v)===1;
 if(!u||![u.Adm,u.Diretor,u.Coordenador,u.Gestor].some(yes))fail('PERMISSAO_NEGADA',403);
 const global=yes(u.Adm)||yes(u.Diretor);
 const scope=global?'1=1':`EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito uf WHERE uf.UsuarioId=${uid} AND uf.DepositoId=c.DepositoId AND uf.RevogadoEmUtc IS NULL)`;
 return {uid,scope,global,supervisor:global||yes(u.Coordenador)};
}
function source({uid,scope,global,supervisor}){return `WITH Avisos AS (
 SELECT hs.SolicitacaoId,c.ContratacaoId,c.Numero,p.Nome Prestador,d.Nome Deposito,u.Nome Solicitante,hs.Status,hs.Motivo,
 CONVERT(varchar(16),hs.EntradaReal,126) EntradaReal,CONVERT(varchar(16),hs.SaidaReal,126) SaidaReal,
 k.Tipo,CASE WHEN k.Tipo='SOLICITACAO' THEN hs.CriadoEmUtc ELSE hs.DecididoEmUtc END EventoEmUtc,
 CASE WHEN l.UsuarioId IS NULL THEN 0 ELSE 1 END Lida
 FROM Operacao.ContratacaoHorarioSolicitacao hs
 JOIN Operacao.Contratacao c ON c.ContratacaoId=hs.ContratacaoId
 JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId
 JOIN Cadastro.Deposito d ON d.DepositoId=c.DepositoId
 JOIN Seguranca.Usuario u ON u.UsuarioId=hs.SolicitanteId
 CROSS JOIN (VALUES('SOLICITACAO'),('RESULTADO')) k(Tipo)
 LEFT JOIN Seguranca.NotificacaoLeitura l ON l.UsuarioId=${uid} AND l.SolicitacaoId=hs.SolicitacaoId AND l.Tipo=k.Tipo
 WHERE ${scope} AND ((k.Tipo='SOLICITACAO' AND ${supervisor?'1=1':'1=0'}) OR (k.Tipo='RESULTADO' AND hs.SolicitanteId=${uid} AND hs.Status IN('APROVADA','NEGADA','CANCELADA')))
 UNION ALL
 SELECT la.SolicitacaoId,c.ContratacaoId,c.Numero,p.Nome,d.Nome,u.Nome,la.Status,la.Motivo,NULL,NULL,
 k.Tipo,CASE WHEN k.Tipo='LIBERACAO' THEN la.CriadoEmUtc ELSE la.DecididoEmUtc END,
 CASE WHEN l.UsuarioId IS NULL AND resultado.UsuarioId IS NULL THEN 0 ELSE 1 END
 FROM Operacao.ContratacaoLiberacaoAntecipada la
 JOIN Operacao.Contratacao c ON c.ContratacaoId=la.ContratacaoId
 JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId
 JOIN Cadastro.Deposito d ON d.DepositoId=c.DepositoId
 JOIN Seguranca.Usuario u ON u.UsuarioId=la.SolicitanteId
 CROSS JOIN (VALUES('LIBERACAO'),('LIBERACAO_RESULTADO')) k(Tipo)
 LEFT JOIN Seguranca.NotificacaoLiberacaoLeitura l ON k.Tipo='LIBERACAO' AND l.UsuarioId=${uid} AND l.SolicitacaoId=la.SolicitacaoId
 LEFT JOIN Seguranca.NotificacaoLiberacaoResultadoLeitura resultado ON k.Tipo='LIBERACAO_RESULTADO' AND resultado.UsuarioId=${uid} AND resultado.SolicitacaoId=la.SolicitacaoId
 WHERE (k.Tipo='LIBERACAO' AND ${global?'1=1':'1=0'} AND (la.Status<>'PENDENTE' OR (c.Status='ABERTA' AND c.Versao=la.VersaoContratacao AND DATEADD(hour,5,c.CriadoEmUtc)>SYSUTCDATETIME())))
 OR (k.Tipo='LIBERACAO_RESULTADO' AND la.SolicitanteId=${uid} AND la.Status IN('APROVADA','NEGADA') AND ${scope})
 ) `;}
async function transaction(cfg,actor,fn){return withDb(cfg,async db=>{
 await db.query('SET XACT_ABORT ON;SET LOCK_TIMEOUT 5000;SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');await db.beginTransaction();
 try{const result=await fn(db,await context(db,actor));await db.commit();return result;}catch(e){try{await db.rollback();}catch{}throw e;}
});}
export async function list(cfg,actor,before){
 const cursor=before===undefined?null:key(before);
 return transaction(cfg,actor,async(db,ctx)=>{
  const cte=source(ctx),count=(await db.query(cte+'SELECT COUNT_BIG(*) NaoLidas FROM Avisos WHERE Lida=0'))[0];
  const boundary=cursor?` WHERE EXISTS(SELECT 1 FROM Avisos b WHERE b.SolicitacaoId=${cursor.id} AND b.Tipo='${cursor.type}' AND (a.EventoEmUtc<b.EventoEmUtc OR (a.EventoEmUtc=b.EventoEmUtc AND (a.SolicitacaoId<b.SolicitacaoId OR (a.SolicitacaoId=b.SolicitacaoId AND a.Tipo<b.Tipo)))))`:'';
  const rows=await db.query(cte+`SELECT TOP(31) a.*,CONVERT(varchar(23),a.EventoEmUtc,126) CriadoEmUtc FROM Avisos a${boundary} ORDER BY a.EventoEmUtc DESC,a.SolicitacaoId DESC,a.Tipo DESC`);
  const registros=rows.slice(0,30).map(r=>({...r,Id:String(r.SolicitacaoId)+'-'+r.Tipo,Lida:Number(r.Lida)===1}));
  return {registros,naoLidas:Number(count?.NaoLidas||0),proximaPagina:rows.length>30?registros.at(-1).Id:null};
 });
}
export async function markRead(cfg,actor,value,body){
 const item=key(value);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)fail('CAMPOS_INVALIDOS');
 return transaction(cfg,actor,async(db,ctx)=>{
  const visible=await db.query(source(ctx)+`SELECT SolicitacaoId FROM Avisos WHERE SolicitacaoId=${item.id} AND Tipo='${item.type}'`);
  if(!visible.length)fail('NOTIFICACAO_INDISPONIVEL',404);
  const releaseTable=item.type==='LIBERACAO'?'Seguranca.NotificacaoLiberacaoLeitura':item.type==='LIBERACAO_RESULTADO'?'Seguranca.NotificacaoLiberacaoResultadoLeitura':null;
  if(releaseTable)await db.query(`INSERT ${releaseTable}(UsuarioId,SolicitacaoId) SELECT ${ctx.uid},${item.id} WHERE NOT EXISTS(SELECT 1 FROM ${releaseTable} WITH(UPDLOCK,HOLDLOCK) WHERE UsuarioId=${ctx.uid} AND SolicitacaoId=${item.id})`);
  else await db.query(`INSERT Seguranca.NotificacaoLeitura(UsuarioId,SolicitacaoId,Tipo) SELECT ${ctx.uid},${item.id},'${item.type}' WHERE NOT EXISTS(SELECT 1 FROM Seguranca.NotificacaoLeitura WITH(UPDLOCK,HOLDLOCK) WHERE UsuarioId=${ctx.uid} AND SolicitacaoId=${item.id} AND Tipo='${item.type}')`);
  return {ok:true};
 });
}
