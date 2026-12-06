// Offline migration. Default: converts RED4ext C++ plugin sources to a RED4ext-MP client module with tools/cpp2js
// (pure text processing: nothing is compiled, loaded or executed). --scaffold-only keeps the old disabled scaffold.
const fs=require('node:fs'),path=require('node:path');
const {scan}=require('./scan.cjs');
const version=require('../package.json').version;
const SOURCE_EXT=/\.(cpp|cc|cxx|hpp|hh|hxx|h|inl|ipp)$/i;
const LIMITS={files:512,fileBytes:2*1024*1024,totalBytes:16*1024*1024,entries:10000};

// Directories of vendored third-party code (spdlog, fmt, json, RED4ext.SDK copies): not plugin sources. They are not
// converted (cpp2js maps the known libraries through its table) and are listed in skippedSources.
const VENDORED=new Set(['deps','dep','third_party','thirdparty','third-party','vendor','vendors','external','externals','extern','submodules']);

// Reads the C++ sources under root: no symlinks, no files outside root, bounded size and count. Never throws on the
// limits: a file that cannot be read is listed in skipped (reported as a blocker), a tree beyond the converter's
// limits sets tooLarge (migrate then keeps the scaffold client.js and says why).
function readSources(root){
 const files=[],skipped=[];let total=0,entries=0,tooLarge=null;
 const realRoot=fs.realpathSync(root);
 const relOf=p=>path.relative(root,p).replace(/\\/g,'/')||path.basename(p);
 (function walk(p,depth){
  if(tooLarge)return;
  const stat=fs.lstatSync(p);
  if(stat.isSymbolicLink()){skipped.push({path:relOf(p),reason:'symlink not followed'});return;}
  if(++entries>LIMITS.entries){tooLarge='more than '+LIMITS.entries+' files and directories';return;}
  if(stat.isDirectory()){
   if(depth>64){skipped.push({path:relOf(p)+'/',reason:'directory nested too deep'});return;}
   for(const name of fs.readdirSync(p).sort()){
    if(['.git','node_modules'].includes(name))continue;
    const child=path.join(p,name);
    if(VENDORED.has(name.toLowerCase())&&fs.lstatSync(child).isDirectory()){skipped.push({path:relOf(child)+'/',reason:'vendored dependency directory (not converted)',vendored:true});continue;}
    walk(child,depth+1);
    if(tooLarge)return;
   }
   return;
  }
  if(!stat.isFile()||!SOURCE_EXT.test(p))return;
  const rel=relOf(p);
  const real=fs.realpathSync(p);
  if(real!==realRoot&&!real.startsWith(realRoot+path.sep)){skipped.push({path:rel,reason:'outside the source tree'});return;}
  if(stat.size>LIMITS.fileBytes){skipped.push({path:rel,reason:'larger than '+LIMITS.fileBytes+' bytes'});return;}
  if(files.length>=LIMITS.files){tooLarge='more than '+LIMITS.files+' C++ sources';return;}
  total+=stat.size;
  if(total>LIMITS.totalBytes){tooLarge='C++ sources larger than '+LIMITS.totalBytes+' bytes in total';return;}
  files.push({path:rel,text:fs.readFileSync(p,'utf8')});
 })(root,0);
 return {files,skipped,tooLarge};
}

function scaffoldModule(id,side){
 const moduleId=id+'_'+side;
 return `// Generated scaffold, deliberately incomplete. Do not enable before manual port.
({
  Query:()=>({id:${JSON.stringify(moduleId)},name:${JSON.stringify(id+' '+side)},version:"0.0.1",side:${JSON.stringify(side)},minRuntimeVersion:${JSON.stringify(version)},dependencies:[]}),
  Supports:()=>1,
  Main(handle,reason,sdk){
    if(reason===0){
      // TODO: port reviewed source and replace this failure with actual initialization.
      throw Error("Manual port incomplete: "+handle);
    }
    return true;
  }
})
`;
}

