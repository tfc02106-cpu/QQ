/* TrackMaster • full-route side-wheel film */
(()=>{
'use strict';
const FPS=24, W=1280, H=720, cardW=612, sceneH=286, sceneTop=145;
const ink='#122f41', teal='#007368', alertInk='#b92320', red='#d5362b', muted='#4a6978';
const font='Arial,"Microsoft JhengHei","Noto Sans CJK TC","PingFang TC",sans-serif';
function box2(c,x,y,w,h,r,color){
 c.fillStyle=color;c.beginPath();
 if(r&&c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h);
 c.fill()
}
function text2(c,str,x,y,size,col=ink,weight=600,align='left'){
 c.font=weight+' '+size+'px '+font;c.textBaseline='middle';c.textAlign=align;
 c.fillStyle=col;c.fillText(str,x,y)
}
function stroke2(c,pts,color,width=1){
 c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.beginPath();
 for(let j=0;j<pts.length;j++)c[j?'lineTo':'moveTo'](...pts[j]);
 c.stroke()
}
function circle2(c,x,y,r,col){
 c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
}
function plotStatic(c,film){
 // The route inset follows the integrated centre line. Rotate its chord
 // to horizontal and magnify only the transverse coordinate for legibility.
 const N=g.n-1,A=Math.atan2(g.Y[N],g.X[N]),cs=Math.cos(A),sn=Math.sin(A);
 const len=Math.hypot(g.X[N],g.Y[N]),off=i=>cs*g.Y[i]-sn*g.X[i];
 let extent=0;
 for(let i=0;i<=N;i+=10)extent=Math.max(extent,Math.abs(off(i)));
 const line=i=>[400+444*(cs*g.X[i]+sn*g.Y[i])/len,35+17*off(i)/Math.max(.001,extent)];
 film.route=line;
 box2(c,0,0,W,H,0,'#eaf1f3');box2(c,0,0,W,84,0,'#102f40');
 box2(c,20,19,5,45,2,'#51d8b6');
 text2(c,'左軌側輪間隙',40,30,26,'white',700);
 text2(c,sgn(dir)+'　／　R '+radiusFmt(p.R)+' m　／　'+(p.orient>0?'先右彎，後左彎':'先左彎，後右彎'),40,59,16,'#bde1e7',500);
 const points=[];for(let i=0;i<=N;i+=40)points.push(line(i));
 stroke2(c,points,'#628698',8);stroke2(c,points,'#183e50',4);
 stroke2(c,points.map(([x,y])=>[x,y-3]),'#71d9c3',2.5);
 for(let i of [0,N/2,N]){
  const [x,y]=line(i);circle2(c,x,y-3,4,'#c9eaed');
  text2(c,i===0?'0 m':i===N?'1,100 m':'550 m 反曲點',x,68,14,'#cce7ed',500,'center')
 }
 const runs=film.runs;
 // One envelope per wheel, with a shared vertical scale for like wheels.
 // All 44,001 stations contribute, even when the movie is accelerated.
 for(const id of each){
  c.save();c.translate(20+id*628,0);
  box2(c,0,98,cardW,606,12,'white');
  box2(c,15,109,39,26,5,id?'#fff0c9':'#dfedf3');
  text2(c,id?'JP':'TW',34,123,15,id?'#815611':'#265670',700,'center');
  text2(c,names[id],64,122,21);
  text2(c,'B 壓縮上限 '+fmt(p['back'+id],2)+' mm',210,123,15,muted,500);
  const bg=c.createLinearGradient(0,sceneTop,cardW,sceneTop+sceneH);
  bg.addColorStop(0,id?'#fbfaf4':'#f2f9fb');bg.addColorStop(1,id?'#f1f0e5':'#e0ebef');
  box2(c,0,sceneTop,cardW,sceneH,0,bg);
  text2(c,'左軌內側',16,449,15,muted);
  text2(c,'軌頂下 14 mm　·　間隙放大示意',cardW-16,449,14,muted,500,'right');
  const metal=c.createLinearGradient(0,463,0,476);
  metal.addColorStop(0,'#c9d8df');metal.addColorStop(.45,'#e4ebed');metal.addColorStop(1,'#738e9f');
  box2(c,16,463,cardW-32,12,2,metal);
  box2(c,16,474,cardW-32,2,0,'#395565');
  for(let j of [0,1,2]){
   const q=runs[id].data[gapKeys[j]],max=Math.max(...runs.map(r=>r.peak[j]));
   const x=55,y=604+j*29,n=408;
   text2(c,wheels[j],17,y-7,15,muted,700);
   const peak=runs[id].peak[j];
   text2(c,gapText(peak,film.unit),595,y-7,16,peak?alertInk:muted,peak?700:500,'right');
   stroke2(c,[[x,y],[x+n,y]],'#c4d5da',1.3);
   const series=[];
   for(let k=0;k<=n;k++){
    const from=Math.max(0,Math.round((k-.5)*N/n)),to=Math.min(N+1,Math.round((k+.5)*N/n));
    let v=0;for(let a=from;a<to;a++)v=Math.max(q[a],v);
    series.push([x+k,y-(max?17*v/max:0)])
   }
   stroke2(c,series,runs[id].peak[j]?red:'#6a9f9a',1.9);
   c.lineTo(x+n,y);c.lineTo(x,y);c.closePath();c.fillStyle='#dd39282b';c.fill();
   if(max)stroke2(c,[[x+n/2,y-20],[x+n/2,y+1]],'#bacbd2',1)
  }
  stroke2(c,[[478,584],[478,685]],'#d6e1e4',1);
  text2(c,'全程峰值',595,684,14,muted,600,'right');
  text2(c,'0 m',55,684,14,muted,500);
  text2(c,'550 m',259,684,14,muted,500,'center');
  text2(c,'1,100 m',463,684,14,muted,500,'right');
  c.restore()
 }
}
function newFilm(){
 const runs=models.map(activeRun);
 const max=Math.max(...runs.flatMap(r=>r.peak.slice(0,3)));
 const renderer=trackRenderer({alpha:true,antialias:true});
 return {w:cardW,h:sceneH,renderer,runs,unit:$('gapUnit').value,level:+$('bendLevel').value,
  factor:max>0?Math.min(250000,26/max):1,
  dispose(){renderer.dispose?.();renderer.forceContextLoss?.()}}
}
function sizeFilm(film){
 const top=$('movieCamera').value==='top',scale=+$('movieSize').value/H;
 film.view=top?{mode:'top',az:0,el:1.5707,zoom:1.22,fixed:false}:{mode:'iso',az:-.58,el:.67,zoom:1.16,fixed:false};
 film.renderer.setPixelRatio(scale);
 film.renderer.setSize(cardW,sceneH,false);
 const canvas=$('movieCanvas'),plate=document.createElement('canvas');
 plate.width=canvas.width=W*scale;plate.height=canvas.height=H*scale;
 const back=plate.getContext('2d',{alpha:false});
 back.scale(scale,scale);plotStatic(back,film);
 film.plate=plate;
 film.c=canvas.getContext('2d',{alpha:false});
 film.c.setTransform(scale,0,0,scale,0,0);film.c.imageSmoothingQuality='high'
}
function drawReading(c,film,j,v,x){
 const off=v>0,col=off?alertInk:teal;
 const dy=off?Math.max(9,film.factor*v):0,cy=492+dy;
 if(off){
  box2(c,x-9,476,18,dy,0,'#f9ada3');
  stroke2(c,[[x-18,476],[x+33,476],[x+33,476+dy],[x-5,476+dy]],red,2);
  if(dy>=10)for(const s of [1,-1]){
   const y=s>0?476:476+dy;
   stroke2(c,[[x+30,y+4*s],[x+33,y],[x+36,y+4*s]],red,1.8)
  }
 }
 circle2(c,x,cy,16,col);circle2(c,x,cy,13,off?'#fff0e9':'#edfaf7');
 text2(c,wheels[j],x,cy+.5,14,col,700,'center');
 box2(c,x-92,539,184,34,6,off?'#ffe1da':'#e6f5f0');
 text2(c,gapText(v,film.unit),x,557,20,col,700,'center')
}
function drawMarker(c,xy,j,loss,top){
 const [x,y]=xy,sign=j===3?1:-1;
 const col=loss?alertInk:j===3?'#45596d':teal;
 const bx=clamp(x+(j===1?-22:j===0?22:j===3&&!top?45:0),27,cardW-27),by=clamp(y+sign*36,16,sceneH-16);
 stroke2(c,[[x,y],[bx,by]],'white',3.5);stroke2(c,[[x,y],[bx,by]],col,2);
 if(loss){circle2(c,x,y,13,'white');circle2(c,x,y,11,red)}
 circle2(c,x,y,7,'white');circle2(c,x,y,5,col);
 box2(c,bx-20,by-12,40,24,5,'#ffffffef');box2(c,bx-19,by-11,38,22,4,col);
 text2(c,j===3?'P3':wheels[j],bx,by+.8,15,'white',700,'center')
}
function drawFilm(film,i){
 const {c,renderer,runs}=film,N=g.n-1,s=i*g.step;
 c.drawImage(film.plate,0,0,W,H);
 const [x,y]=film.route(i);
 let any=false;
 for(const id of each){
  const a=runs[id].data,values=gapKeys.map(k=>a[k][i]),lost=wheels.filter((_,j)=>values[j]>0);
  any=any||!!lost.length;
  const d={d1:values[0],d2:values[1],db:values[2],r1:a.r1[i],r2:a.r2[i],q:a.q[i]};
  const coords=scenes[id].render(p,g,i,d,null,film);
  c.save();c.translate(20+628*id,0);
  c.save();c.translate(0,sceneTop);c.beginPath();c.rect(0,0,cardW,sceneH);c.clip();
  c.drawImage(renderer.domElement,0,0,cardW,sceneH);
  coords.forEach((pt,j)=>drawMarker(c,pt,j,values[j]>0,film.view.mode==='top'));
  c.restore();
  const status=lost.length?lost.join('、')+' 離軌':Math.min(d.r1,d.r2,d.q)<1e-7?'接觸臨界':'三點貼軌';
  c.font='700 17px '+font;
  const bw=Math.max(c.measureText(status).width+28,104);
  box2(c,cardW-15-bw,108,bw,29,6,lost.length?'#ffe6de':'#e5f5ef');
  text2(c,status,cardW-15-bw/2,123,17,lost.length?alertInk:teal,700,'center');
  wheelOrder.forEach((j,k)=>drawReading(c,film,j,values[j],106+k*200));
  const cx=55+408*i/N;
  stroke2(c,[[cx,582],[cx,666]],'#2b4757',1.8);
  for(let j=0;j<3;j++){
   const cap=Math.max(...runs.map(run=>run.peak[j])),cy=604+29*j-(cap?17*values[j]/cap:0);
   circle2(c,cx,cy,5,'white');circle2(c,cx,cy,3.6,values[j]>0?red:teal)
  }
  c.restore()
 }
 circle2(c,x,y-3,10,'white');circle2(c,x,y-3,7.5,any?red:teal);
 const role=railRole(g,i);
 text2(c,fmt(s,3)+' m',1255,30,30,'white',700,'right');
 text2(c,stage(s)+(['內軌','外軌'].includes(role)?'　左軌為'+role:'　固定左軌'),1255,61,16,'#bbe8e0',600,'right')
}

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function codecs(){
 const height=+$('movieSize').value,width=height*16/9;
 const high=height===1080,bitrate=high?8500000:4650000;
 const choices=[];
 for(const ext of ['mp4','webm']){
  const avc=ext==='mp4';
  const config={codec:avc?(high?'avc1.420028':'avc1.42001f'):'vp8',width,height,bitrate,framerate:FPS,latencyMode:'realtime'};
  if(avc)config.avc={format:'avc'};
  let ok=false;
  if(window.TrackContainers && window.VideoEncoder && window.VideoFrame){
   try{ok=(await VideoEncoder.isConfigSupported(config)).supported}catch{}
  }
  if(ok)choices.push({ext,config});
  else if(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream){
   const type=avc?'video/mp4;codecs=avc1.42E028':'video/webm;codecs=vp8';
   if(MediaRecorder.isTypeSupported(type))choices.push({ext,config,type})
  }
 }
 return choices.sort((a,b)=>Number(!!a.type)-Number(!!b.type))
}
// Half a second at each end. Every choice has an even number of travel
// intervals. Sample both endpoints and the 550 m reversal exactly.
function indexAt(frame,count){
 const t=clamp((frame-FPS/2)/(count-FPS),0,1);
 const i=Math.round((g.n-1)*t);
 return dir>0?i:g.n-1-i
}
function checkJob(job){
 if(job.cancelled)throw new DOMException('已取消匯出','AbortError');
 if(job.error)throw job.error
}
function progress(job,n,i){
 const now=performance.now();
 if(n!==job.count&&now-job.last<240)return;
 job.last=now;
 const fraction=n/job.count;
 $('movieProgress').value=100*fraction;
 $('movieStatus').textContent='正在匯出 '+(job.format.ext==='mp4'?'MP4':'WebM')+'　'+Math.floor(100*fraction)+'%　·　'+fmt(i*g.step,3)+' m'
}
async function encodeFrames(film,job){
 const {ext,config}=job.format,mp4=ext==='mp4';
 const {width,height}=config;
 const {MP4,MP4Buffer,WebM,WebMBuffer}=TrackContainers;
 const target=mp4?new MP4Buffer():new WebMBuffer();
 const video={width,height,frameRate:FPS,codec:mp4?'avc':'V_VP8'};
 const mux=mp4?new MP4({target,video,fastStart:'in-memory'}):new WebM({target,video});
 let written=0;
 const enc=new VideoEncoder({
  output(data,meta){try{mux.addVideoChunk(data,meta);written++}catch(e){job.error=e}},
  error(e){job.error=e}
 });
 const us=k=>Math.round(k*1e6/FPS);
 try{
  enc.configure(config);
  let last=performance.now();
  for(let k=0;k<job.count;k++){
   checkJob(job);
   const i=indexAt(k,job.count);
   drawFilm(film,i);
   const frame=new VideoFrame($('movieCanvas'),{timestamp:us(k),duration:us(k+1)-us(k)});
   try{enc.encode(frame,{keyFrame:k%(FPS*2)===0})}finally{frame.close()}
   progress(job,k+1,i);
   if(performance.now()-last>=40||enc.encodeQueueSize>4){
    do{await delay(0);checkJob(job)}while(enc.encodeQueueSize>4);
    last=performance.now()
   }
  }
  await enc.flush();checkJob(job);
  if(written!==job.count)throw Error('影片影格不完整');
  mux.finalize();
  return new Blob([target.buffer],{type:'video/'+ext})
 }finally{if(enc.state!=='closed')enc.close()}
}
// Older browsers can record the dedicated canvas without screen or microphone access.
async function recordCanvas(film,job){
 const {type,config,ext}=job.format;
 const canvas=$('movieCanvas'),stream=canvas.captureStream(FPS);
 let recorder;
 try{
  const parts=[];
  recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:config.bitrate});
  const stopped=new Promise(resolve=>recorder.onstop=resolve);
  recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
  recorder.onerror=e=>{job.error=e.error||Error('錄製中斷')};
  drawFilm(film,indexAt(0,job.count));
  recorder.start(1000);
  const since=performance.now();
  let k=0;
  while(k<job.count){
   checkJob(job);
   if(document.hidden)throw Error('匯出時請保持分頁在前景');
   const i=indexAt(k,job.count);drawFilm(film,i);progress(job,k+1,i);
   await delay(Math.max(0,since+(k+1)*1000/FPS-performance.now()));
   k=Math.min(job.count,Math.max(k+1,Math.floor((performance.now()-since)*FPS/1000)))
  }
  drawFilm(film,indexAt(job.count,job.count));
  recorder.stop();await stopped;checkJob(job);
  return new Blob(parts,{type:'video/'+ext})
 }finally{
  if(recorder?.state==='recording')recorder.stop();
  for(const track of stream.getTracks())track.stop()
 }
}

