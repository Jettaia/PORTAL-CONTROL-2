import fs from 'node:fs';
import {PlanningError} from './b3.js';

const escape=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>{const [whole,fraction='00']=String(value).split('.');return 'R$ '+whole.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+fraction;};
const date=value=>value?String(value).split('-').reverse().join('/'):'—';
let rendering=false;

function reportHeader(title){
 const logo=fs.readFileSync(new URL('../public/jetta-logo-integrado.png',import.meta.url)).toString('base64');
 return '<header><div><h1>'+escape(title)+'</h1><p>JETTA CONTROL · Jetta Transportes</p></div><img alt="Jetta Transportes" src="data:image/png;base64,'+logo+'"></header>';
}

function reportDocument(title,style,body){
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'"><title>'+escape(title)+'</title><style>'+style+'</style></head><body>'+reportHeader(title)+body+'</body></html>';
}

function contractTable(providers,total){
 const showTotals=total!==undefined;
 const groups=providers.map(group=>`<tbody class="provider">${group.registros.map((record,index)=>{
  const subtotal=showTotals?`<td class="money subtotal">${index===0?escape(money(group.subtotal)):''}</td>`:'';
  return `<tr><td>${escape(date(record.DataServico))}</td><td>${escape(group.nome)}</td><td class="money">${escape(money(record.Valor))}</td>${subtotal}</tr>`;
 }).join('')}</tbody>`).join('');
 const empty='<tbody><tr><td class="empty" colspan="4">Nenhuma contratação encontrada para os filtros informados.</td></tr></tbody>';
 const totalRow=showTotals?`<tbody><tr class="grand-total"><td colspan="3">TOTAL GERAL</td><td class="money">${escape(money(total))}</td></tr></tbody>`:'';
 return `<table${showTotals?'':' class="cancelled-table"'}><colgroup><col><col><col>${showTotals?'<col>':''}</colgroup>
 <thead><tr><th scope="col">DATA</th><th scope="col">NOME</th><th scope="col" class="money">VALOR</th>${showTotals?'<th scope="col" class="money">TOTAL</th>':''}</tr></thead>
 ${groups||empty}${totalRow}</table>`;
}

export function contractReportHtml(report){
 const cancelled=report.gruposCancelados??[];
 const cancelledCount=cancelled.reduce((sum,group)=>sum+group.registros.length,0);
 const onlyCancelled=cancelledCount>0&&!report.grupos.length;
 const title=onlyCancelled?'Contratações canceladas':'Relatório de contratações';
 const style=`
 @page{size:A4 portrait;margin:14mm 14mm 17mm}
 *{box-sizing:border-box}
 body{margin:0;font:10pt 'Segoe UI',Arial,sans-serif;color:#17324d}
 header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #ed8b36;padding-bottom:10px;margin-bottom:12px}
 header img{width:100px;height:48px;object-fit:contain}
 h1{font-size:17pt;margin:0 0 4px}
 h2{font-size:15pt;margin:0 0 8px;break-after:avoid}
 header p,.meta{font-size:9pt}
 header p{margin:0}
 .meta{margin:5px 0;overflow-wrap:anywhere}
 table{width:100%;table-layout:fixed;border-collapse:collapse;margin-top:12px}
 col:nth-child(1){width:24%}col:nth-child(2){width:40%}col:nth-child(n+3){width:18%}
 .cancelled-section{break-before:page}
 .cancelled-table col:nth-child(2){width:54%}.cancelled-table col:nth-child(3){width:22%}
 th,td{padding:5px 7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
 th{background:#e6e6e6}
 td{border-bottom:1px solid #eef0f2}
 tr{break-inside:avoid}
 .provider + .provider tr:first-child td{border-top:2px solid #cbd2d9}
 .money{text-align:right;font-variant-numeric:tabular-nums}
 .subtotal,.grand-total{font-weight:700}
 .grand-total td{border-top:2px solid #64748b;border-bottom:none;padding-top:8px}
 .empty{text-align:center;padding:18px}
 `;
 const meta=`<p class="meta">Gerado em: ${escape(report.geradoEm)}</p><p class="meta">Filtros: ${escape(report.filtrosTexto)}</p>`;
 const cancelledBody=cancelledCount?`<p class="meta">Quantidade: ${cancelledCount}</p>${contractTable(cancelled)}`:'';
 const body=onlyCancelled?meta+cancelledBody:
  `${meta}<p class="meta">Quantidade: ${report.quantidade-cancelledCount}</p>${contractTable(report.grupos,report.total)}
  ${cancelledCount?`<section class="cancelled-section"><h2>Contratações canceladas</h2>${cancelledBody}</section>`:''}`;
 return reportDocument(title,style,body);
}

