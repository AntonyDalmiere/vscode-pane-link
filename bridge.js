'use strict';
const {spawn,execFile} = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const startup = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName WindowsBase,UIAutomationTypes,UIAutomationClient",
  "$refs = @('System.dll','System.Core.dll',[System.Windows.Point].Assembly.Location,[System.Windows.Automation.ScrollPattern].Assembly.Location,[System.Windows.Automation.AutomationPattern].Assembly.Location)",
  "Add-Type -TypeDefinition ([IO.File]::ReadAllText($env:PANE_LINK_SOURCE)) -ReferencedAssemblies $refs -Language CSharp",
  "[PaneBridge]::Run()"
].join('; ');
function launch(platform, directory, env) {
  switch (platform) {
    case 'win32':
      return [path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32','WindowsPowerShell','v1.0','powershell.exe'),
        ['-NoLogo','-NoProfile','-NonInteractive','-Mta','-Command',startup]];
    case 'linux':
      return ['/usr/bin/python3',['-I','-u',path.join(directory,'linux.py')]];
    case 'darwin':
      return ['/usr/bin/xcrun',['swift',path.join(directory,'mac.swift')]];
    default: throw Error('This desktop operating system is unsupported.');
  }
}
// Check without launching the system's interactive developer-tools installer.
function preflight(){
  if(process.platform!=='darwin') return Promise.resolve();
  return new Promise((resolve,reject)=>{
    execFile('/usr/bin/xcode-select',['-p'],{timeout:4000},(err,dir)=>{
      if(err || !dir.trim()) reject(Error('Pane Link requires Swift from Xcode Command Line Tools on macOS.'));
      else resolve();
    });
  });
}
function openBridge(directory, log, onExit) {
  const [exe,args] = launch(process.platform,directory,process.env);
  const ps = spawn(exe,args,{
    windowsHide:true, cwd:directory, stdio:['pipe','pipe','pipe'],
    env:{ ...process.env, PANE_LINK_SOURCE:path.join(directory,'PaneBridge.cs'),
      PANE_LINK_EXE:process.execPath }
  });
  const reader = readline.createInterface({input:ps.stdout, crlfDelay:Infinity});
  let waiting, closed=false;
  function close(reason) {
    if (closed) return;
    closed = true;
    if (waiting) { clearTimeout(waiting.timeout); waiting.reject(Error(reason || 'Stopped')); waiting = null; }
    reader.close();
    ps.stdin.end();
    if (ps.exitCode === null) ps.kill();
    if (reason) onExit(reason);
  }
  ps.on('error', e=>close(e.message));
  ps.stdin.on('error',e=>close(e.message));
  ps.stderr.on('data',data=>log(String(data)));
  ps.on('close',code=>close('Local helper exited ('+code+'). Check the Pane Link output.'));
  reader.on('line',line=>{
    if (!waiting) return;
    const job=waiting;
    waiting=null;
    clearTimeout(job.timeout);
    if (line.startsWith('error ')) job.reject(Error(line.slice(6)));
    else job.resolve(line);
  });
  function request(line) {
    return new Promise((resolve,reject)=>{
      if (closed || waiting) return reject(Error('Local helper unavailable or busy.'));
      const timeout=setTimeout(()=>close('The local helper did not respond.'),line==='detect'?60000:5000);
      waiting={resolve,reject,timeout};
      ps.stdin.write(line+'\n');
    });
  }
  return {request,close};
}
module.exports = openBridge;
module.exports.launch = launch;
module.exports.preflight = preflight;
