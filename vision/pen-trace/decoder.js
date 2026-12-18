'use strict';
// Fast path: ordinary, unfragmented AVC MP4. Unrecognized containers, edits,
// rotations and codecs go through native video playback instead.
function avcSamples(bytes,vw,vh){
  const view=new DataView(bytes),u=x=>view.getUint32(x),tag=x=>String.fromCharCode(...new Uint8Array(bytes,x,4));
  function boxes(a,b){
    const ls=[];
    for(let i=a;i+8<=b;){
      let n=u(i),type=tag(i+4),skip=8;
      if(n===1){n=Number(view.getBigUint64(i+8));skip=16}
      if(n<skip||n>b-i)break;
      ls.push({type,a:i+skip,b:i+n});i+=n;
    }
    return ls;
  }
  const child=(p,t,skip=0)=>boxes(p.a+skip,p.b).find(b=>b.type===t);
  const moov=child({a:0,b:bytes.byteLength},'moov');
  const track=boxes(moov.a,moov.b).find(b=>b.type==='trak'&&tag(child(child(b,'mdia'),'hdlr').a+8)==='vide');
  const mdia=child(track,'mdia'),hd=child(mdia,'mdhd').a,scale=u(hd+(view.getUint8(hd)?20:12));
  const tk=child(track,'tkhd').a,mat=tk+(view.getUint8(tk)?52:40);
  if(u(mat)!==65536||u(mat+16)!==65536)throw Error('rotation');
  const stbl=child(child(mdia,'minf'),'stbl'),table=t=>child(stbl,t)?.a;
  const desc=child(child(stbl,'stsd'),'avc1',8),avc=child(desc,'avcC',78);
  if(view.getUint16(desc.a+24)!==vw||view.getUint16(desc.a+26)!==vh)throw Error('geometry');
  const config={codec:'avc1.'+[1,2,3].map(k=>view.getUint8(avc.a+k).toString(16).padStart(2,'0')).join(''),description:new Uint8Array(bytes,avc.a,avc.b-avc.a)};
  const sizes=table('stsz'),chunks=table('stco')||table('co64'),mapping=table('stsc'),dur=table('stts'),keys=table('stss'),off=table('ctts');
  const count=u(sizes+8);
  if(!chunks||!scale||!count||count>50000||u(chunks+4)>50000)throw Error('size');
  const samples=[];
  for(let c=1,j=0;c<=u(chunks+4)&&samples.length<count;c++){
    if(j+1<u(mapping+4)&&u(mapping+8+12*(j+1))===c)j++;
    let pos=table('stco')?u(chunks+4+c*4):Number(view.getBigUint64(chunks+c*8));
    for(let k=0;k<u(mapping+12+12*j)&&samples.length<count;k++){
      const length=u(sizes+4)||u(sizes+12+samples.length*4);
      samples.push({type:keys?'delta':'key',data:new Uint8Array(bytes,pos,length)});
      pos+=length;
    }
  }
  if(samples.length!==count)throw Error('sample count');
  if(keys)for(let j=0;j<u(keys+4);j++)samples[u(keys+8+j*4)-1].type='key';
  function expand(pos,fn){
    for(let j=0,i=0;j<u(pos+4)&&i<count;j++){
      let n=u(pos+8+j*8),value=view.getInt32(pos+12+j*8);
      for(let k=0;k<n&&i<count;k++)fn(samples[i++],value);
    }
  }
  let time=0;
  expand(dur,(s,d)=>{s.timestamp=time;time+=d});
  if(off)expand(off,(s,d)=>{s.timestamp+=d});
  let min=Math.min(...samples.map(s=>s.timestamp));
  for(const s of samples)s.timestamp=Math.round((s.timestamp-min)*1e6/scale);
  return {config,samples,duration:time/scale};
}
async function fastDecode(file,v,begin,end,frame,signal){
  if(typeof VideoDecoder==='undefined'||file.size>150*1024*1024)throw Error('native');
  const bytes=await file.arrayBuffer();
  const {config,samples,duration}=avcSamples(bytes,v.videoWidth,v.videoHeight);
  if(Math.abs(duration-v.duration)>.115||!Number.isFinite(duration))throw Error('edits');
  if(!(await VideoDecoder.isConfigSupported(config)).supported)throw Error('decoder');
  let fail=null,last=-1;
  const dec=new VideoDecoder({output:f=>{
    try{
      const t=f.timestamp/1e6;
      if(!signal.aborted&&t>=begin-.0001&&t<=end&&t>=last+.022){frame(f,t);last=t}
    }catch(err){fail=err}finally{f.close()}
  },error:e=>{fail=e}});
  try{
    dec.configure(config);
    let first=0;
    for(let j=0;j<samples.length;j++)if(samples[j].type==='key'&&samples[j].timestamp<=begin*1e6)first=j;
    for(let i=first;i<samples.length;i++){
      const s=samples[i];
      if(s.timestamp/1e6>end+.5)break;
      while(dec.decodeQueueSize>6&&!fail&&!signal.aborted)await new Promise(r=>setTimeout(r,3));
      if(signal.aborted)return;
      if(fail)throw fail;
      dec.decode(new EncodedVideoChunk(s));
    }
    await dec.flush();
    if(fail||last<end-.25)throw fail||Error('incomplete');
  }finally{if(dec.state!=='closed')dec.close()}
}
function seek(v,t){
  if(Math.abs(v.currentTime-t)<.001&&!v.seeking&&v.readyState>=2)return Promise.resolve();
  return new Promise((res,rej)=>{
    const done=()=>{clearTimeout(timer);v.removeEventListener('seeked',done);res()};
    const timer=setTimeout(()=>{v.removeEventListener('seeked',done);rej(Error('無法定位影片，請改用 H.264 格式的 MP4。'))},5000);
    v.addEventListener('seeked',done);v.currentTime=t;
  })
}
async function nativeDecode(v,begin,end,frame,signal){
  await seek(v,begin);
  if(signal.aborted)return;
  if(!v.requestVideoFrameCallback){
    for(let t=begin;t<end&&!signal.aborted;t+=1/30){await seek(v,t);if(!signal.aborted)frame(v,t)}
    return;
  }
  return new Promise((resolve,reject)=>{
    let id,timeout,last=-1,finished=false;
    function finish(e){
      if(finished)return;
      finished=true;v.pause();v.playbackRate=1;
      clearTimeout(timeout);v.cancelVideoFrameCallback(id);
      signal.removeEventListener('abort',cancel);v.removeEventListener('ended',cancel);
      e?reject(e):resolve();
    }
    function cancel(){finish()}
    function tick(_,data){
      if(signal.aborted||finished||data.mediaTime>end)return finish();
      if(data.mediaTime-last>.022){
        try{frame(v,data.mediaTime)}catch(err){finish(err);return}
        last=data.mediaTime;
      }
      clearTimeout(timeout);timeout=setTimeout(()=>finish(Error('影片播放中斷，請讓此分頁保持在前景後重試。')),12000);
      id=v.requestVideoFrameCallback(tick);
    }
    signal.addEventListener('abort',cancel);v.addEventListener('ended',cancel);
    v.muted=true;v.playbackRate=.8;
    id=v.requestVideoFrameCallback(tick);
    v.play().catch(finish);
  });
}
