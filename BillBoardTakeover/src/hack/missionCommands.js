import {
  CLIENT_IP,
  GATEWAY_IP,
  TARGET_IP,
  TARGET_SSID,
  VNC_PASS,
  VNC_PORT,
} from './hackState.js';
import { tokenize } from './shellEngine.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BLOCKED_MSG =
  '[sandbox] Package installs and outbound downloads are disabled. Pre-installed tools are ready in /usr/bin.';

const HELP_TEXT = `Built-in commands:
  ls [-la], cd, pwd, cat, echo, mkdir, touch, rm, clear, whoami, id,
  hostname, uname, date, uptime, free, df, find, grep, head, tail, wc,
  neofetch, ip, ifconfig, route, ss, ps, ping, curl, history, man, help

GUI app launchers:
  thunar [dir]      Open File Manager
  mousepad <file>   Open Text Editor (aliases: nano, edit)
  firefox [url]     Open Local Web Browser (alias: chromium)
  settings          Open Appearance & System Settings

Billboard mission tools:
  nmcli dev wifi list
  nmcli dev wifi connect <SSID> password <key>
  iwlist wlan1 scan | iw dev wlan1 scan
  nmap <subnet|host> (supports -sn, -Pn, -sV, -p)
  arp-scan -l | netdiscover | fping -g <subnet> | nc -zv <host> <port>
  hydra -P <wordlist> -t <threads> vnc://<host>:<port>
  python3 -m http.server <port>
  vncpasswd <file>
  vncviewer [-passwd <file>] [-FullScreen] [-ViewOnly] [<host>:<display|::port>]`;

const NEOFETCH_TEXT = `..............                                    kali@hackrun
            ..,;:ccc,.                            ------------
          ......''';lxO.                          OS: Kali GNU/Linux Rolling x86_64
.....''''..........,:ld;                          Host: HACKRUN Field Rig (RTX-4070)
           .';;;:::;,,.x,                         Kernel: 6.8.11-kali-amd64
      ..'''.            0Xxoc:,.  ...             Uptime: 14 mins
  ....                ,ONkc;,;cokOdc',.           Shell: zsh 5.9 (QTerminal)
 .                   OMo           ':ddo.         DE: Xfce 4.18 (Kali-Dark)
                    dMc               :OO;        Terminal: qterminal
                    0M.                 .:o.      Interface: wlan1 (monitor-ready)
                    ;Wd                           CPU: Intel i9-14900HX (24) @ 5.2GHz
                     ;XO,                         Memory: 3142MiB / 32768MiB
                       ,d0Odlc;,..                Locale: en_US.UTF-8
                           ..',;:cdOOd::,.
                                    .:d;.':;.
                                       'd,  .'
                                         ;l   ..
                                          .o
                                            c`;

function parseFlagValue(tokens, shortFlag, longFlag) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === shortFlag || (longFlag && t === longFlag)) return tokens[i + 1] || '';
    if (t.startsWith(shortFlag) && t.length > shortFlag.length) {
      return t.slice(shortFlag.length);
    }
  }
  return null;
}

