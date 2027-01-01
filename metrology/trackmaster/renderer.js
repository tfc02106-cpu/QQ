/* Use the same orthographic cameras and scene on browsers without WebGL.
   The fallback rasterizes mesh faces into a Canvas 2D depth buffer. */
function trackRenderer(options) {
  const canvas = options.canvas || document.createElement('canvas')
  try {
    const gl = canvas.getContext('webgl2',options) || canvas.getContext('webgl',options)
    if (gl) return new THREE.WebGLRenderer({...options,canvas,context:gl})
  } catch (e) { console.warn('WebGL unavailable',e) }
  const ctx = canvas.getContext('2d',{alpha:true})
  const T = THREE, view = new T.Matrix4(), mvp = new T.Matrix4(), instance = new T.Matrix4()
  let scale = 1, width = 0, height = 0, image, pixels, depth, projected = new Float64Array(0)
  function resize(w,h,css=true) {
    const x = Math.max(1,Math.round(w*scale)), y = Math.max(1,Math.round(h*scale))
    if (css) {canvas.style.width=w+'px';canvas.style.height=h+'px'}
    if (width===x && height===y) return
    canvas.width=width=x;canvas.height=height=y
    image=ctx.createImageData(x,y)
    pixels=new Uint32Array(image.data.buffer)
    depth=new Float64Array(x*y)
  }
  function face(i,j,k,color,doubleSided) {
    const p=projected, x=p[i], y=p[i+1], z=p[i+2]
    const x1=p[j], y1=p[j+1], x2=p[k], y2=p[k+1]
    const left=Math.max(0,Math.ceil(Math.min(x,x1,x2))), right=Math.min(width-1,Math.floor(Math.max(x,x1,x2)))
    if(left>right)return
    const top=Math.max(0,Math.ceil(Math.min(y,y1,y2))), bottom=Math.min(height-1,Math.floor(Math.max(y,y1,y2)))
    if(top>bottom)return
    const u=x1-x,v=y1-y,a=x2-x,b=y2-y,det=u*b-v*a
    if(Math.abs(det)<1e-7||(!doubleSided&&det>0))return
    const dz1=p[j+2]-z,dz2=p[k+2]-z
    const gx=(dz1*b-dz2*v)/det,gy=(dz2*u-dz1*a)/det
    const light=.66+.41*Math.max(0,(.42*gx+.56*gy+.71)/Math.sqrt(1+gx*gx+gy*gy))
    const fill=0xff000000 | Math.min(255,light*(color>>16)) | (Math.min(255,light*((color>>8)&255))<<8) | (Math.min(255,light*(color&255))<<16)
    const inv=1/det,ds=b*inv,dt=-v*inv
    for(let py=top;py<=bottom;py++){
      let s=((left-x)*b-(py-y)*a)*inv,t=((py-y)*u-(left-x)*v)*inv
      let h=z+gx*(left-x)+gy*(py-y),o=py*width+left
      for(let px=left;px<=right;px++,o++,h+=gx,s+=ds,t+=dt) {
        if(s>=-1e-7&&t>=-1e-7&&s+t<=1.0000001&&h>depth[o]-1e-7){
          pixels[o]=fill;depth[o]=h
        }
      }
    }
  }
  function paint(obj,camera,idx) {
    const g=obj.geometry,p=g.attributes.position,mat=Array.isArray(obj.material)?obj.material[0]:obj.material
    if(!p||!mat||!mat.visible||mat.opacity<=0)return
    mvp.multiplyMatrices(view,obj.matrixWorld)
    if(idx>=0){obj.getMatrixAt(idx,instance);mvp.multiply(instance)}
    if(projected.length<p.count*3)projected=new Float64Array(p.count*3)
    const m=mvp.elements, w=width/2, h=height/2, zScale=width*camera.zoom*(camera.far-camera.near)/(2*(camera.right-camera.left))
    const arr=p.array, out=projected
    let xlo=Infinity,xhi=-Infinity,ylo=Infinity,yhi=-Infinity
    for(let i=0;i<p.count*3;i+=3){
      const x=arr[i],y=arr[i+1],z=arr[i+2]
      let X=out[i]=(1+m[0]*x+m[4]*y+m[8]*z+m[12])*w-.5
      let Y=out[i+1]=(1-m[1]*x-m[5]*y-m[9]*z-m[13])*h-.5
      out[i+2]=-(m[2]*x+m[6]*y+m[10]*z+m[14])*zScale
      xlo=Math.min(xlo,X);xhi=Math.max(xhi,X);ylo=Math.min(ylo,Y);yhi=Math.max(yhi,Y)
    }
    if(xhi<0||yhi<0||xlo>=width||ylo>=height)return
    const rgb=mat.color?mat.color.getHex():0xb7bdc1
    const indices=g.index?.array,n=indices?indices.length:p.count,double=mat.side!==T.FrontSide
    if(obj.isLine && !obj.isLineSegments){
      const fill=0xff000000|(rgb>>16)|(rgb&0xff00)|((rgb&255)<<16)
      for(let i=1;i<n;i++){
        const a=3*(indices?indices[i-1]:i-1),b=3*(indices?indices[i]:i)
        let X=out[a],Y=out[a+1],Z=out[a+2]
        let dx=out[b]-X,dy=out[b+1]-Y,dz=out[b+2]-Z
        const steps=Math.min(12000,Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))))
        for(let j=0;j<=steps;j++){
          let x=Math.round(X+dx*j/steps),y=Math.round(Y+dy*j/steps),d=Z+dz*j/steps,o=y*width+x
          if(x>=0&&x<width&&y>=0&&y<height&&d>depth[o]){depth[o]=d;pixels[o]=fill}
        }
      }
    }else if(obj.isMesh){
      if(indices)for(let i=0;i<n;i+=3)face(indices[i]*3,indices[i+1]*3,indices[i+2]*3,rgb,double)
      else for(let i=0;i<n*3;i+=9)face(i,i+3,i+6,rgb,double)
    }
  }
  function render(scene,camera){
    if(!width)return
    camera.updateMatrixWorld();scene.updateMatrixWorld(true)
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    depth.fill(-Infinity);pixels.fill(0)
    scene.traverseVisible(obj=>{
      if(obj.isInstancedMesh)for(let j=0;j<obj.count;j++)paint(obj,camera,j)
      else if(obj.isMesh||obj.isLine&&!obj.isLineSegments)paint(obj,camera,-1)
    })
    ctx.putImageData(image,0,0)
  }
  return {domElement:canvas,setPixelRatio(n){scale=Math.min(1.5,Math.max(1.25,n))},getPixelRatio(){return scale},setSize:resize,render}
}
