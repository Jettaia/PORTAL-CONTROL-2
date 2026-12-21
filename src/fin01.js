import {financeTransaction,receiptCompatible,receiptScope,receiptEligible,canIssueReceipt} from './fin02.js';
import {intLiteral as n} from './auth-db.js';
import {PlanningError} from './b3.js';

const fail=(message,status=400)=>{throw new PlanningError(message,status);};
function id(value){if(!['string','number','bigint'].includes(typeof value)||! /^[1-9]\d*$/.test(String(value)))fail('IDENTIFICADOR_INVALIDO');try{return n(value);}catch{fail('IDENTIFICADOR_INVALIDO');}}
function day(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'2000-01-01'||value>'9998-12-31')fail('DATA_INVALIDA');
 const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)fail('DATA_INVALIDA');return value;
}
const scope=receiptScope;
const estimate="c.Status='ABERTA' AND c.PreLiberada=1";
const planned='PRE_LIBERADAS_E_AGUARDANDO_PAGAMENTO';
const states={
 PRE_LIBERADO:'Pré-liberado',AGUARDANDO_PAGAMENTO:'Aguardando pagamento',RECIBO_GERADO:'Recibo gerado',PAGO:'Pago',
 [planned]:'Pré-liberadas e aguardando pagamento'
};
// Legacy PagoEmUtc alone never establishes settlement in the rebuilt flow.
const state=`CAST(CASE WHEN ${estimate} THEN 'PRE_LIBERADO' WHEN b.BaixaId IS NOT NULL THEN 'PAGO' WHEN r.ReciboId IS NULL THEN 'AGUARDANDO_PAGAMENTO' ELSE 'RECIBO_GERADO' END AS varchar(30))`;
const eligible=`((${estimate}) OR (${receiptEligible}))`;
const joins=` JOIN Cadastro.Deposito d ON d.DepositoId=c.DepositoId
 JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId
 JOIN Cadastro.TipoServico t ON t.TipoServicoId=c.TipoServicoId
 JOIN Seguranca.Usuario g ON g.UsuarioId=c.GestorResponsavelId
 LEFT JOIN Seguranca.Usuario l ON l.UsuarioId=c.ConferidoPor
 LEFT JOIN Financeiro.ContratacaoRecibo r ON r.ContratacaoId=c.ContratacaoId AND c.Status='LIBERADA'
 LEFT JOIN Financeiro.ContratacaoBaixa b ON b.ContratacaoId=c.ContratacaoId AND c.Status='LIBERADA' AND b.DesfeitoEmUtc IS NULL`;
const columns=`c.ContratacaoId,c.Numero,c.DepositoId,c.PrestadorId,c.TipoServicoId,c.Versao,
 d.Nome Deposito,d.CentroCusto,d.Cidade,d.Estado,p.Nome Prestador,t.Nome Tipo,g.Nome GestorResponsavel,c.ConferidoPor,l.Nome LiberadoPor,
 CONVERT(varchar(10),c.DataServico,23) DataServico,CONVERT(varchar(40),c.ValorLiberado) ValorLiberado,
 CONVERT(varchar(40),CASE WHEN ${estimate} THEN c.Valor ELSE c.ValorLiberado END) ValorExibido,
 CONVERT(varchar(27),c.LiberadoEmUtc,126) LiberadoEmUtc,${state} Situacao,r.ReciboId,CONVERT(varchar(10),r.DataEmissao,23) DataEmissao,CAST(CASE WHEN ${receiptCompatible} THEN 1 ELSE 0 END AS bit) ReciboCompativel`;
