'use strict';
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const cache=new Map();
function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file);const m={exports:{}};cache.set(file,m.exports);const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',out)(id=>{const target=path.resolve(path.dirname(file),id);return load(fs.existsSync(target+'.ts')?target+'.ts':path.join(target,'index.ts'));},m,m.exports);cache.set(file,m.exports);return m.exports;}
module.exports=load(path.join(__dirname,'../src/lib/errors/index.ts'));