function handleFsCommand(cmd, args, ctx) {
  const { fs, tab, print } = ctx;

  if (cmd === 'pwd') {
    print(tab.cwd);
    return true;
  }

  if (cmd === 'cd') {
    const dest = args[0] || '~';
    const next = fs.resolvePath(dest, tab.cwd);
    const node = fs.getNode(next);
    if (!node) {
      print(`bash: cd: ${dest}: No such file or directory`, 'err');
    } else if (node.type !== 'dir') {
      print(`bash: cd: ${dest}: Not a directory`, 'err');
    } else {
      tab.cwd = next;
    }
    return true;
  }

  if (cmd === 'ls') {
    const showLong = args.some((a) => a.startsWith('-') && a.includes('l'));
    const pathArg = args.find((a) => !a.startsWith('-')) || '.';
    const abs = fs.resolvePath(pathArg, tab.cwd);
    const node = fs.getNode(abs);
    if (!node) {
      print(`ls: cannot access '${pathArg}': No such file or directory`, 'err');
      return true;
    }
    if (node.type === 'file') {
      print(pathArg);
      return true;
    }
    const items = fs.listDir(abs) || [];
    if (showLong) {
      print(`total ${items.length * 4}`, 'dim');
      items.forEach((it) => {
        const perm = it.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--';
        const sz = String(it.type === 'dir' ? 4096 : it.size).padStart(9, ' ');
        print(`${perm} 1 kali kali ${sz} ${it.mtime} ${it.name}${it.type === 'dir' ? '/' : ''}`);
      });
    } else {
      print(items.map((it) => (it.type === 'dir' ? `${it.name}/` : it.name)).join('  '));
    }
    return true;
  }

  if (cmd === 'cat') {
    if (!args[0]) return true;
    const abs = fs.resolvePath(args[0], tab.cwd);
    const node = fs.getNode(abs);
    if (!node) print(`cat: ${args[0]}: No such file or directory`, 'err');
    else if (node.type === 'dir') print(`cat: ${args[0]}: Is a directory`, 'err');
    else print(node.content.trimEnd());
    return true;
  }

  if (cmd === 'mkdir') {
    if (!args[0]) {
      print('mkdir: missing operand', 'err');
      return true;
    }
    const abs = fs.resolvePath(args[0], tab.cwd);
    if (!fs.mkdir(abs)) print(`mkdir: cannot create directory '${args[0]}'`, 'err');
    else ctx.refreshFiles();
    return true;
  }

  if (cmd === 'touch') {
    if (!args[0]) return true;
    const abs = fs.resolvePath(args[0], tab.cwd);
    if (!fs.writeFile(abs, '')) print(`touch: cannot touch '${args[0]}': Permission denied`, 'err');
    else ctx.refreshFiles();
    return true;
  }

  if (cmd === 'rm') {
    const target = args.find((a) => !a.startsWith('-'));
    if (!target) {
      print('rm: missing operand', 'err');
      return true;
    }
    if (target === '/' || target === '/*') {
      print('rm: Permission denied: system filesystem is protected', 'err');
      return true;
    }
    const abs = fs.resolvePath(target, tab.cwd);
    const res = fs.remove(abs);
    if (!res.ok) print(`rm: ${res.error}`, 'err');
    else ctx.refreshFiles();
    return true;
  }

  if (cmd === 'echo') {
    print(args.join(' '));
    return true;
  }

  return false;
}

