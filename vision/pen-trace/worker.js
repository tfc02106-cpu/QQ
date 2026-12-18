'use strict';
importScripts('engine.js','strokes.js');
const dict=library(PEN_DATA);
self.onmessage=async ({data:{raw,settings}})=>{
  try{
    const result=await analyze(raw,settings,dict,(done,total)=>postMessage({done,total}));
    postMessage({result});
  }catch(e){postMessage({error:e.message})}
};