export function tabularReportHtml(report,options){
 const {title,headers,columnWidths:widths,moneyIndex,row}=options;
 const rows=report.registros.map(r=>'<tr>'+row(r).map((value,index)=>'<td'+(index===moneyIndex?' class="money"':'')+'>'+escape(value)+'</td>').join('')+'</tr>').join('');
 const style=`
 @page{size:A4 landscape;margin:12mm 12mm 16mm}*{box-sizing:border-box}body{margin:0;color:#17324d;background:white;font:9pt 'Segoe UI',Arial,sans-serif}header{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #ed8b36;padding-bottom:10px;margin-bottom:12px;gap:18px}header img{width:110px;height:52px;object-fit:contain}h1{font-size:18pt;margin:0 0 4px;color:#123656}header p{margin:0;font-size:9pt}.meta{margin:7px 0;line-height:1.4;overflow-wrap:anywhere}.summary{padding:8px 10px;background:#eef3f8;border-left:3px solid #ed8b36;margin:9px 0 12px;font-weight:600}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8.5pt}thead{display:table-header-group}th{background:#123656;color:white;text-align:left;font-weight:600}th,td{padding:7px 6px;border:1px solid #d5dfe8;vertical-align:top;overflow-wrap:anywhere;word-break:normal}tbody tr:nth-child(even){background:#f4f7fb}tr{break-inside:avoid}.money{text-align:right}${widths.map((width,index)=>`col:nth-child(${index+1}){width:${width}%}`).join('')}.empty{text-align:center;padding:18px}footer{font-size:8pt;margin-top:10px;color:#475569}
 `;
 const body='<p class="meta">Gerado em: '+escape(report.geradoEm)+'</p><p class="meta">Filtros: '+escape(report.filtrosTexto)+'</p><div class="summary">Quantidade: '+report.quantidade+' · '+escape(options.totalLabel)+': '+escape(money(report.total))+'</div><table><colgroup>'+headers.map(()=>'<col>').join('')+'</colgroup><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+(rows||'<tr><td colspan="'+headers.length+'" class="empty">Nenhuma contratação encontrada para os filtros informados.</td></tr>')+'</tbody></table><footer>Visão dos registros autorizados para o usuário no momento da exportação.</footer>';
 return reportDocument(title,style,body);
}

export async function contractReportPdf(loadReport,options={}){
 if(rendering)throw new PlanningError('EXPORTACAO_PDF_OCUPADA',503);
 rendering=true;let server,timer,cancelled=false;
 try{
  const work=(async()=>{
   const report=await loadReport();if(cancelled)throw new PlanningError('EXPORTACAO_PDF_INDISPONIVEL',503);const {chromium}=await import('playwright');
   const launched=await chromium.launchServer({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true,host:'127.0.0.1',timeout:10000});if(cancelled){await launched.kill();throw new PlanningError('EXPORTACAO_PDF_INDISPONIVEL',503);}server=launched;
   const browser=await chromium.connect(server.wsEndpoint()),context=await browser.newContext({javaScriptEnabled:false});
   await context.route('**/*',route=>route.abort());
   const page=await context.newPage();await page.setContent((options.renderHtml||contractReportHtml)(report),{waitUntil:'load',timeout:15000});
   const buffer=await page.pdf({format:'A4',landscape:true,preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,headerTemplate:'<div></div>',footerTemplate:'<div style="font:8px Arial;color:#475569;width:100%;text-align:right;padding-right:45px">Jetta · '+escape(options.footerTitle||'Relatório de contratações')+' · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>'});
   return {buffer,report};
  })();
  return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new PlanningError('EXPORTACAO_PDF_INDISPONIVEL',503)),45000);})]);
 }catch(error){if(error.status)throw error;throw new PlanningError('EXPORTACAO_PDF_INDISPONIVEL',503);}
 finally{cancelled=true;clearTimeout(timer);try{await server?.kill();}finally{rendering=false;}}
}