async function handleInfoCommand(cmd, args, ctx) {
  const { state, tab, print } = ctx;

  if (cmd === 'clear') {
    ctx.clear();
    return true;
  }
  if (cmd === 'whoami') {
    print('kali');
    return true;
  }
  if (cmd === 'id') {
    print('uid=1000(kali) gid=1000(kali) groups=1000(kali),27(sudo)');
    return true;
  }
  if (cmd === 'hostname') {
    print('hackrun');
    return true;
  }
  if (cmd === 'uname') {
    print(
      args.includes('-a')
        ? 'Linux hackrun 6.8.11-kali-amd64 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux'
        : 'Linux'
    );
    return true;
  }
  if (cmd === 'history') {
    tab.history.forEach((h, i) => print(`  ${String(i + 1).padStart(3, ' ')}  ${h}`));
    return true;
  }
  if (cmd === 'help') {
    print(HELP_TEXT, 'info');
    return true;
  }
  if (cmd === 'man') {
    print(HELP_TEXT, 'dim');
    return true;
  }
  if (cmd === 'exit' || cmd === 'logout') {
    ctx.closeLaptop();
    return true;
  }
  if (cmd === 'shutdown' || cmd === 'poweroff' || cmd === 'halt') {
    if (args.includes('-c')) {
      print('Shutdown cancelled.', 'info');
      return true;
    }
    print('Broadcast message from kali@hackrun:', 'dim');
    print('The system will power off now!', 'warn');
    await sleep(450);
    ctx.closeLaptop();
    return true;
  }
  if (cmd === 'reboot') {
    print('Broadcast message from kali@hackrun:', 'dim');
    print('The system will reboot now!', 'warn');
    await sleep(450);
    ctx.clear();
    ctx.print('Kali GNU/Linux Rolling — hackrun tty1', 'info');
    ctx.print('Session restarted.', 'dim');
    return true;
  }
  if (cmd === 'neofetch' || cmd === 'fastfetch') {
    print(NEOFETCH_TEXT, 'info');
    return true;
  }
  if (cmd === 'date') {
    print(new Date().toUTCString().replace('GMT', 'IST'));
    return true;
  }
  if (cmd === 'uptime') {
    print(` ${new Date().toTimeString().slice(0, 8)} up 14 min,  1 user,  load average: 0.42, 0.31, 0.19`);
    return true;
  }
  if (cmd === 'free') {
    print('               total        used        free      shared  buff/cache   available');
    print('Mem:        33554432     3217408    27142144      184320     3194880    29801472');
    print('Swap:        8388608           0     8388608');
    return true;
  }
  if (cmd === 'df') {
    print('Filesystem      Size  Used Avail Use% Mounted on');
    print('/dev/nvme0n1p2  512G   42G  470G   9% /');
    print('tmpfs            16G  1.2M   16G   1% /tmp');
    return true;
  }
  if (cmd === 'find') {
    const startArg = args.find((a) => !a.startsWith('-')) || '.';
    const startAbs = ctx.fs.resolvePath(startArg, tab.cwd);
    const results = [];
    const walk = (p) => {
      const n = ctx.fs.getNode(p);
      if (!n) return;
      results.push(p);
      if (n.type === 'dir') {
        Object.keys(n.children).forEach((name) => walk((p === '/' ? '' : p) + '/' + name));
      }
    };
    walk(startAbs);
    if (results.length === 0) print(`find: '${startArg}': No such file or directory`, 'err');
    else print(results.join('\n'));
    return true;
  }
  if (cmd === 'grep' || cmd === 'head' || cmd === 'tail' || cmd === 'wc') {
    const fileArg = [...args].reverse().find((a) => !a.startsWith('-'));
    if (!fileArg) {
      print(`${cmd}: missing file operand (or pipe stdin)`, 'dim');
      return true;
    }
    const abs = ctx.fs.resolvePath(fileArg, tab.cwd);
    const node = ctx.fs.getNode(abs);
    if (!node || node.type !== 'file') {
      print(`${cmd}: ${fileArg}: No such file`, 'err');
      return true;
    }
    const text = node.content || '';
    if (cmd === 'grep') {
      const ignoreCase = args.includes('-i');
      const pat = args.find((a) => !a.startsWith('-') && a !== fileArg) || '';
      if (!pat) {
        print('Usage: grep [-i] <pattern> <file>', 'dim');
        return true;
      }
      const re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase ? 'i' : '');
      const matched = text.split('\n').filter((l) => re.test(l));
      if (matched.length) print(matched.join('\n'));
    } else if (cmd === 'head') {
      const ni = args.indexOf('-n');
      const n = ni >= 0 && args[ni + 1] ? parseInt(args[ni + 1], 10) || 10 : 10;
      print(text.split('\n').slice(0, n).join('\n'));
    } else if (cmd === 'tail') {
      const ni = args.indexOf('-n');
      const n = ni >= 0 && args[ni + 1] ? parseInt(args[ni + 1], 10) || 10 : 10;
      print(text.split('\n').slice(-n).join('\n'));
    } else {
      const lines = text.split('\n');
      print(args.includes('-l') ? String(lines.filter(Boolean).length) : `${lines.length} ${text.split(/\s+/).filter(Boolean).length} ${text.length} ${fileArg}`);
    }
    return true;
  }
  if (cmd === 'thunar') {
    const dir = args[0] ? ctx.fs.resolvePath(args[0], tab.cwd) : tab.cwd;
    ctx.openFiles?.(dir);
    return true;
  }
  if (cmd === 'mousepad' || cmd === 'nano' || cmd === 'edit') {
    const target = args[0] ? ctx.fs.resolvePath(args[0], tab.cwd) : null;
    ctx.openEditor?.(target);
    return true;
  }
  if (cmd === 'firefox' || cmd === 'chromium') {
    ctx.openBrowser?.(args[0] || '');
    return true;
  }
  if (cmd === 'settings') {
    ctx.openSettings?.();
    return true;
  }
  if (cmd === 'ps') {
    print('  PID TTY          TIME CMD');
    print('  412 pts/0    00:00:00 bash');
    if (state.httpServer.running) {
      print(` 1284 pts/0    00:00:01 python3 -m http.server ${state.httpServer.port}`);
    }
    return true;
  }
  if (cmd === 'ss' || cmd === 'netstat') {
    print('Netid State  Local Address:Port');
    if (state.httpServer.running) {
      print(`tcp   LISTEN 0.0.0.0:${state.httpServer.port}`);
    }
    return true;
  }
  if (cmd === 'ip' || cmd === 'ifconfig') {
    if (args[0] === 'neigh' || args[0] === 'n') {
      if (!state.isTargetNetwork()) {
        print('No neighbors discovered on wireless interface.', 'dim');
      } else {
        print(`${GATEWAY_IP} dev wlan1 lladdr A4:2B:8C:11:9E:04 REACHABLE`);
        print(`${TARGET_IP} dev wlan1 lladdr B8:27:EB:40:20:50 REACHABLE`);
      }
      return true;
    }
    const ip = state.ipAddress || 'unassigned';
    print('1: lo: <LOOPBACK,UP> inet 127.0.0.1/8');
    print(`2: wlan1: <${state.wifiConnected ? 'BROADCAST,MULTICAST,UP' : 'DOWN'}>`);
    print(`    inet ${ip}${state.wifiConnected ? '/24' : ''} scope global wlan1`);
    return true;
  }
  if (cmd === 'route') {
    if (state.wifiConnected) {
      print('Destination     Gateway         Genmask         Iface');
      print(`0.0.0.0         ${GATEWAY_IP}     0.0.0.0         wlan1`);
      print('192.168.1.0     0.0.0.0         255.255.255.0   wlan1');
    } else {
      print('No default route configured.', 'dim');
    }
    return true;
  }
  if (cmd === 'apt' || cmd === 'apt-get' || cmd === 'pip' || cmd === 'pip3' || cmd === 'npm') {
    print(BLOCKED_MSG, 'warn');
    return true;
  }

  return false;
}

