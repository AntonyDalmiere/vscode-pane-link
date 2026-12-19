'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Link = require('../sync');
test('idle views do not send updates',()=>{
  const link=new Link(10,10);
  assert.equal(link.next([10,10],0,0),undefined);
});
test('both directions work, including endpoints',()=>{
  const link=new Link(30,30);
  assert.deepEqual(link.next([100,30],0,0),{target:1,value:100});
  assert.equal(link.next([100,100],0,60),undefined);
  assert.deepEqual(link.next([100,0],1,100),{target:0,value:0});
  assert.equal(link.next([0,0],1,150),undefined);
});
test('intermediate animation and rounded echo cannot reverse the source',()=>{
  const link=new Link(0,0);
  assert.deepEqual(link.next([15,0],0,0),{target:1,value:15});
  assert.equal(link.next([15,7],0,60),undefined);
  assert.deepEqual(link.next([35,15],0,120),{target:1,value:35});
  assert.equal(link.next([35,35.04],0,180),undefined);
});
test('user can override a pending update in the other pane',()=>{
  const link=new Link(0,0);
  link.next([15,0],0,0);
  assert.deepEqual(link.next([15,60],1,100),{target:0,value:60});
});
test('simultaneous movement picks hovered pane',()=>{
  const link=new Link(0,0);
  assert.deepEqual(link.next([15,55],1,0),{target:0,value:55});
});
test('invalid provider values fail closed',()=>{
  for (const v of [NaN,-1,101,Infinity]) assert.throws(()=>new Link(0,0).next([0,v],1,0));
});
test('provider rounding at rest does not produce a loop',()=>{
  const link=new Link(0,0);
  let current=[50.031,0], writes=0;
  for(let i=0;i<100;i++){
    const change=link.next(current,0,i*60);
    if(change) {current[change.target]=Math.round(change.value);writes++;}
  }
  assert.equal(writes,1);
});
test('relative movement keeps the original offset after clamping and reversing',()=>{
  const link=new Link(10,45,{tracking:'relative'});
  assert.deepEqual(link.next([80,45],0,0),{target:1,value:100});
  assert.equal(link.next([80,100],0,50),undefined);
  assert.deepEqual(link.next([50,100],0,100),{target:1,value:85});
  assert.equal(link.next([50,85],0,150),undefined);
  assert.deepEqual(link.next([50,65],1,200),{target:0,value:30});
  assert.equal(link.next([30,65],1,250),undefined);
  assert.deepEqual(link.next([30,5],1,300),{target:0,value:0});
});
test('feedback delay can be customized or disabled',()=>{
  for(const feedbackDelayMs of [0,100,1000]){
    const link=new Link(0,0,{feedbackDelayMs});
    link.next([25,0],0,0);
    if(feedbackDelayMs)assert.equal(link.next([25,10],-1,feedbackDelayMs-1),undefined);
    assert.deepEqual(link.next([25,12],-1,feedbackDelayMs),{target:0,value:12});
  }
});
