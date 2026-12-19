'use strict';
// Standalone sample viewer. Each webview reads only its own scroll position.
const vscode=require('vscode');
const text=[
['New Moon','The Moon sits between Earth and the Sun. Its sunlit half faces away from Earth.','The Moon rises with the Sun. Its illuminated face points away from us.'],
['Waxing crescent','A thin crescent appears in the west just after sunset. Look low on the horizon.','After sunset, look west for a narrow arc. Earthshine can reveal the rest of the disk.'],
['First quarter','Half the visible disk is bright. The Moon has traveled a quarter of its orbit.','One quarter of the lunar cycle has passed. Half of the disk catches sunlight.'],
['Waxing gibbous','More than half of the disk is lit. The bright area grows a little each night.','The illuminated portion grows toward full. Look for shadows near the terminator.'],
['Full Moon','The Moon rises around sunset. Its entire visible face is bathed in sunlight.','Earth lies between the Moon and the Sun. The bright disk rises in the east at dusk.'],
['Waning gibbous','The bright area slowly shrinks. The Moon remains visible past sunrise.','Check the western sky in the morning. The illuminated disk is starting to shrink.'],
['Last quarter','The opposite half is now illuminated. The Moon rises around midnight.','The Moon is high around sunrise. The illuminated half now faces the other way.'],
['Waning crescent','Look east before dawn for a shrinking sliver of light. A new cycle is about to begin.','The last crescent is visible just before sunrise, low in the eastern sky.']
];
function page(i){
 const accent=['#54ddc9','#a8afff'][i];
 const cards=text.map(([name,first,second],j)=>{
 const paths=['','M50 0A50 50 0 0 1 50 100A32 50 0 0 0 50 0','M50 0A50 50 0 0 1 50 100Z','M50 0A50 50 0 0 1 50 100A29 50 0 0 1 50 0','M50 0A50 50 0 1 1 49.99 0','M50 0A50 50 0 0 0 50 100A29 50 0 0 0 50 0','M50 0A50 50 0 0 0 50 100Z','M50 0A50 50 0 0 0 50 100A32 50 0 0 1 50 0'];
 return `<article><svg viewBox="-12 -12 124 124"><circle cx="50" cy="50" r="58" fill="none" stroke="${accent}" opacity=".4" stroke-dasharray="1 5"/><circle cx="50" cy="50" r="50" fill="#222f47"/><path d="${paths[j]}" fill="${accent}"/><g fill="#071126" opacity=".14"><circle cx="38" cy="22" r="11"/><circle cx="63" cy="68" r="17"/><circle cx="21" cy="65" r="8"/><circle cx="70" cy="30" r="6"/></g></svg><section><label>PHASE 0${j+1}</label><h2>${name}</h2><p>${i?second:first}</p></section></article>`
 }).join('');
 return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>
 *{box-sizing:border-box}html,body{background:#0e1728;color:#f5f7ff;margin:0;padding:0;font:16px 'DejaVu Sans'}body{padding:0 6%}header{padding:29px 0 24px;position:sticky;top:0;background:#0e1728;z-index:3;border-bottom:1px solid #30415b}label{color:${accent};letter-spacing:2px;font:bold 12px 'DejaVu Sans Mono'}h1{font-size:28px;letter-spacing:-.7px;margin:9px 0 0}article{display:flex;align-items:center;gap:6%;height:192px;border-bottom:1px solid #26354d}svg{width:24%;flex-shrink:0}h2{font-size:22px;margin:6px 0 7px;letter-spacing:-.3px}p{color:#c3cee4;line-height:1.55;margin:0}::-webkit-scrollbar{width:7px}::-webkit-scrollbar-thumb{background:${accent};border-radius:8px}b{float:right;color:${accent};font:14px 'DejaVu Sans Mono';padding-top:5px}
 </style><header><b id="pct">0%</b><label>FIELD GUIDE &nbsp; / &nbsp; ${i?'REVISED':'ORIGINAL'}</label><h1>Phases of the Moon</h1></header>${cards}<script>window.onscroll=()=>{const pct=Math.round(100*scrollY/(document.documentElement.scrollHeight-innerHeight));document.getElementById('pct').textContent=pct+'%';}</script>`
}
exports.activate=async function(context){

 for(const i of [0,1]){
 if(i)await new Promise(r=>setTimeout(r,1100));
 const panel=vscode.window.createWebviewPanel('sample.guide',i?'Moon guide · Revised':'Moon guide · Original',i?2:1,{enableScripts:true,retainContextWhenHidden:true});

 panel.webview.html=page(i);
 context.subscriptions.push(panel);
 }

}
