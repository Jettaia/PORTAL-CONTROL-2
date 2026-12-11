import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {inspectPdf,splitPdf} from '../src/receipt-pdf.js';

test('PDF isolated runtime identifies pages, splits, rejects corruption and recovers after startup failure',async()=>{
 const previous=process.env.RECEIPT_PDF_NODE;
 try{
  process.env.RECEIPT_PDF_NODE=process.execPath;
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  for(const n of [81,82])doc.addPage().drawText('Contratacao '+n,{x:40,y:700,font,size:20});
  const bytes=Buffer.from(await doc.save()),pages=await inspectPdf(bytes);
  assert.deepEqual(pages.map(p=>p.numero),['81','82']);
  assert.equal((await PDFDocument.load(await splitPdf(bytes,[2]))).getPageCount(),1);
  await assert.rejects(inspectPdf(Buffer.from('%PDF-invalid')),/PDF_INVALIDO/);
  process.env.RECEIPT_PDF_NODE=process.execPath+'.missing';
  await assert.rejects(inspectPdf(bytes),/PDF_INVALIDO/);
  process.env.RECEIPT_PDF_NODE=process.execPath;
  assert.equal((await inspectPdf(bytes))[0].numero,'81');
 }finally{if(previous===undefined)delete process.env.RECEIPT_PDF_NODE;else process.env.RECEIPT_PDF_NODE=previous;}
});

test('high-resolution receipt scans keep page order and a cumulative preview size limit',async()=>{
 const previous=process.env.RECEIPT_PDF_NODE;
 try{
  process.env.RECEIPT_PDF_NODE=process.execPath;
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  const canvas=createCanvas(2480,3512),ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='black';ctx.fillRect(100,100,1000,30);
  const image=canvas.toBuffer('image/jpeg');canvas.width=canvas.height=0;
  const numbers=['81','82','83','84','85'];
  for(const number of numbers){
   const scan=await doc.embedJpg(image),page=doc.addPage([595,842]);
   page.drawImage(scan,{x:0,y:0,width:595,height:842});
   page.drawText('Contratacao '+number,{x:40,y:700,font,size:20});
  }
  const bytes=Buffer.from(await doc.save()),pages=await inspectPdf(bytes);
  assert.deepEqual(pages.map(p=>p.pagina),[1,2,3,4,5]);
  assert.deepEqual(pages.map(p=>p.numero),numbers);
  const maxImageBytes=pages.reduce((total,p)=>total+p.png.length,0)-1;
  await assert.rejects(inspectPdf(bytes,{maxImageBytes}),/PDF_IMAGENS_MUITO_GRANDES/);
  const separated=await splitPdf(bytes,[4,5]);
  assert.deepEqual((await inspectPdf(separated)).map(p=>p.numero),numbers.slice(3));
 }finally{if(previous===undefined)delete process.env.RECEIPT_PDF_NODE;else process.env.RECEIPT_PDF_NODE=previous;}
});
