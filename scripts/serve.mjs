import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=path.resolve(root), host='127.0.0.1', defaultPort=4173;
const explicitPort=Boolean(process.env.PORT);
const requestedPort=explicitPort?Number(process.env.PORT):defaultPort;
const mime={
  '.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg',
  '.webp':'image/webp','.md':'text/plain',
};

async function serve(req,res){
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const filename=path.resolve(base,'.'+(pathname==='/'?'/index.html':pathname));
    if(!filename.startsWith(base+path.sep)||path.relative(base,filename).split(path.sep).some(part=>part.startsWith('.')))throw Error();
    if(!(await stat(filename)).isFile())throw Error();
    const contents=await readFile(filename);
    res.writeHead(200,{'Content-Type':mime[path.extname(filename)]||'application/octet-stream',
      'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(contents);
  }catch{
    res.writeHead(404);res.end('File not found');
  }
}

function start(port){
  return new Promise((resolve,reject)=>{
    const server=http.createServer(serve);
    server.once('error',reject);
    server.listen(port,host,()=>{
      server.removeListener('error',reject);
      resolve(server);
    });
  });
}

async function alreadyServingApp(port){
  const probe=async (relative)=>{
    const local=await readFile(path.join(base,relative));
    const response=await fetch(`http://${host}:${port}/${relative}`,{
      signal:AbortSignal.timeout(800),redirect:'error',
    });
    if(!response.ok)return false;

    const stream=response.body.getReader();
    let offset=0;
    try{
      while(true){
        const {value,done}=await stream.read();
        if(done)return offset===local.length;
        if(offset+value.length>local.length||!Buffer.from(value).equals(local.subarray(offset,offset+value.length)))return false;
        offset+=value.length;
      }
    }finally{await stream.cancel();}
  };
  try{return await probe('index.html')&&await probe('src/component-catalog.js');}catch{return false;}
}

async function main(){
  if(!Number.isInteger(requestedPort)||requestedPort<1||requestedPort>65535)throw new Error('PORT must be an integer from 1 to 65535.');
  const last=explicitPort?requestedPort:defaultPort+10;
  for(let port=requestedPort;port<=last;port++){
    const url=`http://${host}:${port}/`;
    try{
      await start(port);
      if(port!==requestedPort)console.log(`Port ${requestedPort} is occupied. Using port ${port} for this preview.`);
      console.log(`TraceMatrix running at ${url}`);
      return;
    }catch(error){
      if(error.code!=='EADDRINUSE')throw error;
      if(await alreadyServingApp(port)){
        console.log(`TraceMatrix is already running at ${url}`);
        return;
      }
    }
  }
  throw new Error(explicitPort?`Port ${requestedPort} is occupied by another service. Set PORT to a free port.`:
    `No preview port is free from ${requestedPort} to ${last}. Set PORT to a free port.`);
}

main().catch(error=>{console.error('TraceMatrix: '+error.message);process.exitCode=1;});
