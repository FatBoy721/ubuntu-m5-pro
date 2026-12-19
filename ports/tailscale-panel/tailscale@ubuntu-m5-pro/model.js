// Pure data logic for the Tailscale panel, ported from Omarchy's
// omarchy.tailscale Model.js and Panel.qml (MIT). No GI imports, so the
// same file runs inside GNOME Shell and in standalone `gjs -m` tests.

// Omarchy's English strings (default/i18n/en/shell.json, tailscale.*).
export const T = {
    connections: 'CONNECTIONS',
    exitNodes: 'EXIT NODES',
    machines: 'MACHINES',
    machinesCount: 'MACHINES · %1',
    machinesFiltered: 'MACHINES · %1 OF %2',
    searchMachines: 'Search machines  ( / )',
    searchRegions: 'Search regions',
    chooseMullvadRegion: 'Choose Mullvad region',
    noMachines: 'No machines found on this tailnet.',
    loadingMachines: 'Loading machines…',
    noMatchingMachines: 'No machines match.',
    noRegions: 'No Mullvad regions found.',
    notInstalled: 'Tailscale CLI is not installed or not on PATH.',
    disconnectedMeta: 'Tailscale is disconnected',
    turnOff: 'Turn Tailscale off',
    turnOn: 'Turn Tailscale on',
    authorizeDevice: 'Authorize this device',
    renameConnection: 'Rename connection',
    sendFiles: 'Send files',
    copyToClipboard: 'Copy to clipboard',
    unknown: 'Unknown',
    unknownAccount: 'Unknown account',
    startingLogin: 'Starting Tailscale login…',
    loginLinkUnavailable: 'Tailscale login link not available yet',
    commandFailed: 'Tailscale command failed',
    upFailed: 'tailscale up failed',
    switchFailed: 'Account switch failed',
    renameFailed: 'Could not rename Tailscale connection',
    exitNodeFailed: 'Exit node selection failed',
    statusParseFailed: 'Failed to parse tailscale status',
    listConnectionsFailed: 'Could not list Tailscale connections',
    authorizeToShowConnections: 'Authorize Tailscale operator to show connections',
    sendToTitle: 'Send to %1',
    sent: 'Sent to %1',
    sendFailed: 'Could not send to %1',
    chooserClosed: 'The file chooser did not open',
    transferFailed: 'Taildrop transfer failed',
    fileCountOne: '%1 file',
    fileCountOther: '%1 files',
};

export const PHRASES = [
    'Encrypting connections',
    'Sending secrets',
    'Guarding wires',
    'Braiding packets',
    'Polishing tunnels',
    'Hiding routes',
    'Sealing ports',
    'Sorting tailnets',
    'Shuffling keys',
    'Watching machines',
];

export function fmt(template, ...args) {
    return args.reduce((s, a, i) => s.replace(`%${i + 1}`, String(a)), template);
}

export function filterIPv4(ips) {
    if (!Array.isArray(ips))
        return [];
    return ips.map(ip => String(ip || '')).filter(ip => /^100\./.test(ip));
}

export function filterIPv6(ips) {
    if (!Array.isArray(ips))
        return [];
    return ips.map(ip => String(ip || '')).filter(ip => /^fd7a:115c:a1e0:/i.test(ip));
}

export function cleanDnsName(name) {
    const value = String(name || '');
    return value.endsWith('.') ? value.slice(0, -1) : value;
}

export function shortDnsName(name) {
    const clean = cleanDnsName(name);
    if (clean === '')
        return '';
    return clean.split('.')[0] || clean;
}

export function displayHostName(hostName, dnsName) {
    const host = String(hostName || '');
    if (host !== '' && host.toLowerCase() !== 'localhost')
        return host;
    return shortDnsName(dnsName) || host || T.unknown;
}

export function isMullvadHost(name) {
    const value = String(name || '').toLowerCase();
    const suffix = '.mullvad.ts.net';
    return value.length > suffix.length && value.endsWith(suffix);
}

export function isMullvadPeer(peer) {
    return isMullvadHost(cleanDnsName(peer?.DNSName)) || isMullvadHost(peer?.HostName);
}

// Omarchy draws Nerd Font glyphs here (Model.js osIcon). Ubuntu ships no
// Nerd Font, so each glyph maps to the closest Yaru/Adwaita symbolic icon.
export function osIconName(os) {
    const value = String(os || '').toLowerCase();
    if (value === 'linux')
        return 'computer-symbolic';
    if (value === 'macos')
        return 'laptop-symbolic';
    if (value === 'ios')
        return 'phone-apple-iphone-symbolic';
    if (value === 'windows')
        return 'video-display-symbolic';
    if (value === 'android')
        return 'phone-symbolic';
    if (value === 'mullvad')
        return 'network-vpn-symbolic';
    return 'network-server-symbolic';
}

