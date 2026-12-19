'use strict';
const vscode=require('vscode');
const openBridge=require('./bridge');
const Link=require('./sync');
const {readSettings,retryDelay}=require('./settings');
const {comparison,pair}=require('./detection');

function activate(context) {
  const {window,workspace,commands,StatusBarAlignment,ConfigurationTarget}=vscode;
  const status=window.createStatusBarItem('paneLink',StatusBarAlignment.Right,30);
  status.name='Pane Link';
  status.command='paneLink.toggle';
  const output=window.createOutputChannel('Pane Link');
  const log=line=>output.appendLine(String(line).trim());
  const settings=()=>readSettings(workspace.getConfiguration('paneLink'));
  const enabled=()=>settings().enabled;
  let current,disposed=false;
  function show(icon,title,detail){
    status.text='$('+icon+') Scroll sync'+title;
    status.tooltip=detail+'\nClick to turn scroll sync '+(enabled()?'off.':'on.');
    status.show();
  }
  function stop(){
    const old=current;
    current=undefined;
    if(old){clearTimeout(old.timer); old.bridge?.close();}
  }
  function refresh(){
    if(disposed) return;
    const options=settings();
    const tabs=comparison(vscode,options.trigger);
    if(!tabs || !workspace.isTrusted){stop(); status.hide(); return;}
    if(!enabled()){stop(); show('debug-disconnect',' off','Automatic scrolling is paused.'); return;}
    if(!window.state.focused){stop(); status.hide();return;}
    if(current && tabs.length===current.tabs.length && tabs.every((t,i)=>t===current.tabs[i])) return;
    stop();
    const session=current={tabs,tries:0};
    const backend=options.tracking==='relative'?'percentage':options.tracking;
    const poll=()=>later(tick,session.link?options.pollIntervalMs:options.wheelPollIntervalMs);
    const live=()=>session===current;
    function later(fn,ms){
      if(live()) session.timer=setTimeout(()=>{if(live()) fn().catch(fail);},ms);
    }
    function fail(error){
      if(!live()) return;
      const reason=error.message||String(error);
      stop();log(reason);
      show('warning',' unavailable',reason);
    }
    async function ask(line){
      const response=await session.bridge.request(line);
      if(!live()) throw Error('Comparison closed');
      return response;
    }
    function sample(line){
      const fields=line.split(' '), values=fields.slice(1).map(Number);
      if(fields[0]!=='read'||fields.length!==4||!values.slice(0,2).every(v=>v>=0&&v<=100)||
        ![-1,0,1].includes(values[2])) throw Error('The preview did not provide two scroll positions.');
      return values;
    }
    async function tick(){
      const result=await ask(session.link?'read':'poll');
      if(result==='inactive'||result==='changed') return restart();
      if(session.link){
        const [a,b,hover]=sample(result);
        const change=session.link.next([a,b],hover,Date.now());
        if(change && await ask('set '+change.target+' '+change.value)!=='ok') return restart();
      } else if(result!=='ok') throw Error('Wheel forwarding stopped.');
      poll();
    }
    function restart(){
      if(!live()) return;
      stop();refresh();
    }
    async function detect(){
      if(backend==='wheel' && process.platform==='win32')
        throw Error('Wheel tracking is unavailable on Windows. Choose Automatic or a scrollbar option in Pane Link settings.');
      if(!session.bridge){
        await openBridge.preflight();
        if(!live()) return;
        session.bridge=openBridge(context.extensionPath,log,fail);
      }
      const response=await ask('detect');
      const indices=response.startsWith('boxes ')?pair(JSON.parse(response.slice(6))):undefined;
      const reply=indices?await ask('pair '+indices.join(' ')+(backend==='auto'?'':' '+backend)):'waiting';
      if(['waiting','changed','inactive'].includes(reply)){
        session.tries++;
        if(session.tries>=4){
          const hint=indices?'The viewer has no supported vertical scroll controls yet.':
            'Waiting for two accessible, side-by-side previews.';
          show('info',' waiting',hint+' Detection retries automatically.');
        }
        later(detect,retryDelay(options,session.tries));
        return;
      }
      if(reply==='wheel'){
        if(backend==='percentage') throw Error('This tracking option requires two accessible scrollbars.');
        show('link','','Wheel scrolling is linked. Different page lengths may drift.');
      }else{
        if(backend==='wheel') throw Error('Wheel forwarding is unavailable on this desktop.');
        const [a,b]=sample(reply);
        // Keep both positions intact until someone actually scrolls.
        session.link=new Link(a,b,options);
        show('link','',options.tracking==='relative'?'Keeping the original scroll offset.':'Linked by vertical scroll percentage.');
      }
      poll();
    }
    show('sync~spin','', 'Looking for two preview panes…');
    later(detect,options.linkDelayMs);
  }
  context.subscriptions.push(status,output,{dispose(){disposed=true;stop();}},
    commands.registerCommand('paneLink.toggle',async()=>{
      await workspace.getConfiguration('paneLink').update('enabled',!enabled(),ConfigurationTarget.Global);
      refresh();
    }),
    workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration('paneLink')){stop();refresh();}}),
    window.onDidChangeWindowState(refresh),window.onDidChangeVisibleTextEditors(refresh),
    window.onDidChangeActiveTextEditor(refresh),window.tabGroups.onDidChangeTabs(refresh),
    window.tabGroups.onDidChangeTabGroups(refresh));
  refresh();
}
module.exports={activate};
