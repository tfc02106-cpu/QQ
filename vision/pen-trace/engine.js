const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),len=(x,y)=>Math.hypot(x,y),median=a=>a.length?a.slice().sort((x,y)=>x-y)[a.length>>1]:0,dist=(a,b)=>len(a.x-b.x,a.y-b.y);

// Arc-length sampling and sequence comparison. Reference paths contain both ink
// and transit segments, since a single camera cannot directly sense pressure.
function spacing(a){let L=[0];for(let i=1;i<a.length;i++)L.push(L[i-1]+dist(a[i],a[i-1]));return L}
const N=76;
function feature(a,n=N){
  const L=spacing(a),l=L.at(-1),r=new Float32Array(n*4);
  let k=1;
  for(let i=0;i<n;i++){
    const pos=i*l/(n-1);
    while(k<a.length-1&&L[k]<pos)k++;
    const u=(pos-L[k-1])/(L[k]-L[k-1]||1),p=a[k-1],q=a[k];
    r[i*4]=p.x+(q.x-p.x)*u;r[i*4+1]=p.y+(q.y-p.y)*u;
  }
  let scale=0;
  for(let axis=0;axis<2;axis++){
    let m=0,v=0;
    for(let i=axis;i<r.length;i+=4)m+=r[i]/n;
    for(let i=axis;i<r.length;i+=4){r[i]-=m;v+=r[i]*r[i]/n}
    scale+=Math.sqrt(v);
  }
  for(let axis=0;axis<2;axis++){
    let v=0;for(let i=axis;i<r.length;i+=4)v+=r[i]*r[i]/n;
    const size=Math.sqrt(v)*.7+scale*.15||1;
    for(let i=axis;i<r.length;i+=4)r[i]/=size;
  }
  for(let i=0;i<n;i++){
    let a=Math.max(0,i-1)*4,b=Math.min(n-1,i+1)*4,dx=r[b]-r[a],dy=r[b+1]-r[a+1],d=len(dx,dy)||1;
    r[4*i+2]=dx/d;r[4*i+3]=dy/d;
  }
  return {r,l:l/(scale||1)};
}
const dp=new Float32Array(N+1);
function dtw(a,b,band=15){
  dp.fill(1e6);dp[0]=0;
  for(let i=1;i<=N;i++){
    const j0=Math.max(1,i-band),j1=Math.min(N,i+band),p=(i-1)*4;
    let ul=dp[j0-1],left=1e6;dp[j0-1]=1e6;
    for(let j=j0;j<=j1;j++){
      const q=(j-1)*4,x=a[p]-b[q],y=a[p+1]-b[q+1],dir=1-(a[p+2]*b[q+2]+a[p+3]*b[q+3]);
      const up=dp[j];dp[j]=left=Math.min(ul,Math.min(up,left)+.13)+Math.min(4,x*x+y*y)+.69*dir;ul=up;
    }
    if(j1<N)dp[j1+1]=1e6;
  }
  return dp[N]/N;
}
function readSet(data){
  const abc='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_',book=[];
  let i=0;function get(){return abc.indexOf(data[i++])}
  while(i<data.length){
    let ch=data[i++],n=get(),a=[];
    for(let s=0;s<n;s++){
      let count=get();
      for(let j=0;j<count;j++)a.push({x:get(),y:get(),ink:j>0});
    }
    book.push({ch,n,a,...feature(a)});
  }
  return book;
}
// Coarse pass over the full set, followed by DTW at the full resolution.
function shortlist(p,book){
  const candidates=[],a=p.r;
  for(const ref of book){
    const d=Math.abs(Math.log(p.l/ref.l));
    if(d>1)continue;
    let sum=0;
    const b=ref.r;
    for(let j=0;j<N;j+=4){
      const i=j*4;
      let best=8;
      for(let k=Math.max(0,j-8)*4;k<=Math.min(N-1,j+8)*4;k+=8){
        const x=a[i]-b[k],y=a[i+1]-b[k+1];
        const c=x*x+y*y+.45*(1-a[i+2]*b[k+2]-a[i+3]*b[k+3])+.009*Math.abs(k-i);
        if(c<best)best=c;
      }
      sum+=best;
    }
    candidates.push({ref,value:sum+6*d});
  }
  return candidates.sort((x,y)=>x.value-y.value).slice(0,420).map(x=>x.ref);
}
function match(a,book){
  const p=feature(a),ans=[];
  if(book.length>1200)book=shortlist(p,book);
  for(const ref of book){
    const dif=Math.abs(Math.log(p.l/ref.l));
    if(dif>1.0)continue;
    const j=(N-1)*4;
    const end=len(p.r[j]-ref.r[j],p.r[j+1]-ref.r[j+1]);
    const start=len(p.r[0]-ref.r[0],p.r[1]-ref.r[1]);
    const cost=dtw(p.r,ref.r)+.48*dif+.086*Math.min(3,end)+.038*Math.min(3,start);
    ans.push({ch:ref.ch,cost,ref});
  }
  return ans.sort((a,b)=>a.cost-b.cost);
}
function smoothMotion(raw){
  const data=raw.filter(p=>!p.missing);
  const motion=data.map((p,i)=>{
    const near=data.slice(Math.max(0,i-4),i+5).filter(q=>Math.abs(q.t-p.t)<.16);
    const dx=median(near.map(q=>q.dx)),dy=median(near.map(q=>q.dy));
    return {dx,dy};
  });
  data.forEach((p,i)=>Object.assign(p,motion[i]));
}
function coords(raw,fix=true){
  return raw.filter(p=>!p.missing).map(p=>({x:p.x-(fix?p.dx:0),y:p.y-(fix?p.dy:0),t:p.t}));
}
function project(points,rot,tilt=0){
  return points.map(p=>{
    const {x,y,t}=p;
    let a=rot===1?y:rot===2?-x:rot===3?-y:x,
        b=rot===1?-x:rot===2?-y:rot===3?x:y;
    const scale=Math.sqrt(1+tilt*tilt);return {x:(a-tilt*b)/scale,y:(b+tilt*a)/scale,t};
  })
}
function clean(a){
  return a.map((p,i)=>{
    if(!i||i===a.length-1)return {...p};
    const u=a[i-1],v=a[i+1], w=dist(u,p)+dist(p,v)>dist(u,v)*3.3?.28:.115;
    return {x:p.x*(1-2*w)+(u.x+v.x)*w,y:p.y*(1-2*w)+(u.y+v.y)*w,t:p.t};
  });
}

