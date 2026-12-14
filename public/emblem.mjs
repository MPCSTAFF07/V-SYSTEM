// EGK outlines in the same coordinate system as egk.svg.
const letters = [
  [[0,0],[43,0],[43,11],[14,11],[14,17],[38,17],[38,27],[14,27],[14,33],[43,33],[43,44],[0,44]],
  [[55,0],[93,0],[93,11],[61,11],[61,33],[79,33],[79,27],[69,27],[69,17],[93,17],[93,44],[47,44],[47,8]],
  [[97,0],[111,0],[111,17],[126,0],[142,0],[122,22],[142,44],[124,44],[111,28],[111,44],[97,44]],
].map(points => points.map(([x,y]) => [x - 71 - (y - 22) / 4, y - 22]));

const versus = [
  [[-56,-25],[-38,-25],[-30,10],[-18,-25],[-1,-25],[-22,25],[-43,25]],
  [[7,-25],[53,-25],[50,-12],[21,-12],[20,-6],[49,-6],[43,25],[-3,25],[0,12],[29,12],[30,6],[1,6]],
];

function sector(start, end, inner, outer) {
  const points = [];
  for (const radius of [outer, inner]) {
    for (let i = 0; i <= 8; i++) {
      const angle = start + (end - start) * (radius === outer ? i : 8 - i) / 8;
      points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
  }
  return points;
}

const clamp = t => Math.max(0, Math.min(1, t));
const ease = t => 1 - (1 - clamp(t)) ** 4;
const tau = Math.PI * 2;
const rings = [12, 8].map((n, row) => Array.from({length:n}, (_, i) =>
  sector(tau*i/n, tau*(i+.9)/n, 92+row*15, 101+row*11)));

export function emblem(host, kind, accent, duration, compact = false) {
  const canvas = document.createElement('canvas');
  canvas.className = 'emblem';
  canvas.setAttribute('aria-hidden','true');
  canvas.width = canvas.height = compact ? 288 : 760;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  host.append(canvas);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const start = performance.now();
  const ban = kind === 'ban';
  const lock = kind === 'decider';

  let last = -Infinity;
  function draw(now) {
    if (!canvas.isConnected) return;
    const t = reduced.matches ? 1 : clamp((now - start) / duration);
    if (t < 1 && now-last < (compact ? 39 : 15)) {
      requestAnimationFrame(draw);
      return;
    }
    last = now;
    const enter = ease((t-.04)*2.3);
    const impact = ease((t-.32)*4);
    const split = ban ? impact : 1-enter;
    const yaw = (1-enter)*1.28 + .28*Math.cos(4*t);
    const pitch = -.26 + .14*Math.sin(t*5);
    const faces = [];
    ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const scale = canvas.width / 300 * (.52 + .48*enter);
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.scale(scale,scale);

    // Rotate each solid in camera space, then project and depth-sort its faces.
    function solid(points, depth, spin, offset, z, paint, tilt = pitch) {
      const c=Math.cos(spin), s=Math.sin(spin);
      const cy=Math.cos(yaw), sy=Math.sin(yaw), cx=Math.cos(tilt), sx=Math.sin(tilt);
      function project([x,y], h) {
        const u=x*c-y*s+offset, v=x*s+y*c;
        const w=h*cy-u*sy, distance=v*sx+w*cx+z;
        const k=490/(490-distance);
        return [(u*cy+h*sy)*k,(v*cx-w*sx)*k,distance];
      }
      function face(vertices, color) {
        faces.push({vertices,color,depth:vertices.reduce((sum,p)=>sum+p[2],0)/vertices.length});
      }
      const front=points.map(p=>project(p,depth));
      const back=points.map(p=>project(p,0));
      for (let i=0;i<points.length;i++) {
        const j=(i+1)%points.length;
        const dx=front[j][0]-front[i][0],dy=front[j][1]-front[i][1];
        if (dx*(back[i][1]-front[i][1]) > dy*(back[i][0]-front[i][0])) continue;
        const light=Math.round(55-30*(dy+dx)/Math.max(1,Math.hypot(dx,dy)));
        face([front[i],front[j],back[j],back[i]],'rgb('+light+','+light+','+(light+6)+')');
      }
      face(front,paint);
    }

    const chrome=ctx.createLinearGradient(-50,-90,45,98);
    ['#fafafa','#666670','#17171d','#bbbcc4','#34343a'].forEach((v,i)=>chrome.addColorStop(i/4,v));
    rings.forEach((segments,row)=>{
      const turn = lock ? ease(t*1.55)*tau : enter*3.2 + t*.7;
      segments.forEach((shape,i)=>{
        const turnAngle=(row ? -1 : 1)*turn;
        const angle = turnAngle + tau*(i+.45)/segments.length;
        const radius = split*(row ? 24 : 17);
        const expanded = shape.map(([x,y])=>[x+radius*Math.cos(angle-turnAngle),y+radius*Math.sin(angle-turnAngle)]);
        solid(expanded,9,turnAngle,0,-28-row*16,i%3===0 ? accent : chrome,pitch+(1-enter)*row);
      });
    });
    const shine=ctx.createLinearGradient(-150+260*t,-24,-75+260*t,6);
    shine.addColorStop(0,accent);
    shine.addColorStop(.5,'#fff');
    shine.addColorStop(1,accent);
    (kind === "versus" ? versus : letters).forEach((shape,i)=>solid(shape,17,0,(i-1)*split*9,34+split*(i-1)*19,shine));
    faces.sort((a,b)=>a.depth-b.depth);
    for (const {vertices,color} of faces) {
      ctx.beginPath();
      for (const [x,y] of vertices) ctx.lineTo(x,y);
      ctx.closePath();
      ctx.fillStyle=color;
      ctx.fill();
      ctx.strokeStyle='#ffffff44';
      ctx.lineWidth=.36;
      ctx.stroke();
    }
    if (t<1) requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
