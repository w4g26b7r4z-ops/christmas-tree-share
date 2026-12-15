import { publish, readShare, uploadDraft } from './share-data.mjs';

const status = document.getElementById('status');
const form = document.getElementById('authorize');
const share = document.getElementById('share');
const channel = new BroadcastChannel('ChristmasTreePublish');
let token = '';
let busy = false;

async function run() {
  if (busy) return;
  if (!token) {
    channel.postMessage({ type: 'authorization' });
    return;
  }
  busy = true;
  form.hidden = true;
  status.textContent = '正在加密并上传内容…';
  try {
    const draft = await uploadDraft('get');
    if (!draft) {
      status.textContent = '已授权。回到编辑器点击生成分享。';
      return;
    }
    const { id, key, commit } = await publish(draft, token);
    const url = new URL('./', location.href);
    url.search = new URLSearchParams({ tree: id, revision: commit });
    url.hash = new URLSearchParams({ key });
    try {
      await readShare(commit, id, key);
    } catch {
      status.textContent = '已保存，GitHub 正在同步。若暂时无法打开，请稍后刷新。';
    }
    share.href = url.href;
    share.hidden = false;
    await uploadDraft('delete');
    channel.postMessage({ type: 'success', url: url.href });
    if (!status.textContent.includes('同步')) status.textContent = '分享已发布。保留此标签页即可继续发布。';
  } catch (err) {
    status.textContent = err.message;
    if ([401, 403, 404].includes(err.status)) {
      token = '';
      form.hidden = false;
      channel.postMessage({ type: 'closed' });
    }
    channel.postMessage({ type: 'failed', message: err.message });
  } finally {
    busy = false;
  }
}

form.onsubmit = event => {
  event.preventDefault();
  const field = document.getElementById('token');
  token = field.value.trim();
  field.value = '';
  channel.postMessage({ type: 'ready' });
  run();
};
channel.onmessage = event => {
  if (event.data.type === 'ping' && token) channel.postMessage({ type: 'ready' });
  if (event.data.type === 'publish') run();
};
window.addEventListener('pagehide', () => channel.postMessage({ type: 'closed' }));
channel.postMessage({ type: 'authorization' });