const modal=$('movieDialog'),preview=$('movieCanvas'),player=$('moviePlayer'),save=$('saveMovie');
let film=null,job=null,options=[],url='',version=0;
function note(str,err=false){
 $('movieStatus').classList.toggle('error',err);
 $('movieStatus').textContent=str
}
function releaseVideo(){
 if(url){player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url);url=''}
 save.hidden=true;save.removeAttribute('href');player.hidden=true;preview.hidden=false;
 modal.classList.remove('done');$('startMovie').textContent='開始匯出'
}
function explain(){
 const choice=options.find(x=>x.ext===$('movieFormat').value);
 $('startMovie').disabled=!choice;
 if(!choice)note('此瀏覽器沒有可用的影片編碼器。請改用新版 Chrome 或 Edge。',true);
 else note(choice.type?'此瀏覽器採即時錄製，請保持分頁在前景。完成後會自動下載。':
  '從'+(dir===1?' 0 m 走到 1,100 m':' 1,100 m 退到 0 m')+'，完成後會自動下載。片長只改變播放速度。')
}
async function prepareFilm(){
 const current=++version,format=$('movieFormat'),pick=format.value;
 releaseVideo();$('startMovie').disabled=true;format.disabled=true;
 note('準備影片預覽…');
 try{
  sizeFilm(film);drawFilm(film,Math.round(pos/g.step));
  options=await codecs();
  if(current!==version||!modal.open)return;
  format.replaceChildren(...options.map(o=>new Option(o.ext==='mp4'?'MP4':'WebM',o.ext)));
  if(options.some(o=>o.ext===pick))format.value=pick;
  if(!options.length)format.add(new Option('無可用格式',''));
  format.disabled=options.length<2;
  explain()
 }catch(e){
  console.warn(e);
  if(current===version)note('無法產生預覽，請改用 720p 或重新開啟頁面。',true)
 }
}
$('openMovie').disabled=false;
$('openMovie').onclick=()=>{
 if(!valid){$('warn').scrollIntoView({block:'center'});return}
 stay();tickMap();drawScenes();modal.showModal();
 $('movieCamera').value=view.mode==='top'?'top':'iso';
 $('movieSpec').textContent='雙機固定左軌　·　'+sgn(dir)+'　·　R '+radiusFmt(p.R)+' m　·　'+(p.orient>0?'先右彎，後左彎':'先左彎，後右彎')+'　·　間隙單位 '+($('gapUnit').value==='um'?'μm':'mm');
 try{film=newFilm();prepareFilm()}
 catch(e){$('startMovie').disabled=true;note('無法建立 3D 畫面，請重新開啟頁面。',true);console.warn(e)}
};
if(matchMedia('(max-width:700px)').matches)$('movieSize').value='720';
$('movieSettings').onchange=e=>{
 if(job||!film)return;
 if(e.target.id==='movieSize'||e.target.id==='movieCamera')prepareFilm();
 else{releaseVideo();drawFilm(film,Math.round(pos/g.step));explain()}
};
function setBusy(busy){
 $('movieSettings').disabled=busy;$('startMovie').hidden=busy;
 $('stopMovie').hidden=!busy;$('movieProgress').hidden=!busy;
 $('movieProgress').value=0;$('stopMovie').disabled=false;
 $('closeMovie').disabled=busy
}
$('startMovie').onclick=async()=>{
 if(job||!film||!valid)return;
 const format=options.find(x=>x.ext===$('movieFormat').value);
 if(!format)return;
 releaseVideo();setBusy(true);
 const seconds=+$('movieTime').value;
 job={format,count:FPS*seconds,last:-Infinity,cancelled:false};
 note('正在準備影片…');
 try{
  await delay(25);
  const blob=await(format.type?recordCanvas:encodeFrames)(film,job);
  checkJob(job);
  if(!blob.size)throw Error('空白影片');
  const name=['TrackMaster','Left',dir>0?'Forward':'Reverse','R'+p.R,seconds+'s',format.config.height+'p'].join('_')+'.'+format.ext;
  url=URL.createObjectURL(blob);
  save.href=url;save.download=name;save.hidden=false;
  player.src=url;player.hidden=false;preview.hidden=true;
  modal.classList.add('done');$('startMovie').textContent='重新匯出';
  note('完成　'+(format.ext==='mp4'?'MP4':'WebM')+'　·　'+(blob.size/1e6).toFixed(1)+' MB　·　若未自動下載，請按「下載影片」。');
  save.click()
 }catch(e){
  if(job.cancelled)note('已取消匯出。模擬設定與里程已保留。');
  else{
   console.warn('Video export',e);
   note(document.hidden&&format.type?'即時錄製中斷。請保持此分頁在前景，再試一次。':
    '影片匯出失敗。請嘗試其他格式、720p 或較短片長。',true)
  }
  try{drawFilm(film,Math.round(pos/g.step))}catch{}
 }finally{job=null;setBusy(false)}
};
$('stopMovie').onclick=()=>{
 if(!job)return;
 job.cancelled=true;$('stopMovie').disabled=true;note('正在取消…')
};
$('closeMovie').onclick=()=>{if(!job)modal.close()};
modal.oncancel=e=>{if(job){e.preventDefault();$('stopMovie').click()}};
modal.onclose=()=>{
 version++;releaseVideo();film?.dispose();film=null;
 drawScenes()
};

})();
