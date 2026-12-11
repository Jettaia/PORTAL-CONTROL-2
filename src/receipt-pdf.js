import {fork} from 'node:child_process';
import {Worker} from 'node:worker_threads';
export const PDF_TIMEOUT_MS=600000;
let running=false;
const pdfError=(message,status=400)=>Object.assign(Error(message),{status});
async function processReceiptPdf(action){
 if(running)throw pdfError('IMPORTACAO_OCUPADA',409);
 running=true;
 try{return await action();}finally{running=false;}
}
function run(bytes,job,timeoutMs){
 return new Promise((resolve,reject)=>{
  const url=new URL('./receipt-pdf-worker.js',import.meta.url),data={bytes,...job},external=process.env.RECEIPT_PDF_NODE;
  const worker=external?fork(url,[],{execPath:external,windowsHide:true,execArgv:['--max-old-space-size=256'],serialization:'advanced',stdio:['ignore','ignore','ignore','ipc']}):new Worker(url,{workerData:data,resourceLimits:{maxOldGenerationSizeMb:256}});
  let settled=false;
  const done=(error,result)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);
   // Wait for the old process to release its native image allocations before starting another one.
   const stopped=external?new Promise(resolve=>{if(!worker.pid||worker.exitCode!==null||worker.signalCode!==null)return resolve();worker.once('exit',resolve);worker.kill();}):worker.terminate();
   stopped.then(()=>error?reject(error):resolve(result),reject);
  };
  const timer=setTimeout(()=>done(pdfError('PDF_TEMPO_LIMITE')),timeoutMs);
  worker.once('message',message=>message.erro?done(pdfError(message.erro)):done(null,message));
  worker.once('error',()=>done(pdfError('PDF_INVALIDO')));
  worker.once('exit',()=>done(pdfError('PDF_INVALIDO')));
  if(external)worker.send(data,error=>{if(error)done(pdfError('PDF_INVALIDO'));});
 });
}
export const inspectPdf=(bytes,limits={})=>processReceiptPdf(async()=>{
 const source=Buffer.from(bytes),paginas=[];
 const deadline=Date.now()+(limits.timeoutMs??PDF_TIMEOUT_MS);
 let startPage=1,pagesPerBatch,maxImageBytes=limits.maxImageBytes??200*1024*1024;
 while(startPage!==null){
  const timeoutMs=deadline-Date.now();
  if(timeoutMs<=0)throw pdfError('PDF_TEMPO_LIMITE');
  const batch=await run(source,{startPage,pagesPerBatch,limits:{maxPages:limits.maxPages,maxImageBytes}},timeoutMs);
  for(const page of batch.paginas){
   paginas.push(page);maxImageBytes-=page.png.length;
  }
  startPage=batch.nextPage;
  pagesPerBatch=batch.pagesPerBatch;
 }
 return paginas;
});
export const splitPdf=(bytes,pages)=>processReceiptPdf(async()=>{
 const result=await run(Buffer.from(bytes),{pages},PDF_TIMEOUT_MS);
 return Buffer.from(result.bytes);
});
