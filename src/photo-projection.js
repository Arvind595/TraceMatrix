export const photoWarp = {
  slantX:{label:'Horizontal slant (°)', min:-30, max:30},
  slantY:{label:'Vertical slant (°)', min:-30, max:30},
  keystoneX:{label:'Horizontal perspective (%)', min:-40, max:40},
  keystoneY:{label:'Vertical perspective (%)', min:-40, max:40},
};

export function photoPlacement(reference) {
  const {x=0,y=0,width,height,rotation=0,mirrorX=false,mirrorY=false,slantX=0,slantY=0,keystoneX=0,keystoneY=0} = reference;
  return {x,y,width,height,rotation,mirrorX,mirrorY,slantX,slantY,keystoneX,keystoneY};
}

export function photoProjection(reference) {
  const {x,y,width,height,rotation,mirrorX,mirrorY,slantX,slantY,keystoneX,keystoneY}=photoPlacement(reference);
  const radians=Math.PI/180, angle=rotation*radians;
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const shearX=Math.tan(slantX*radians), shearY=Math.tan(slantY*radians);
  const flipX=mirrorX?-1:1, flipY=mirrorY?-1:1;
  const cx=x+width/2, cy=y+height/2;
  const a=(cos-sin*shearY)*flipX, b=(cos*shearX-sin)*flipY;
  const c=(sin+cos*shearY)*flipX, d=(sin*shearX+cos)*flipY;
  const p=keystoneX*flipX/(50*width), q=keystoneY*flipY/(50*height);

  function point(u,v) {
    const dx=(u-.5)*width, dy=(v-.5)*height, depth=1+p*dx+q*dy;
    return [cx+(a*dx+b*dy)/depth,cy+(c*dx+d*dy)/depth];
  }

  const affine=[a,c,b,d,cx,cy];
  const perspective=p||q?[a+cx*p,c+cy*p,0,p,b+cx*q,d+cy*q,0,q,0,0,1,0,cx,cy,0,1]:null;
  return {point, affine, perspective};
}
