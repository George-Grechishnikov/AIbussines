// Offline orthographic fallback for browsers without WebGL. Run with Node 24.
import { sculpture, studio } from '../../src/lib/client/sculpture.ts';
import sharp from 'sharp';

const size = 2400;
for (let form = 0; form < 3; form++) {
  const geo = sculpture(form);
  const { position, normal, exposure } = geo.attributes;
  const coords = Array.from({length:position.count}, (_, i) => {
    const color = studio(normal.getX(i),normal.getY(i),Math.abs(normal.getZ(i)));
    return [(1+position.getX(i))*size/2,(1-position.getY(i))*size/2,position.getZ(i),
      ...color.map(v=>Math.max(0,Math.min(255,v))*exposure.getX(i))];
  });
  const image = new Uint8ClampedArray(size*size*4);
  const depth = new Float32Array(size*size).fill(-Infinity);
  const idx = geo.index.array;
  for (let i=0;i<idx.length;i+=3) {
    const a=coords[idx[i]], b=coords[idx[i+1]], c=coords[idx[i+2]];
    const bx=b[0]-a[0], by=b[1]-a[1], cx=c[0]-a[0], cy=c[1]-a[1];
    const det=bx*cy-cx*by;
    if(!det) continue;
    const xmax=Math.min(size,Math.ceil(Math.max(a[0],b[0],c[0])));
    const ymax=Math.min(size,Math.ceil(Math.max(a[1],b[1],c[1])));
    for(let y=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])));y<ymax;y++){
      for(let x=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])));x<xmax;x++){
        const u=((x-a[0])*cy-(y-a[1])*cx)/det, v=((y-a[1])*bx-(x-a[0])*by)/det;
        if(u<0||v<0||u+v>1)continue;
        const p=y*size+x;
        const z=a[2]+(b[2]-a[2])*u+(c[2]-a[2])*v;
        if(depth[p]>=z)continue;
        depth[p]=z;
        for(let k=3;k<6;k++) image[4*p+k-3]=a[k]*(1-u-v)+b[k]*u+c[k]*v;
        image[4*p+3]=255;
      }
    }
  }
  await sharp(Buffer.from(image),{raw:{width:size,height:size,channels:4}}).resize(1200).webp({quality:90}).toFile(`public/rosa-${form}.webp`);
}
