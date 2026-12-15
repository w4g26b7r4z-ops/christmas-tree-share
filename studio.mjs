import { readShare, uploadDraft } from './share-data.mjs';
import { sceneDocument } from './scene.mjs?v=wish1';
import { createLightShow } from './opening.mjs?v=wish1';
window.createLightShow = createLightShow;

const elements = Object.fromEntries(['scene', 'open', 'studio', 'close',
  'status', 'publish', 'access', 'result', 'copy', 'intro', 'unwrap',
  'intro-status', 'skip', 'replay'].map(id => [id, document.getElementById(id)]));
const parts = new URLSearchParams(location.search);
const viewer = document.documentElement.classList.contains('is-viewer');
const channel = viewer ? null : new BroadcastChannel('ChristmasTreePublish');
let publisherReady = false;
let publishing = false;
let shareUrl;
let snapshot;
let ready = false;
let timer;

window.getTreeSnapshot = () => snapshot;
function showLoadError(message) {
  elements['intro-status'].textContent = message;
  elements['intro-status'].hidden = false;
  elements.unwrap.textContent = '重新加载';
  elements.unwrap.disabled = false;
  elements.unwrap.onclick = () => location.reload();
}

window.treeFailed = () => {
  clearTimeout(timer);
  showLoadError('无法启动 3D 场景。请确认浏览器已启用 WebGL，再重新加载。');
};
window.treeReady = () => {
  ready = true;
  clearTimeout(timer);
  elements['intro-status'].hidden = true;
  elements.intro.classList.add('ready');
  elements.replay.onclick = revealTree;
  elements.unwrap.onclick = revealTree;
  elements.unwrap.disabled = false;
  if (viewer) {
    snapshot = null;
    elements.studio.hidden = true;
    return;
  }
  elements.status.textContent = '照片和音乐会在这台设备保留为草稿。分享时会保存到网上。';
  elements.close.hidden = false;
  elements.publish.disabled = false;
};

function revealTree(event) {
  const frame = elements.scene.contentWindow;
  const replay = event.currentTarget === elements.replay;
  if (viewer && !replay) frame.toggleMusicPlay();
  elements.unwrap.disabled = true;
  elements.replay.hidden = true;
  elements.intro.hidden = false;
  if (replay) elements.unwrap.parentElement.style.display = 'none';
  elements.intro.classList.add('playing');
  document.body.classList.add('opening');
  elements.scene.inert = true;
  elements.scene.setAttribute('aria-hidden', 'true');
  elements.skip.hidden = false;
  elements.skip.focus({ preventScroll: true });
  elements.skip.onclick = () => frame.lightShow.finish();
  frame.setMode('TREE');
  frame.lightShow.play(() => {
    elements.intro.hidden = true;
    elements.skip.hidden = true;
    elements.replay.hidden = false;
    if (!viewer) togglePanel(false);
    document.body.classList.remove('opening');
    elements.scene.inert = false;
    elements.scene.removeAttribute('aria-hidden');
    elements.scene.focus();
  });
}

function togglePanel(visible) {
  elements.studio.hidden = !visible;
  elements.open.hidden = visible;
}

if (!viewer) {
  elements.publish.hidden = false;
  elements.access.hidden = false;
  elements.open.onclick = () => togglePanel(true);
  elements.close.onclick = () => togglePanel(false);
  channel.onmessage = event => {
    const msg = event.data;
    if (msg.type === 'ready') publisherReady = true;
    if (msg.type === 'closed') {
      publisherReady = false;
      if (publishing) {
        publishing = false;
        elements.publish.disabled = false;
        elements.status.textContent = '发布窗口已关闭。可以重新点击生成分享。';
      }
    }
    if (msg.type === 'success' && publishing) {
      publishing = false;
      shareUrl = msg.url;
      elements.result.href = msg.url;
      elements.result.hidden = false;
      elements.copy.hidden = false;
      elements.publish.disabled = false;
      elements.status.textContent = '已生成分享链接。可以打开预览，或复制发给朋友。';
    }
    if (msg.type === 'authorization' && publishing) {
      elements.status.textContent = '请在刚打开的发布页完成本次授权。';
    }
    if (msg.type === 'failed' && publishing) {
      publishing = false;
      elements.publish.disabled = false;
      elements.status.textContent = msg.message;
    }
  };
  channel.postMessage({ type: 'ping' });
  elements.copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      elements.status.textContent = '链接已复制。';
    } catch {
      window.prompt('复制这条链接发给朋友', shareUrl);
    }
  };
  elements.publish.onclick = async () => {
    if (publishing) return;
    publishing = true;
    elements.publish.disabled = true;
    elements.status.textContent = '正在整理照片、音乐和设置…';
    const popup = publisherReady ? null : window.open('./publish.html', '_blank');
    if (popup) popup.opener = null;
    if (!popup && !publisherReady) {
      elements.status.textContent = '浏览器拦截了发布窗口。允许弹窗后再试一次。';
      elements.publish.disabled = false;
      publishing = false;
      return;
    }
    try {
      const draft = await elements.scene.contentWindow.getEditorSnapshot();
      await uploadDraft('put', draft);
      elements.status.textContent = '正在加密并保存分享内容…';
      channel.postMessage({ type: 'publish' });
    } catch (err) {
      elements.status.textContent = err.message;
      publishing = false;
      elements.publish.disabled = false;
    }
  };
}

try {
  if (viewer) {
    const key = new URLSearchParams(location.hash.slice(1)).get('key') || '';
    snapshot = await readShare(parts.get('revision') || '', parts.get('tree') || '', key);
  }
  const html = await sceneDocument(viewer);
  elements.scene.srcdoc = html;
  timer = setTimeout(() => {
    if (!ready) window.treeFailed();
  }, 30000);
} catch (err) {
  showLoadError(err.message);
}