function handleWifiTool(cmd, args, ctx) {
  const { state, print } = ctx;

  if (cmd === 'iwlist' || cmd === 'iw') {
    const nets = state.getNearbyNetworks();
    print('wlan1     Scan completed :');
    nets.forEach((n, idx) => {
      print(`          Cell 0${idx + 1} - Address: ${n.bssid}`);
      print(`                    Channel:${n.chan}  Signal:${n.signal}%  ESSID:"${n.ssid}"`);
    });
    return;
  }

  // nmcli
  const sub = args.join(' ').toLowerCase();
  if (sub.includes('status') && !sub.includes('wifi')) {
    print('DEVICE  TYPE      STATE         CONNECTION');
    print(`wlan1   wifi      ${state.wifiConnected ? 'connected     ' + state.connectedSsid : 'disconnected  --'}`);
    return;
  }

  if (args.includes('list') || sub === 'd w l' || sub === 'dev wifi') {
    const nets = state.getNearbyNetworks();
    print('IN-USE  BSSID              SSID                MODE   CHAN  RATE      SIGNAL  RSSI     SECURITY');
    if (nets.length === 0) {
      print('No wireless networks found in range.', 'dim');
      return;
    }
    nets.forEach((n) => {
      const mark = n.ssid === state.connectedSsid ? '*     ' : '      ';
      const ssid = n.ssid.padEnd(19, ' ');
      const ch = String(n.chan).padEnd(5, ' ');
      const rate = n.rate.padEnd(9, ' ');
      const sig = `${n.signal}`.padEnd(7, ' ');
      const rssi = `${n.dbm} dBm`.padEnd(8, ' ');
      print(`${mark}  ${n.bssid}  ${ssid} Infra  ${ch} ${rate} ${sig} ${rssi} ${n.security || '--'}`);
    });
    return;
  }

  const cIdx = args.indexOf('connect');
  if (cIdx >= 0 && args[cIdx + 1]) {
    const ssid = args[cIdx + 1];
    const pIdx = args.indexOf('password');
    const pw = pIdx >= 0 ? args[pIdx + 1] || '' : '';
    const res = state.connectWifi(ssid, pw);
    if (res.ok) {
      print(`Device 'wlan1' successfully activated with '${res.ip}/24'.`, 'ok');
      print(`Gateway: ${res.gateway} | Subnet: ${res.subnet}`, 'info');
    } else {
      print(res.error, 'err');
    }
    return;
  }

  if (args.includes('disconnect')) {
    state.disconnectWifi();
    print("Device 'wlan1' successfully disconnected.", 'dim');
    return;
  }

  print('Usage: nmcli dev wifi list | nmcli dev wifi connect <SSID> password "<key>"', 'dim');
}

