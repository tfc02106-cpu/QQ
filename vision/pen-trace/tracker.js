'use strict';
// Directional contrast detector with a temporal prior and robust background registration.
class Tracker {
  constructor(w,h,mode='dark'){
    this.w=w;this.h=h;this.mode=mode;this.s=Math.max(.48,Math.min(w,h)/540);
    this.dx=this.dy=this.miss=this.n=0;
    this.rays=Array.from({length:16},(_,i)=>{
      const a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a);
      const at=(t,p)=>Math.round((c*t-s*p)*this.s)+w*Math.round((s*t+c*p)*this.s);
      return [at(6,0),at(12,0),at(21,0),at(26,0),at(16,4),at(16,-4),at(8,0),at(4,0)];
    });
  }
  anchors(g,tip){
    const {w,h}=this,a=[];
    for(let y=20;y<h-20;y+=7)for(let x=20;x<w-20;x+=7){
      if(tip&&len(x-tip.x,y-tip.y)<Math.min(w,h)*.32)continue;
      let xx=0,xy=0,yy=0;
      for(let v=-6;v<=6;v+=3)for(let u=-6;u<=6;u+=3){
        let i=(y+v)*w+x+u,dx=g[i+2]-g[i-2],dy=g[i+2*w]-g[i-2*w];
        xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;
      }
      const score=(xx*yy-xy*xy)/(xx+yy+1);
      if(score>4500)a.push({x,y,score});
    }
    a.sort((a,b)=>b.score-a.score);
    this.pts=[];this.base=g.slice();
    for(const p of a){
      if(this.pts.every(q=>dist(p,q)>Math.min(w,h)*.14))this.pts.push(p);
      if(this.pts.length===14)break;
    }
  }
  stabilize(g){
    const {w,h,base}=this,ds=[],mx=this.dx,my=this.dy;
    for(const p of this.pts){
      const o=p.y*w+p.x;
      let bx=mx,by=my,best=1e12;
      for(const step of [4,1]){
        const r=step===4?16:3,sx=bx,sy=by;
        for(let b=sy-r;b<=sy+r;b+=step)for(let a=sx-r;a<=sx+r;a+=step){
          if(p.x+a<14||p.x+a>=w-14||p.y+b<14||p.y+b>=h-14)continue;
          let sum=0,offset=b*w+a;
          for(let j=-12;j<=12;j+=4)for(let i=-12;i<=12;i+=4){
            const k=o+j*w+i;sum+=Math.min(72,Math.abs(g[k+offset]-base[k]));
          }
          sum+=2*(Math.abs(a-mx)+Math.abs(b-my));
          if(sum<best){best=sum;bx=a;by=b}
        }
      }
      if(best<1030)ds.push([bx,by]);
    }
    if(ds.length>=3){
      this.dx=median(ds.map(s=>s[0]));this.dy=median(ds.map(s=>s[1]));
    }
    this.lock=ds.length;
  }
  locate(g,seed){
    const {w,h,s,rays}=this,prev=seed||this.last,dark=this.mode==='dark';
    const rad=seed?18*s:(58+Math.min(this.miss,5)*24)*s,m=Math.ceil(27*s)+1;
    const x0=prev?Math.max(m,Math.floor(prev.x-rad)):m,y0=prev?Math.max(m,Math.floor(prev.y-rad)):m,
        x1=prev?Math.min(w-m,prev.x+rad):w-m,y1=prev?Math.min(h-m,prev.y+rad):h-m;
    let hit=null,best=-Infinity;
    const ax=prev?.dir!=null?Math.cos(prev.dir*Math.PI/8):0,ay=prev?.dir!=null?Math.sin(prev.dir*Math.PI/8):0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      let i=y*w+x,v=g[i];if(v>158&&dark)continue;
      if(dark&&g[i+5]+g[i-5]+g[i+5*w]+g[i-5*w]<4*v+115)continue;
      const dd=prev?Math.sqrt((prev.x-x)**2+(prev.y-y)**2)/s:0;
      if(dd>rad/s)continue;
      let rank=-1e4,angle=null;
      if(!dark){
        const z=this.rgba,k=i*4,ch=this.mode==='red'?0:2;
        const sat=z[k+ch]-Math.max(z[k+1],z[k+2-ch]);
        if(sat<52||z[k+ch]<126)continue;
        rank=110+.58*sat;
      }else for(let d=0;d<16;d++){
        const t=rays[d],l=rays[(d+4)&15],r=rays[(d+12)&15],f=rays[(d+8)&15];
        const behind=(g[i+t[4]]+g[i+t[5]]+g[i+t[2]]+g[i+t[1]])*.25;
        if(behind>169)continue;
        const a=g[i+l[0]],b=g[i+r[0]],c=g[i+f[0]],near=(a+b+c)*.22+Math.min(a,b,c)*.34;
        const e=g[i+l[1]],j=g[i+r[1]],k=g[i+f[1]],far=(e+j+k)*.24+Math.min(e,j,k)*.28;
        let score=.5*near+.5*far-v-.19*behind+.33*(205-behind)+.16*(185-g[i+t[7]])+.08*(160-g[i+t[3]]);
        const paper=(g[i+f[2]]+g[i+rays[(d+5)&15][2]]+g[i+rays[(d+11)&15][2]]+g[i+f[3]])*.25;
        score+=.92*(paper-180)+.36*(Math.min(a,b,c,e,j,k)-100);
        if(prev&&prev.dir!=null)score-=Math.min(Math.abs(d-prev.dir),16-Math.abs(d-prev.dir))*12;
        if(score>rank){rank=score;angle=d}
      }
      const away=prev?(x-prev.x)*ax+(y-prev.y)*ay:0;
      const value=rank-.87*away/s-(prev?(seed?3:dark?1.12:.52)*dd:155*((x/w-.5)**2+(y/h-.5)**2));
      if(value>best){hit={x,y,dir:angle,q:rank};best=value}
    }
    if(seed&&(!hit||hit.q<85))return {...seed,q:100};
    if(!hit||hit.q<94)return null;
    return hit;
  }
  frame(gray,t,seed,rgba){
    this.rgba=rgba;
    const p=this.locate(gray,seed);
    if(!this.n++)this.anchors(gray,p);
    else this.stabilize(gray);
    if(p){this.last=p;this.miss=0}else this.miss++;
    return p?{...p,t,dx:this.dx,dy:this.dy,anchors:this.lock||0}:{t,missing:true};
  }
}