// Common variations in handwritten component order. Produce additional templates
// for every member of a component family, independently of the input video.
function variants(ref){
  const strokes=[];
  for(const p of ref.a){if(!p.ink)strokes.push([]);strokes.at(-1).push(p)}
  const result=[];
  const add=(s)=>{const a=s.flat();result.push({ch:ref.ch,a,n:s.length,...feature(a)})};
  if(ref.ch>='金'&&ref.ch<='鑿'&&strokes.length>8&&strokes.slice(0,8).flat().every(p=>p.x<37)){
    // 釒: connect a horizontal, finish with the two small strokes.
    const side=[[[22,5],[5,28]],[[10,7],[30,23]],[[7,27],[24,25]],[[20,22],[19,42]],[[4,43],[27,39]],[[8,30],[13,37]],[[25,25],[21,36]]];
    const left=side.map(s=>s.map(([x,y],i)=>({x,y,ink:i>0})));
    add(left.concat(strokes.slice(8)));
    add([0,1,2,3,4,7,5,6].map(i=>strokes[i]).concat(strokes.slice(8)));
  }
  // 成: some writers add the internal hook last, with a linked dot and slash.
  if(strokes.length>=6){
    const [h,v,z,g,b,d]=strokes.slice(-6);
    if(h.at(-1).x-h[0].x>12&&v.at(-1).y-v[0].y>14&&
       g.at(-1).x-g[0].x>16&&g.at(-1).y-g[0].y>26&&
       b.at(-1).x<b[0].x-6&&d[0].y<22&&d[0].x>g[0].x){
      let rest=strokes.slice(0,-6);
      add([...rest,h,v,g,d,b,z]);
      const hook=[{...v[0]},{...z[1],y:v[0].y,ink:true},{...z.at(-2),ink:true}];
      add([...rest,h,v,g.slice(0,-1),d,b,hook,v]);
    }
  }
  return result;
}
function library(data){
  const chars=readSet(data);
  return chars.concat(chars.flatMap(variants));
}
function splitMotion(points){
  if(points.length<10)return [];
  const dt=median(points.slice(1).map((p,i)=>p.t-points[i].t))||1/30;
  const n=points.length,win=Math.max(7,Math.round(.93/dt)),skip=Math.max(2,Math.round(.21/dt));
  const center=a=>({x:median(a.map(p=>p.x)),y:median(a.map(p=>p.y))});
  let rows=[];
  for(let i=skip+4;i<n-skip-4;i++){
    const a=points.slice(Math.max(0,i-win-skip),i-skip),b=points.slice(i+skip,i+skip+win),p=points[i];
    const u=center(a),v=center(b),du=dist(p,u),dv=dist(p,v),shift=dist(u,v);
    const scale=median(a.map(z=>dist(z,u)))+median(b.map(z=>dist(z,v)));
    const path=spacing(points.slice(i-skip,i+skip+1)).at(-1);
    const score=(shift+.65*Math.min(du,dv)+.22*path)/(scale+5);
    rows.push({i,score,shift,scale,t:p.t,path,du,dv});
  }
  return rows;
}

