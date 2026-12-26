/**
 * Lightweight browser-native command parser & pipeline runner for the in-game laptop.
 * Supports quotes, flags in any order, `&&`, `;`, pipes (`| grep/head/tail`),
 * output redirects (`>` / `>>`), and Tab autocomplete. Runs strictly in memory.
 */

export function tokenize(input) {
  const tokens = [];
  let cur = '';
  let quote = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      cur += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaping = true;
      continue;
    }
    if ((ch === '"' || ch === "'") && !quote) {
      quote = ch;
      continue;
    }
    if (ch === quote) {
      quote = null;
      continue;
    }
    if (!quote && /\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

export function splitChain(raw) {
  const segments = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if ((ch === '"' || ch === "'") && raw[i - 1] !== '\\') {
      quote = quote === ch ? null : !quote ? ch : quote;
      cur += ch;
      continue;
    }
    if (!quote && ch === ';') {
      if (cur.trim()) segments.push(cur.trim());
      cur = '';
      continue;
    }
    if (!quote && ch === '&' && raw[i + 1] === '&') {
      if (cur.trim()) segments.push(cur.trim());
      cur = '';
      i++;
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) segments.push(cur.trim());
  return segments;
}

export function splitPipes(segment) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if ((ch === '"' || ch === "'") && segment[i - 1] !== '\\') {
      quote = quote === ch ? null : !quote ? ch : quote;
      cur += ch;
      continue;
    }
    if (!quote && ch === '|') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

export function parseRedirect(part) {
  let quote = null;
  for (let i = 0; i < part.length; i++) {
    const ch = part[i];
    if ((ch === '"' || ch === "'") && part[i - 1] !== '\\') {
      quote = quote === ch ? null : !quote ? ch : quote;
      continue;
    }
    if (!quote && ch === '>') {
      const append = part[i + 1] === '>';
      const cmdPart = part.slice(0, i).trim();
      const targetPart = part.slice(i + (append ? 2 : 1)).trim();
      return { cmdPart, target: targetPart, append };
    }
  }
  return { cmdPart: part.trim(), target: null, append: false };
}

export function applyPipeFilter(text, pipeCmdStr) {
  const toks = tokenize(pipeCmdStr);
  const cmd = toks[0] || '';
  const lines = text.split('\n');

  if (cmd === 'grep') {
    let ignoreCase = false;
    let pattern = '';
    for (let i = 1; i < toks.length; i++) {
      if (toks[i] === '-i') ignoreCase = true;
      else if (!toks[i].startsWith('-') && !pattern) pattern = toks[i];
    }
    if (!pattern) return text;
    const re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase ? 'i' : '');
    return lines.filter((l) => re.test(l)).join('\n');
  }

  if (cmd === 'head') {
    let n = 10;
    const ni = toks.indexOf('-n');
    if (ni >= 0 && toks[ni + 1]) n = parseInt(toks[ni + 1], 10) || 10;
    return lines.slice(0, n).join('\n');
  }

  if (cmd === 'tail') {
    let n = 10;
    const ni = toks.indexOf('-n');
    if (ni >= 0 && toks[ni + 1]) n = parseInt(toks[ni + 1], 10) || 10;
    return lines.slice(-n).join('\n');
  }

  if (cmd === 'wc') {
    if (toks.includes('-l')) return String(lines.filter(Boolean).length);
    return `${lines.length} ${text.split(/\s+/).filter(Boolean).length} ${text.length}`;
  }

  return text;
}

export const KNOWN_COMMANDS = [
  'ls', 'cd', 'pwd', 'cat', 'echo', 'mkdir', 'touch', 'rm', 'clear',
  'whoami', 'id', 'hostname', 'uname', 'ip', 'ifconfig', 'route', 'ss',
  'ps', 'ping', 'curl', 'history', 'help', 'man', 'exit', 'logout',
  'shutdown', 'poweroff', 'halt', 'reboot',
  'neofetch', 'fastfetch', 'date', 'uptime', 'free', 'df', 'find', 'grep',
  'head', 'tail', 'wc', 'nano', 'mousepad', 'edit', 'thunar', 'firefox',
  'chromium', 'settings',
  'nmcli', 'iwlist', 'iw', 'nmap', 'arp-scan', 'netdiscover', 'fping',
  'nc', 'hydra', 'python3', 'python', 'php', 'vncpasswd', 'vncviewer',
  'xtigervncviewer', 'apt', 'apt-get', 'pip', 'pip3', 'npm', 'sudo',
];

export function autocompleteInput(line, fs, cwd) {
  const tokens = line.split(/\s+/);
  const last = tokens[tokens.length - 1] || '';

  if (tokens.length <= 1) {
    const matches = KNOWN_COMMANDS.filter((c) => c.startsWith(last));
    if (matches.length === 1) return matches[0] + ' ';
    return matches.length > 1 ? { suggestions: matches } : line;
  }

  // Path completion against virtual filesystem
  const slashIdx = last.lastIndexOf('/');
  const dirPrefix = slashIdx >= 0 ? last.slice(0, slashIdx + 1) : '';
  const namePrefix = slashIdx >= 0 ? last.slice(slashIdx + 1) : last;
  const targetDir = fs.resolvePath(dirPrefix || '.', cwd);
  const entries = fs.listDir(targetDir);
  if (!entries) return line;

  const matches = entries.filter((e) => e.name.startsWith(namePrefix));
  if (matches.length === 1) {
    const completed = dirPrefix + matches[0].name + (matches[0].type === 'dir' ? '/' : '');
    tokens[tokens.length - 1] = completed;
    return tokens.join(' ');
  }
  if (matches.length > 1) {
    return { suggestions: matches.map((m) => m.name + (m.type === 'dir' ? '/' : '')) };
  }
  return line;
}