async function handleScanTool(cmd, args, ctx) {
  const { state, print, setBusy } = ctx;

  if (!state.wifiConnected) {
    print(`${cmd}: Network is unreachable. Connect to Wi-Fi first (nmcli or Ctrl+A).`, 'err');
    return;
  }

  if (cmd === 'ping') {
    const host = args.find((a) => !a.startsWith('-')) || GATEWAY_IP;
    if (!state.isTargetNetwork() && (host === TARGET_IP || host === GATEWAY_IP)) {
      print(`ping: ${host}: Destination Host Unreachable`, 'err');
      return;
    }
    print(`PING ${host} (${host}) 56(84) bytes of data.`);
    for (let i = 1; i <= 3; i++) {
      await sleep(220);
      print(`64 bytes from ${host}: icmp_seq=${i} ttl=64 time=${(10 + Math.random() * 6).toFixed(1)} ms`);
    }
    return;
  }

  if (cmd === 'nc') {
    const host = args.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)) || '';
    const port = args.find((a) => /^\d{2,5}$/.test(a)) || '';
    if (state.isTargetNetwork() && host === TARGET_IP && port === String(VNC_PORT)) {
      print(`Connection to ${host} ${port} port [tcp/vnc] succeeded!`, 'ok');
    } else {
      print(`nc: connect to ${host || 'host'} port ${port || 'port'} (tcp) failed: Connection refused`, 'err');
    }
    return;
  }

  if (!state.isTargetNetwork()) {
    print(`No display controllers found on ${state.connectedSsid}.`, 'warn');
    return;
  }

  let cancelled = false;
  setBusy(true, () => {
    cancelled = true;
  });

  if (cmd === 'arp-scan' || cmd === 'netdiscover' || cmd === 'fping') {
    print(`Scanning local subnet 192.168.1.0/24 via ${cmd}...`, 'dim');
    await sleep(650);
    if (cancelled) return;
    print(`${GATEWAY_IP}\ta4:2b:8c:11:9e:04\tNovaStar Router`);
    print(`${TARGET_IP}\tb8:27:eb:40:20:50\tNovaStar-TB40 Controller`, 'ok');
    state.markSubnetScanned();
    setBusy(false);
    return;
  }

  // nmap with flexible flags (-sn, -Pn, -sV, -p) and accurate target scoping
  const hostOnly = args.includes('-sn');
  const verScan = args.includes('-sV');
  const targets = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '-p');
  const target = targets[0] || '192.168.1.0/24';
  const scanGateway = target.includes('/24') || target === '*' || target === GATEWAY_IP;
  const scanController = target.includes('/24') || target === '*' || target === TARGET_IP;

  print('Starting Nmap 7.94 ( https://nmap.org )', 'dim');
  await sleep(600);
  if (cancelled) return;

  if (!scanGateway && !scanController) {
    print(`Note: Host seems down. If it is really up, try -Pn.`);
    print(`Nmap done: 1 IP address (0 hosts up) scanned in 0.84 seconds`, 'info');
    setBusy(false);
    return;
  }

  let hostsUp = 0;
  if (scanGateway) {
    hostsUp += 1;
    print(`Nmap scan report for ${GATEWAY_IP}`);
    print('Host is up (0.008s latency).');
    if (!hostOnly) {
      print('PORT   STATE SERVICE');
      print(verScan ? '80/tcp open  http    lighttpd 1.4.69' : '80/tcp open  http');
    }
  }
  if (scanGateway && scanController) {
    await sleep(650);
    if (cancelled) return;
    print('');
  }
  if (scanController) {
    hostsUp += 1;
    print(`Nmap scan report for ${TARGET_IP}`);
    print('Host is up (0.014s latency).');
    if (!hostOnly) {
      print('Not shown: 999 closed tcp ports (reset)');
      print('PORT     STATE SERVICE');
      print(verScan ? `${VNC_PORT}/tcp open  vnc     NovaStar-RFB 3.8` : `${VNC_PORT}/tcp open  vnc`, 'ok');
    }
  }
  print('');
  const totalAddrs = target.includes('/24') ? '256 IP addresses' : '1 IP address';
  print(`Nmap done: ${totalAddrs} (${hostsUp} host${hostsUp === 1 ? '' : 's'} up) scanned in ${hostsUp === 2 ? '2.41' : '0.48'} seconds`, 'info');
  state.markSubnetScanned();
  setBusy(false);
}

