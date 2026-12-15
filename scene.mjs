const UPSTREAM = 'https://raw.githubusercontent.com/Hwescon/christmas-tree-v17.6/e9968a1248abb85768b45b501aed0e4c393501e7/index.html';
const SHA256 = '6574619c33f567976c83b734c6916a793ad4e55ead18900c4c21c4e6f542895d';

function inject(html, match, replacement) {
  if (!html.includes(match)) throw new Error('原版圣诞树与适配层版本不符。');
  return html.replace(match, () => replacement);
}

export async function sceneDocument(viewer) {
  const request = await fetch(UPSTREAM, { referrerPolicy: 'no-referrer' });
  if (!request.ok) throw new Error('暂时连不上原版圣诞树。');
  const bytes = await request.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== SHA256) throw new Error('原版文件校验失败。');
  return adaptScene(new TextDecoder().decode(bytes), viewer);
}

export function adaptScene(html, viewer) {
  html = inject(html, 'rgba(255,200,255,0.7)', 'rgba(255,217,102,0.55)');
  // CSS imports only work before the first style rule in a sheet.
  const fonts = html.match(/@import url\('https:\/\/fonts\.googleapis\.com\/[^']+'\);/)[0];
  html = inject(html.replace(fonts, ''), '<style>', '<style>' + fonts);
  html = inject(html, html.match(/<input type="text" id="input-line1"[^>]+><input type="text" id="input-line2"[^>]+>/)[0],
    '<textarea id="greeting" aria-label="祝福语录" class="input-glass" rows="5" placeholder="写下你的祝福…" oninput="updateTextConfig()"></textarea>' +
    '<small class="writing-tip">回车换行 · 可直接粘贴多行文字</small>');
  // Keep keystrokes inside the editor, including spaces and IME input.
  html = html.replaceAll("e.target.tagName === 'INPUT' ||", "e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' ||");
  html = inject(html, 'window.__sheetOpen = !!open;',
    "window.__sheetOpen = !!open; parent.document.body.classList.toggle('editing-mobile', !!open);");
  html = inject(html, "t.addEventListener('pointerdown',e=>{try",
    "t.addEventListener('pointerdown',e=>{if(t.scrollHeight>t.clientHeight+1)return;try");
  html = inject(html, html.match(/function loadTextConfig\(\)[\s\S]*?function applyTextConfig[^\n]*/)[0], '');
  html = inject(html, 'if(!EXPORTED_DATA) loadTextConfig();', '');
  html = inject(html, html.match(/setTimeout\(\(\) => applyTextConfig\(EXPORTED_DATA\.text[^\n]*/)[0], '');
  html = inject(html, 'setupEvents(); animate();', `
    setupEvents();
    window.lightShow = parent.createLightShow({
      doc: document, THREE, camera, group: mainGroup, particles: () => particleSystem,
      height: CONFIG.particles.treeHeight, radius: CONFIG.particles.treeRadius,
      resetPose() {
        STATE.rotation.x = 0;
        camera.position.z = CONFIG.camera.z;
      }
    });
    animate();`);
  // Seed the entire vertical fall range, then keep the same snow mesh alive during the show.
  html = inject(html, ', Math.random()*CONFIG.snow.range,', ', 40 - Math.random()*65,');
  html = inject(html, '            composer.render();', `
    window.lightShow.draw(STATE.mode);
    composer.render();`);
  html = inject(html, 'const EXPORTED_DATA = null;',
    'const EXPORTED_DATA = ' + (viewer ? 'parent.getTreeSnapshot()' : 'null') + ';');
  if (viewer) {
    html = inject(html, "document.body.classList.add('exported-mode');",
      "document.body.classList.add('share-viewer');");
  }
  html = inject(html, '            initMediaPipe(); ',
    '            setCamState("idle", "点击开启手势");');
  html = inject(html, 'if(EXPORTED_DATA) { document.body.addEventListener(\'click\', () => { if(!isMusicPlaying) toggleMusicPlay(); }, { once: true }); }',
    'if (EXPORTED_DATA) bgmAudio.volume = EXPORTED_DATA.volume;');
  html = inject(html, "document.addEventListener('pointerdown', unlock);", '');
  html = inject(html, "bind('mb-cam', () => window.toggleCameraDisplay());",
    "bind('mb-cam', () => window.enableShareCamera());");
  html = inject(html, '        init();', `
    const draftingKey = 'tree-scene-preferences-v1';
    const controls = {
      'slider-tree': ['particles', 'count'],
      'slider-dust': ['particles', 'dustCount'],
      'slider-snow-count': ['snow', 'count'],
      'slider-snow-size': ['snow', 'sizeBase'],
      'slider-snow-speed': ['snow', 'speed']
    };
    const greeting = document.getElementById('greeting');
    const textKey = 'v16_text_config';
    function readTitle() {
      const lines = greeting.value.split('\\n');
      return {
        fontKey: document.getElementById('font-select').value,
        // Keep the existing share format readable by older pages.
        lines, line1: lines[0], line2: lines.slice(1).join('\\n'),
        size: Number(document.getElementById('slider-fontsize').value),
        color: document.getElementById('color-picker').value
      };
    }
    function renderTitle(text) {
      const title = document.getElementById('title-container');
      const style = FONT_STYLES[text.fontKey] || FONT_STYLES.style3;
      title.style.fontFamily = style.font;
      title.dataset.size = text.size;
      title.replaceChildren(...text.lines.map((value, index) => {
        const row = document.createElement('div');
        row.className = 'title-line';
        row.id = 'display-line' + (index+1);
        row.textContent = value;
        Object.assign(row.style, {
          color: text.color, letterSpacing: style.spacing,
          textShadow: style.shadow, textTransform: style.transform
        });
        return row;
      }));
      window.lightShow?.fitGreeting();
    }
    window.updateTextConfig = () => {
      const text = readTitle();
      renderTitle(text);
      try { localStorage.setItem(textKey, JSON.stringify(text)); } catch {}
    };
    function restoreTitle() {
      let text = EXPORTED_DATA?.text;
      if (!EXPORTED_DATA) {
        try { text = JSON.parse(localStorage.getItem(textKey)); } catch {}
      }
      text ??= { lines: ['Merry','Christmas'], fontKey: 'style3' };
      const lines = Array.isArray(text.lines) ? text.lines : [text.line1, text.line2].filter(Boolean);
      greeting.value = lines.join('\\n');
      document.getElementById('font-select').value = text.fontKey || 'style1';
      document.getElementById('slider-fontsize').value = text.size || 100;
      document.getElementById('color-picker').value = text.color || '#fceea7';
      renderTitle(readTitle());
    }
    function readSceneSettings() {
      const config = structuredClone(CONFIG);
      for (const [id, [group, key]] of Object.entries(controls)) {
        config[group][key] = Number(document.getElementById(id).value);
      }
      return { config, volume: bgmAudio.volume };
    }
    async function snapshot() {
      const photos = await loadPhotosFromDB();
      if (!db) throw new Error('浏览器无法保存照片。请在普通浏览模式下打开。');
      if (photos.length > 36) throw new Error('每个分享最多包含 36 张照片。');
      const music = await loadMusicFromDB();
      if (music && music.size > 9 * 1024 * 1024) throw new Error('MP3 文件超过 9 MB。');
      const results = [];
      for (const photo of photos) {
        const img = new Image();
        img.src = photo.data;
        await img.decode();
        const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        results.push({ id: photo.id, data: canvas.toDataURL('image/jpeg', 0.84) });
      }
      const audio = music && await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(music.type ? music : new Blob([music], { type: 'audio/mpeg' }));
      });
      return { version: 1, ...readSceneSettings(), text: readTitle(), music: audio || null, photos: results };
    }
    let cameraRequested = false;
    let currentPhoto = 0;
    window.focusNextSharedPhoto = () => {
      const photos = particleSystem.filter(particle => particle.type === 'PHOTO');
      if (!photos.length) return;
      const target = photos[currentPhoto % photos.length];
      currentPhoto += 1;
      STATE.focusType = 0;
      setMode('FOCUS');
      STATE.focusTarget = target.mesh;
    };
    window.enableShareCamera = async () => {
      document.body.classList.add('camera-on');
      if (cameraRequested) {
        await startCamera();
        return;
      }
      cameraRequested = true;
      await initMediaPipe();
    };
    document.getElementById('toggle-cam-btn').onclick = window.enableShareCamera;
    document.getElementById('toggle-cam-btn').textContent = '开启手势';
    window.toggleMusicPlay = async () => {
      if (!bgmAudio.src) return;
      const musicButton = document.getElementById('share-music');
      if (bgmAudio.paused) {
        try {
          await bgmAudio.play();
        } catch {
          if (musicButton) musicButton.textContent = '重试播放音乐';
          return;
        }
      } else {
        bgmAudio.pause();
      }
      isMusicPlaying = !bgmAudio.paused;
      updatePlayBtnUI(isMusicPlaying);
      if (musicButton) musicButton.textContent = isMusicPlaying ? '暂停音乐' : '播放音乐';
    };
    if (!EXPORTED_DATA) {
      try {
        const saved = JSON.parse(localStorage.getItem(draftingKey));
        if (saved) {
          CONFIG = saved.config;
          for (const [id, [group, key]] of Object.entries(controls)) {
            document.getElementById(id).value = CONFIG[group][key];
          }
          document.getElementById('slider-volume').value = saved.volume * 100;
        }
      } catch {}
      document.addEventListener('input', () => {
        localStorage.setItem(draftingKey, JSON.stringify(readSceneSettings()));
      });
    }
    bgmAudio.volume = EXPORTED_DATA ? EXPORTED_DATA.volume : Number(document.getElementById('slider-volume').value) / 100;
    restoreTitle();
    init().then(() => {
      if (!EXPORTED_DATA) {
        window.getEditorSnapshot = snapshot;
      } else {
        document.getElementById('share-music').hidden = !EXPORTED_DATA.music;
      }
      parent.treeReady();
    }).catch(() => parent.treeFailed());
  `);

  html = inject(html, '</head>', `
    <meta name="referrer" content="no-referrer">
    <style>
      #greeting { display: block; min-height: 6em; height: 8.4em; resize: vertical; text-align: left;
        font: 13px/1.45 system-ui, sans-serif; padding: 6px; border-radius: 5px; color: #fff1c1; }
      .writing-tip { color: #c6baa2; font-size: 11px; line-height: 1.6; }
      #title-container { max-width: 92vw; text-align: center; overflow-wrap: anywhere; box-sizing: border-box;
        overflow-y: auto; scrollbar-width: thin; scrollbar-color: #b8944b88 transparent; }
      #title-container.scrollable { cursor: auto; touch-action: pan-y; overscroll-behavior: contain; }
      .title-line { white-space: pre-wrap; text-wrap: balance; font-size: inherit; line-height: 1.32; font-weight: 700; transition: none; }
      .title-line:empty { height: .65em; }
      #title-container[style*="Great Vibes"] .title-line {
        font-family: 'Great Vibes', 'Snell Roundhand', 'Segoe Script', 'Kaiti SC', KaiTi, cursive;
        font-weight: 400; line-height: 1.25; padding-inline: .18em;
      }
      #title-container.letter .title-line:not(:first-child) { font-size: max(16px, .6em); line-height: 1.56; }
      body:not(.camera-on) #webcam-wrapper { visibility: hidden; }
      @media (max-width: 760px) {
        #gesture-hint { display: none !important; }
        #title-container { top: max(54px,env(safe-area-inset-top)) !important; }
      }
      #title-container { width: max-content; top: max(4%, env(safe-area-inset-top)); }
      @media (min-aspect-ratio: 6/5) and (min-width: 800px) {
        #title-container { left: 79%; top: 46%; transform: translate(-50%, -50%); max-width: 34vw; }
      }
      body.lighting > :not(#canvas-container, #title-container, #stardust) { visibility: hidden !important; }
      body.lighting .title-line { transition: none; }
      #canvas-container::after {
        content: ""; position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen;
        background: radial-gradient(ellipse at 50% 54%, #191204, #070907 55%, #020303);
      }
      @media (prefers-reduced-motion: no-preference) {
        body:not(.lighting) > :is(#ui-layer, #mobile-bar, #gesture-hint, .share-actions) {
          animation: reveal-controls .85s ease-out both;
        }
        @keyframes reveal-controls { from { opacity: 0; } to { opacity: 1; } }
      }
      #stardust { position: fixed; inset: 0; pointer-events: none; z-index: 2; mix-blend-mode: screen; }
      #stardust[hidden] { display: none; }
      .share-viewer #left-sidebar, .share-viewer .bottom-left-panel, .share-viewer #top-right-controls,
      .share-viewer #mobile-bar, .share-viewer #gesture-hint { display: none !important; }
      .share-actions { position: fixed; z-index: 49; bottom: max(14px, env(safe-area-inset-bottom)); left: 50%;
        transform: translateX(-50%); display: flex; justify-content: center; gap: 6px; width: max-content; max-width: 98vw; }
      .share-actions button { min-height: 44px; padding: 0 9px; font-size: 12px; background: #141a12ee; }
      .share-actions button[hidden] { display: none; }
      @media (max-width: 400px) { .share-actions { gap: 4px; } .share-actions button { padding: 0 6px; } }
    </style></head>`);
  if (viewer) {
    html = inject(html, '<script type="module">import', `
      <nav class="share-actions" aria-label="圣诞树控件">
        <button class="elegant-btn" onclick="setMode('TREE')">聚合</button>
        <button class="elegant-btn" onclick="setMode('SCATTER')">散开</button>
        <button class="elegant-btn" onclick="focusNextSharedPhoto()">看照片</button>
        <button class="elegant-btn" onclick="enableShareCamera()">开启手势</button>
        <button class="elegant-btn" id="share-music" hidden onclick="toggleMusicPlay()">播放音乐</button>
      </nav><script type="module">import`);
  }
  return html;
}
