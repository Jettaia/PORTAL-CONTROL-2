import test from 'node:test';
import assert from 'node:assert/strict';
import odbc from 'odbc';
import {exportData} from '../src/pc04.js';
import {contractReportPdf,contractReportHtml} from '../src/pc04-export-pdf.js';
import {contractsWorkbook} from '../src/pc04-export-xlsx.js';
import {PlanningError} from '../src/b3.js';

test('PC04 exporta mais de uma página, soma valores e identifica filtros',async t=>{
 const rows=Array.from({length:205},(_,i)=>({ContratacaoId:i+1,Numero:i+1,Prestador:'José',Deposito:'Floripa',CentroCusto:'CC-20',GestorResponsavel:'Gestora',DataServico:'2026-11-09',Valor:'1.25',Status:'LIBERADA'}));
 const queue=[[],[{UsuarioId:1,Adm:1,Gestor:0,Financeiro:0}],rows,[{Nome:'Floripa'}]];
 let writes=0,commits=0;
 t.mock.method(odbc,'connect',async()=>({query:async sql=>{if(/^INSERT|^UPDATE|^DELETE/.test(sql))writes++;assert.ok(queue.length);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{commits++;},rollback:async()=>{},close:async()=>{}}));
 const result=await exportData({exportNow:()=>new Date('2026-11-09T12:00:00Z')},1,{depositoId:'1',situacao:'LIBERADA'});
 assert.equal(result.quantidade,205);assert.equal(result.registros.length,205);assert.equal(result.total,'256.25');assert.match(result.filtrosTexto,/Floripa/);assert.match(result.filtrosTexto,/LIBERADA/);assert.match(result.geradoEm,/09\/11\/2026/);assert.match(result.geradoEm,/09:00/);assert.equal(queue.length,0);assert.equal(writes,0);assert.equal(commits,1);
});

const exportRow = {Prestador:'Prestador de teste',Deposito:'Floripa',DataServico:'2026-11-09'};
const cancelled = {...exportRow,Numero:3,Valor:'75.50',Status:'CANCELADA'};

function stubExportRows(t, rows) {
 const queue = [[], [{UsuarioId:1,Adm:1}], rows];
 t.mock.method(odbc, 'connect', async () => ({
  query: async () => queue.shift(),
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, close: async () => {},
 }));
}

test('PDF e Excel exibem a contratação cancelada com seu valor e a deixam fora do total', {timeout:60000}, async t=>{
 stubExportRows(t, [
  {...exportRow,Numero:1,Valor:'120.00',Status:'ABERTA'},
  {...exportRow,Numero:2,Valor:'150.25',Status:'LIBERADA'},
  cancelled,
 ]);
 const report = await exportData({}, 1);

 await t.test('Excel', () => {
  const xlsx = contractsWorkbook(report).toString('utf8'); // O gerador armazena o XML da planilha sem compressão.
  assert.match(xlsx, /Quantidade: 3/);
  assert.match(xlsx, /<c r="H8"[^>]*><v>75\.50<\/v><\/c><c r="I8"[^>]*><is><t[^>]*>CANCELADA<\/t>/);
  const total = xlsx.match(/<c r="H9" s="6"><v>([^<]+)<\/v>/)?.[1];
  assert.equal(total, '270.25');
 });

 await t.test('PDF', async () => {
  const {buffer} = await contractReportPdf(() => report);
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({data:new Uint8Array(buffer),useSystemFonts:true});
  try {
   const doc = await task.promise;
   const page = await doc.getPage(1);
   const {items} = await page.getTextContent();
   const text = items.map(item => item.str || '').join(' ').replace(/\s+/g, ' ');
   assert.match(text, /Quantidade: 3/);
   assert.match(text, /R\$ 75,50 CANCELADA/);
   assert.match(text, /Total sem canceladas: R\$ 270,25/);
  } finally {
   await task.destroy();
  }
 });
});

test('exportação filtrada por canceladas mantém as linhas e totaliza zero', async t=>{
 stubExportRows(t, [cancelled]);
 const report = await exportData({}, 1, {situacao:'CANCELADA'});
 assert.deepEqual(report.registros, [cancelled]);
 assert.equal(report.quantidade, 1);
 assert.equal(report.total, '0.00');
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
test('relatório PDF escapa dados e inclui documento após prestador preservando os demais campos',()=>{
 const html=contractReportHtml({geradoEm:'09/11/2026',filtrosTexto:'<script>filtro</script>',quantidade:1,total:'100.00',registros:[{Numero:'1',Prestador:'<script>nome</script>',CPF:'01234567890',Deposito:'A',CentroCusto:'CC',GestorResponsavel:'Gestora',DataServico:'2026-11-09',Valor:'100.00',Status:'LIBERADA'}]});
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;nome&lt;/script&gt;'));assert.ok(html.includes('&lt;script&gt;filtro&lt;/script&gt;'));assert.equal((html.match(/<th scope=/g)||[]).length,9);assert.ok(!html.includes('Editar'));assert.ok(html.includes('R$ 100,00'));assert.match(html,/<th scope="col">Prestador<\/th><th scope="col">CPF\/CNPJ do prestador<\/th>/);assert.match(html,/<td>&lt;script&gt;nome&lt;\/script&gt;<\/td><td>012\.345\.678-90<\/td>/);assert.match(html,/<td class="money">R\$ 100,00/);
});

test('PDF vazio ocupa todas as nove colunas',()=>{
 const html=contractReportHtml({quantidade:0,total:'0.00',registros:[]});
 assert.match(html,/colspan="9"/);
});

test('PDF formata CPF/CNPJ sem duplicar máscara e tolera documento ausente ou incompleto',()=>{
 const docs=['12069831833','00123456000199','120.698.318-33',null,'123'];
 const html=contractReportHtml({quantidade:5,total:'0.00',registros:docs.map(CPF=>({CPF,Valor:'0.00'}))});
 const cells=[...html.matchAll(/<tr><td>[^<]*<\/td><td>[^<]*<\/td><td>([^<]*)<\/td>/g)].map(m=>m[1]);
 assert.deepEqual(cells,['120.698.318-33','00.123.456/0001-99','120.698.318-33','—','123']);
});
