import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

const TAU = Math.PI * 2;
const up = new Vector3(0, 0, 1);
function curve(form: number, t: number) {
  const s = Math.sin, c = Math.cos;
  if (form === 1) return new Vector3(2.45 * c(t), 1.77 * s(2*t), 1.3 * s(t));
  if (form === 2) return new Vector3(2.1 * c(t), 2.1 * s(t), 1.4 * c(3*t));
  return new Vector3(s(t) + 2*s(2*t), c(t) - 2*c(2*t), -1.19*s(3*t));
}

// Cross-section of one fluted edge. Each stop describes travel along the path,
// radius, normal tilt toward the path tangent, and light reaching that surface.
const profile = [
  [0, .87, -1.3, .15], [.19, .985, -1.1, .77], [.31, 1, -.45, .96],
  [.48, 1.006, 0, 1], [.66, 1, .32, .91], [.79, .986, 1.18, .46],
];
export function sculpture(form: number) {
  const ribs = [314, 210, 192][form], sides = 64;
  const vertices = [], normals = [], shade = [], triangles = [];
  const count = ribs * profile.length * sides;
  for (let i = 0; i < ribs; ++i) {
    for (const [phase, radius, tilt, light] of profile) {
      const t = TAU * (i + phase) / ribs;
      const center = curve(form, t);
      const tangent = curve(form,t+.001).sub(curve(form,t-.001)).normalize();
      const a = new Vector3().crossVectors(tangent, up).normalize();
      const b = new Vector3().crossVectors(a, tangent).normalize();
      const twist = t * (form === 0 ? 1.5 : 1);
      const u = a.clone().multiplyScalar(Math.cos(twist)).addScaledVector(b, Math.sin(twist));
      const v = b.multiplyScalar(Math.cos(twist)).addScaledVector(a, -Math.sin(twist));
      const size = [0.73, .84, .96][form];
      for (let j = 0; j < sides; j++) {
        const angle = TAU * j / sides;
        const x = Math.cos(angle), y = Math.sin(angle);
        const round = (z: number) => Math.sign(z)*Math.abs(z)**.51;
        const offset = u.clone().multiplyScalar(round(x)*1.26).addScaledVector(v,round(y)*.66);
        const point = offset.clone().multiplyScalar(size*radius).add(center);
        const normal = u.clone().multiplyScalar(x*Math.abs(x)**.49/1.26)
          .addScaledVector(v,y*Math.abs(y)**.49/.66).normalize()
          .multiplyScalar(Math.cos(tilt)).addScaledVector(tangent,Math.sin(tilt));
        const idx = shade.length;
        const next = j === sides-1 ? idx-sides+1 : idx+1;
        const right = (idx+sides)%count, diagonal = (next+sides)%count;
        // A half-turn on the trefoil joins opposite vertices at the seam.
        const join = (n: number) => form===0 && idx >= count-sides ? (n+sides/2)%sides : n;
        triangles.push(idx,next,join(right), next,join(diagonal),join(right));
        vertices.push(point.x,point.y,point.z);
        normals.push(normal.x,normal.y,normal.z);
        shade.push(light * (.91 + .14*center.z + .08*offset.z));
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geo.setAttribute('exposure',new Float32BufferAttribute(shade,1));
  geo.setIndex(triangles);
  geo.rotateZ([-.56,.55,.12][form]);
  geo.rotateX([-.15,-.27,.64][form]);
  geo.center();
  geo.computeBoundingBox();
  const bounds = geo.boundingBox!.getSize(new Vector3());
  const scale = 1.86 / Math.max(bounds.x,bounds.y);
  return geo.scale(scale,scale,scale);
}

// Studio softboxes reflected in blue anodised metal. Stored as a look-up
// texture so that the live renderer and the static poster use the same finish.
export function studio(x: number, y: number, z: number) {
  const strip = (d: number, w: number) => Math.exp(-((d/w)**2));
  const a = x*.85 + y*.52;
  const key = strip(a+.32,.19) * Math.max(0,y+.15);
  const rim = strip(z,.19);
  const spec = 1.18*key + .65*strip(a+.32,.05)*Math.max(0,y)
    + .85*strip(a-.78,.085) + .36*rim + .61*strip(y+.77,.085);
  const intensity = .56 + .4*y + .36*Math.cos(8*a) + .28*rim;
  return [4+11*intensity+200*spec, 6+44*intensity+224*spec, 89+245*intensity+170*spec];
}
