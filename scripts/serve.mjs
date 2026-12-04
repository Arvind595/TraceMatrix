import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const port=Number(process.env.PORT||4173);
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.md':'text/plain'};
const base=path.resolve(root);
http.createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const filename=path.resolve(base,'.'+(pathname==='/'?'/index.html':pathname));
    if(!filename.startsWith(base+path.sep)||path.relative(base,filename).split(path.sep).some(s=>s.startsWith('.')))throw Error();
    if(!(await stat(filename)).isFile())throw Error();
    const contents=await readFile(filename);
    res.writeHead(200,{'Content-Type':mime[path.extname(filename)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(contents);
  }catch{res.writeHead(404);res.end('File not found')}
}).listen(port,'127.0.0.1',()=>console.log('TraceMatrix running at http://127.0.0.1:'+port));
