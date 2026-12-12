// Looks for a newer release on GitHub and downloads its installer.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'MominAlJafarawi/Drag-Windows';

function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// Only an installer from this repository that comes with a checksum counts.
function parse(json) {
  if (!json || json.draft || json.prerelease || !/^v?\d+(\.\d+)*$/.test(json.tag_name || '')) return null;
  const asset = (json.assets || []).find((a) => /^Drag-Setup-[\d.]+\.exe$/.test(a.name)
    && String(a.browser_download_url).startsWith(`https://github.com/${REPO}/releases/download/`)
    && String(a.digest).startsWith('sha256:'));
  if (!asset) return null;
  return { version: json.tag_name.replace(/^v/, ''), notes: json.body || '', url: asset.browser_download_url, sha256: asset.digest.slice(7), size: asset.size, name: asset.name };
}

// The newer release, or null when this is the latest. Throws when GitHub cannot be read.
async function check(current, request = fetch) {
  const response = await request(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('GitHub ' + response.status);
  const release = parse(await response.json());
  if (!release) throw new Error('no installer in the latest release');
  return newer(release.version, current) ? release : null;
}

// Saves the installer in `dir` and returns its path, only if the checksum matches.
async function download(release, dir, progress = () => {}, request = fetch) {
  const response = await request(release.url);
  if (!response.ok) throw new Error('GitHub ' + response.status);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, release.name);
  const part = file + '.part';
  const hash = crypto.createHash('sha256');
  const out = await fs.promises.open(part, 'w');
  let done = 0, shown = -1;
  try {
    for await (const chunk of response.body) {
      hash.update(chunk);
      await out.write(chunk);
      done += chunk.length;
      const percent = release.size ? Math.min(99, Math.floor((done / release.size) * 100)) : 0;
      if (percent !== shown) progress((shown = percent));
    }
  } finally {
    await out.close();
  }
  if (hash.digest('hex') !== release.sha256.toLowerCase()) {
    fs.rmSync(part, { force: true });
    throw new Error('checksum');
  }
  fs.renameSync(part, file);
  return file;
}

module.exports = { newer, parse, check, download, REPO };
