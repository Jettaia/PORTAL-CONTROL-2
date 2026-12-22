import {tabularWorkbook} from './pc04-export-xlsx.js';
import {tabularReportHtml,contractReportPdf} from './pc04-export-pdf.js';
const headers=['Número','Prestador','Depósito','Centro de custo','Clientes','Atividade','Data do serviço','Valor (R$)','Liberação (Brasília)','Situação'];
const fields=['Numero','Prestador','Deposito','CentroCusto','ClientesTexto','Tipo','DataServico','ValorExibido','Liberacao','SituacaoTexto'];
const labels={PRE_LIBERADO:'Pré-liberado',AGUARDANDO_PAGAMENTO:'Aguardando pagamento',RECIBO_GERADO:'Recibo gerado',PAGO:'Pago'};
function released(value){if(!value)return '—';const instant=new Date(String(value).slice(0,23)+'Z');return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(instant).replace(',','');}
const prepare=report=>({...report,registros:report.registros.map(r=>({
 ...r,ValorExibido:r.ValorExibido??r.ValorLiberado,CentroCusto:r.CentroCusto||'—',ClientesTexto:r.Clientes?.map(cliente=>cliente.Nome).join(', ')||'—',
 Liberacao:released(r.LiberadoEmUtc),SituacaoTexto:labels[r.Situacao]||r.Situacao
}))});
const title='Relatório financeiro de contratações';
const workbookOptions={title,headers,sheetName:'Financeiro',fields,dateTimeField:'Liberacao',moneyField:'ValorExibido',
 columnWidths:[14,34,25,20,42,30,20,23,25,24],autoRowHeight:true};
const pdfOptions={title,headers,totalLabel:'Total dos valores da tabela',moneyIndex:fields.indexOf('ValorExibido'),
 columnWidths:[6,14,10,9,17,11,8,8,9,8],
 row:r=>{
  const date=r.DataServico?r.DataServico.split('-').reverse().join('/'):'—';
  const amount='R$ '+String(r.ValorExibido).replace(/\B(?=(\d{3})+(?!\d))/g,'.').replace(/\.(\d{2})$/,',$1');
  return fields.map(field=>field==='DataServico'?date:field==='ValorExibido'?amount:r[field]);
 }};
export const financeWorkbook=report=>tabularWorkbook(prepare(report),workbookOptions);
export const financeReportHtml=report=>tabularReportHtml(prepare(report),pdfOptions);
export const financeReportPdf=load=>contractReportPdf(async()=>prepare(await load()),{renderHtml:report=>tabularReportHtml(report,pdfOptions)});