function selectedCustomers(cfg){
 if(!cfg.contratacaoContexto)return "N'[]'";
 const links=`SELECT ContratacaoId,ClienteId FROM Operacao.ContratacaoContexto
  ${cfg.contratacaoClientesMultiplos?'UNION SELECT ContratacaoId,ClienteId FROM Operacao.ContratacaoCliente':''}`;
 return `(SELECT cliente.Nome FROM (${links}) vinculo
  JOIN Cadastro.Cliente cliente ON cliente.ClienteId=vinculo.ClienteId
  WHERE vinculo.ContratacaoId=c.ContratacaoId ORDER BY cliente.Nome,cliente.ClienteId FOR JSON PATH)`;
}
const queueColumns=cfg=>`${columns},${selectedCustomers(cfg)} ClientesJson`;
const queueRow=({ClientesJson,...row})=>({...row,Clientes:JSON.parse(ClientesJson||'[]')});
function cursor(raw){
 if(typeof raw!=='string'||raw.length>200||! /^[A-Za-z0-9_-]+$/.test(raw))fail('CURSOR_INVALIDO');
 let parsed;try{parsed=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));}catch{fail('CURSOR_INVALIDO');}
 if(!Array.isArray(parsed)||parsed.length!==3||parsed[0]!=='numero')fail('CURSOR_INVALIDO');
 return [id(parsed[1]),id(parsed[2])];
}
function filters(q){
 const allowed=['situacao','depositoId','prestadorId','inicio','fim','numero','cursor'];
 if(!q||Object.keys(q).some(k=>!allowed.includes(k)||typeof q[k]!=='string'))fail('FILTRO_INVALIDO');
 const where=[];
 for(const [key,column] of [['depositoId','DepositoId'],['prestadorId','PrestadorId'],['numero','Numero']])if(q[key])where.push(`c.${column}=${id(q[key])}`);
 if(q.situacao){
  if(!Object.hasOwn(states,q.situacao))fail('SITUACAO_INVALIDA');
  where.push(q.situacao===planned?`${state} IN('PRE_LIBERADO','AGUARDANDO_PAGAMENTO')`:`${state}='${q.situacao}'`);
 }
 if(q.inicio)where.push(`c.DataServico>='${day(q.inicio)}'`);if(q.fim)where.push(`c.DataServico<='${day(q.fim)}'`);
 if(q.inicio&&q.fim&&q.inicio>q.fim)fail('PERIODO_INVALIDO');
 if(q.cursor){const [numero,key]=cursor(q.cursor);where.push(`(c.Numero>${numero} OR (c.Numero=${numero} AND c.ContratacaoId>${key}))`);}
 return where;
}
// GET /api/financeiro/contratacoes: 100 rows, contract number ASC + ID ASC.
// Keep the same filters when sending opaque proximaPagina as cursor.
export async function list(cfg,actor,q={}){
 const predicates=filters(q);return financeTransaction(cfg,actor,async(db,user)=>{
  const rows=await db.query(`SELECT TOP(101) ${queueColumns(cfg)} FROM Operacao.Contratacao c${joins} WHERE ${[eligible,scope(actor,user),...predicates].join(' AND ')} ORDER BY c.Numero,c.ContratacaoId`);
  const registros=rows.slice(0,100).map(queueRow),last=registros.at(-1);
  return {registros,proximaPagina:rows.length>100?Buffer.from(JSON.stringify(['numero',String(last.Numero),String(last.ContratacaoId)])).toString('base64url'):null,podeOperar:canIssueReceipt(user),podeEmitirRecibo:canIssueReceipt(user)};
 });
}
// A single consistent read uses the same eligibility, access and ordering as the queue.
// The paging cursor is deliberately not an export filter.
export async function exportData(cfg,actor,q={},maxRows=100000){
 if(q&&Object.hasOwn(q,'cursor'))fail('FILTRO_INVALIDO');
 const predicates=filters(q);if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)fail('LIMITE_INVALIDO');
 return financeTransaction(cfg,actor,async(db,user)=>{
  const where=[eligible,scope(actor,user),...predicates].join(' AND ');
  const rows=await db.query(`SELECT TOP(${maxRows+1}) ${queueColumns(cfg)} FROM Operacao.Contratacao c${joins} WHERE ${where} ORDER BY c.Numero,c.ContratacaoId`);
  if(rows.length>maxRows)fail('EXPORTACAO_MUITOS_REGISTROS',413);
  const registros=rows.map(queueRow);
  const used=Object.fromEntries(Object.entries(q).filter(([,value])=>value));
  // Names are selected only through the authorized financial view; foreign IDs reveal no labels.
  let depotName,providerName;
  if(q.depositoId)depotName=(await db.query(`SELECT TOP(1) d.Nome FROM Operacao.Contratacao c${joins} WHERE ${where}`))[0]?.Nome;
  if(q.prestadorId)providerName=(await db.query(`SELECT TOP(1) p.Nome FROM Operacao.Contratacao c${joins} WHERE ${where}`))[0]?.Nome;
  const names={numero:'Número',depositoId:'Depósito',prestadorId:'Prestador',inicio:'Serviço desde',fim:'Serviço até',situacao:'Situação'};
  const filtrosTexto=Object.entries(used).map(([key,value])=>names[key]+': '+(key==='depositoId'?(depotName||'ID '+value):key==='prestadorId'?(providerName||'ID '+value):key==='situacao'?states[value]:['inicio','fim'].includes(key)?value.split('-').reverse().join('/'):value)).join('; ')||'Todos os registros autorizados, sem filtros adicionais';
  const cents=registros.reduce((sum,row)=>sum+BigInt(String(row.ValorExibido??row.ValorLiberado).replace('.','')),0n),total=String(cents/100n)+'.'+String(cents%100n).padStart(2,'0');
  const instant=cfg.exportNow?cfg.exportNow():new Date(),geradoEmUtc=instant.toISOString(),geradoEm=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(instant)+' (Brasília)';
  return {registros,filtros:used,filtrosTexto,geradoEmUtc,geradoEm,quantidade:registros.length,total};
 });
}
// GET /api/financeiro/contratacoes/:ContratacaoId: same eligibility/access.
export async function detail(cfg,actor,key){id(key);return financeTransaction(cfg,actor,async(db,user)=>{
 const registro=(await db.query(`SELECT ${columns},c.Status,CONVERT(varchar(40),c.Valor) Valor,
 CONVERT(varchar(16),c.InicioPrevisto,126) InicioPrevisto,CONVERT(varchar(16),c.FimPrevisto,126) FimPrevisto,
 CONVERT(varchar(16),c.EntradaReal,126) EntradaReal,CONVERT(varchar(16),c.SaidaReal,126) SaidaReal,
 c.EntradaOrigem,c.SaidaOrigem,c.CriadoPor,CONVERT(varchar(27),c.CriadoEmUtc,126) CriadoEmUtc
 FROM Operacao.Contratacao c${joins} WHERE c.ContratacaoId=${id(key)} AND ${eligible} AND ${scope(actor,user)}`))[0];
 if(!registro)fail('CONTRATACAO_INDISPONIVEL',404);
 const podeOperar=registro.Situacao!=='PRE_LIBERADO'&&canIssueReceipt(user);
 return {registro,podeOperar,podeEmitirRecibo:podeOperar};
});}
export async function catalog(cfg,actor){return financeTransaction(cfg,actor,async(db,user)=>{
 const where=`${eligible} AND ${scope(actor,user)}`;
 return {podeOperar:canIssueReceipt(user),podeEmitirRecibo:canIssueReceipt(user),
  depositos:await db.query(`SELECT DISTINCT d.DepositoId,d.Nome,d.CentroCusto FROM Operacao.Contratacao c JOIN Cadastro.Deposito d ON d.DepositoId=c.DepositoId WHERE ${where} ORDER BY d.Nome,d.DepositoId`),
  prestadores:await db.query(`SELECT DISTINCT p.PrestadorId,p.Nome FROM Operacao.Contratacao c JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId WHERE ${where} ORDER BY p.Nome,p.PrestadorId`)};
});}
