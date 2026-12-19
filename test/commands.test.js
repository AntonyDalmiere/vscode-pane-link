'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const pkg=require('../package.json');
const {pair}=require('../detection');
const {launch}=require('../bridge');
class Custom {
  constructor(viewType='h5p.preview',path,revision=''){
    this.viewType=viewType;
    if(path)this.uri={path,toString:()=>('file://'+path+revision)};
  }
}
class Webview extends Custom {}
class Text {}
class NotebookDiff {}
const boxes='boxes [[270,90,520,600],[791,90,510,600]]';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function setup(replies=[],inputs=[new Custom(),new Custom()],enabled=true,visible=[],label='lesson.h5p',options={trigger:'sameViewer'},platform='linux'){
  const calls=[],cmds={},events={},logs=[],changes=[];
  const bar={show(){this.visible=true;},hide(){this.visible=false;}};
  let timer,delay;
  const groups=inputs.map((input,i)=>({viewColumn:i+1,activeTab:{input,label,group:{viewColumn:i+1}}}));
  const tabs={activeTabGroup:groups[0],all:groups,onDidChangeTabs:fn=>events.tabs=fn,onDidChangeTabGroups:fn=>events.groups=fn};
  const vscode={TabInputCustom:Custom,TabInputWebview:Webview,TabInputText:Text,TabInputNotebookDiff:NotebookDiff,
    commands:{registerCommand:(id,fn)=>cmds[id]=fn},ConfigurationTarget:{Global:1},
    workspace:{isTrusted:true,getConfiguration:()=>({get:(k,d)=>k==='enabled'?enabled:(options[k]??d),
      update:async(key,val,target)=>{changes.push([key,val,target]);enabled=val;}}),
      onDidChangeConfiguration:fn=>events.config=fn},
    window:{state:{focused:true},visibleTextEditors:visible,tabGroups:tabs,
      createStatusBarItem:()=>bar,createOutputChannel:()=>({appendLine:msg=>logs.push(msg)}),
      onDidChangeWindowState:fn=>events.focus=fn,onDidChangeVisibleTextEditors:fn=>events.visible=fn,
      onDidChangeActiveTextEditor:fn=>events.active=fn},StatusBarAlignment:{Right:2}};
  const bridge={request:async cmd=>{calls.push(cmd);const value=replies.shift();if(value instanceof Error)throw value;return value;},
    close(){calls.push('closed');}};
  const sandbox={process:{platform},module:{exports:{}},setTimeout:(fn,ms)=>{delay=ms;return timer=fn;},clearTimeout:fn=>{if(fn===timer)timer=null;},
    require:n=>n==='vscode'?vscode:n==='./bridge'?Object.assign(()=>bridge,{preflight:async()=>{}}):require('../'+n.slice(2))};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','extension.js'),'utf8'),sandbox);
  const subscriptions=[];
  sandbox.module.exports.activate({subscriptions});
  return {calls,events,changes,cmds,logs,vscode,bar,tabs,subscriptions,delay:()=>delay,
    step:async()=>{const fn=timer;timer=null;assert.ok(fn);fn();await tick();},pending:()=>!!timer};
}

