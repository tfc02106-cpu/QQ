'use strict';
const $=s=>document.getElementById(s),vid=$('vid'),frame=$('frame'),trace=$('trace');
const screen=frame.getContext('2d'),buffer=document.createElement('canvas'),ctx=buffer.getContext('2d',{willReadFrequently:true});
const fmt=t=>Number(t).toFixed(2),round=t=>Math.round(t*100)/100;
let file=null,url='',raw=[],parts=[],cuts=[],lengthSec=0,now=0,start=0,end=0,mark=null,first=null,full=false,playing=false;
let busy=false,aborter=null,worker=null,epoch=0,timer=0,anim=0,ready=false,loading=false;

function alertUser(s=''){$('notice').hidden=!s;$('notice').textContent=s}
function setup(w,h){
  const scale=Math.min(1,960/Math.max(w,h),600/Math.min(w,h));
  frame.width=buffer.width=Math.round(w*scale);frame.height=buffer.height=Math.round(h*scale);
  $('size').textContent=frame.width+' × '+frame.height;
}
function setBusy(state,msg=''){
  busy=state;$('busy').hidden=!state;
  for(const id of ['mode','from','to','run','seedClear','count','rot','fix','cuts','speed'])$(id).disabled=state;
  for(const id of ['scrub','play'])$(id).disabled=state||!ready;
  for(const id of ['csv','rerank'])$(id).disabled=state||!raw.length;
  for(const id of ['png','copy','enlarge'])$(id).disabled=state||!parts.length;
  $('stage').textContent=msg;$('bar').value=0;
  frame.style.cursor=file&&!busy?'crosshair':'default';
}
function cancel(){
  epoch++;aborter?.abort();worker?.terminate();worker=null;
  pause();setBusy(false);
}
function resetSettings(){
  $('count').value=$('cuts').value='';$('fix').checked=true;$('rot').value='-1';$('mode').value='dark';
}
function clearResult(resetRaw=true){
  if(resetRaw)raw=[];
  parts=[];cuts=[];$('cards').replaceChildren();$('answer').textContent='等待辨識';
  $('verdict').textContent='';$('division').textContent='手動分字時間優先於字數設定。';
  $('axis').textContent='自動判斷方向';$('samples').textContent=raw.length||'—';
  $('candidateHelp').hidden=true; drawTrace();
}
// The example is a procedural, silent video of a pen over paper. Its raster
// frames go through the same detector and the same dictionary as file input.
const demoKeys=[
 [0,202,148],[.23,202,148],[.85,200,369],[1.07,98,205],[1.5,104,362],[1.89,294,351],
 [2.10,295,187],[2.61,299,376],[3.12,299,376],[3.40,382,72],[3.70,452,195],[4.05,452,195],
 [4.48,460,337],[4.68,454,200],[5.10,628,194],[5.46,620,329],[5.68,462,330],
 [6.06,620,322],[6.31,536,128],[6.98,540,416],[7.5,540,416]];