export function accountLabel(account) {
    if (!account)
        return T.unknownAccount;
    const nickname = String(account.nickname || '');
    const accountName = String(account.account || '');
    // A nickname that just mirrors the login name adds nothing; prefer the
    // tailnet name so several profiles on one account stay distinguishable.
    if (nickname !== '' && nickname !== accountName)
        return nickname;
    if (account.tailnet)
        return String(account.tailnet);
    if (accountName !== '')
        return accountName;
    return String(account.id || T.unknownAccount);
}

export function loginPlan(needsLogin, authUrl) {
    const url = String(authUrl || '').trim();
    if (needsLogin === true && /^https?:\/\//.test(url))
        return {authUrl: url, command: []};
    return {authUrl: '', command: ['tailscale', 'up']};
}

export function shellQuote(value) {
    const text = String(value || '');
    if (/^[A-Za-z0-9_@.,:+-]+$/.test(text))
        return text;
    return `'${text.replace(/'/g, "'\\''")}'`;
}

// `tailscale set --nickname` only reaches the selected profile, so renaming
// another one switches to it, renames, and always switches back. The first
// failure is what the command reports.
export function renamePlan(accountId, selectedId, nickname) {
    const id = String(accountId || '').trim();
    const name = String(nickname || '').trim();
    if (id === '' || name === '')
        return null;
    const target = String(selectedId || '').trim();
    if (id === target)
        return {command: ['bash', '-c', `tailscale set --nickname=${shellQuote(name)}`]};
    if (target === '')
        return null;
    const script = `r=0; s=0; tailscale switch ${shellQuote(id)} || r=$?; ` +
        `if (( r == 0 )); then tailscale set --nickname=${shellQuote(name)} || r=$?; fi; ` +
        `tailscale switch ${shellQuote(target)} || s=$?; (( r == 0 )) && r=$s; exit $r`;
    return {command: ['bash', '-c', script]};
}

// Taildrop is a tailnet feature the admin can turn off.
export function hasFileSharing(self) {
    const capability = 'https://tailscale.com/cap/file-sharing';
    const capMap = self?.CapMap || null;
    if (capMap && capMap[capability] !== undefined)
        return true;
    const capabilities = Array.isArray(self?.Capabilities) ? self.Capabilities : [];
    return capabilities.some(c => String(c) === capability);
}

// Tailscale grades every peer itself (TaildropTarget 1 = available); fall
// back to same-owner for daemons too old to say.
export function isTaildropTarget(peer, selfUserId) {
    const target = peer?.TaildropTarget;
    if (typeof target === 'number' && target !== 0)
        return target === 1;
    const owner = String(peer?.UserID || '');
    return owner !== '' && owner === String(selfUserId || '');
}

export function peerFromStatus(id, peer) {
    const name = displayHostName(peer.HostName, peer.DNSName);
    return {
        id,
        HostName: name,
        UserID: String(peer.UserID || ''),
        TaildropTarget: typeof peer.TaildropTarget === 'number' ? peer.TaildropTarget : 0,
        DNSName: cleanDnsName(peer.DNSName),
        DisplayName: name,
        TailscaleIPs: filterIPv4(peer.TailscaleIPs || []),
        TailscaleIPv6: filterIPv6(peer.TailscaleIPs || []),
        Online: peer.Online === true,
        OS: String(peer.OS || ''),
        Tags: peer.Tags || [],
        ExitNodeOption: peer.ExitNodeOption === true,
        ExitNode: peer.ExitNode === true,
        Mullvad: isMullvadPeer(peer),
    };
}

function sliceTableColumn(line, start, end) {
    const text = String(line || '');
    if (start < 0 || start >= text.length)
        return '';
    if (end < 0)
        return text.substring(start).trim();
    return text.substring(start, Math.min(end, text.length)).trim();
}

// Parses the table from `tailscale exit-node list` into Mullvad nodes.
export function parseExitNodeList(raw) {
    const lines = String(raw || '').split(/\r?\n/);
    const headerIndex = lines.findIndex(l => /^\s*IP\s+HOSTNAME\s+COUNTRY\s+CITY\s+STATUS\s*$/.test(l));
    if (headerIndex === -1)
        return [];
    const header = lines[headerIndex];
    const ipStart = header.indexOf('IP');
    const hostStart = header.indexOf('HOSTNAME');
    const countryStart = header.indexOf('COUNTRY');
    const cityStart = header.indexOf('CITY');
    const statusStart = header.indexOf('STATUS');
    const byHost = {};

    for (const line of lines.slice(headerIndex + 1)) {
        if (/^\s*$/.test(line) || /^\s*#/.test(line))
            continue;
        const ip = sliceTableColumn(line, ipStart, hostStart);
        const host = sliceTableColumn(line, hostStart, countryStart);
        const country = sliceTableColumn(line, countryStart, cityStart);
        const city = sliceTableColumn(line, cityStart, statusStart);
        const status = sliceTableColumn(line, statusStart, -1);
        if (!isMullvadHost(host))
            continue;
        byHost[host] = {
            id: `mullvad:${host}`,
            HostName: host,
            DNSName: host,
            DisplayName: (city && city !== 'Any' ? `${city}, ` : '') + country,
            TailscaleIPs: ip ? [ip] : [],
            TailscaleIPv6: [],
            Online: true,
            OS: 'mullvad',
            Tags: [],
            ExitNodeOption: true,
            ExitNode: status !== '' && status !== '-',
            Mullvad: true,
            Country: country,
            City: city,
            Status: status,
        };
    }
    return Object.values(byHost).sort((a, b) =>
        String(a.Country).localeCompare(String(b.Country)) ||
        String(a.DisplayName).localeCompare(String(b.DisplayName)));
}

export function mullvadRegionOptions(nodes) {
    const byRegion = {};
    for (const node of Array.isArray(nodes) ? nodes : []) {
        if (!node || node.Mullvad !== true)
            continue;
        const country = String(node.Country || '').trim();
        const city = String(node.City || '').trim();
        if (country === '' || city === '' || city === 'Any')
            continue;
        const key = `${country}\n${city}`;
        if (byRegion[key])
            continue;
        byRegion[key] = {
            ...node,
            id: `mullvad-region:${key}`,
            DisplayName: `${city}, ${country}`,
            Country: country,
            City: city,
            MullvadRegion: true,
        };
    }
    return Object.values(byRegion).sort((a, b) =>
        String(a.Country).localeCompare(String(b.Country)) ||
        String(a.City).localeCompare(String(b.City)));
}

// message is the status text, so it stays English.
export function parseStatus(raw) {
    const text = String(raw || '').trim();
    if (text === '')
        return {ok: true, unavailable: true, message: 'Disconnected'};
    let data;
    try {
        data = JSON.parse(text);
    } catch (_e) {
        return {ok: false, unavailable: true, message: 'Status error', error: T.statusParseFailed};
    }
    if (!data || typeof data !== 'object')
        return {ok: false, unavailable: true, message: 'Status error', error: T.statusParseFailed};

    const backendState = String(data.BackendState || 'Unknown');
    const self = data.Self || {};
    const selfIps = filterIPv4(self.TailscaleIPs || data.TailscaleIPs || []);
    const peers = [];
    const exitNodes = [];
    for (const [id, rawPeer] of Object.entries(data.Peer || {})) {
        const peer = peerFromStatus(id, rawPeer || {});
        if (peer.Mullvad || !peer.Online)
            continue;
        peers.push(peer);
        if (peer.ExitNodeOption)
            exitNodes.push(peer);
    }
    const byHost = (a, b) => String(a.HostName).localeCompare(String(b.HostName));
    peers.sort(byHost);
    exitNodes.sort(byHost);

    return {
        ok: true,
        unavailable: false,
        backendState,
        running: backendState === 'Running',
        needsLogin: backendState === 'NeedsLogin',
        authUrl: String(data.AuthURL || ''),
        selfName: displayHostName(self.HostName, self.DNSName),
        selfDnsName: cleanDnsName(self.DNSName),
        selfIp: selfIps.length > 0 ? selfIps[0] : '',
        selfUserId: String(self.UserID || ''),
        fileSharing: hasFileSharing(self),
        peers,
        exitNodes,
    };
}

export function parseAccounts(raw) {
    const empty = {accounts: [], selectedAccountId: '', selectedAccountLabel: ''};
    const text = String(raw || '').trim();
    if (text === '')
        return empty;
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (_e) {
        return empty;
    }
    if (!Array.isArray(parsed))
        return empty;
    const accounts = parsed.map(r => {
        r = r || {};
        return {
            id: String(r.id || r.ID || ''),
            nickname: String(r.nickname || r.Nickname || r.name || r.Name || ''),
            tailnet: String(r.tailnet || r.Tailnet || ''),
            account: String(r.account || r.Account || r.loginName || r.LoginName || r.user || r.User || ''),
            selected: r.selected === true || r.Selected === true,
        };
    });
    const selected = accounts.find(a => a.selected) || null;
    return {
        accounts,
        selectedAccountId: selected ? selected.id : '',
        selectedAccountLabel: selected ? accountLabel(selected) : '',
    };
}

// ---- panel-side helpers (Panel.qml) ----

export function filterPeers(peers, query) {
    const q = String(query || '').trim().toLowerCase();
    if (q === '')
        return peers;
    return peers.filter(p => {
        const ip = p.TailscaleIPs?.length > 0 ? String(p.TailscaleIPs[0]) : '';
        return `${p.DisplayName || ''} ${p.DNSName || ''} ${ip}`.toLowerCase().includes(q);
    });
}

export function copyOptionsFor(peer) {
    if (!peer)
        return [];
    const options = [];
    const name = String(peer.DisplayName || peer.HostName || '');
    const dns = String(peer.DNSName || '');
    const ipv6 = peer.TailscaleIPv6?.length > 0 ? String(peer.TailscaleIPv6[0] || '') : '';
    const ip = peer.TailscaleIPs?.length > 0 ? String(peer.TailscaleIPs[0]) : '';
    if (name !== '')
        options.push({kind: 'name', label: name});
    if (dns !== '')
        options.push({kind: 'dns', label: dns});
    if (ipv6 !== '')
        options.push({kind: 'ipv6', label: ipv6});
    if (ip !== '')
        options.push({kind: 'ip', label: ip});
    return options;
}

export function peerAddress(peer) {
    if (!peer)
        return '';
    if (peer.DNSName)
        return cleanDnsName(peer.DNSName);
    if (peer.HostName)
        return String(peer.HostName);
    const ips = filterIPv4(peer.TailscaleIPs || []);
    return ips.length > 0 ? ips[0] : '';
}

export function exitNodeTarget(peer) {
    if (!peer)
        return '';
    if (peer.Mullvad === true) {
        const ips = filterIPv4(peer.TailscaleIPs || []);
        if (ips.length > 0)
            return ips[0];
    }
    return peerAddress(peer);
}

export function mullvadRegionKey(node) {
    if (!node)
        return '';
    const country = String(node.Country || '');
    const city = String(node.City || '');
    if (country === '' || city === '')
        return '';
    return `${country}\n${city}`;
}

function mullvadRegionNode(regions, region) {
    return regions.find(n => mullvadRegionKey(n) === String(region || '') ||
        String(n.Country || '') === String(region || '')) || null;
}

// Active Mullvad region first, then recently used ones, at most five.
export function recentMullvadNodes(regions, recent) {
    const nodes = [];
    const seen = {};
    for (const node of regions) {
        if (nodes.length >= 5)
            break;
        const key = mullvadRegionKey(node);
        if (node.ExitNode === true && key !== '' && !seen[key]) {
            nodes.push(node);
            seen[key] = true;
        }
    }
    for (const r of Array.isArray(recent) ? recent : []) {
        if (nodes.length >= 5)
            break;
        const region = String(r || '');
        if (region === '' || seen[region])
            continue;
        const node = mullvadRegionNode(regions, region);
        if (node) {
            nodes.push(node);
            seen[region] = true;
        }
    }
    return nodes;
}

export function displayExitNodes(tailnetExitNodes, regions, recent) {
    const nodes = [...tailnetExitNodes, ...recentMullvadNodes(regions, recent)];
    if (regions.length > 0)
        nodes.push({id: 'mullvad:add', AddMullvad: true, DisplayName: T.chooseMullvadRegion});
    return nodes;
}

export function filterMullvadRegions(regions, query) {
    const q = String(query || '').trim().toLowerCase();
    return regions.filter(n => q === '' ||
        `${n.City || ''} ${n.Country || ''}`.toLowerCase().includes(q));
}

export function mullvadRegionTitle(peer) {
    if (!peer)
        return T.unknown;
    const city = String(peer.City || '').trim();
    const country = String(peer.Country || '').trim();
    if (city === '' || city === 'Any')
        return country || String(peer.DisplayName || T.unknown);
    return city;
}

export function mullvadRegionSubtitle(peer) {
    return peer ? String(peer.Country || '').trim() : '';
}

export function nextRecentMullvad(recent, region) {
    const name = String(region || '');
    if (name === '')
        return Array.isArray(recent) ? recent : [];
    const next = [name];
    for (const r of Array.isArray(recent) ? recent : []) {
        if (next.length >= 5)
            break;
        const existing = String(r || '');
        if (existing !== '' && !next.includes(existing))
            next.push(existing);
    }
    return next;
}

export function machinesHeader(total, shown, query) {
    if (total === 0)
        return T.machines;
    if (String(query || '').trim() === '')
        return fmt(T.machinesCount, total);
    return fmt(T.machinesFiltered, shown, total);
}

export function elideStatus(text) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > 140 ? `${value.substring(0, 137)}…` : value;
}

export function firstUrl(text) {
    const m = String(text || '').match(/https?:\/\/\S+/);
    return m ? m[0] : '';
}
