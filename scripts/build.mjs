import {cp,mkdir,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {componentIconDirectory,componentIconFiles} from '../src/component-icons.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.join(root,'dist');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
for(const name of ['index.html','styles.css','src','assets','.nojekyll','examples','Example Gerber']){
  await cp(path.join(root,name),path.join(output,name),{recursive:true});
}
for(const file of componentIconFiles){
  const relative=path.join(componentIconDirectory,file);
  const target=path.join(output,relative);
  await mkdir(path.dirname(target),{recursive:true});
  await cp(path.join(root,relative),target);
}
console.log('Static site ready in dist/');