async function handlePassCheck(args, ctx) {
  const { state, fs, tab, print, setBusy } = ctx;

  if (!state.isTargetNetwork()) {
    print(`Could not reach ${TARGET_IP}:${VNC_PORT}. Connect to ${TARGET_SSID} first.`, 'err');
    return;
  }

  const waitSec = state.getLockoutRemainingSec();
  if (waitSec > 0) {
    print(`[ERROR] Connection refused by ${TARGET_IP}:${VNC_PORT} (IP Temporarily Banned - Wait ${waitSec}s)`, 'err');
    return;
  }

  const listArg = parseFlagValue(args, '-P');
  const threadsRaw = parseFlagValue(args, '-t');
  const threads = threadsRaw ? parseInt(threadsRaw, 10) : 1;

  if (!listArg) {
    print('Usage: hydra -P <wordlist> -t <threads> vnc://192.168.1.50:5900', 'dim');
    return;
  }

  const absList = fs.resolvePath(listArg, tab.cwd);
  if (!fs.getNode(absList)) {
    print(`[ERROR] Wordlist file not found: ${listArg}`, 'err');
    return;
  }

  let cancelled = false;
  setBusy(true, () => {
    cancelled = true;
  });

  print('Hydra v9.5 starting...', 'dim');

  if (threads >= 2) {
    const sample = ['123456', 'password', '12345678', 'qwerty', 'admin'];
    print(`[DATA] max ${threads} tasks per 1 server, overall ${threads} tasks, 14344399 login tries`, 'dim');
    for (let i = 0; i < sample.length; i++) {
      await sleep(340);
      if (cancelled) return;
      print(`[ATTEMPT] target ${TARGET_IP} - pass "${sample[i]}" - ${i + 1} of 14344399`);
    }
    await sleep(300);
    if (cancelled) return;
    print(`[ERROR] Could not connect to vnc://${TARGET_IP}:${VNC_PORT} - Connection reset by peer`, 'err');
    print(`[ALERT] Display Security: Too many attempts! IP ${CLIENT_IP} blocked for 30s.`, 'warn');
    state.triggerHydraLockout(30);
    setBusy(false);
    return;
  }

  // Single-thread (-t 1)
  if (!absList.includes('novastar_8char')) {
    const miss = ['123456', 'password', 'letmein', 'welcome'];
    for (let i = 0; i < miss.length; i++) {
      await sleep(360);
      if (cancelled) return;
      print(`[ATTEMPT] target ${TARGET_IP} - pass "${miss[i]}" - ${i + 1} of 14344399`);
    }
    print('[INFO] No match found in this list. Try another file in ~/wordlists/.', 'warn');
    setBusy(false);
    return;
  }

  const tries = ['nova2025', 'admin123', VNC_PASS];
  print('[DATA] max 1 task per 1 server, overall 1 task, 120 login tries', 'dim');
  for (let i = 0; i < tries.length; i++) {
    await sleep(550);
    if (cancelled) return;
    print(`[ATTEMPT] target ${TARGET_IP} - pass "${tries[i]}" - ${i + 1} of 120`);
  }
  print(`[${VNC_PORT}][vnc] host: ${TARGET_IP}   password: ${VNC_PASS}`, 'ok');
  print('1 of 1 target successfully completed, 1 valid password found', 'ok');
  state.markHydraCracked();
  setBusy(false);
}

