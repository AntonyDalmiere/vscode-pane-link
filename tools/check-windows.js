'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {launch}=require('../bridge');
const directory=path.resolve(__dirname,'..');
const [exe,args]=launch('win32',directory,process.env);
const result=spawnSync(exe,args,{
  cwd:directory, input:'read\r\n', encoding:'utf8',timeout:60000,
  env:{...process.env,PANE_LINK_SOURCE:path.join(directory,'PaneBridge.cs')}
});
if(result.error)throw result.error;
assert.equal(result.status,0,result.stderr);
assert.equal(result.stdout.trim(),'inactive',result.stderr);