test('one switch, enabled by default, no key bindings or additional actions',()=>{
  const config=pkg.contributes.configuration[0].properties;
  assert.deepEqual(Object.keys(config),['paneLink.enabled','paneLink.trigger','paneLink.tracking']);
  assert.equal(config['paneLink.trigger'].default,'diffOnly');
  assert.equal(config['paneLink.tracking'].default,'auto');
  assert.equal(config['paneLink.enabled'].default,true);
  assert.deepEqual(pkg.contributes.commands.map(x=>x.command),['paneLink.toggle']);
  assert.equal(pkg.contributes.keybindings,undefined);
  assert.equal(setup().bar.command,'paneLink.toggle');
});
test('does nothing in unrelated contexts',()=>{
  for(const inputs of [[],[new Text()],[new NotebookDiff()],[new Custom()],[new Custom(),new Custom('pdf')],
    [new Custom(),new Custom(),new Custom()],[new Text(),new Custom(),new Custom()]]){
    const x=setup([],inputs);
    assert.ok(!x.bar.visible && !x.pending());
  }
});
test('ignores normal text diffs',()=>{
  const x=setup([],[{original:'a',modified:'b'}],true,[{document:{uri:'b'}}]);
  assert.ok(!x.pending());
});
test('detects a single rendered diff and an unidentified custom diff',()=>{
  assert.ok(setup([],[{original:'a',modified:'b'}]).pending());
  assert.ok(setup([],[undefined],true,[],'old ↔ new').pending());
  assert.ok(setup([],[new Webview(),new Webview()]).pending());
});
test('sameViewer links two open previews without an initial scroll or command',async()=>{
  const x=setup([boxes,'read 8 51 -1','read 8 70 1','ok','read 8 70 1']);
  await x.step();
  assert.deepEqual(x.calls,['detect','pair 0 1']);
  assert.match(x.bar.text,/\$\(link\)/);
  await x.step();await x.step();
  assert.deepEqual(x.calls.slice(2),['read','set 0 70','read']);
});
test('opening a second preview later starts detection and closing it releases the helper',async()=>{
  const x=setup([boxes,'wheel','ok'],[new Custom()]);
  x.tabs.all.push({activeTab:{input:new Custom()}});
  x.events.groups();
  await x.step();await x.step();
  x.tabs.all.pop();x.events.tabs();
  assert.deepEqual(x.calls,['detect','pair 0 1','poll','closed']);
  assert.ok(!x.pending()&&!x.bar.visible);
});
test('changing focus between preview groups does not restart the helper',async()=>{
  const x=setup([boxes,'wheel']);
  await x.step();
  x.tabs.activeTabGroup=x.tabs.all[1];x.events.groups();
  assert.deepEqual(x.calls,['detect','pair 0 1']);
});
test('loss of window focus stops the bridge and focus restores it',async()=>{
  const x=setup([boxes,'wheel',boxes,'wheel']);
  await x.step();x.vscode.window.state.focused=false;x.events.focus();
  assert.ok(!x.pending());
  x.vscode.window.state.focused=true;x.events.focus();await x.step();
  assert.deepEqual(x.calls,['detect','pair 0 1','closed','detect','pair 0 1']);
});
test('toggle persists at user scope, works even while loading',async()=>{
  const x=setup([boxes,'wheel']);
  const toggle=x.cmds['paneLink.toggle'];
  await toggle();
  assert.ok(!x.pending());assert.match(x.bar.text,/off/);
  await toggle();await x.step();await toggle();
  assert.deepEqual(x.changes,[['enabled',false,1],['enabled',true,1],['enabled',false,1]]);
  assert.equal(x.calls.at(-1),'closed');
});
test('waits for delayed webviews with no false indication of success',async()=>{
  const x=setup(['boxes []','boxes []','boxes []','boxes []',boxes,'wheel']);
  for(let i=0;i<4;i++)await x.step();
  assert.match(x.bar.text,/waiting/);
  await x.step();assert.match(x.bar.text,/\$\(link\)/);
});
test('a late response after disable cannot re-enable scrolling',async()=>{
  let resolve;
  const x=setup([new Promise(r=>resolve=r)]);
  await x.step();await x.cmds['paneLink.toggle']();resolve(boxes);await tick();
  assert.deepEqual(x.calls,['detect','closed']);
  assert.match(x.bar.text,/off/);assert.ok(!x.pending());
});
test('helper errors explain the problem in the tooltip',async()=>{
  const x=setup([Error('Accessibility permission required')]);
  await x.step();
  assert.match(x.bar.tooltip,/permission/);assert.match(x.bar.text,/unavailable/);
  assert.ok(!x.pending());
});
test('rechecks after layout change and disposes with the extension',async()=>{
  const x=setup([boxes,'wheel','changed',boxes,'read 0 0 -1']);
  await x.step();await x.step();await x.step();
  x.subscriptions.find(s=>s?.dispose).dispose();
  assert.deepEqual(x.calls,['detect','pair 0 1','poll','closed','detect','pair 0 1','closed']);
  assert.ok(!x.pending());
});
test('selects adjacent panes, collapses iframe layers and ignores workbench frame',()=>{
  assert.deepEqual(pair([[0,0,1570,900],[801,80,600,700],[200,80,600,700],[205,85,590,690]]),[2,1]);
  assert.deepEqual(pair([[-1450,80,420,600],[-1020,80,680,600]]),[0,1]);
});
test('refuses ambiguous, stacked, duplicate, malformed and overlapping panes',()=>{
  const a=[0,0,420,600];
  for(const other of [[a],[null],[[]],[[430,0,420,600],[860,0,420,600]],[[200,0,400,600]],[[0,600,420,600]],[[425,0,420,60]]]){
    assert.equal(pair([a,...other]),undefined);
  }
});
test('platform launchers use the shipped helper without npm downloads',()=>{
  assert.match(launch('win32','C:\\Pane Link',{})[0],/powershell.exe$/);
  assert.deepEqual(launch('linux','/p a',{})[1],['-I','-u',path.join('/p a','linux.py')]);
  assert.deepEqual(launch('darwin','/p a',{})[1],['swift',path.join('/p a','mac.swift')]);
});
test('a custom H5P diff with a single filename and unknown tab input is considered',()=>{
  assert.ok(setup([],[undefined],true,[],'course.h5p (Working Tree)').pending());
});
test('a stale detection request cannot write after a tab replacement',async()=>{
  let resolve;
  const x=setup([boxes,new Promise(r=>resolve=r)]);
  await x.step();
  x.tabs.all[1].activeTab={input:new Text()};x.events.tabs();resolve('read 0 70 0');await tick();
  assert.ok(!x.pending()&&!x.bar.visible);
  assert.deepEqual(x.calls,['detect','pair 0 1','closed']);
});
test('missing access to scroll controls is explained and retried',async()=>{
  const x=setup(Array(4).fill([boxes,'waiting']).flat());
  for(let i=0;i<4;i++) await x.step();
  assert.match(x.bar.tooltip,/scroll controls/);assert.ok(x.pending());
});