function handleHttpServer(cmd, args, ctx) {
  const { state, tab, print, setBusy } = ctx;
  const portCandidate = args.find((a) => /^\d{2,5}$/.test(a));
  const port = portCandidate
    ? Number(portCandidate)
    : (() => {
        const s = args.find((a) => a.includes(':'));
        return s ? Number(s.split(':').pop()) || 8080 : 8080;
      })();

  if (cmd === 'curl') {
    const rawUrl = args.find((a) => a.startsWith('http') || /^\d+\.\d+\.\d+\.\d+/.test(a));
    if (!rawUrl) {
      print('curl: try \'curl --help\' for more information', 'dim');
      return;
    }
    const norm = rawUrl.startsWith('http') ? rawUrl : `http://${rawUrl}`;
    const m = norm.match(/^https?:\/\/([0-9.a-z-]+)(?::(\d+))?/i);
    const host = m?.[1] || '';
    const port = Number(m?.[2] || 80);

    if (host === CLIENT_IP || host === 'localhost' || host === '127.0.0.1') {
      if (state.httpServer.running && state.httpServer.port === port) {
        print(`HTTP/1.0 200 OK\nContent-Type: text/html\n<img src="${state.siteImageName}" />`, 'ok');
      } else {
        print(`curl: (7) Failed to connect to ${host} port ${port}: Connection refused`, 'err');
      }
      return;
    }
    if (host === GATEWAY_IP && state.isTargetNetwork()) {
      if (port === 80) {
        print('HTTP/1.1 200 OK\nServer: lighttpd/1.4.69\nContent-Type: text/html\n\n<title>NovaStar-R400 Router Admin</title>', 'ok');
      } else {
        print(`curl: (7) Failed to connect to ${host} port ${port}: Connection refused`, 'err');
      }
      return;
    }
    if (host === TARGET_IP && state.isTargetNetwork()) {
      if (port === VNC_PORT) {
        print('RFB 003.008', 'warn');
        print('curl: (52) Empty reply from server (port speaks RFB/VNC, not HTTP)', 'dim');
      } else {
        print(`curl: (7) Failed to connect to ${host} port ${port}: Connection refused`, 'err');
      }
      return;
    }
    print(BLOCKED_MSG, 'warn');
    return;
  }

  state.startHttpServer(port, tab.cwd, (logLine) => {
    print(logLine, 'dim');
  });
  print(`Serving HTTP on 0.0.0.0 port ${port} (http://${CLIENT_IP}:${port}/) ...`, 'ok');
  setBusy(true, () => {
    state.stopHttpServer();
    print('Keyboard interrupt received, exiting server.', 'dim');
  });
}

