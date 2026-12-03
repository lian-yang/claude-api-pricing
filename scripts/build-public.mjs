import { readdir, readFile, copyFile, mkdir, rm, lstat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

// public/ is generated build output. Every build deletes and recreates it.
// Do not store hand-authored content or other data in public/.
const root=process.cwd(), out=join(root,'public');
const rootFiles=['index.html','style.css','robots.txt','sitemap.xml','llms.txt'];
const assertFile=async p=>{const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink())throw Error(`Expected plain file: ${p}`)};
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
const entries=await readdir(root,{withFileTypes:true});
for(const ent of entries)if(ent.isFile()&&/^[0-9a-f]{32}\.txt$/.test(ent.name))rootFiles.push(ent.name);
for(const ent of entries){
 if(ent.name==='.well-known')throw Error('Unhandled public directory .well-known; explicitly allow or exclude it');
 if(ent.name.startsWith('.') || ['public','scripts','graphify-out','node_modules'].includes(ent.name))continue;
 if(ent.isFile()&&!rootFiles.includes(ent.name)&&ent.name!=='vercel.json')throw Error(`Unhandled root file ${ent.name}; explicitly allow or exclude it`);
 if(!ent.isFile()&&!ent.isDirectory())throw Error(`Unsupported root entry ${ent.name}`);
}
for(const name of rootFiles){await assertFile(join(root,name));await copyFile(join(root,name),join(out,name))}
for(const ent of entries){
 if(!ent.isDirectory()||ent.name.startsWith('.')||['public','scripts','graphify-out','node_modules'].includes(ent.name))continue;
 if(!/^[-a-z0-9]+$/.test(ent.name))throw Error(`Unhandled root directory ${ent.name}; explicitly allow or exclude it`);
 const source=join(root,ent.name),files=await readdir(source,{withFileTypes:true});
 const index=files.find(x=>x.name==='index.html');if(!index)throw Error(`Unhandled root directory ${ent.name}; explicitly allow or exclude it`);
 if(files.some(x=>x.name!=='index.html'&&!x.name.startsWith('.')))throw Error(`Unhandled public asset in ${ent.name}; extend allowlist`);
 await assertFile(join(source,'index.html'));await mkdir(join(out,ent.name));await copyFile(join(source,'index.html'),join(out,ent.name,'index.html'));
}
const xml=await readFile(join(out,'sitemap.xml'),'utf8');
const locs=[...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map(x=>new URL(x[1].trim()));
if(!locs.length)throw Error('sitemap has no URLs');
for(const u of locs){if(u.hostname!=='claude-api-pricing.vercel.app')throw Error(`Unexpected sitemap host ${u.hostname}`);const path=decodeURIComponent(u.pathname).split('/').filter(Boolean);if(path.some(p=>p==='..'||p==='.'||p.startsWith('.')))throw Error('Invalid sitemap path');await assertFile(join(out,...path,'index.html'));}
const listOutput=async dir=>{const found=[];for(const ent of await readdir(dir,{withFileTypes:true})){const path=join(dir,ent.name);if(ent.isDirectory())found.push(...await listOutput(path));else if(ent.isFile())found.push(path);else throw Error(`Unexpected output entry ${path}`)}return found};
const outputs=(await listOutput(out)).sort((a,b)=>{const x=relative(out,a),y=relative(out,b);return x<y?-1:x>y?1:0});
const manifest=createHash('sha256');
for(const path of outputs){const hash=createHash('sha256').update(await readFile(path)).digest('hex');manifest.update(relative(out,path)+'\0'+hash+'\n')}
console.log(`Safe static output ready; root guard enabled; ${outputs.length} public files; ${locs.length} sitemap entries checked; manifest-sha256 ${manifest.digest('hex')}`);
