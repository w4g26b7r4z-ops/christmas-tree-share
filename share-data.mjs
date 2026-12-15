const REPO = 'w4g26b7r4z-ops/christmas-tree-share';
const BRANCH = 'shares';
const LIMIT = 18 * 1024 * 1024;
const CHUNK = 3 * 1024 * 1024;
const utf8 = new TextEncoder();
const decoder = new TextDecoder();

export function encode64(data) {
  let value = '';
  for (let offset = 0; offset < data.length; offset += 0x4000) {
    value += String.fromCharCode(...data.subarray(offset, offset + 0x4000));
  }
  return btoa(value);
}

function decode64(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function linkKey(bytes) {
  return encode64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function safeStamp(id) {
  return /^[a-f0-9]{32}$/.test(id);
}

export async function seal(snapshot) {
  const input = utf8.encode(JSON.stringify(snapshot));
  if (input.length > LIMIT) throw new Error('照片和音乐合计超过分享容量。请减少照片或换用体积更小的 MP3。');
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, input);
  const output = new Uint8Array(iv.length + ciphertext.byteLength);
  output.set(iv);
  output.set(new Uint8Array(ciphertext), iv.length);
  return { bytes: output, key: linkKey(key) };
}

export async function unseal(bytes, key) {
  if (!/^[\w-]{43}$/.test(key) || bytes.length < 28 || bytes.length > LIMIT + 28) {
    throw new Error('分享链接或文件不完整。');
  }
  const rawKey = decode64(key.replaceAll('-', '+').replaceAll('_', '/'));
  const aes = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12) }, aes, bytes.subarray(12),
  );
  const data = JSON.parse(decoder.decode(plain));
  if (data.version !== 1 || !data.text || !data.config || !Array.isArray(data.photos)) {
    throw new Error('无法识别该分享版本。');
  }
  return data;
}

export async function publish(snapshot, token) {
  const { bytes, key } = await seal(snapshot);
  const id = crypto.randomUUID().replaceAll('-', '');
  async function git(path, method = 'GET', payload) {
    const response = await fetch('https://api.github.com/repos/' + REPO + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    if (!response.ok) {
      const issue = new Error('GitHub 保存失败（HTTP ' + response.status + '）。');
      issue.status = response.status;
      throw issue;
    }
    return response.json();
  }
  async function currentBranch() {
    try {
      return await git('/git/ref/heads/' + BRANCH);
    } catch (err) {
      if (err.status !== 404) throw err;
      const repo = await git('');
      const root = await git('/git/ref/heads/' + repo.default_branch);
      try {
        return await git('/git/refs', 'POST', { ref: 'refs/heads/' + BRANCH, sha: root.object.sha });
      } catch (createError) {
        if (createError.status !== 422) throw createError;
        return git('/git/ref/heads/' + BRANCH);
      }
    }
  }
  let head = await currentBranch();
  const treeFiles = [];
  const directory = 'shared/' + id + '/';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    const content = encode64(bytes.subarray(offset, offset + CHUNK));
    const blob = await git('/git/blobs', 'POST', { content, encoding: 'base64' });
    treeFiles.push({ path: directory + treeFiles.length + '.bin', mode: '100644', type: 'blob', sha: blob.sha });
  }
  treeFiles.push({
    path: directory + 'size.json', mode: '100644', type: 'blob',
    content: JSON.stringify({ parts: treeFiles.length, size: bytes.length }),
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parent = await git('/git/commits/' + head.object.sha);
    const tree = await git('/git/trees', 'POST', { base_tree: parent.tree.sha, tree: treeFiles });
    const commit = await git('/git/commits', 'POST', {
      message: 'Save encrypted Christmas tree', tree: tree.sha, parents: [parent.sha],
    });
    try {
      await git('/git/refs/heads/' + BRANCH, 'PATCH', { sha: commit.sha, force: false });
      return { commit: commit.sha, id, key };
    } catch (err) {
      if (attempt === 2 || ![409, 422].includes(err.status)) throw err;
      head = await currentBranch();
    }
  }
}

export async function readShare(commit, id, key) {
  if (!/^[a-f0-9]{40}$/.test(commit) || !safeStamp(id) || !/^[\w-]{43}$/.test(key)) {
    throw new Error('请检查分享链接是否复制完整。');
  }
  const root = 'https://raw.githubusercontent.com/' + REPO + '/' + commit + '/shared/' + id + '/';
  async function get(name) {
    const response = await fetch(root + name, { referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error('分享内容暂时无法读取（HTTP ' + response.status + '）。');
    return response;
  }
  const { parts, size } = await (await get('size.json')).json();
  if (!Number.isInteger(size) || size < 28 || size > LIMIT + 28 || parts !== Math.ceil(size / CHUNK)) {
    throw new Error('分享内容大小无效。');
  }
  const chunks = await Promise.all(Array.from({ length: parts }, async (_, index) => {
    const response = await get(index + '.bin');
    return new Uint8Array(await response.arrayBuffer());
  }));
  const bytes = new Uint8Array(size);
  for (const [index, chunk] of chunks.entries()) {
    const start = index * CHUNK;
    if (chunk.length !== Math.min(CHUNK, size - start)) throw new Error('下载的分享内容不完整。');
    bytes.set(chunk, start);
  }
  return unseal(bytes, key);
}

export function uploadDraft(mode, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ChristmasTreePublisher', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pending');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('pending', mode === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('pending');
      const action = mode === 'get' ? store.get('snapshot')
        : mode === 'put' ? store.put(value, 'snapshot') : store.delete('snapshot');
      tx.oncomplete = () => { db.close(); resolve(action.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
