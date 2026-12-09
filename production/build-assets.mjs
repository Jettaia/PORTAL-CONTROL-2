import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isProductionBasePath} from './config.mjs';

const source=fileURLToPath(new URL('../public/',import.meta.url));
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

export function buildAssets(destination,basePath='/chapa'){
 if(!isProductionBasePath(basePath))throw Error('Prefixo de assets inválido');
 fs.mkdirSync(destination,{recursive:true});
 const entries=fs.readdirSync(source,{withFileTypes:true});
 const names=entries.filter(e=>e.isFile()).map(e=>escape(e.name)).join('|');
 const absolute=new RegExp('([\'"`])/(api(?=/|[\'"`])|(?:'+names+')(?=[?#\'"`]))','g');
 const prefixName=escape(basePath.slice(1));
 const htmlAbsolute=new RegExp(`((?:href|src|action)=["'])/(?!/|${prefixName}(?:/|["']))`,'g');
 const cssAbsolute=new RegExp(`(url\\(\\s*["']?)/(?!/|${prefixName}/)`,'g');
 for(const entry of entries){
  if(entry.isDirectory()&&entry.name==='guide-images'){
   const imageSource=path.join(source,entry.name),imageTarget=path.join(destination,entry.name);fs.mkdirSync(imageTarget,{recursive:true});
   for(const image of fs.readdirSync(imageSource,{withFileTypes:true})){
    if(!image.isFile()||!/^[-a-z0-9]+\.(?:png|json)$/.test(image.name))throw Error('Asset de guia não revisado');
    fs.copyFileSync(path.join(imageSource,image.name),path.join(imageTarget,image.name));
   }
   continue;
  }
  if(!entry.isFile())throw Error('Asset público em diretório exige revisão de prefixo');
  const from=path.join(source,entry.name),to=path.join(destination,entry.name);
  if(!/\.(?:js|css|html)$/.test(entry.name)){fs.copyFileSync(from,to);continue;}
  let text=fs.readFileSync(from,'utf8').replace(absolute,(_match,quote,resource)=>quote+basePath+'/'+resource);
  text=text.replace(/(['"`])\/guide-images\//g,`$1${basePath}/guide-images/`);
  if(entry.name.endsWith('.html'))text=text.replace(htmlAbsolute,`$1${basePath}/`);
  if(entry.name.endsWith('.css'))text=text.replace(cssAbsolute,`$1${basePath}/`);
  if(entry.name==='index.html')text=text.replace('<body>','<body data-clientes-local>').replaceAll('Ambiente local · Homologação','Produção · Portal Control').replaceAll('● Homologação','● Produção').replaceAll('Acesso local','Acesso seguro').replace('UX-01 Refinado v1.1.0 · Não liberado para produção','Gestão de serviços e prestadores').replace('</head>',`<link rel="stylesheet" href="${basePath}/production.css"></head>`);
  fs.writeFileSync(to,text);
 }
 fs.writeFileSync(path.join(destination,'production.css'),'#showDiag,#diagBox{display:none!important}\n');
 return destination;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(!process.argv[2])throw Error('Informe o diretório de assets gerados');
 buildAssets(path.resolve(process.argv[2]),process.argv[3]);
}
