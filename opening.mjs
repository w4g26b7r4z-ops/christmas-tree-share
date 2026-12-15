// The light path and the ornament reveal use the same normalized height and camera.
const tau = 2 * Math.PI;
const clamp = n => Math.max(0, Math.min(1, n));
function smooth(x) {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}

export function createLightShow({ doc, THREE, group, camera, particles, height, radius, resetPose }) {
  const win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.id = 'stardust';
  doc.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const title = doc.getElementById('title-container');
  let lines, animatedLines, scrollRange;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, focal, unit, fit, start, done, star, watchdog;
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
    for (const [offset, color] of [[0,'#ffffff'],[.035,'#fffae4'],[.1,'#ffd966c4'],
      [.24,'#ffb73360'],[.55,'#ee91232a'],[1,'#b56c1800']]) glow.addColorStop(offset, color);
    c.fillStyle = glow;
    c.fillRect(0, 0, 128, 128);
    if (sharp) {
      c.translate(64, 64);
      c.fillStyle = '#fffbea';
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
  // A small, camera-facing glint stays on the 3D topper after the ribbon has gone.
  // Premix against black so additive compositing fades all the way to the night sky.
  const flare = doc.createElement('canvas');
  flare.width = flare.height = 128;
  const paint = flare.getContext('2d');
  paint.fillStyle = '#000';
  paint.fillRect(0,0,128,128);
  paint.drawImage(starburst,0,0);
  const map = new THREE.CanvasTexture(flare);
  map.colorSpace = THREE.SRGBColorSpace;
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({
    map, blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false
  }));
  glint.scale.setScalar(5.6);
  glint.renderOrder = 10;
  function attachGlint() {
    star = group.children.find(child => child.geometry?.type === 'OctahedronGeometry');
    if (star) star.add(glint);
  }
  attachGlint();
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
  }
  resize();
  win.addEventListener('resize', resize);
  function fitGreeting() {
    lines = Array.from(title.children);
    animatedLines = lines.filter(line => line.textContent.trim());
    const side = w >= 800 && w/h >= 1.2;
    title.classList.toggle('letter', side && lines.length>2 && lines[0].textContent.trim()!=='' && !lines[1].textContent.trim());
    const available = side ? h*.68 : project(0, height/2+3.4, 0)[1] - title.offsetTop - 6;
    title.style.maxHeight = Math.max(48, Math.floor(available))+'px';
    // Measure actual wrapping, including webfonts and CJK. Long letters stay scrollable.
    let high = Math.round(Number(title.dataset.size)*(win.IS_MOBILE ? .34 : .48));
    let low = Math.min(16, high);
    const fits = size => {
      title.style.fontSize = size+'px';
      return title.scrollHeight <= title.clientHeight+1 && title.scrollWidth <= title.clientWidth+1;
    };
    if (!fits(high)) {
      while (low < high) {
        const mid = Math.ceil((low+high)/2);
        if (fits(mid)) low = mid;
        else high = mid-1;
      }
      title.style.fontSize = low+'px';
    }
    scrollRange = title.scrollHeight-title.clientHeight;
    title.classList.toggle('scrollable', scrollRange>1);
    title.tabIndex = scrollRange>1 ? 0 : -1;
    if (scrollRange>1 && !idle && !done) title.scrollTop = scrollRange;
  }
  fitGreeting();
  doc.fonts.ready.then(fitGreeting);
  doc.fonts.addEventListener('loadingdone', fitGreeting);
  win.addEventListener('resize', fitGreeting);

  function clearStage() {
    doc.body.classList.add('lighting');
    canvas.hidden = false;
    canvas.style.opacity = 1;
    group.visible = false;
    title.scrollTop = 0;
    lines.forEach(line => line.style.opacity = 0);
  }
  clearStage();
  function play(onFinish) {
    clearStage();
    const firstPlay = idle;
    idle = false;
    done = onFinish;
    resetPose();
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
    group.visible = true;
    title.scrollTop = 0;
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
    // Snow is a sibling of the rotating tree and is never hidden or restarted.
    group.visible = growth > 0;
    if (!group.visible) return;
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
      star.visible = t > 8.54;
      star.scale.setScalar(smooth((t - 8.54) / .92));
    }
    // Keep the original two-line timing and fit longer greetings before the star settles.
    const count = animatedLines.length;
    const startText = count > 3 ? 4.85 : 5.55;
    const duration = Math.min(1.97, 6 / Math.max(1,count));
    const step = count <= 2 ? 1.48 : (9.6-startText-duration)/(count-1);
    for (const [i, line] of animatedLines.entries()) {
      const a = clamp((t-startText-i*step)/duration);
      const x = a * 122 - 20;
      const mask = 'linear-gradient(90deg, black ' + x + '%, transparent ' + (x+20) + '%)';
      line.style.opacity = clamp(a*6);
      line.style.webkitMaskImage = mask;
      line.style.maskImage = mask;
    }
    if (scrollRange>1) title.scrollTop = scrollRange*smooth((t-startText)/(9.6-startText))*(1-smooth((t-9.7)/.8));
  }

  function backdrop(t) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i=0; i<115; i++) {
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
    const turn = idle ? orbitAngle : orbitAngle+t*.42+1.65*t*t+collapse*1.85;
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
      ctx.strokeStyle = '#ffd966';
      ctx.lineWidth = .8;
      ctx.stroke();
      for (let i=0; i<220; i++) {
        const p = sparks[i+220*j];
        const a = turn*(1+j*.27) + p.phase;
        const d = r + size*p.drift*.026;
        const pulse = (.6 + .4*Math.sin(a*3))* (1-collapse)**1.6;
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
  function path(u, fold = 0) {
    // The ribbon narrows as it spirals up. Its tip continues into a heart.
    if (u <= 1) {
      const a = u * tau * 4.35 - Math.PI/2;
      const r = (1-u) * radius * 1.18;
      return [...project(Math.cos(a)*r, height*(u-.5), Math.sin(a)*r*.7), Math.sin(a)];
    }
    const a = Math.PI + (u-1)/.24*tau;
    const x = 16*Math.sin(a)**3;
    const y = 13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);
    return [...project(x*.112*(1-fold), height/2 + (y+17)*.112*(1-fold) + 1.2*fold, 0), 1];
  }
  function ribbon(u,t) {
    const tail = Math.min(u, 1.24);
    const fold = smooth((t-8.16)/.97);
    const sweep = (t-7.38)/1.54;
    const step = .0016;
    let last = path(0);
    ctx.lineCap = 'round';
    for (let i=step; i<tail+step; i+=step) {
      const [x,y,z] = path(Math.min(i,tail), fold);
      const front = i>1 ? 1-fold : (.13 + .87*smooth((z+.18)*2.8))*smooth((i-sweep+.16)/.28);
      if (!front) { last = [x,y]; continue; }
      const wake = Math.exp(-Math.max(0,tail-i)*10);
      ctx.globalAlpha = front * (.56+.44*wake);
      ctx.beginPath();
      ctx.moveTo(last[0],last[1]);
      ctx.lineTo(x,y);
      ctx.strokeStyle = '#ffd966';
      ctx.lineWidth = Math.max(1,unit*.0026);
      ctx.stroke();
      light(x,y,unit*(.024+.018*wake),front*(.24+.38*wake));
      last = [x,y];
    }
    if (t >= 8.12) return;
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
  function crown(t) {
    // The heart contracts to a bright point, leaving a short shower of embers.
    const age = t-8.8;
    const [x,y] = project(0,height/2+1.2,0);
    const flash = smooth((age+.44)/.68)*(1-smooth((age-.24)/1.18));
    light(x,y,unit*.38,flash*.85);
    light(x,y,unit*.15,flash,starburst);
    if (age < 0) return;
    for (let i=0; i<95; i++) {
      const p = sparks[i];
      const dt = age - p.speed*.23;
      if (dt<=0) continue;
      const d = (1-Math.exp(-3*dt))*(.03+.115*p.u)*unit;
      light(x+Math.cos(p.phase)*d, y+Math.sin(p.phase)*d*.78+unit*.095*dt*dt,
        3+13*p.size, smooth(dt*9)*(1-smooth(dt/(.6+p.u))), i%13 ? haze : starburst);
    }
  }
  function branches(growth,t) {
    // Tiny flecks of light settle around the real rotating 3D ornaments.
    for (let i=0; i<sparks.length; i++) {
      const p = sparks[i];
      const u = p.u**1.23;
      const rise = smooth((growth-u)*13)*(1-smooth((t-7.4-u*1.45)/1.52));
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
  function draw(mode) {
    const now = performance.now()/1000;
    if (!star?.parent) attachGlint();
    glint.visible = mode === 'TREE';
    glint.material.opacity = reduced ? .65 : .69+.13*Math.sin(now*2.6);
    if (!idle && !done) return;
    const t = idle ? (reduced ? 0 : now) : now-start/1000;
    if (!idle && t >= 10.5) {
      finish();
      return;
    }
    ctx.clearRect(0,0,w,h);
    backdrop(reduced ? 0 : now);
    if (idle || t<1.74) orbit(t);
    if (idle) return;
    const growth = (t-1.4)/4.7;
    reveal(growth,t);
    if (growth > 0) {
      branches(growth,t);
      if (t<9.2) ribbon(growth,t);
      if (t>8.36) crown(t);
    }
    canvas.style.opacity = 1-smooth((t-9.1)/1.4);
  }
  return { draw, play, finish, fitGreeting };
}
