/**
 * Lightweight Virtual Unix Filesystem for the in-car Kali Linux laptop.
 * Pre-installed with:
 * - ~/hacked_site/index.html
 * - ~/hacked_site/city_is_hacked.jpg  (user's pre-loaded poster!)
 * - /usr/share/wordlists/rockyou.txt
 * - ~/wordlists/novastar_8char.txt
 * - ~/README.txt
 */

function makeDir(children = {}) {
  return { type: 'dir', children, mtime: 'Dec 26 22:10' };
}

function makeFile(content, meta = {}) {
  return {
    type: 'file',
    content,
    size: meta.size ?? content.length,
    mtime: meta.mtime || 'Dec 26 22:10',
    isImage: Boolean(meta.isImage),
    imageUrl: meta.imageUrl || null,
  };
}

export class VirtualFS {
  constructor() {
    this.home = '/home/kali';
    this.root = makeDir({
      home: makeDir({
        kali: makeDir({
          'README.txt': makeFile(
`HACKRUN Field Laptop — Kali Linux (Sandbox)
===========================================
Interface : wlan1 (Ctrl+A quick Wi-Fi panel)
Files     : ~/hacked_site/
Lists     : ~/wordlists/

Note: Pre-installed CLI utilities are ready in /usr/bin.
      Package installs and outbound downloads are disabled.
`
          ),
          hacked_site: makeDir({
            'index.html': makeFile(
`<!DOCTYPE html>
<html>
<head><title>CITY IS HACKED</title></head>
<body style="margin:0;background:#000;overflow:hidden;">
  <img src="city_is_hacked.jpg" style="width:100vw;height:100vh;object-fit:cover;" />
</body>
</html>
`
            ),
            'city_is_hacked.jpg': makeFile('[Binary JPEG — 1920x1080 OLED Poster]', {
              size: 482910,
              isImage: true,
              imageUrl: '../textures/city_is_hacked.jpg',
            }),
          }),
          wordlists: makeDir({
            'novastar_8char.txt': makeFile(
`nova2025
admin123
Led@9900
Nova#402
Tb40!Led
Disp@123
... (120 lines)
`,
              { size: 1080 }
            ),
          }),
          Desktop: makeDir({}),
        }),
      }),
      etc: makeDir({
        hostname: makeFile('hackrun\n'),
        hosts: makeFile('127.0.0.1 localhost\n192.168.1.105 hackrun\n'),
      }),
      tmp: makeDir({}),
      usr: makeDir({
        share: makeDir({
          wordlists: makeDir({
            'rockyou.txt': makeFile(
`123456
password
12345678
qwerty
admin
letmein
welcome
dragon
monkey
novastar
... (14,344,399 lines)
`,
              { size: 139921497 }
            ),
          }),
        }),
        bin: makeDir({
          nmcli: makeFile('[ELF binary]'),
          nmap: makeFile('[ELF binary]'),
          hydra: makeFile('[ELF binary]'),
          vncpasswd: makeFile('[ELF binary]'),
          vncviewer: makeFile('[ELF binary]'),
          python3: makeFile('[ELF binary]'),
          'arp-scan': makeFile('[ELF binary]'),
          netdiscover: makeFile('[ELF binary]'),
          fping: makeFile('[ELF binary]'),
          nc: makeFile('[ELF binary]'),
        }),
      }),
    });
  }

  resolvePath(raw, cwd = this.home) {
    if (!raw || raw === '~') return this.home;
    let p = raw;
    if (p.startsWith('~/')) p = this.home + '/' + p.slice(2);
    else if (!p.startsWith('/')) p = (cwd === '/' ? '' : cwd) + '/' + p;

    const parts = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return '/' + parts.join('/');
  }

  formatTilde(absPath) {
    if (absPath === this.home) return '~';
    if (absPath.startsWith(this.home + '/')) return '~/' + absPath.slice(this.home.length + 1);
    return absPath;
  }

  getNode(absPath) {
    if (absPath === '/') return this.root;
    const parts = absPath.split('/').filter(Boolean);
    let cur = this.root;
    for (const part of parts) {
      if (!cur || cur.type !== 'dir' || !cur.children[part]) return null;
      cur = cur.children[part];
    }
    return cur;
  }

  getParentAndName(absPath) {
    const parts = absPath.split('/').filter(Boolean);
    const name = parts.pop();
    const parentPath = '/' + parts.join('/');
    return { parent: this.getNode(parentPath), parentPath, name };
  }

  listDir(absPath) {
    const node = this.getNode(absPath);
    if (!node || node.type !== 'dir') return null;
    return Object.entries(node.children).map(([name, info]) => ({ name, ...info }));
  }

  writeFile(absPath, content, meta = {}) {
    const { parent, name } = this.getParentAndName(absPath);
    if (!parent || parent.type !== 'dir' || !name) return false;
    // Block writes into protected system folders
    if (absPath.startsWith('/usr/') || absPath.startsWith('/etc/')) return false;
    parent.children[name] = makeFile(content, meta);
    return true;
  }

  mkdir(absPath) {
    const { parent, name } = this.getParentAndName(absPath);
    if (!parent || parent.type !== 'dir' || !name) return false;
    if (absPath.startsWith('/usr/') || absPath.startsWith('/etc/')) return false;
    if (parent.children[name]) return false;
    parent.children[name] = makeDir({});
    return true;
  }

  remove(absPath) {
    if (absPath === '/' || absPath === '/home' || absPath === this.home || absPath.startsWith('/usr') || absPath.startsWith('/etc')) {
      return { ok: false, error: 'Permission denied: system filesystem is protected' };
    }
    const { parent, name } = this.getParentAndName(absPath);
    if (!parent || !parent.children[name]) {
      return { ok: false, error: `No such file or directory: ${absPath}` };
    }
    delete parent.children[name];
    return { ok: true };
  }

  addSiteImage(filename, imageUrl) {
    const clean = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.jpg';
    const path = `${this.home}/hacked_site/${clean}`;
    this.writeFile(path, `[Uploaded image: ${clean}]`, {
      size: 245000,
      isImage: true,
      imageUrl,
    });
    // Also update ~/hacked_site/index.html to point to the newly uploaded image!
    this.writeFile(
      `${this.home}/hacked_site/index.html`,
`<!DOCTYPE html>
<html>
<head><title>CITY IS HACKED</title></head>
<body style="margin:0;background:#000;overflow:hidden;">
  <img src="${clean}" style="width:100vw;height:100vh;object-fit:cover;" />
</body>
</html>
`
    );
    return { clean, path };
  }
}
