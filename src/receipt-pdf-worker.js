import {parentPort,workerData} from 'node:worker_threads';
import {createCanvas,DOMMatrix,Path2D,ImageData} from '@napi-rs/canvas';
import jsQR from 'jsqr';
import {createWorker} from 'tesseract.js';
import {createRequire} from 'node:module';
import path from 'node:path';
import {PDFDocument,PDFName,PDFNumber} from 'pdf-lib';
Object.assign(globalThis,{DOMMatrix,Path2D,ImageData});
const input=parentPort?workerData:await new Promise(resolve=>process.once('message',resolve));
const MAX_IMAGE_PIXELS=25_000_000,SCAN_BATCH_PIXELS=32_000_000;

async function pagesPerScanBatch(bytes){
 const pdf=await PDFDocument.load(bytes);
 let totalPixels=0,largestImage=0;
 for(const [,object] of pdf.context.enumerateIndirectObjects()){
  const dict=object.dict;
  if(dict?.get(PDFName.of('Subtype'))?.toString()!=='/Image')continue;
  const width=dict.lookup(PDFName.of('Width'),PDFNumber).asNumber(),height=dict.lookup(PDFName.of('Height'),PDFNumber).asNumber();
  const pixels=width*height;
  if(!Number.isFinite(pixels)||width<=0||height<=0||pixels>MAX_IMAGE_PIXELS)throw Error('PDF_IMAGEM_LIMITE');
  totalPixels+=pixels;
  largestImage=Math.max(largestImage,pixels);
 }
 // Small PDFs can use a single worker. Scan-heavy PDFs recycle the worker to free decoded images.
 return totalPixels<=SCAN_BATCH_PIXELS?100:Math.floor(SCAN_BATCH_PIXELS/largestImage);
}

async function renderPage(page){
 const base=page.getViewport({scale:1}),scale=Math.min(1.8,2400/Math.max(base.width,base.height));
 if(!Number.isFinite(scale)||scale<=0)throw Error('PDF_INVALIDO');
 const viewport=page.getViewport({scale});
 const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height)),ctx=canvas.getContext('2d');
 try{
  await page.render({canvasContext:ctx,viewport}).promise;
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const qr=jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'});
  return {match:qr?.data.match(/^JC1:([1-9]\d*):([1-9]\d*)$/),png:canvas.toBuffer('image/png')};
 }finally{
  canvas.width=canvas.height=0;
 }
}

const contractNumbers=text=>[...new Set([...text.matchAll(/contrata[çc][ãa]o\s*[:#-]?\s*([1-9]\d*)/gi)].map(match=>match[1]))];

async function inspect(){
 const pagesPerBatch=input.pagesPerBatch??await pagesPerScanBatch(input.bytes);
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const task=getDocument({data:new Uint8Array(input.bytes),isEvalSupported:false,stopAtErrors:true,maxImageSize:MAX_IMAGE_PIXELS,useSystemFonts:true,disableFontFace:true});
 let ocr;
 try{
  const doc=await task.promise;
  if(doc.numPages<1||doc.numPages>(input.limits.maxPages??100))throw Error('PDF_LIMITE_100_PAGINAS');
  const endPage=Math.min(doc.numPages,input.startPage+pagesPerBatch-1);
  const paginas=[];
  let size=0;
  for(let pagina=input.startPage;pagina<=endPage;pagina++){
   const page=await doc.getPage(pagina);
   const {match,png}=await renderPage(page);
   size+=png.length;
   if(size>input.limits.maxImageBytes)throw Error('PDF_IMAGENS_MUITO_GRANDES');
   if(match){
    paginas.push({pagina,png,origem:'QR',contratacaoId:match[1],versao:match[2]});
   }else{
    let numbers=contractNumbers((await page.getTextContent()).items.map(item=>item.str).join(' ')),origem='TEXTO';
    if(!numbers.length){
     if(!ocr){const require=createRequire(import.meta.url);ocr=await createWorker('por',1,{langPath:path.join(path.dirname(require.resolve('@tesseract.js-data/por/package.json')),'4.0.0'),cacheMethod:'none',gzip:true});}
     numbers=contractNumbers((await ocr.recognize(png)).data.text);origem='OCR';
    }
    paginas.push({pagina,png,origem,...(numbers.length===1?{numero:numbers[0]}:{})});
   }
   page.cleanup();
  }
  return {paginas,pagesPerBatch,nextPage:endPage===doc.numPages?null:endPage+1};
 }finally{
  try{if(ocr)await ocr.terminate();}finally{await task.destroy();}
 }
}

let result;
try{
 if(input.pages){
  const original=await PDFDocument.load(input.bytes),doc=await PDFDocument.create();
  for(const page of await doc.copyPages(original,input.pages.map(n=>n-1)))doc.addPage(page);
  result={bytes:await doc.save()};
 }else result=await inspect();
}catch(e){result={erro:/Image exceeded maximum/.test(e.message)?'PDF_IMAGEM_LIMITE':/^PDF_/.test(e.message)?e.message:'PDF_INVALIDO'};}
if(parentPort)parentPort.postMessage(result);else process.send(result,()=>process.disconnect());
