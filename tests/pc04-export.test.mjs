import test from 'node:test';
import assert from 'node:assert/strict';
import odbc from 'odbc';
import {exportData} from '../src/pc04.js';
import {contractReportPdf,contractReportHtml} from '../src/pc04-export-pdf.js';
import {contractsWorkbook} from '../src/pc04-export-xlsx.js';
import {PlanningError} from '../src/b3.js';

test('PC04 exporta mais de uma página, soma valores e identifica filtros',async t=>{
 const rows=Array.from({length:205},(_,i)=>({ContratacaoId:i+1,PrestadorId:1,Prestador:'José',DataServico:'2026-11-09',Valor:'1.25',Status:'LIBERADA'}));
 const queue=[[],[{UsuarioId:1,Adm:1,Gestor:0,Financeiro:0}],rows,[{Nome:'Floripa'}]];
 let writes=0,commits=0;
 t.mock.method(odbc,'connect',async()=>({query:async sql=>{if(/^INSERT|^UPDATE|^DELETE/.test(sql))writes++;assert.ok(queue.length);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{commits++;},rollback:async()=>{},close:async()=>{}}));
 const result=await exportData({exportNow:()=>new Date('2026-11-09T12:00:00Z')},1,{depositoId:'1',situacao:'LIBERADA'});
 assert.equal(result.quantidade,205);assert.equal(result.grupos[0].registros.length,205);assert.equal(result.total,'256.25');assert.match(result.filtrosTexto,/Floripa/);assert.match(result.filtrosTexto,/LIBERADA/);assert.match(result.geradoEm,/09\/11\/2026/);assert.match(result.geradoEm,/09:00/);assert.equal(queue.length,0);assert.equal(writes,0);assert.equal(commits,1);
});

const exportRow = {PrestadorId:'9007199254740993',Prestador:'Ana',DataServico:'2026-11-09'};
const cancelled = {...exportRow,ContratacaoId:3,Valor:'75.50',Status:'CANCELADA'};

function stubExportRows(t, rows) {
 const queue = [[], [{UsuarioId:1,Adm:1}], rows];
 t.mock.method(odbc, 'connect', async () => ({
  query: async () => queue.shift(),
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, close: async () => {},
 }));
}

test('PDF e Excel agrupam por prestador, ordenam por data e excluem canceladas dos totais', {timeout:60000}, async t=>{
 stubExportRows(t, [
  {...exportRow,PrestadorId:8,Prestador:'Zélia',Valor:'80.00',Status:'LIBERADA'},
  {...exportRow,DataServico:'2026-11-12',Valor:'120.00',Status:'ABERTA'},
  {...exportRow,PrestadorId:'9007199254740992',Valor:'130.00',Status:'LIBERADA'},
  cancelled,
  {...exportRow,DataServico:'2026-11-08',Valor:'150.25',Status:'LIBERADA'},
 ]);
 const report = await exportData({}, 1);
 assert.deepEqual(report.grupos.map(g => [g.nome,g.subtotal,g.registros.map(r => r.DataServico)]), [
  ['Ana','270.25',['2026-11-08','2026-11-12']],
  ['Ana','130.00',['2026-11-09']],
  ['Zélia','80.00',['2026-11-09']],
 ]);
 assert.deepEqual(report.gruposCancelados,[{nome:'Ana',registros:[cancelled]}]);
 assert.equal(report.total, '480.25');
 assert.equal(report.quantidade, 5);

 await t.test('Excel', () => {
  const xlsx = contractsWorkbook(report).toString('utf8'); // O gerador armazena o XML da planilha sem compressão.
  assert.match(xlsx, /<c r="D2" s="9"><v>270\.25<\/v>/);
  assert.match(xlsx, /<c r="C2"[^>]*><v>75\.50<\/v>/);
  assert.match(xlsx, /<c r="D5" s="9"><v>130\.00<\/v>/);
  assert.match(xlsx, /<c r="D7" s="9"><v>80\.00<\/v>/);
  assert.match(xlsx, /<c r="D8" s="9"><v>480\.25<\/v>/);
 });

 await t.test('PDF', async () => {
  const {buffer} = await contractReportPdf(() => report);
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({data:new Uint8Array(buffer),useSystemFonts:true});
  try {
   const doc = await task.promise;
   assert.equal(doc.numPages,2);
   const pageText=async number=>(await (await doc.getPage(number)).getTextContent()).items.map(item=>item.str||'').join(' ').replace(/\s+/g,' ');
   const text=await pageText(1), cancelledText=await pageText(2);
   assert.match(text, /Quantidade: 4/);
   assert.match(text, /08\/11\/2026 Ana R\$ 150,25 R\$ 270,25/);
   assert.doesNotMatch(text,/75,50|Contratações canceladas/);
   assert.match(text, /09\/11\/2026 Ana R\$ 130,00 R\$ 130,00/);
   assert.match(text, /TOTAL GERAL R\$ 480,25/);
   assert.match(cancelledText,/Contratações canceladas Quantidade: 1 DATA NOME VALOR/);
   assert.match(cancelledText,/09\/11\/2026 Ana R\$ 75,50/);
   assert.doesNotMatch(cancelledText,/TOTAL GERAL|480,25|Zélia/);
  } finally {
   await task.destroy();
  }
 });
});

test('exportação filtrada por canceladas mantém as linhas e totaliza zero', async t=>{
 stubExportRows(t, [cancelled]);
 const report = await exportData({}, 1, {situacao:'CANCELADA'});
 assert.deepEqual(report.grupos, []);
 assert.deepEqual(report.gruposCancelados, [{nome:'Ana',registros:[cancelled]}]);
 assert.equal(report.quantidade, 1);
 assert.equal(report.total, '0.00');
 const html=contractReportHtml(report);
 assert.match(html,/<h1>Contratações canceladas<\/h1>/);
 assert.doesNotMatch(html,/TOTAL GERAL|Nenhuma contratação encontrada/);
});

test('exportação usa múltiplos depósitos autorizados e descreve nomes',async t=>{
 const queue=[[],[{UsuarioId:1,Adm:0,Gestor:1}],[],[{DepositoId:2,Nome:'Depósito A'},{DepositoId:3,Nome:'Depósito B'}]],sql=[];
 t.mock.method(odbc,'connect',async()=>({query:async q=>{sql.push(q);assert.ok(queue.length);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}}));
 const result=await exportData({},1,{depositoIds:'2,3'});
 assert.match(sql[2],/c.DepositoId IN\(2,3\)/);assert.match(sql[2],/uf.UsuarioId=1/);assert.match(sql[3],/uf.UsuarioId=1/);assert.match(result.filtrosTexto,/Depósito A, Depósito B/);assert.equal(queue.length,0);
});

test('exportação rejeita cursor e filtros inválidos antes de consultar banco',async()=>{
 for(const filters of [{antes:'100'},{dataServico:'2026-02-30'},{valor:'1.001'},{situacao:'FORJADA'},{depositoId:['1','2']},{invasao:'x'}])await assert.rejects(()=>exportData({},1,filters),e=>e.status===400);
});
test('exportação não entrega arquivo truncado quando ultrapassa o limite',async t=>{
 const queue=[[],[{UsuarioId:1,Adm:1}],[{Valor:'1.00'},{Valor:'2.00'}]];
 t.mock.method(odbc,'connect',async()=>({query:async()=>queue.shift(),beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}}));
 await assert.rejects(()=>exportData({},1,{},1),e=>e.status===413&&e.message==='EXPORTACAO_MUITOS_REGISTROS');assert.equal(queue.length,0);
});