function drawSample(t){
  const n=demoKeys.findIndex(v=>v[0]>=t);
  const a=demoKeys[Math.max(0,n-1)],b=n<0?demoKeys.at(-1):demoKeys[n];
  let u=n<0?1:(t-a[0])/(b[0]-a[0]||1);u=u*u*(3-2*u);
  const x=a[1]+(b[1]-a[1])*u,y=a[2]+(b[2]-a[2])*u;
  ctx.save();ctx.fillStyle='#d5e4de';ctx.fillRect(0,0,720,540);
  ctx.translate(360,270);ctx.rotate(-.06);
  ctx.shadowColor='#162b383a';ctx.shadowBlur=18;ctx.shadowOffsetY=9;ctx.fillStyle='#fefcf4';ctx.fillRect(-334,-242,668,484);
  ctx.shadowColor='transparent';ctx.fillStyle='#dce3d9';
  for(let j=-220;j<=220;j+=22)for(let i=-308;i<=308;i+=22)ctx.fillRect(i,j,2,2);
  ctx.restore();ctx.save();ctx.translate(x,y);ctx.rotate(.5);
  ctx.shadowColor='#232b3330';ctx.shadowBlur=10;ctx.shadowOffsetX=-13;ctx.shadowOffsetY=4;
  const grad=ctx.createLinearGradient(-17,0,17,0);
  ['#0c2430','#30515c','#193b4a','#0d2431'].forEach((c,j)=>grad.addColorStop(j/3,c));
  ctx.fillStyle=grad;ctx.beginPath();ctx.roundRect(-17,-680,34,637,6);ctx.fill();ctx.shadowColor='transparent';
  ctx.fillStyle='#307e78';ctx.fillRect(-17,-87,34,7);
  ctx.fillStyle='#a6b9b9';ctx.fillRect(-17,-100,34,2);
  const metal=ctx.createLinearGradient(-16,0,16,0);
  ['#4b5a62','#9fadb1','#475960','#19313a'].forEach((c,j)=>metal.addColorStop(j/3,c));
  ctx.fillStyle=metal;ctx.beginPath();ctx.moveTo(-16,-44);ctx.lineTo(16,-44);ctx.lineTo(3,-8);ctx.lineTo(-3,-8);ctx.closePath();ctx.fill();
  ctx.fillStyle='#142733';ctx.beginPath();ctx.moveTo(-4,-12);ctx.lineTo(4,-12);ctx.lineTo(1,0);ctx.lineTo(-1,0);ctx.fill();ctx.restore();
}
function trackFrame(tracker,t,seed){
  const {width:w,height:h}=buffer;
  const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
  for(let i=0,k=0;i<gray.length;i++,k+=4)gray[i]=(rgba[k]*54+rgba[k+1]*183+rgba[k+2]*19)>>8;
  return tracker.frame(gray,t,seed,rgba);
}
function nearTime(t){
  let lo=0,hi=raw.length-1;
  if(hi<0)return -1;
  while(lo<hi){const m=(lo+hi)>>1;if(raw[m].t<t)lo=m+1;else hi=m}
  return lo&&Math.abs(raw[lo-1].t-t)<Math.abs(raw[lo].t-t)?lo-1:lo;
}
function display(t,previewPoint){
  now=t;const k=nearTime(t),p=previewPoint||raw[k];
  screen.drawImage(buffer,0,0);
  screen.save();const sw=clamp(frame.width/270,1.2,4);
  screen.lineWidth=sw;screen.strokeStyle='#00a689';screen.lineCap='round';
  screen.beginPath();
  for(let i=Math.max(0,k-18);i<=k;i++){
    const s=raw[i];if(!s||s.missing)continue;
    if(!raw[i-1]||raw[i-1].missing||s.t-raw[i-1].t>.13)screen.moveTo(s.x,s.y);
    else screen.lineTo(s.x,s.y);
  }
  screen.stroke();
  if(p&&!p.missing){
    screen.translate(p.x,p.y);screen.strokeStyle='#f67232';screen.lineWidth=sw*1.35;
    screen.shadowColor='#fff';screen.shadowBlur=3;screen.beginPath();screen.arc(0,0,sw*7,0,2*Math.PI);screen.stroke();
    screen.fillStyle='#ed5921';screen.beginPath();screen.arc(0,0,sw*1.7,0,2*Math.PI);screen.fill();
    $('xy').textContent=Math.round(p.x)+', '+Math.round(p.y);
  }else $('xy').textContent='—';
  screen.restore();
  $('hud').textContent=p&&!p.missing?'● '+(raw.length?'筆尖位置':mark?'指定起點':'自動定位'):'○ 未定位';
  $('clock').textContent=fmt(t)+' s';$('scrub').value=t;$('time').textContent=fmt(t)+' / '+fmt(end)+' s';
  if(parts.length)drawTrace();
}
function drawTrace(exporting=false){
  const n=parts.length,cols=Math.max(1,Math.min(3,n)),rows=Math.ceil(n/cols)||1;
  const h=n===1?486:cols===2?492:390,w=1260;
  if(trace.height!==rows*h)trace.height=rows*h;
  const g=trace.getContext('2d');g.fillStyle='#fbfcf9';g.fillRect(0,0,w,trace.height);
  if(!n){
    g.fillStyle='#627a78';g.font='32px sans-serif';g.textAlign='center';
    g.fillText(busy?'正在逐格追蹤筆尖…':'開始分析後，這裡會顯示手寫軌跡',630,h/2);
    return;
  }
  parts.forEach((part,j)=>{
    const a=part.line,cw=w/cols,ox=cw*(j%cols),oy=h*Math.floor(j/cols),s=Math.min(h-64,cw-50);
    g.save();g.translate(ox+cw/2,oy+h/2-10);
    g.strokeStyle='#dce5df';g.lineWidth=2;g.strokeRect(-s/2,-s/2,s,s);
    g.setLineDash([7,8]);g.beginPath();
    for(const [x,y] of [[0,1],[1,0],[1,1],[1,-1]]){g.moveTo(-s*x/2,-s*y/2);g.lineTo(s*x/2,s*y/2)}
    g.stroke();g.setLineDash([]);
    if(a.length){
      const xs=a.map(p=>p.x),ys=a.map(p=>p.y),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
      const z=s*.86/Math.max(xmax-xmin,ymax-ymin,1);
      const X=p=>z*(p.x-(xmin+xmax)/2),Y=p=>z*(p.y-(ymin+ymax)/2);
      g.lineCap='round';g.lineJoin='round';
      for(let i=1;i<a.length;i++){
        const p=a[i],q=a[i-1];if(p.t>now+.001&&!exporting)break;
        if(p.t-q.t>.22)continue;
        if(!p.ink&&!full)continue;
        const r=i/(a.length-1);
        g.strokeStyle=p.ink?'rgb('+Math.round(33-33*r)+','+Math.round(68+80*r)+','+Math.round(164-42*r)+')':'#b09475';
        g.setLineDash(p.ink?[]:[6,8]);g.lineWidth=p.ink?9:3;
        g.beginPath();g.moveTo(X(q),Y(q));g.lineTo(X(p),Y(p));g.stroke();
      }
      if(!exporting&&now>=a[0].t&&now<a.at(-1).t){
        let k=a.findIndex(p=>p.t>now);const p=a[Math.max(0,k-1)];
        g.fillStyle='#ec6828';g.beginPath();g.arc(X(p),Y(p),10,0,Math.PI*2);g.fill();
      }
      g.font='25px sans-serif';g.fillStyle='#496762';g.textAlign='center';
      g.fillText((exporting?part.text+'　':'')+fmt(a[0].t)+' – '+fmt(a.at(-1).t)+' s',0,h/2-3);
    }
    g.restore();
  });
}
function showAt(t){
  t=clamp(t,start,end);
  if(file){
    if(Math.abs(vid.currentTime-t)>.001)vid.currentTime=t;
    if(vid.readyState>=2&&!vid.seeking){ctx.drawImage(vid,0,0,frame.width,frame.height);display(t,raw.length?null:first)}
    else{now=t;drawTrace()}
  }else{drawSample(t);display(t)}
}
function pause(){
  playing=false;vid.pause();cancelAnimationFrame(anim);$('play').textContent='▶';
}
async function play(){
  if(playing){pause();return}
  if(now>=end-.055)showAt(start);
  const base=now,t0=performance.now();
  playing=true;$('play').textContent='Ⅱ';
  if(file){
    vid.playbackRate=+$('speed').value;
    try{await vid.play()}catch{pause();alertUser('無法回放影片，請確認瀏覽器支援這個影片格式。');return}
  }
  function tick(time){
    if(!playing)return;
    const t=file?vid.currentTime:base+(time-t0)*.001*+$('speed').value;
    if(t>=end-.005||(file&&vid.ended)){pause();showAt(end);return}
    if(file){ctx.drawImage(vid,0,0,frame.width,frame.height);display(t)}else showAt(t);
    anim=requestAnimationFrame(tick);
  }
  anim=requestAnimationFrame(tick);
}
vid.addEventListener('seeked',()=>{
  if(file&&!busy&&!loading&&vid.readyState>=2&&!playing){
    ctx.drawImage(vid,0,0,frame.width,frame.height);display(vid.currentTime,raw.length?null:first)
  }
});
function updateText(){
  $('answer').textContent=parts.map(p=>p.text||'？').join('');
  const changed=parts.some(p=>p.text!==p.auto);
  const uncertain=parts.some(p=>p.cost>1.14||p.options.length>1&&p.options[1].cost-p.cost<.09);
  $('verdict').textContent=changed?'含手動更正':uncertain?'候選接近或軌跡不完整，請核對':'首選推測，請對照軌跡';
}
function renderCards(){
  const cards=$('cards');cards.replaceChildren();$('candidateHelp').hidden=false;
  parts.forEach((p,j)=>{
    const row=document.createElement('div'),idx=document.createElement('span');
    row.className='candidate';idx.className='idx';idx.textContent='字 '+(j+1);row.append(idx);
    const edit=document.createElement('input');edit.type='text';edit.value=p.text===p.auto?'':p.text;edit.placeholder='改';
    edit.setAttribute('aria-label','手動更正第 '+(j+1)+' 字');edit.title='輸入正確的字';
    for(const {ch,cost} of p.options.slice(0,5)){
      const btn=document.createElement('button');btn.textContent=ch;btn.title='比對距離 '+cost.toFixed(3)+'，越小越接近';
      btn.setAttribute('aria-pressed',String(ch===p.text));btn.classList.toggle('sel',ch===p.text);
      btn.onclick=()=>{p.text=ch;renderCards()};row.append(btn);
    }
    function change(){
      p.text=Array.from(edit.value.trim())[0]||p.auto;edit.value=p.text===p.auto?'':p.text;updateText();
      for(const btn of row.querySelectorAll('button')){
        btn.classList.toggle('sel',btn.textContent===p.text);btn.setAttribute('aria-pressed',String(btn.textContent===p.text));
      }
    }
    edit.onchange=change;edit.oncompositionend=change;edit.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')edit.blur()};row.append(edit);
    const score=document.createElement('small');score.textContent=p.options.length?'首選距離 '+p.cost.toFixed(2):'點數不足';row.append(score);cards.append(row);
  });
  updateText()
}
function doRank(key){
  const manual=$('cuts').value.trim(),count=+$('count').value||0;
  const times=manual?manual.split(/[,、，\s]+/).map(Number):null;
  if(times&&(times.length>15||times.some((x,i)=>!Number.isFinite(x)||x<=(times[i-1]??start)+.15||x>=end-.15)))throw Error('請依序輸入分析區間內的分字秒數，例如 3.2, 6.5。');
  if(!Number.isInteger(count)||count<0||count>16||(count===0&&$('count').value!==''))throw Error('字數請留白或輸入 1 至 16 的整數。');
  if(raw.filter(p=>!p.missing).length<5)throw Error('找不到足夠的筆尖位置，請改點起始畫面中的筆尖或更換標記顏色。');
  const settings={count,cuts:times,rot:+$('rot').value,fix:$('fix').checked};
  $('stage').textContent='比對 6,855 個中文字…';
  return new Promise((resolve,reject)=>{
    worker=new Worker('worker.js');
    const stop=()=>{worker?.terminate();worker=null;aborter?.signal.removeEventListener('abort',aborted)};
    const aborted=()=>{stop();resolve()};
    aborter.signal.addEventListener('abort',aborted);
    worker.onerror=()=>{stop();reject(Error('無法啟動辨識。請從教學網站開啟，並重新整理以載入字庫。'))};
    worker.onmessage=e=>{
      if(key!==epoch)return;
      const {done,total,result,error}=e.data;
      if(error){stop();reject(Error(error));return}
      if(!result){$('bar').value=.72+.27*done/total;$('stage').textContent='比對筆順與字形　'+done+' / '+total;return}
      stop();cuts=result.breaks;parts=result.parts;
      for(const p of parts)p.auto=p.text;
      $('axis').textContent=['原方向','逆時針 90°','旋轉 180°','順時針 90°'][result.rot];
      $('division').textContent=(cuts.length?'分字位置 '+cuts.map(fmt).join('、')+' 秒':'判斷為單一字')+'。手動時間優先於字數。';
      $('samples').textContent=raw.filter(p=>!p.missing).length+' / '+raw.length;
      const lost=raw.filter(p=>p.missing).length/raw.length;
      if(lost>.1)alertUser('約有 '+Math.round(lost*100)+'% 的影格未定位。請檢查時間軸，必要時重新指定起點。');
      else if(count&&parts.length!==count&&!times)alertUser('未能分成指定字數。請在時間軸確認分界，再輸入分字秒數。');
      else if(parts.every(p=>p.text==='？'))alertUser('軌跡不足或比對距離過大。請確認筆尖位置、書寫方向與分字時間。');
      renderCards();resolve();
    };
    worker.postMessage({raw,settings});
  });
}
async function analyzeNow(reuse=false){
  if(busy||!ready)return;
  pause();const key=++epoch;aborter=new AbortController();
  const signal=aborter.signal;
  alertUser();setBusy(true,'追蹤筆尖…');
  try{
    if(!reuse){
      clearResult();let tracker,lastPaint=-1;
      function reset(){
        raw=[];lastPaint=-1;tracker=new Tracker(frame.width,frame.height,$('mode').value);
      }
      function sample(src,t){
        if(signal.aborted)return;
        if(src)ctx.drawImage(src,0,0,buffer.width,buffer.height);else drawSample(t);
        const p=trackFrame(tracker,t,raw.length?null:mark);
        raw.push(p);
        if(t-lastPaint>.07){
          lastPaint=t;display(t);$('bar').value=.72*(t-start)/(end-start);
          $('samples').textContent=raw.length;
          $('stage').textContent='追蹤筆尖　'+fmt(t)+' / '+fmt(end)+' 秒';
        }
      }
      reset();
      if(file){
        try{await fastDecode(file,vid,start,end,sample,signal)}
        catch(e){
          if(signal.aborted)return;
          reset();$('stage').textContent='切換為逐格播放分析…';
          await nativeDecode(vid,start,end,sample,signal);
        }
      }else{
        for(let k=0;k<=end*30&&!signal.aborted;k++){
          sample(null,k/30);if(k%12===0)await new Promise(r=>setTimeout(r,0));
        }
      }
    }
    if(signal.aborted)return;
    if(!reuse)smoothMotion(raw);
    await doRank(key);
    if(signal.aborted)return;
    $('hint').textContent=file?'拖曳時間軸核對筆尖。若追錯位置，按「回到起點」再點選筆尖。':'此範例由程式模擬筆尖運動，經相同的逐格追蹤與辨識流程。';
    $('seedClear').textContent='回到起點';
  }catch(e){
    if(!signal.aborted)alertUser(e.message||'無法處理此片段，請換用較短的影片。');
  }finally{
    if(key===epoch){setBusy(false);showAt(raw.length?end:start);drawTrace()}
  }
}
function syncRange(){
  $('scrub').min=start;$('scrub').max=end;$('from').value=round(start);$('to').value=round(end);
}
function release(){
  cancel();ready=false;loading=false;vid.removeAttribute('src');vid.load();
  if(url)URL.revokeObjectURL(url);url='';file=null;mark=first=null;
  resetSettings();alertUser();clearResult();$('controls').hidden=true;
}
async function loadSample(){
  release();$('kind').textContent='模擬影片';setup(720,540);
  start=0;lengthSec=end=demoKeys.at(-1)[0];syncRange();
  ready=true;showAt(0);await analyzeNow();
}
async function preview(){
  if(!file||!ready||loading||busy)return;
  const lo=Number($('from').value),hi=Math.min(Number($('to').value),lengthSec);
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi-lo<.3||hi-lo>90.01){
    alertUser('請選擇片長 0.3 至 90 秒的有效區間。');return false;
  }
  pause();start=lo;end=hi;syncRange();clearResult();setBusy(false);
  const key=++epoch;
  try{
    await seek(vid,start);if(key!==epoch)return false;
    ctx.drawImage(vid,0,0,frame.width,frame.height);
    first=trackFrame(new Tracker(frame.width,frame.height,$('mode').value),start,mark);
    display(start,first);
    $('seedClear').textContent='自動找筆尖';$('hint').textContent='確認橘圈是否落在筆尖。若位置有誤，直接在這一格點選筆尖，再按「開始追蹤與辨識」。';
    alertUser(first.missing?'尚未定位。請先在左側畫面點選深色筆尖。':'');return true;
  }catch(e){if(key===epoch)alertUser(e.message);return false}
}
async function loadFile(f){
  if(!f)return;
  release();loading=true;setBusy(true,'讀取本機影片…');const key=epoch;
  file=f;url=URL.createObjectURL(f);
  try{
    await new Promise((res,rej)=>{
      const finish=ok=>{clearTimeout(id);vid.removeEventListener('loadeddata',done);vid.removeEventListener('error',fail);ok?res():rej(Error('瀏覽器無法解碼此影片，請改用 H.264 的 MP4 或可播放的 WebM。'))};
      const done=()=>finish(true),fail=()=>finish(false),id=setTimeout(fail,15000);
      vid.addEventListener('loadeddata',done);vid.addEventListener('error',fail);vid.src=url;vid.load();
    });
    if(key!==epoch)return;
    if(!Number.isFinite(vid.duration)||vid.duration<.3||!vid.videoWidth||!vid.videoHeight)throw Error('影片需有可讀取的時間資訊，且至少 0.3 秒。');
    setup(vid.videoWidth,vid.videoHeight);lengthSec=vid.duration;
    start=0;end=Math.min(lengthSec,90);syncRange();$('controls').hidden=false;
    $('filename').textContent=f.name+'　·　'+vid.videoWidth+' × '+vid.videoHeight+'　·　'+fmt(lengthSec)+' 秒'+(lengthSec>90?'　每次可分析 90 秒，可調整起訖。':'');
    $('kind').textContent='本機影片';ready=true;loading=false;setBusy(false);
    await preview();
  }catch(e){if(key===epoch){release();setBusy(false);alertUser(e.message);screen.clearRect(0,0,frame.width,frame.height);$('kind').textContent='請重新選片'}}
}
$('example').onclick=loadSample;$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''};
for(const ev of ['dragover','dragleave','drop'])window.addEventListener(ev,e=>{
  e.preventDefault();document.body.classList.toggle('drag',ev==='dragover');
  if(ev==='drop')loadFile(e.dataTransfer.files[0])
});
$('run').onclick=async()=>{if(await preview())await analyzeNow()};
$('stop').onclick=()=>{
  if(loading){release();setBusy(false)}else{cancel();showAt(start)}
  alertUser('已停止分析，可重新選片或再試一次。');
};
$('seedClear').onclick=()=>{mark=null;preview()};
for(const el of ['from','to','mode'])$(el).onchange=()=>{mark=null;preview()};
frame.onclick=e=>{
  if(busy||!file||!ready)return;
  if(playing||Math.abs(now-start)>.08){pause();showAt(start);alertUser('已回到開始影格，請在筆尖位置點一下。');return}
  const r=frame.getBoundingClientRect(),s=Math.min(r.width/frame.width,r.height/frame.height);
  const x=Math.round((e.clientX-r.left-r.width/2)/s+frame.width/2),y=Math.round((e.clientY-r.top-r.height/2)/s+frame.height/2);
  if(x<0||x>=frame.width||y<0||y>=frame.height)return;
  mark={x,y};preview();
};
$('play').onclick=play;$('scrub').oninput=()=>{pause();showAt(+$('scrub').value)};
$('speed').onchange=()=>{if(playing){pause();play()}};
$('rerank').onclick=()=>analyzeNow(true);
function switchPath(all){
  full=all;$('all').setAttribute('aria-pressed',String(full));$('ink').setAttribute('aria-pressed',String(!full));
  $('air').hidden=!full;drawTrace()
}
$('all').onclick=()=>switchPath(true);$('ink').onclick=()=>switchPath(false);
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('answer').textContent);$('copy').textContent='已複製';clearTimeout(timer);timer=setTimeout(()=>$('copy').textContent='複製文字',1800)}
  catch{alertUser('瀏覽器無法自動複製，請選取辨識結果後手動複製。')}
};
function download(blob,name){
  const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
$('csv').onclick=()=>{
  const lines=['時間_s,有定位,影格X_px,影格Y_px,相機平移X_px,相機平移Y_px,補償X_px,補償Y_px,字序,估計落筆,重建X_px,重建Y_px'];
  const pos=new Map();parts.forEach((p,j)=>p.line.forEach(q=>pos.set(q.t,[j+1,+q.ink,round(q.x-p.line[0].x),round(q.y-p.line[0].y)])));
  for(const p of raw)lines.push([p.t.toFixed(5),+!p.missing,...(p.missing?Array(6).fill(''):[p.x,p.y,p.dx,p.dy,p.x-p.dx,p.y-p.dy]),...(pos.get(p.t)||['','','',''])].join(','));
  download(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),'筆尖座標.csv')
};
$('png').onclick=()=>{drawTrace(true);trace.toBlob(b=>{if(b)download(b,'筆尖軌跡.png')});drawTrace()};
$('enlarge').onclick=()=>{
  drawTrace(true);$('large').src=trace.toDataURL('image/png');drawTrace();$('zoom').showModal();
};
$('close').onclick=()=>$('zoom').close();
loadSample();
