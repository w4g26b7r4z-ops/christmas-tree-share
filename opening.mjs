// The light path and the ornament reveal use the same normalized height and camera.
const tau = 2 * Math.PI;
const clamp = n => Math.max(0, Math.min(1, n));
function smooth(x) {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}

export function createLightShow({ doc, group, camera, particles, height, radius, resetPose }) {
  const win = doc.defaultView;
  const surface = doc.getElementById('canvas-container');
  const canvas = doc.createElement('canvas');
  canvas.id = 'stardust';
  doc.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const lines = [...doc.querySelectorAll('.title-line')];
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, focal, unit, fit, start, done, star, sky, watchdog;
  let idle = true, orbitAngle = 0;
  const random = Math.random;
  const sparks = Array.from({ length: 1700 }, () => ({
    u: random(), phase: random() * tau, speed: random(), size: random() ** 3, drift: random() - .5
  }));

  // Cache the soft glow and the long diffraction spikes. No per-particle blur filters.
  function sprite(sharp) {
    const tile = doc.createElement('canvas');
    tile.width = tile.height = 128;
    const c = tile.getContext('2d');
    const glow = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [offset, color] of [[0,'#ffffff'],[.035,'#fff3f9'],[.1,'#ffa6cdbb'],
      [.24,'#ff599a59'],[.55,'#ee42962a'],[1,'#bb317000']]) glow.addColorStop(offset, color);
    c.fillStyle = glow;
    c.fillRect(0, 0, 128, 128);
    if (sharp) {
      c.translate(64, 64);
      c.fillStyle = '#fff7fb';
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(-5,0); c.quadraticCurveTo(-1,-4,0,-61);
        c.quadraticCurveTo(1,-4,5,0); c.fill();
        c.rotate(Math.PI / 2);
      }
    }
    return tile;
  }
  const haze = sprite(false), starburst = sprite(true);
  function light(x,y,size,alpha = 1, tile = haze) {
    ctx.globalAlpha = clamp(alpha);
    ctx.drawImage(tile, x-size/2,y-size/2,size,size);
  }
  function resize() {
    w = win.innerWidth;
    h = win.innerHeight;
    const ratio = Math.min(win.devicePixelRatio, 1.6);
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(ratio,0,0,ratio,0,0);
    focal = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    unit = Math.min(w,h);
    fit = Math.min(.94, w / h * 1.66);
    group.scale.setScalar(fit);
    sky = ctx.createRadialGradient(w*.5,h*.54,0,w*.5,h*.54,Math.max(w,h)*.67);
    sky.addColorStop(0,'#2a0f24');
    sky.addColorStop(.55,'#12091f');
    sky.addColorStop(1,'#04030b');
  }
  resize();
  win.addEventListener('resize', resize);
  const title = lines[0].parentElement;
  function fitGreeting() {
    const side = w >= 800 && w/h >= 1.2;
    const available = side ? h*.68 : project(0, height/2+3.4, 0)[1] - title.offsetTop - 8;
    title.style.transformOrigin = 'top left';
    title.style.scale = String(Math.min(1, Math.max(32,available) / Math.max(1,title.offsetHeight)));
  }
  new win.ResizeObserver(fitGreeting).observe(title);
  win.addEventListener('resize', fitGreeting);

  function clearStage() {
    doc.body.classList.add('lighting');
    canvas.hidden = false;
    canvas.style.opacity = 1;
    surface.style.opacity = 0;
    lines.forEach(line => line.style.opacity = 0);
  }
  clearStage();
  function play(onFinish) {
    clearStage();
    const firstPlay = idle;
    idle = false;
    done = onFinish;
    resetPose();
    star = group.children.find(child => child.geometry?.type === 'OctahedronGeometry');
    start = performance.now();
    watchdog = setTimeout(finish, 14000);
    if (reduced && firstPlay) finish();
  }
  function finish() {
    if (!done) return;
    clearTimeout(watchdog);
    for (const p of particles()) {
      p.mesh.visible = true;
      p.mesh.scale.setScalar(p.isDust ? 0 : p.baseScale);
      p.mesh.position.copy(p.posTree);
    }
    if (star) {
      star.visible = true;
      star.scale.setScalar(1);
    }
    surface.style.opacity = '';
    surface.style.filter = '';
    canvas.hidden = true;
    doc.body.classList.remove('lighting');
    for (const line of lines) {
      line.style.opacity = '';
      line.style.removeProperty('mask-image');
      line.style.removeProperty('-webkit-mask-image');
    }
    const callback = done;
    done = null;
    callback();
  }

  function reveal(growth, t) {
    for (const p of particles()) {
      const level = p.posTree.y / height + .5;
      const amount = smooth((growth - level + .028 * Math.sin(p.mesh.id)) * 11);
      p.mesh.visible = !p.isDust && amount > 0;
      if (p.mesh.visible) {
        p.mesh.position.copy(p.posTree);
        p.mesh.scale.setScalar(p.baseScale * amount);
      }
    }
    if (star) {
      star.visible = t > 9.12;
      star.scale.setScalar(smooth((t - 9.12) / 1.2));
    }
    const warmth = smooth((t-8.45)/2);
    surface.style.opacity = smooth((t-1.25)/1.1) * (.64 + .36*warmth);
    surface.style.filter = 'hue-rotate(' + (-83*(1-warmth)) + 'deg) saturate(' + (.7+.3*warmth) + ')';
    for (const [i, line] of lines.entries()) {
      const a = clamp((t - 5.55 - (lines[0].textContent.trim() ? i * 1.48 : 0)) / 1.97);
      const x = a * 122 - 20;
      const mask = 'linear-gradient(90deg, black ' + x + '%, transparent ' + (x+20) + '%)';
      line.style.opacity = clamp(a*6);
      line.style.webkitMaskImage = mask;
      line.style.maskImage = mask;
    }
  }

  function backdrop(t) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = sky;
    ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation = 'lighter';
    for (let i=0; i<330; i++) {
      const p = sparks[i];
      const pulse = .55 + .4 * Math.sin(p.phase + t * (1+p.speed));
      const x = p.u*w;
      const y = (p.speed*h + t*(4+8*p.size)) % h;
      light(x,y, i%25 ? 2+p.size*7 : 9+p.size*16, pulse, i%25 ? haze : starburst);
    }
  }

  function orbit(t) {
    const collapse = idle ? 0 : smooth(t / 1.17);
    const cx = w*.5, cy = h*.47 + (path(0)[1]-h*.47)*(idle ? 0 : smooth((t-.72)/.7));
    if (idle) orbitAngle = t*.42;
    const turn = idle ? orbitAngle : orbitAngle+t*2.8+collapse*3;
    const size = unit*(1-collapse);
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(-.19+Math.sin(turn*.55)*.13);
    for (let j=0; j<3; j++) {
      const r = size*(.404-j*.075);
      const tilt = .35 + .16*Math.sin(turn*.6+j*.75);
      ctx.beginPath();
      ctx.ellipse(0,0,r,r*tilt,0,0,tau);
      ctx.globalAlpha = (1-collapse)*.57;
      ctx.strokeStyle = '#ffa4c8';
      ctx.lineWidth = .8;
      ctx.stroke();
      for (let i=0; i<220; i++) {
        const p = sparks[i+220*j];
        const a = turn*(1+j*.27) + p.phase;
        const d = r + size*p.drift*.026;
        const pulse = (.6 + .4*Math.sin(a*3))* (1-collapse);
        light(d*Math.cos(a), d*tilt*Math.sin(a), 3+p.size*11, pulse);
      }
      light(r*Math.cos(turn+j*2), r*tilt*Math.sin(turn+j*2), unit*.1, 1-collapse, starburst);
    }
    ctx.restore();
    const alpha = idle ? 1 : 1-smooth((t-1.2)/.52);
    light(cx,cy,unit*(.33+collapse*.53),alpha*.92);
    light(cx,cy,unit*(.11+.03*Math.sin(turn*4)),alpha,starburst);
  }

  function project(x, y, z) {
    const f = focal / (camera.position.z - z*fit);
    return [w/2 + x*fit*f, h/2 + (camera.position.y-y*fit)*f];
  }
  function path(u) {
    // The ribbon narrows as it spirals up. Its tip continues into a heart.
    if (u <= 1) {
      const a = u * tau * 4.35 - Math.PI/2;
      const r = (1-u) * radius * 1.18;
      return [...project(Math.cos(a)*r, height*(u-.5), Math.sin(a)*r*.7), Math.sin(a)];
    }
    const a = Math.PI + (u-1)/.24*tau;
    const x = 16*Math.sin(a)**3;
    const y = 13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);
    return [...project(x*.112, height/2 + (y+17)*.112, 0), 1];
  }
  function ribbon(u,t) {
    const tail = Math.min(u, 1.24);
    const step = .0016;
    let last = path(0);
    ctx.lineCap = 'round';
    for (let i=step; i<tail+step; i+=step) {
      const [x,y,z] = path(Math.min(i,tail));
      const front = i>1 ? 1 : .13 + .87*smooth((z+.18)*2.8);
      const wake = Math.exp(-Math.max(0,tail-i)*10);
      ctx.globalAlpha = front * (.56+.44*wake);
      ctx.beginPath();
      ctx.moveTo(last[0],last[1]);
      ctx.lineTo(x,y);
      ctx.strokeStyle = '#ff95ce';
      ctx.lineWidth = Math.max(1,unit*.0026);
      ctx.stroke();
      light(x,y,unit*(.024+.018*wake),front*(.24+.38*wake));
      last = [x,y];
    }
    const [x,y] = path(tail);
    const power = 1-smooth((t-7.46)/.66);
    light(x,y,unit*.32,power);
    light(x,y,unit*.115,power,starburst);
    for (let i=0; i<100; i++) {
      const p = sparks[i];
      const age = (p.u + 2*t)%1;
      const [px,py] = path(Math.max(0, tail-age*.07));
      const spread = age*unit*.052;
      light(px+Math.sin(p.phase)*spread,py+Math.cos(p.phase)*spread,
        4+p.size*15, power*(1-age));
    }
  }
  function branches(growth,t) {
    // Tiny flecks of light settle around the real rotating 3D ornaments.
    for (let i=0; i<sparks.length; i++) {
      const p = sparks[i];
      const u = p.u**1.23;
      const rise = smooth((growth-u)*13);
      if (!rise) continue;
      const a = p.phase + t*.31;
      const r = (1-u) * radius * (.82+.27*p.speed + (1-rise)*.65);
      const [x,y] = project(r*Math.cos(a), height*(u-.5) + .35*Math.sin(39*u+a), r*Math.sin(a));
      const flicker = .5+.5*Math.sin(t*(1+3*p.speed) + p.phase*21);
      const bright = i%41===0;
      light(x,y,bright ? unit*(.018+flicker*.048) : 3+p.size*unit*.032,
        rise*(.2+.8*flicker), bright ? starburst : haze);
    }
  }
  function draw() {
    if (!idle && !done) return true;
    const t = idle ? (reduced ? 0 : performance.now()/1000) : (performance.now()-start)/1000;
    if (!idle && t >= 10.5) {
      finish();
      return true;
    }
    ctx.clearRect(0,0,w,h);
    backdrop(t);
    if (idle || t<1.74) orbit(t);
    if (idle) return false;
    const growth = (t-1.4)/4.7;
    reveal(growth,t);
    if (growth > 0) {
      branches(growth,t);
      ribbon(growth,t);
    }
    canvas.style.opacity = 1-smooth((t-8.82)/1.68);
    return t > 1.25;
  }
  return { draw, play, finish };
}