function handleDisplayTools(cmd, args, ctx) {
  const { state, fs, tab, print, prompt, openVnc } = ctx;

  if (cmd === 'vncpasswd') {
    const outFile = args.find((a) => !a.startsWith('-')) || 'nova.pass';
    const absOut = fs.resolvePath(outFile, tab.cwd);
    prompt('Password: ', true, (p1) => {
      prompt('Verify: ', true, (p2) => {
        if (p1 !== p2) {
          print('Passwords do not match.', 'err');
          return;
        }
        state.saveVncPassFile(absOut, p1);
        fs.writeFile(absOut, '[Encrypted Display Key]');
        ctx.refreshFiles();
        print(`[SAVED] Encrypted password written to '${outFile}'`, 'ok');
      });
    });
    return;
  }

  // vncviewer / xtigervncviewer
  const fullScreen = args.some((a) => /^-fullscreen$/i.test(a));
  const viewOnly = args.some((a) => /^-viewonly$/i.test(a));
  const passFile = parseFlagValue(args, '-passwd');

  // Collect positional host argument (skipping flags and flag values)
  let rawTarget = '';
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^-(passwd|via|geometry|depth|qualitylevel|compresslevel)$/i.test(a)) {
      i += 1;
      continue;
    }
    if (a.startsWith('-')) continue;
    rawTarget = a;
    break;
  }

  print('TigerVNC Viewer 64-bit v1.13.1', 'dim');

  // No host given -> open authentic Linux TigerVNC "VNC Viewer: Connection Details" dialog!
  if (!rawTarget) {
    if (typeof ctx.openVncDialog === 'function') {
      ctx.openVncDialog({ fullScreen, viewOnly });
    } else {
      print('Usage: vncviewer [-passwd <file>] [-FullScreen] [-ViewOnly] <host>:<display|::port>', 'warn');
    }
    return;
  }

  // Parse host:display (:0 -> 5900, :1 -> 5901) OR host::port OR host:port
  let host = rawTarget;
  let port = VNC_PORT;
  const dbl = rawTarget.match(/^([a-zA-Z0-9.-]+)::(\d+)$/);
  const sng = rawTarget.match(/^([a-zA-Z0-9.-]+):(\d+)$/);
  if (dbl) {
    host = dbl[1];
    port = Number(dbl[2]);
  } else if (sng) {
    host = sng[1];
    const n = Number(sng[2]);
    port = n < 60 ? 5900 + n : n;
  } else if (!/^[a-zA-Z0-9.-]+$/.test(rawTarget)) {
    print(`vncviewer: unable to parse host '${rawTarget}'.`, 'err');
    return;
  }

  // Perform real network/subnet handshake BEFORE asking for password!
  if (!state.wifiConnected) {
    print(`CConn: Unable to connect to socket: Network is unreachable (101)`, 'err');
    return;
  }
  if (!state.isTargetNetwork()) {
    print(`CConn: Unable to connect to socket: No route to host (113) (${host}:${port})`, 'err');
    return;
  }
  if (host === GATEWAY_IP || host !== TARGET_IP || port !== VNC_PORT) {
    print(`CConn: Unable to connect to socket: Connection refused (111) (${host}:${port})`, 'err');
    return;
  }

  print(`CConn: connected to host ${host} port ${port}`);
  print('CConnection: Server supports RFB protocol version 3.8', 'dim');
  print('CConnection: Choosing security type VncAuth (2)', 'dim');

  if (passFile) {
    const abs = fs.resolvePath(passFile, tab.cwd);
    const saved = state.vncPassFiles.get(abs);
    if (!saved) {
      print(`vncviewer: Password file '${passFile}' not found.`, 'err');
      return;
    }
    if (saved === VNC_PASS) {
      print('Authentication successful!', 'ok');
      print('Desktop name: NovaStar-TB40-Display (1920x1080)', 'info');
      print('[DISPLAY WINDOW OPENED]', 'ok');
      openVnc({ fullScreen, viewOnly });
    } else {
      print('CConnection: Authentication failure: invalid password.', 'err');
    }
    return;
  }

  // Interactive GUI password dialog ("VNC Authentication") pops up after successful RFB handshake!
  if (typeof ctx.openVncAuth === 'function') {
    ctx.openVncAuth({ host, port, fullScreen, viewOnly });
  } else {
    prompt('Password: ', true, (pw) => {
      if (pw === VNC_PASS) {
        print('Authentication successful!', 'ok');
        print('Desktop name: NovaStar-TB40-Display (1920x1080)', 'info');
        print('[DISPLAY WINDOW OPENED]', 'ok');
        openVnc({ fullScreen, viewOnly });
      } else {
        print('CConnection: Authentication failure: invalid password.', 'err');
      }
    });
  }
}

export async function executeCommand(rawCmd, ctx) {
  let tokens = tokenize(rawCmd);
  if (tokens.length === 0) return;

  // Strip harmless leading sudo prefix inside sandbox
  if (tokens[0] === 'sudo') {
    tokens = tokens.slice(1);
    if (tokens.length === 0) return;
  }

  const cmd = tokens[0];
  const args = tokens.slice(1);

  if (handleFsCommand(cmd, args, ctx)) return;
  if (await handleInfoCommand(cmd, args, ctx)) return;

  if (cmd === 'nmcli' || cmd === 'iwlist' || cmd === 'iw') {
    handleWifiTool(cmd, args, ctx);
    return;
  }
  if (cmd === 'nmap' || cmd === 'arp-scan' || cmd === 'netdiscover' || cmd === 'fping' || cmd === 'nc' || cmd === 'ping') {
    await handleScanTool(cmd, args, ctx);
    return;
  }
  if (cmd === 'hydra') {
    await handlePassCheck(args, ctx);
    return;
  }
  if (cmd === 'python3' || cmd === 'python' || cmd === 'php' || cmd === 'curl') {
    handleHttpServer(cmd, args, ctx);
    return;
  }
  if (cmd === 'vncpasswd' || cmd === 'vncviewer' || cmd === 'xtigervncviewer') {
    handleDisplayTools(cmd, args, ctx);
    return;
  }

  ctx.print(`bash: ${cmd}: command not found`, 'err');
}
