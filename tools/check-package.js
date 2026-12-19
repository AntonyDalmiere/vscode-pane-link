'use strict';
// Run after vsce package. The build job uses the unzip CLI on Ubuntu.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const pkg=require('../package.json');
const archive=pkg.name+'-'+pkg.version+'.vsix';
function read(entry){
  return execFileSync('unzip',['-p',archive,entry]);
}
execFileSync('unzip',['-t',archive]);
const entries=execFileSync('unzip',['-Z1',archive],{encoding:'utf8'}).trim().split('\n');
const expected=['[Content_Types].xml','extension.vsixmanifest','extension/package.json',
  ...pkg.files.map(name=>'extension/'+name.replace(/^(README|CHANGELOG)\.md$/,s=>s.toLowerCase()))];
assert.deepEqual(entries.sort(),expected.sort(),'Unexpected VSIX contents');
const packaged=JSON.parse(read('extension/package.json'));
for(const key of ['publisher','version','name','main','icon'])assert.equal(packaged[key],pkg[key]);
for(const name of pkg.files.filter(f=>!f.endsWith('.md'))){
  assert.ok(read('extension/'+name).equals(fs.readFileSync(name)),name);
}
const readme=read('extension/readme.md').toString();
assert.match(readme,/Antony Dalmiere/);
assert.match(readme,/https:\/\/(github\.com|raw\.githubusercontent\.com)\/AntonyDalmiere\/vscode-pane-link\/.*media\/demo\.gif/);
const gif=fs.readFileSync('media/demo.gif');
assert.equal(gif.subarray(0,6).toString(),'GIF89a');
assert.ok(gif.includes('NETSCAPE2.0'),'GIF must loop');
const icon=read('extension/'+pkg.icon);
assert.equal(icon.readUInt32BE(16),256);
assert.equal(icon.readUInt32BE(20),256);
console.log(archive+' passed package checks.');
