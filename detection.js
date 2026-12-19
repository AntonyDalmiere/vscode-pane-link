'use strict';
// A tab is only a hint. Require an independent check of the actual desktop
// documents before enabling any scroll writes.
function matches(a,b,trigger) {
  if (!a.viewType || a.viewType!==b.viewType) return false;
  if (trigger==='sameViewer') return true;
  // A plain Webview has no reliable file identity. Never trust its tab title.
  if (!a.uri || !b.uri) return false;
  if (trigger==='sameFile') return a.uri.toString()===b.uri.toString();
  if (trigger==='sameName') {
    const name=uri=>uri.path?.split('/').pop();
    return !!name(a.uri) && name(a.uri)===name(b.uri);
  }
  return false;
}

function comparison(vscode,trigger='diffOnly') {
  const {tabGroups,visibleTextEditors}=vscode.window;
  const active=tabGroups.activeTabGroup?.activeTab;
  if (!active) return;
  const tabs=tabGroups.all.map(g=>g.activeTab).filter(Boolean);
  const input=active.input;
  const is=(i,type)=>typeof type==='function' && i instanceof type;
  const preview=i=>is(i,vscode.TabInputCustom)||is(i,vscode.TabInputWebview);
  const views=tabs.filter(t=>preview(t.input));
  if (views.length>=2) {
    if (views.length===2 && views.includes(active) &&
        matches(views[0].input,views[1].input,trigger)) return views;
    return;
  }
  if (is(input,vscode.TabInputNotebookDiff)||is(input,vscode.TabInputText)||
      is(input,vscode.TabInputNotebook)) return;
  if (input?.original && input?.modified) {
    if (visibleTextEditors.some(e=>[input.original,input.modified].some(
      u=>e.document.uri.toString()===u.toString()))) return;
    if (!views.length) return [active];
  }
  // Some rendered diffs have no public tab input. A lone filename is not
  // enough evidence. Do not treat a second unknown preview as part of a diff.
  const possibleViews=tabs.filter(t=>!t.input || preview(t.input));
  if (possibleViews.length!==1 || possibleViews[0]!==active ||
      visibleTextEditors.some(e=>e.viewColumn===active.group?.viewColumn)) return;
  const label=active.label||'';
  if (/[↔⟷⇄⇆]|\s+vs\.?\s+|\.h5p\b.*\.h5p\b/i.test(label) ||
      (!input && /\.h5p\s+\((Working Tree|Index|HEAD)\)$/i.test(label))) return [active];
}

// Each platform sends visible document rectangles, in window or screen units.
// Collapse duplicate iframe layers. Ambiguous layouts are left alone.
function pair(boxes) {
  const docs=[];
  for(const [index,box] of boxes.entries()){
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)) continue;
    const [x,y,w,h]=box;
    if(w>=120 && h>=100) docs.push({index,x,y,w,h});
  }
  const peers=[];
  for(const a of docs) for(const b of docs){
    const gap=b.x-a.x-a.w;
    const minH=Math.min(a.h,b.h),maxH=Math.max(a.h,b.h);
    if(gap < -3 || gap>Math.min(96,Math.min(a.w,b.w)*0.25) ||
       Math.abs(a.y-b.y)>Math.min(80,minH*0.18) || minH<maxH*0.72 ||
       Math.min(a.w,b.w)<Math.max(a.w,b.w)*0.28) continue;
    peers.push({a,b,area:(a.w+b.w)*minH});
  }
  peers.sort((u,v)=>v.area-u.area);
  if(!peers.length) return;
  const {a,b,area}=peers[0];
  const similar=(u,v)=>Math.abs(u.x+u.w/2-v.x-v.w/2)<v.w*0.35 &&
                         Math.abs(u.y+u.h/2-v.y-v.h/2)<v.h*0.35;
  if(peers.some(p=>p.area>=area*0.6 && (!similar(p.a,a)||!similar(p.b,b)))) return;
  return [a.index,b.index];
}
module.exports={comparison,pair};