function migrate(source,id,output,options={}){
 if(typeof id!=='string'||!/^[a-z][a-z0-9_]{0,30}$/.test(id))throw Error('Plugin id must match [a-z][a-z0-9_]{0,30}');
 if(!source||!output)throw Error('Source and output are required');
 source=path.resolve(source);output=path.resolve(output);
 if(fs.existsSync(output)||fs.lstatSync(source).isSymbolicLink())throw Error('Output must be a new directory; source cannot be a symlink');
 const scaffoldOnly=options.scaffoldOnly===true;
 const report=scan(source);
 const summary={id,runtime:version,warning:scaffoldOnly?'Scaffold only: manual port required; this report is heuristic, not a compiler.'
   :'Converted by tools/cpp2js (source-to-source, nothing executed). Every untranslated construct throws when reached; review migration-report.md before enabling.',
  blockers:report.files.filter(f=>f.status==='unsupported-binary'),
  sourceScripts:report.files.filter(f=>f.status==='compile-offline'),
  assetCandidates:report.files.filter(f=>f.status==='asset-candidate'),
  issues:report.issues,files:report.files};
 // Convert before creating anything, so a converter failure leaves no partial output.
 let conversion=null,skipped=[],tooLarge=null;
 if(!scaffoldOnly){
  const stat=fs.statSync(source);
  const single=!stat.isDirectory()&&SOURCE_EXT.test(source);
  const read=stat.isDirectory()?readSources(source)
   :single&&stat.size<=LIMITS.fileBytes?{files:[{path:path.basename(source),text:fs.readFileSync(source,'utf8')}],skipped:[]}
   :{files:[],skipped:single?[{path:path.basename(source),reason:'larger than '+LIMITS.fileBytes+' bytes'}]:[]};
  skipped=read.skipped;
  // Sources that were not read (symlink, outside the tree, too large) are blockers: their code is missing.
  for(const sk of skipped)if(!sk.vendored)summary.blockers.push({path:sk.path,status:'skipped-source',reason:'cpp2js did not read this source: '+sk.reason});
  if(read.tooLarge){
   tooLarge=read.tooLarge;
   summary.blockers.push({path:'.',status:'conversion-skipped',reason:'too many sources for cpp2js ('+read.tooLarge+'); client.js is the disabled scaffold. Use --scaffold-only, or pass the plugin\'s own src/ folder'});
  }else if(read.files.length){
   const {convertProject}=require('./cpp2js/index.cjs');
   conversion=convertProject(read.files,{pluginId:id,runtimeVersion:version,target:options.target||version,skippedSources:skipped.filter(sk=>!sk.vendored)});
  }
 }
 fs.mkdirSync(output); // no overwrite, including if another process created it
 const put=(name,data)=>{const p=path.join(output,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data,{flag:'wx'});};
 put('plugins/'+id+'/server.js',scaffoldModule(id,'server'));
 put('plugins/'+id+'/client.js',conversion?conversion.code:scaffoldModule(id,'client'));
 const manifest=Object.fromEntries(['server','client'].map(side=>[side,[{path:'plugins/'+id+'/'+side+'.js',enabled:false,config:{}}]]));
 put('plugins.fragment.json',JSON.stringify(manifest,null,2)+'\n');
 if(conversion){
  summary.conversion={...conversion.report,skippedSources:skipped};
  // A source file cpp2js could not parse is a blocker: its functions are missing from client.js (Main throws on load).
  for(const pe of conversion.report.parseErrors)summary.blockers.push({path:pe.file,status:'parse-error',reason:'cpp2js could not parse this file: '+pe.message});
  put('migration-report.md',conversion.markdown);
  if(conversion.stubs)put(conversion.stubs.path,conversion.stubs.text);
 }else if(!scaffoldOnly)summary.conversion={module:null,note:tooLarge?'Too many sources for cpp2js ('+tooLarge+'); client.js is the disabled scaffold. Use --scaffold-only, or pass the plugin\'s own src/ folder.'
   :skipped.some(sk=>!sk.vendored)?'No C++ source could be read (see skippedSources); client.js is the disabled scaffold.':'No C++ sources found; client.js is the disabled scaffold.',skippedSources:skipped};
 put('migration-report.json',JSON.stringify(summary,null,2)+'\n');
 put('README.md',conversion?`# Migration: ${id}
Generated for RED4ext-MP ${version} by tools/cpp2js. The C++ sources were converted text-to-text; nothing was
compiled, loaded or executed, and the original files were not changed.
1. Read migration-report.md: every function is marked translated, partial or untranslated, and every untranslated
   construct is listed with file, line, reason and a suggested RED4ext-MP API.
2. plugins/${id}/client.js is the converted module. Untranslated code throws a descriptive error when it is reached.
   plugins/${id}/server.js is the old disabled scaffold.
3. Compile redscript offline, place the output under assets/${id}/ and declare it in assets.json.${conversion.stubs?`
   Suggested stubs for native functions on engine classes: ${conversion.stubs.path}.`:''}
4. Copy the reviewed modules into RED4ext-MP and merge (do not replace) plugins.fragment.json into plugins.json.
5. Enable entries deliberately after npm run build, npm run verify, npm test and a live CyberMP integration test.
`:`# Migration scaffold: ${id}
Generated for RED4ext-MP ${version}. This is NOT a converted mod.
1. Review migration-report.json and the original source; binaries cannot be loaded.
2. Port server logic to plugins/${id}/server.js, client logic to client.js. Keep native calls on client.
3. Review assets individually, compile redscript offline where required, and declare compatible output in assets.json.
4. Copy the reviewed modules into RED4ext-MP, merge (do not replace) plugins.fragment.json entries into plugins.json.
5. Replace incomplete Main implementations, test dependencies, enable entries deliberately.
6. Run npm run build, npm run verify, npm test and a live CyberMP integration test.
No source code or assets were copied or executed. Original files were not changed.
`);
 const out={output,summary:{blockers:summary.blockers.length,sourceScripts:summary.sourceScripts.length,assetCandidates:summary.assetCandidates.length,issues:summary.issues.length}};
 if(conversion)out.conversion=conversion.report.summary;
 return out;
}

function parseArgs(argv){
 const positional=[],options={};
 for(let i=0;i<argv.length;i++){
  const a=argv[i];
  if(a==='--scaffold-only')options.scaffoldOnly=true;
  else if(a==='--target'){options.target=argv[++i];if(!/^\d+\.\d+\.\d+$/.test(options.target||''))throw Error('--target expects a version such as 0.3.0');}
  else if(a.startsWith('--'))throw Error('Unknown option: '+a);
  else positional.push(a);
 }
 return {positional,options};
}
if(require.main===module){
 try{
  const {positional,options}=parseArgs(process.argv.slice(2));
  if(positional.length!==3)throw Error('Usage: node tools/migrate.cjs [--scaffold-only] [--target <version>] <source> <plugin_id> <new_output_dir>');
  console.log(JSON.stringify(migrate(...positional,options),null,2));
 }
 catch(e){console.error(String(e));process.exitCode=1;}
}
module.exports={migrate};