test('PDF em preparação recusa concorrente e libera recurso após erro',async()=>{
 let rejectLoad;const wait=new Promise((_,reject)=>rejectLoad=reject),first=contractReportPdf(()=>wait);
 await assert.rejects(()=>contractReportPdf(()=>({})),e=>e.status===503&&e.message==='EXPORTACAO_PDF_OCUPADA');
 rejectLoad(new PlanningError('FILTRO_INVALIDO',400));await assert.rejects(()=>first,e=>e.status===400);
 await assert.rejects(()=>contractReportPdf(()=>{throw new PlanningError('PERMISSAO_NEGADA',403);}),e=>e.status===403);
});
test('relatório PDF escapa dados e usa apenas as quatro colunas do modelo',()=>{
 const html=contractReportHtml({geradoEm:'09/11/2026',filtrosTexto:'<script>filtro</script>',quantidade:1,total:'100.00',grupos:[
  {nome:'<script>nome</script>',subtotal:'100.00',registros:[{DataServico:'2026-11-09',Valor:'100.00',Status:'LIBERADA'}]},
 ]});
 assert.doesNotMatch(html, /<script>|CPF|Editar/);
 assert.match(html, /&lt;script&gt;filtro&lt;\/script&gt;/);
 assert.deepEqual([...html.matchAll(/<th scope="col"[^>]*>([^<]+)<\/th>/g)].map(m=>m[1]), ['DATA','NOME','VALOR','TOTAL']);
 assert.match(html, /<td>&lt;script&gt;nome&lt;\/script&gt;<\/td><td class="money">R\$ 100,00<\/td>/);
});

test('PDF vazio ocupa todas as quatro colunas e exibe total zero',()=>{
 const html=contractReportHtml({quantidade:0,total:'0.00',grupos:[]});
 assert.match(html,/colspan="4">Nenhuma contratação/);
 assert.match(html,/TOTAL GERAL<\/td><td class="money">R\$ 0,00/);
});
