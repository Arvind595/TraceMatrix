export const rasterSourceId='raster-gerber';

export function thresholdMask(rgba,threshold=190,invert=false){
  const mask=new Uint8Array(rgba.length/4);
  for(let i=0,j=0;i<mask.length;i++,j+=4){
    const light=.2126*rgba[j]+.7152*rgba[j+1]+.0722*rgba[j+2];
    mask[i]=rgba[j+3]>=128&&(invert?light>=threshold:light<=threshold)?1:0;
  }
  return mask;
}

export function packMask(mask){
  const bytes=new Uint8Array(Math.ceil(mask.length/8));
  for(let i=0;i<mask.length;i++)if(mask[i])bytes[i>>3]|=1<<(i&7);
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
}

export function unpackMask(bits,length){
  const bytes=atob(bits);
  if(bytes.length!==Math.ceil(length/8))throw new Error('Raster mask dimensions do not match its data.');
  return Uint8Array.from({length},(_,i)=>(bytes.charCodeAt(i>>3)>>(i&7))&1);
}

function eachNeighbor(index,width,length,visit){
  const x=index%width;
  if(x>0)visit(index-1);
  if(x+1<width)visit(index+1);
  if(index>=width)visit(index-width);
  if(index+width<length)visit(index+width);
}

export function magicSelection(rgba,width,seed,tolerance,global=false){
  const length=rgba.length/4, result=new Uint8Array(length);
  if(seed<0||seed>=length)return result;
  const start=seed*4, limit=3*(tolerance*2.55)**2;
  const matches=idx=>{
    const j=idx*4;
    return Math.abs(rgba[start+3]-rgba[j+3])<=tolerance*2.55&&
      (rgba[start]-rgba[j])**2+(rgba[start+1]-rgba[j+1])**2+(rgba[start+2]-rgba[j+2])**2<=limit;
  };
  if(global){
    for(let i=0;i<length;i++)result[i]=matches(i)?1:0;
    return result;
  }
  const queue=new Int32Array(length);
  queue[0]=seed;result[seed]=1;
  let tail=1;
  for(let i=0;i<tail;i++)eachNeighbor(queue[i],width,length,next=>{
    if(!result[next]&&matches(next)){result[next]=1;queue[tail++]=next;}
  });
  return result;
}

export function paintMask(mask,width,height,from,to,radius,value,selection){
  const dx=to[0]-from[0],dy=to[1]-from[1],steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)));
  for(let step=0;step<=steps;step++){
    const x=Math.round(from[0]+dx*step/steps),y=Math.round(from[1]+dy*step/steps);
    for(let yy=Math.max(0,y-radius);yy<=Math.min(height-1,y+radius);yy++){
      for(let xx=Math.max(0,x-radius);xx<=Math.min(width-1,x+radius);xx++){
        const i=yy*width+xx;
        if((xx-x)**2+(yy-y)**2<=radius**2&&(!selection||selection[i]))mask[i]=value;
      }
    }
  }
}

export function regions(mask,width,minPixels=3){
  const seen=new Uint8Array(mask.length), queue=new Int32Array(mask.length), result=[];
  for(let seed=0;seed<mask.length;seed++){
    if(!mask[seed]||seen[seed])continue;
    let tail=1,minX=width,maxX=0,minY=mask.length,maxY=0,sumX=0,sumY=0;
    seen[seed]=1;queue[0]=seed;
    for(let at=0;at<tail;at++){
      const i=queue[at],x=i%width,y=Math.floor(i/width);
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      sumX+=x+.5;sumY+=y+.5;
      eachNeighbor(i,width,mask.length,n=>{
        if(mask[n]&&!seen[n]){seen[n]=1;queue[tail++]=n;}
      });
    }
    if(tail>=minPixels)result.push({x:sumX/tail,y:sumY/tail,minX,minY,w:maxX-minX+1,h:maxY-minY+1,area:tail});
  }
  return result;
}

export function maskBounds(mask,width){
  let left=width,top=mask.length,right=-1,bottom=-1;
  for(let i=0;i<mask.length;i++)if(mask[i]){
    const x=i%width,y=Math.floor(i/width);
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
  }
  return [left,top,right,bottom];
}

// A narrow track centerline is a local maximum of distance across one of its four axes.
export function narrowTracks(mask,width,height){
  const stride=width+2, distance=new Float32Array(stride*(height+2));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(mask[y*width+x])distance[(y+1)*stride+x+1]=1e6;
  const diagonal=Math.SQRT2;
  for(let y=1;y<=height;y++)for(let x=1;x<=width;x++){
    const i=y*stride+x;
    if(distance[i])distance[i]=Math.min(distance[i-1]+1,distance[i-stride]+1,distance[i-stride-1]+diagonal,distance[i-stride+1]+diagonal);
  }
  for(let y=height;y>=1;y--)for(let x=width;x>=1;x--){
    const i=y*stride+x;
    if(distance[i])distance[i]=Math.min(distance[i],distance[i+1]+1,distance[i+stride]+1,distance[i+stride-1]+diagonal,distance[i+stride+1]+diagonal);
  }
  const tracks=[], used=new Uint8Array(distance.length);
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
    const step=dy*stride+dx, across=dx*stride-dy;
    const ridge=i=>{
      const r=distance[i];
      return r>=1.4&&r<=5&&r>=distance[i-across]&&r>=distance[i+across]&&
        (r>distance[i-across]||r>distance[i+across]);
    };
    for(let y=1;y<=height;y++)for(let x=1;x<=width;x++){
      const i=y*stride+x;
      if(used[i]||!ridge(i))continue;
      let end=i,r=distance[i],count=1;
      while(!used[end+step]&&ridge(end+step)){
        end+=step;
        r=Math.min(r,distance[end]);
        count++;
      }
      if(count<7)continue;
      // Keep fitted strokes inside the sampled copper instead of bridging clearances.
      const radius=Math.max(.25,r-Math.SQRT1_2-.35);
      tracks.push({a:[x-.5,y-.5],b:[x-.5+dx*(count-1),y-.5+dy*(count-1)],radius});
      for(let j=i;j<=end;j+=step)used[j]=1;
    }
  }
  return {tracks,distance,stride};
}