const file=(path,rev='')=>new Custom('h5p.preview',path,rev);
const diff=[{original:'before.h5p',modified:'after.h5p'}];
function configured(inputs,options={},responses=[],platform='linux'){
  return setup(responses,inputs,true,[],'lesson.h5p',options,platform);
}
test('default never pairs independent files even with identical labels, names or URIs',()=>{
  for(const other of ['/b.h5p','/two/a.h5p','/a.h5p']){
    const x=configured([file('/a.h5p'),file(other)]);
    assert.ok(!x.pending()&&!x.bar.visible);
  }
  assert.equal(configured([new Webview(),new Webview()]).pending(),false);
  assert.equal(configured([undefined,undefined]).pending(),false);
  assert.equal(configured([undefined]).pending(),false);
  assert.ok(configured(diff).pending());
});
test('all triggers accept a rendered diff and reject a text diff',()=>{
  for(const trigger of ['diffOnly','sameFile','sameName','sameViewer']){
    assert.ok(configured(diff,{trigger}).pending());
    assert.ok(!setup([],diff,true,[{document:{uri:'after.h5p'}}],'before ↔ after',{trigger}).pending());
  }
});
test('URI and filename matches are separate choices',()=>{
  for(const [path,revision,expected] of [
    ['/a/a.h5p','',[true,true,true]],
    ['/a/a.h5p','?ref=HEAD',[false,true,true]],
    ['/b/a.h5p','',[false,true,true]],
    ['/a/A.h5p','',[false,false,true]],
    ['/b/b.h5p','',[false,false,true]],
    ['/a/a.pdf','',[false,false,true]]]){
    assert.deepEqual(['sameFile','sameName','sameViewer'].map(trigger=>
      configured([file('/a/a.h5p'),file(path,revision)],{trigger}).pending()),expected);
  }
});
test('missing file identity or different viewers cannot qualify for file matches',()=>{
  for(const trigger of ['sameFile','sameName']){
    assert.equal(configured([new Webview(),new Webview()],{trigger}).pending(),false);
    assert.equal(configured([file('/a'),new Custom('different','/a')],{trigger}).pending(),false);
  }
});
test('live trigger changes start and stop a pair while the previews stay open',async()=>{
  const options={};
  const x=configured([file('/one'),file('/two')],options,[boxes,'wheel']);
  const event={affectsConfiguration:key=>key==='paneLink'};
  assert.ok(!x.pending());
  options.trigger='sameViewer';x.events.config(event);await x.step();
  options.trigger='diffOnly';x.events.config(event);
  assert.deepEqual(x.calls,['detect','pair 0 1','closed']);
  assert.ok(!x.pending()&&!x.bar.visible);
});
test('scrollbar and wheel choices are sent to the helper explicitly',async()=>{
  for(const tracking of ['relative','percentage','wheel']){
    const x=configured(diff,{tracking},[boxes,tracking==='wheel'?'wheel':'read 15 35 0','read 20 35 0','ok']);
    await x.step();
    assert.equal(x.calls[1],'pair 0 1 '+(tracking==='relative'?'percentage':tracking));
    if(tracking!=='wheel'){
      await x.step();assert.equal(x.calls.at(-1),tracking==='relative'?'set 1 40':'set 1 20');
    }
  }
});
test('unsupported wheel tracking on Windows explains the limitation and does not launch',async()=>{
  const x=configured(diff,{tracking:'wheel'},[],'win32');
  await x.step();
  assert.match(x.bar.tooltip,/unavailable on Windows/);
  assert.deepEqual(x.calls,[]);
});
test('explicit percentage mode refuses silent fallback',async()=>{
  const x=configured(diff,{tracking:'percentage'},[boxes,'wheel']);
  await x.step();assert.match(x.bar.text,/unavailable/);assert.ok(!x.pending());
});
test('all timing controls apply, including first poll and capped retries',async()=>{
  const options={linkDelayMs:0,pollIntervalMs:35,wheelPollIntervalMs:14,retryDelayMs:100,maxRetryDelayMs:250};
  const x=configured(diff,options,['boxes []','boxes []','boxes []',boxes,'read 0 0 -1','read 0 0 -1',boxes,'wheel','ok']);
  assert.equal(x.delay(),0);
  for(const delay of [100,200,250,35,35]){
    await x.step();assert.equal(x.delay(),delay);
  }
  options.linkDelayMs=90;x.events.config({affectsConfiguration:()=>true});
  assert.equal(x.delay(),90);await x.step();assert.equal(x.delay(),14);
  await x.step();assert.equal(x.delay(),14);
});
test('invalid settings fail safely and cannot cause an unbounded interval',()=>{
  const {readSettings,retryDelay}=require('../settings');
  const raw={trigger:'invalid',tracking:'invalid',enabled:'no',pollIntervalMs:0,linkDelayMs:1.2,
    retryDelayMs:999999,maxRetryDelayMs:120};
  const opts=readSettings({get:(k,d)=>raw[k]??d});
  assert.equal(opts.trigger,'diffOnly');assert.equal(opts.tracking,'auto');
  assert.equal(opts.enabled,true);assert.equal(opts.pollIntervalMs,16);assert.equal(opts.linkDelayMs,240);
  assert.equal(retryDelay(opts,1),120);assert.equal(retryDelay(opts,10000),120);
});