function divisions(a,count=0){
  const peaks=[];
  if(!a.length||count===1)return peaks;
  const fits=splitMotion(a).sort((p,q)=>q.score-p.score);
  const span=a.at(-1).t-a[0].t;
  const minGap=count?Math.max(.3,Math.min(1,span/count*.55)):1.3;
  for(const p of fits){
    if(p.t-a[0].t<minGap||a.at(-1).t-p.t<minGap||peaks.some(q=>Math.abs(p.t-q)<minGap))continue;
    if(!count&&(p.score<5.15||p.shift<15||p.path<.65*p.shift))continue;
    peaks.push(p.t);if(peaks.length===(count?count-1:15))break;
  }
  return peaks.sort((a,b)=>a-b);
}
function groups(a,cuts){
  if(!a.length)return [];
  const marks=[a[0].t,...cuts,a.at(-1).t];
  return marks.slice(1).map((to,i)=>{
    const from=marks[i],pad=Math.min(.40,(to-from)*.10),exitPad=Math.min(.50,(to-from)*.12);
    return a.filter(p=>p.t>=from+(i?pad:0)&&p.t<=to-(i<cuts.length?exitPad:0));
  }).filter(row=>row.length>=4);
}
// Discard tiny drift in still frames without resampling the actual clock.
function thin(a){
  const b=[];
  for(const p of a)if(!b.length||dist(p,b.at(-1))>2.15)b.push(p);
  return b;
}
function rankSegment(group,rot,book,forcedTilt=null){
  let a=clean(group);
  // When the pen approaches from below, locate the upper turning point
  // before the first downstroke. Suppress a final return after a brief stop.
  const view=project(a,rot);
  const span=view.at(-1).t-view[0].t;
  let begin=0,end=a.length;
  const edge=Math.min(.4,span*.085);
  for(let i=1;i<view.length&&view[i].t-view[0].t<edge;i++){
    if(view[i].y<view[begin].y)begin=i;
  }
  if(view[0].y-view[begin].y<10)begin=0;
  for(let i=view.length-4;i>=5&&view.at(-1).t-view[i].t<Math.min(.95,span*.24);i--){
    const dx=view.at(-1).x-view[i].x,dy=view.at(-1).y-view[i].y;
    if(dx< -24&&dy< -8&&dist(view[i],view[i-4])<5&&dist(view[i],view[i+3])>6){end=i+1;break}
  }
  a=a.slice(begin,end);
  const b=thin(a);
  if(b.length<3||spacing(b).at(-1)<9)return {cost:4,options:[],tilt:0,rot,line:project(a,rot)};
  const scan=(src,tilt,refs)=>{
    const tests=match(project(src,rot,tilt),refs);
    return tests.map(m=>({...m,tilt,cost:m.cost+Math.abs(tilt)*.05}));
  };
  let m=scan(b,forcedTilt??0,book);
  if(forcedTilt===null){
    const refs=m.slice(0,105).map(e=>e.ref);
    for(const t of [-.31,.31,.16,-.16])m.push(...scan(b,t,refs));
  }
  m.sort((p,q)=>p.cost-q.cost);
  let options=[],seen=new Set();
  for(const v of m){
    if(!seen.has(v.ch)){options.push({ch:v.ch,cost:v.cost});seen.add(v.ch)}
    if(options.length===8)break;
  }
  const tilt=m[0]?.tilt||0;
  return {cost:m[0]?.cost??4,options,tilt,rot,line:project(a,rot,tilt)};
}

// Infer stroke visibility independently from the candidate text.
// Return trips to the upper left are usually in the air. Keep diagonal sweeps.
function penStates(a){
  const threshold=Math.max(.6,spacing(a).at(-1)/a.length*.17);
  return a.map((p,i)=>{
    const prev=a[i-1]||p,next=a[i+1]||p;
    const dx=(p.x-prev.x)*.8+(next.x-prev.x)*.2,dy=(p.y-prev.y)*.8+(next.y-prev.y)*.2;
    return {...p,ink:i>0&&p.t-prev.t<.18&&len(dx,dy)>threshold&&
      (dx>.02&&dy> -1.1*dx||dy>Math.abs(dx)*.42)};
  });
}
async function analyze(raw,settings,dict,report){
  const seq=coords(raw,settings.fix),breaks=settings.cuts??divisions(seq,settings.count);
  const rows=groups(seq,breaks);
  if(!rows.length)throw new Error('追蹤點不足。請讓筆尖在起點停一下，或在畫面點選筆尖再試。');
  const options=settings.rot<0?[0,1,2,3]:[settings.rot],all=[];
  let steps=0;
  for(const row of rows){
    const alt=[];
    for(const r of options){
      report(++steps,rows.length*options.length);
      await new Promise(resolve=>setTimeout(resolve,1));
      alt.push(rankSegment(row,r,dict));
    }
    all.push(alt);
  }
  const costs=options.map((_,i)=>all.reduce((sum,s)=>sum+s[i].cost,0));
  const best=costs.indexOf(Math.min(...costs));
  return {breaks,rot:options[best],parts:all.map(alt=>{
    const item=alt[best];
    item.line=penStates(item.line);
    item.text=item.options.length&&item.cost<1.62?item.options[0].ch:'？';
    return item;
  })};
}
