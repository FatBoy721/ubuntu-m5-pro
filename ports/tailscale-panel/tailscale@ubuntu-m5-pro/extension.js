// Tailscale: Omarchy's omarchy.tailscale bar widget (MIT), rebuilt for GNOME
// Shell. Left click opens the keyboard-driven panel, right click toggles
// Tailscale, middle click refreshes. Needs the tailscale CLI and
// `sudo tailscale set --operator=$USER` once, so no command needs sudo.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Model from './model.js';

const {T} = Model;
const UUID = 'tailscale@ubuntu-m5-pro';
const REFRESH_SECONDS = 30;     // Omarchy refreshIntervalSec default
const POLL_TIMEOUT_SECONDS = 15; // Omarchy pollWatchdog
const PULSE_MS = 420;           // Omarchy's busy pulse: 1.0 <-> 0.45, 420 ms each way
const PULSE_LOW = 115;          // 0.45 * 255
const SPIN_MS = 900;            // exit-node glyph rotation
const PHRASE_MS = 2800;
const KNOB_TRAVEL = 20;         // track 42 - 2 * inset 3 - knob 16
const RECENT_FILE = GLib.build_filenamev([GLib.get_user_state_dir(), UUID, 'recent-mullvad.json']);

function isMissingBinary(e) {
    try {
        if (e instanceof GLib.Error && e.matches(GLib.SpawnError, GLib.SpawnError.NOENT))
            return true;
    } catch (_e) {
        // fall through to the message check
    }
    return /No such file|not found/i.test(String(e?.message || e));
}

function run(argv, timeoutSeconds = 0) {
    return new Promise(resolve => {
        let proc;
        try {
            proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (e) {
            resolve({ok: false, status: -1, out: '', err: String(e.message || e), missing: isMissingBinary(e)});
            return;
        }
        // A tailscale call can hang on a flapping network; reap it so the
        // next poll starts clean (Omarchy's pollWatchdog).
        let watchdog = 0;
        if (timeoutSeconds > 0) {
            watchdog = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, timeoutSeconds, () => {
                watchdog = 0;
                proc.force_exit();
                return GLib.SOURCE_REMOVE;
            });
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            if (watchdog)
                GLib.source_remove(watchdog);
            try {
                const [, out, err] = p.communicate_utf8_finish(res);
                resolve({
                    ok: p.get_successful(), status: p.get_if_exited() ? p.get_exit_status() : -1,
                    out: out || '', err: err || '', missing: false,
                });
            } catch (e) {
                resolve({ok: false, status: -1, out: '', err: String(e.message || e), missing: false});
            }
        });
    });
}

function setPseudo(actor, name, on) {
    if (on)
        actor.add_style_pseudo_class(name);
    else
        actor.remove_style_pseudo_class(name);
}

// Looping busy animations. ease() on an unmapped actor finishes at once, so
// only start the loop while mapped, and restart it whenever it gets mapped.
function setLoop(actor, kind) {
    actor._tsLoop = kind;
    if (!actor._tsLoopWatch) {
        actor._tsLoopWatch = true;
        actor.connect('notify::mapped', () => applyLoop(actor));
    }
    applyLoop(actor);
}

function applyLoop(actor) {
    actor.remove_transition('opacity');
    actor.remove_transition('rotation-angle-z');
    actor.opacity = actor._tsLoop === 'pulse' ? PULSE_LOW : 255;
    actor.rotation_angle_z = 0;
    if (!actor._tsLoop || !actor.mapped)
        return;
    if (actor._tsLoop === 'pulse') {
        actor.ease({
            opacity: 255, duration: PULSE_MS, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            repeatCount: -1, autoReverse: true,
        });
    } else {
        actor.set_pivot_point(0.5, 0.5);
        actor.ease({
            rotation_angle_z: 360, duration: SPIN_MS, mode: Clutter.AnimationMode.LINEAR,
            repeatCount: -1,
        });
    }
}

// The Tailscale mark: 3x3 dot grid, middle row + bottom-middle lit.
const LIT = [false, false, false, true, true, true, false, true, false];

function drawMark(area, state) {
    const cr = area.get_context();
    const [w, h] = area.get_surface_size();
    const fg = area.get_theme_node().get_foreground_color();
    const r = fg.red / 255, g = fg.green / 255, b = fg.blue / 255;
    const size = Math.min(w, h);
    const ox = (w - size) / 2, oy = (h - size) / 2;
    const dot = Math.max(2, size * 0.24);
    const pos = [0, (size - dot) / 2, size - dot];
    const base = state.active || state.needsLogin ? 1.0 : 0.55;

    for (let i = 0; i < 9; i++) {
        const x = ox + pos[i % 3] + dot / 2, y = oy + pos[Math.floor(i / 3)] + dot / 2;
        cr.setSourceRGBA(r, g, b, (LIT[i] ? 1.0 : 0.24) * base);
        cr.arc(x, y, dot / 2, 0, 2 * Math.PI);
        cr.fill();
    }
    if (!state.active && !state.needsLogin) {     // crossed: -45 deg slash
        cr.setSourceRGBA(r, g, b, 1.0);
        cr.setLineWidth(Math.max(2, size * 0.14));
        cr.setLineCap(1);                          // ROUND
        const pad = size * -0.11;
        cr.moveTo(ox + pad, oy + size - pad);
        cr.lineTo(ox + size - pad, oy + pad);
        cr.stroke();
    }
    if (state.needsLogin) {                        // red "!" badge, bottom right
        const d = Math.max(7, size * 0.42), cx = ox + size - d / 2, cy = oy + size - d / 2;
        cr.setSourceRGBA(0.12, 0.12, 0.18, 1);
        cr.arc(cx, cy, d / 2 + 1, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGBA(0.953, 0.545, 0.659, 1);  // #f38ba8
        cr.arc(cx, cy, d / 2, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGBA(0.12, 0.12, 0.18, 1);
        cr.rectangle(cx - d * 0.07, cy - d * 0.3, d * 0.14, d * 0.36);
        cr.fill();
        cr.rectangle(cx - d * 0.07, cy + d * 0.14, d * 0.14, d * 0.14);
        cr.fill();
    }
    cr.$dispose();
}

// ---------------------------------------------------------------- service
// Port of Omarchy's Service.qml: runs the tailscale CLI and keeps state.
class TailscaleService {
    constructor(onChange, onBusy) {
        this._onChange = onChange;
        this._onBusy = onBusy;
        this._timers = {};
        this._inflight = 0;
        this._destroyed = false;

        this.installed = true;
        this.running = false;
        this.needsLogin = false;
        this._desired = -1;           // -1 follow the backend, 0 off, 1 on (optimistic flip)
        this.backendState = 'Unknown';
        this.statusText = 'Checking…';
        this.selfName = '';
        this.selfDnsName = '';
        this.selfIp = '';
        this.selfUserId = '';
        this.fileSharing = false;
        this.authUrl = '';
        this.peers = [];
        this.tailnetExitNodes = [];
        this.mullvadExitNodes = [];
        this.mullvadRegions = [];
        this.accounts = [];
        this.selectedAccountId = '';
        this.selectedAccountLabel = '';
        this.switchingAccountId = '';
        this.renamingAccountId = '';
        this.settingExitNodeId = '';
        this.accountsAccessDenied = false;
        this.actionStatus = '';
        this.lastError = '';
        this.peersWanted = false;
        this.peersLoaded = false;
        this._lastAccountsRefreshMs = 0;
    }

    get active() {
        return this._desired === -1 ? this.running : this._desired === 1;
    }

    get busy() {
        return this._inflight > 0;
    }

    start() {
        this.refresh();
        this._timeout('refresh', REFRESH_SECONDS * 1000, () => {
            this.refresh();
            return GLib.SOURCE_CONTINUE;
        });
        // Right after login tailscaled may not be up yet: poll every 2 s
        // until it runs, for at most ~30 s (Omarchy's startupRamp).
        let ticks = 0;
        this._timeout('ramp', 2000, () => {
            ticks++;
            if (this.running || ticks >= 15) {
                delete this._timers.ramp;
                return GLib.SOURCE_REMOVE;
            }
            this.refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    destroy() {
        this._destroyed = true;
        for (const id of Object.values(this._timers))
            GLib.source_remove(id);
        this._timers = {};
    }

    _timeout(name, ms, fn) {
        this._clear(name);
        this._timers[name] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, fn);
    }

    _clear(name) {
        if (this._timers[name]) {
            GLib.source_remove(this._timers[name]);
            delete this._timers[name];
        }
    }

    _once(name, ms, fn) {
        this._timeout(name, ms, () => {
            delete this._timers[name];
            fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    _emit() {
        if (!this._destroyed)
            this._onChange();
    }

    _busyDelta(delta) {
        this._inflight = Math.max(0, this._inflight + delta);
        if (!this._destroyed)
            this._onBusy();
    }

    async _run(argv, timeoutSeconds = 0) {
        this._busyDelta(1);
        try {
            return await run(argv, timeoutSeconds);
        } finally {
            this._busyDelta(-1);
        }
    }

    // ---- status ----
    async refresh(forceAccounts = false, fullPeers = false) {
        if (this._refreshing) {
            // Run once more when the current check ends.
            this._again = true;
            this._againAccounts = this._againAccounts || forceAccounts;
            this._againFull = this._againFull || fullPeers;
            return;
        }
        this._refreshing = true;
        try {
            await this._refreshOnce(forceAccounts, fullPeers);
        } catch (e) {
            console.error(`${UUID}: ${e}\n${e?.stack || ''}`);
        } finally {
            this._refreshing = false;
        }
        if (this._destroyed)
            return;
        if (this._again) {
            const accounts = this._againAccounts, full = this._againFull;
            this._again = this._againAccounts = this._againFull = false;
            this.refresh(accounts, full);
        }
    }

    async _refreshOnce(forceAccounts, fullPeers) {
        // The bar icon only needs Self/BackendState; fetch peers, exit nodes
        // and connections only while the panel is open.
        const full = fullPeers || this.peersWanted;
        const now = Date.now();
        const wantAccounts = forceAccounts ||
            (full && (this.accounts.length === 0 || now - this._lastAccountsRefreshMs > 60000));
        if (wantAccounts)
            this._lastAccountsRefreshMs = now;

        const [status, exitList, accounts] = await Promise.all([
            this._run(full ? ['tailscale', 'status', '--json']
                : ['tailscale', 'status', '--json', '--peers=false'], POLL_TIMEOUT_SECONDS),
            full ? this._run(['tailscale', 'exit-node', 'list'], POLL_TIMEOUT_SECONDS) : null,
            wantAccounts ? this._run(['tailscale', 'switch', '--list', '--json'], POLL_TIMEOUT_SECONDS) : null,
        ]);
        if (this._destroyed)
            return;

        if (status.missing) {
            this.installed = false;
            this._resetUnavailable('Not installed');
            this._emit();
            return;
        }
        this.installed = true;
        if (status.ok) {
            this._applyStatus(status.out, full);
        } else {
            this._resetUnavailable('Disconnected');
            this.lastError = status.err.trim();
        }
        if (exitList)
            this._applyMullvad(exitList.ok ? exitList.out : '');
        if (accounts)
            this._applyAccounts(accounts);
        this._emit();
    }

    _resetUnavailable(message) {
        this.running = false;
        this.needsLogin = false;
        this._desired = -1;
        this.backendState = 'Unavailable';
        this.statusText = message;
        this.selfName = '';
        this.selfDnsName = '';
        this.selfIp = '';
        this.selfUserId = '';
        this.fileSharing = false;
        this.authUrl = '';
        this.peers = [];
        this.tailnetExitNodes = [];
        this.peersLoaded = false;
        this.mullvadExitNodes = [];
        this.mullvadRegions = [];
        this.accounts = [];
        this.selectedAccountId = '';
        this.selectedAccountLabel = '';
        this.switchingAccountId = '';
        this.renamingAccountId = '';
        this.settingExitNodeId = '';
        this.accountsAccessDenied = false;
    }

    _applyStatus(raw, full) {
        const parsed = Model.parseStatus(raw);
        if (!parsed.ok) {
            this._resetUnavailable(parsed.message || 'Status error');
            this.lastError = T.statusParseFailed;
            return;
        }
        if (parsed.unavailable) {
            this._resetUnavailable(parsed.message || 'Disconnected');
            return;
        }
        this.backendState = parsed.backendState;
        this.running = parsed.running;
        // Reality caught up with the pending toggle: stop overriding.
        if (this._desired !== -1 && this.running === (this._desired === 1))
            this._desired = -1;
        this.needsLogin = parsed.needsLogin;
        this.authUrl = parsed.authUrl;
        if (this.needsLogin && this._loginInProgress && !this._loginUrlOpened &&
            this.authUrl !== '' && this.authUrl !== this._preLoginAuthUrl)
            this._openAuthUrlFrom(this.authUrl, false);
        this.selfName = parsed.selfName;
        this.selfDnsName = parsed.selfDnsName;
        this.selfIp = parsed.selfIp;
        this.selfUserId = parsed.selfUserId;
        this.fileSharing = parsed.fileSharing;
        // A light poll carries no peers: keep the last full list while running.
        if (full) {
            this.peers = parsed.running ? parsed.peers : [];
            this.tailnetExitNodes = parsed.running ? parsed.exitNodes : [];
            this.peersLoaded = parsed.running;
        } else if (!parsed.running) {
            this.peers = [];
            this.tailnetExitNodes = [];
            this.peersLoaded = false;
        }
        if (this.needsLogin) {
            this.statusText = 'Needs login';
        } else if (this.running) {
            this.statusText = 'Connected';
            this._loginInProgress = false;
            this._loginUrlOpened = false;
            this._preLoginAuthUrl = '';
            this._clear('login');
        } else if (this.backendState === 'Stopped') {
            this.statusText = 'Disconnected';
        } else {
            this.statusText = this.backendState;
        }
        this.lastError = '';
    }

    _applyMullvad(raw) {
        this.mullvadExitNodes = Model.parseExitNodeList(raw);
        this.mullvadRegions = this.running ? Model.mullvadRegionOptions(this.mullvadExitNodes) : [];
    }

    _applyAccounts(r) {
        if (r.ok) {
            const parsed = Model.parseAccounts(r.out);
            this.accounts = parsed.accounts;
            this.selectedAccountId = parsed.selectedAccountId;
            this.selectedAccountLabel = parsed.selectedAccountLabel;
            this.accountsAccessDenied = false;
            return;
        }
        this.accounts = [];
        this.selectedAccountId = '';
        this.selectedAccountLabel = '';
        if (/profiles access denied/i.test(`${r.err}\n${r.out}`)) {
            this.accountsAccessDenied = true;
            this.lastError = T.authorizeToShowConnections;
        } else {
            this.lastError = Model.elideStatus(r.err || r.out || T.listConnectionsFailed);
        }
    }

    // ---- actions ----
    _fail(r, fallback) {
        this.lastError = Model.elideStatus(r.err || r.out || fallback);
        this.actionStatus = this.lastError;
        this._once('actionStatus', 2200, () => {
            this.actionStatus = '';
            this._emit();
        });
    }

    _delayedRefresh() {
        this._once('delayed', 600, () => this.refresh());
    }

    // After a toggle, poll every second for up to 15 s until the backend
    // reaches the state we asked for.
    _pollUntilSettled() {
        let tries = 15;
        this._timeout('settle', 1000, () => {
            this.refresh();
            if (--tries <= 0 || this._desired === -1) {
                delete this._timers.settle;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    toggleTailscale() {
        if (!this.installed)
            return;
        if (this.active)
            this.down();
        else
            this.loginOrUp();
    }

    async down() {
        if (this._actionRunning)
            return;
        this._desired = 0;
        this._actionRunning = true;
        this._emit();
        let r;
        try {
            r = await this._run(['tailscale', 'down']);
        } finally {
            this._actionRunning = false;
        }
        if (this._destroyed)
            return;
        if (!r.ok) {
            this._desired = -1;
            this._fail(r, T.commandFailed);
        } else {
            this.lastError = '';
            this.actionStatus = '';
        }
        this._emit();
        this._delayedRefresh();
        this._pollUntilSettled();
    }

    loginOrUp() {
        if (!this.installed || this._loginRunning)
            return;
        this._desired = -1;
        const plan = Model.loginPlan(this.needsLogin, this.authUrl);
        if (plan.authUrl !== '') {
            this._loginUrlOpened = false;
            this._openAuthUrlFrom(plan.authUrl, true);
            this._emit();
            return;
        }
        if (this.needsLogin)
            this.actionStatus = T.startingLogin;
        else
            this._desired = 1;
        this._loginInProgress = this.needsLogin;
        this._loginUrlOpened = false;
        this._preLoginAuthUrl = this.authUrl;
        if (this.needsLogin) {
            this._once('login', 10000, () => {
                if (!this._loginInProgress || this._loginUrlOpened)
                    return;
                if (!this._openAuthUrlFrom(this.authUrl, true)) {
                    this._loginInProgress = false;
                    this.actionStatus = T.loginLinkUnavailable;
                    this._emit();
                }
            });
        }
        this._emit();
        this._startLogin(plan.command);
    }

    // `tailscale up` prints the login URL and waits; open it as it appears.
    _startLogin(argv) {
        let proc;
        try {
            proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        } catch (e) {
            this._desired = -1;
            this._loginInProgress = false;
            this._fail({err: String(e.message || e), out: ''}, T.upFailed);
            this._emit();
            return;
        }
        this._loginRunning = true;
        this._busyDelta(1);
        let output = '';
        const stream = new Gio.DataInputStream({base_stream: proc.get_stdout_pipe()});
        const finish = () => {
            proc.wait_async(null, (p, res) => {
                try {
                    p.wait_finish(res);
                } catch (_e) {
                    // exit status below still tells us what happened
                }
                this._loginRunning = false;
                this._busyDelta(-1);
                if (this._destroyed)
                    return;
                const opened = this._openAuthUrlFrom(output, true);
                if (!p.get_successful() && !opened) {
                    this._desired = -1;
                    this._loginInProgress = false;
                    this._fail({err: output, out: ''}, T.upFailed);
                } else if (!opened) {
                    this.lastError = '';
                    this.actionStatus = '';
                }
                this._emit();
                this._delayedRefresh();
                this._pollUntilSettled();
            });
        };
        const readLine = () => stream.read_line_async(GLib.PRIORITY_DEFAULT, null, (s, res) => {
            let line = null;
            try {
                [line] = s.read_line_finish_utf8(res);
            } catch (_e) {
                line = null;
            }
            if (line === null) {
                finish();
                return;
            }
            output += `${line}\n`;
            if (this._loginInProgress && !this._loginUrlOpened && !this._destroyed)
                this._openAuthUrlFrom(line, false);
            readLine();
        });
        readLine();
    }

    _openAuthUrlFrom(text, allowFallback) {
        if (this._loginUrlOpened)
            return true;
        const url = Model.firstUrl(text) || (allowFallback ? this.authUrl : '');
        if (url === '')
            return false;
        // Turning on needed browser auth: stop pretending we are up.
        this._desired = -1;
        this._loginUrlOpened = true;
        this._loginInProgress = false;
        this._clear('login');
        try {
            Gio.app_info_launch_default_for_uri(url, global.create_app_launch_context(0, -1));
        } catch (e) {
            console.error(`${UUID}: cannot open ${url}: ${e}`);
        }
        return true;
    }

    async switchAccount(id) {
        const accountId = String(id || '');
        // Never race a rename (its temporary switch) or an exit-node change.
        if (!this.installed || accountId === '' || accountId === this.selectedAccountId ||
            this.switchingAccountId || this.renamingAccountId || this.settingExitNodeId)
            return;
        this.switchingAccountId = accountId;
        this._emit();
        const r = await this._run(['tailscale', 'switch', accountId]);
        if (this._destroyed)
            return;
        if (!r.ok) {
            this._fail(r, T.switchFailed);
        } else {
            this.lastError = '';
            this.actionStatus = '';
            this._lastAccountsRefreshMs = 0;
            // Optimistic, so a rename right after takes the in-place path.
            this.selectedAccountId = accountId;
        }
        this.switchingAccountId = '';
        this._emit();
        this._delayedRefresh();
    }

    async renameAccount(id, nickname) {
        if (!this.installed || this.renamingAccountId || this.switchingAccountId || this.settingExitNodeId)
            return;
        const plan = Model.renamePlan(id, this.selectedAccountId, nickname);
        if (!plan)
            return;
        this.renamingAccountId = String(id || '');
        this._emit();
        const r = await this._run(plan.command);
        if (this._destroyed)
            return;
        if (!r.ok) {
            this._fail(r, T.renameFailed);
        } else {
            this.lastError = '';
            this.actionStatus = '';
            this._lastAccountsRefreshMs = 0;
        }
        this.renamingAccountId = '';
        this._emit();
        this._delayedRefresh();
    }

    async setExitNode(peer) {
        if (!this.installed || !this.running || !peer ||
            this.settingExitNodeId || this.renamingAccountId || this.switchingAccountId)
            return;
        const isActive = peer.ExitNode === true;
        const target = isActive ? '' : Model.exitNodeTarget(peer);
        if (!isActive && target === '')
            return;
        this.settingExitNodeId = String(peer.id || '');
        this._emit();
        const r = await this._run(['tailscale', 'set', `--exit-node=${target}`]);
        if (this._destroyed)
            return;
        if (!r.ok) {
            this._fail(r, T.exitNodeFailed);
        } else {
            this.lastError = '';
            this.actionStatus = '';
        }
        this.settingExitNodeId = '';
        this._emit();
        this._delayedRefresh();
    }

    copyToClipboard(value) {
        const text = String(value || '');
        if (text !== '')
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
    }

    copyPeerIp(peer) {
        if (peer)
            this.copyToClipboard(Model.filterIPv4(peer.TailscaleIPs || [])[0] || '');
    }

    copyPeerName(peer) {
        if (peer)
            this.copyToClipboard(Model.displayHostName(peer.HostName, peer.DNSName));
    }

    copyPeerDnsName(peer) {
        if (peer)
            this.copyToClipboard(Model.cleanDnsName(peer.DNSName));
    }

    canSendFiles(peer) {
        if (!this.fileSharing || !this.running || !peer)
            return false;
        return Model.isTaildropTarget(peer, this.selfUserId);
    }

    // omarchy-tailscale-send: pick files, `tailscale file cp`, notify.
    async sendFile(peer) {
        if (!this.canSendFiles(peer))
            return;
        const machine = Model.peerAddress(peer);
        if (machine === '')
            return;
        const name = machine.split('.')[0];
        const pick = await run(['zenity', '--file-selection', '--multiple', '--separator=\n',
            `--title=${Model.fmt(T.sendToTitle, name)}`]);
        if (this._destroyed)
            return;
        const files = pick.out.split('\n').filter(f => f !== '');
        if (!pick.ok) {
            // zenity exits 1 when cancelled; anything else means it never opened.
            if (pick.status !== 1)
                Main.notify(Model.fmt(T.sendFailed, name), T.chooserClosed);
            return;
        }
        if (files.length === 0)
            return;
        const what = files.length === 1 ? GLib.path_get_basename(files[0])
            : Model.fmt(T.fileCountOther, files.length);
        const r = await this._run(['tailscale', 'file', 'cp', '--update-interval=0', '--', ...files, `${machine}:`]);
        if (this._destroyed)
            return;
        if (r.ok)
            Main.notify(Model.fmt(T.sent, name), what);
        else
            Main.notify(Model.fmt(T.sendFailed, name), (r.err || r.out).trim() || T.transferFailed);
    }
}

// ---------------------------------------------------------------- panel
// Port of Omarchy's Panel.qml: hero, connections, exit nodes, machines.
function label(text, styleClass) {
    return new St.Label({text, style_class: styleClass, y_align: Clutter.ActorAlign.CENTER});
}

// Yaru has every name used here; plain Adwaita lacks these two.
const ICON_FALLBACK = {
    'laptop-symbolic': 'computer-symbolic',
    'globe-symbolic': 'network-server-symbolic',
};

function icon(name, styleClass) {
    return new St.Icon({
        icon_name: name, fallback_icon_name: ICON_FALLBACK[name] ?? 'image-missing',
        style_class: styleClass, y_align: Clutter.ActorAlign.CENTER,
    });
}

function vbox(styleClass, props = {}) {
    return new St.BoxLayout({style_class: styleClass, orientation: Clutter.Orientation.VERTICAL, ...props});
}

function hbox(styleClass, props = {}) {
    return new St.BoxLayout({style_class: styleClass, ...props});
}

class TailscalePanel {
    constructor(service, indicator) {
        this._svc = service;
        this._indicator = indicator;
        this._timers = {};

        this._focusSection = 'header';
        this._accountIndex = 0;
        this._peerIndex = 0;
        this._exitNodeIndex = 0;
        this._mullvadRegionIndex = 0;
        this._cursorActive = false;
        this._copyPeerId = '';
        this._copyIndex = 0;
        this._mullvadPickerOpen = false;
        this._mullvadQuery = '';
        this._peerQuery = '';
        this._editingAccountId = '';
        this._editingDraft = '';
        this._phraseIndex = 0;
        this._recentMullvad = this._loadRecent();

        this._filteredPeers = [];
        this._exitNodes = [];
        this._filteredRegions = [];
        this._accountRows = [];
        this._exitRows = [];
        this._regionRows = [];
        this._peerRows = [];
        this._copyRows = [];
        this._sigs = {};

        this.actor = vbox('ts-panel', {reactive: true, can_focus: true});
        this.actor.connect('key-press-event', (_a, event) => this._onKeyPress(event));
        this._column = vbox('ts-column', {x_expand: true});
        this._scroll = new St.ScrollView({
            style_class: 'ts-scroll',
            child: this._column,
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
        });
        this.actor.add_child(this._scroll);

        this._buildHero();
        this._status = label('', 'ts-status');
        this._status.clutter_text.line_wrap = true;
        this._status.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._column.add_child(this._status);

        this._missing = label(T.notInstalled, 'ts-missing');
        this._missing.clutter_text.line_wrap = true;
        this._missing.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._column.add_child(this._missing);

        this._buildConnections();
        this._buildExitNodes();
        this._buildMachines();
        this.sync();
    }

    destroy() {
        this._destroyed = true;
        for (const id of Object.values(this._timers))
            GLib.source_remove(id);
        this._timers = {};
    }

    _later(name, ms, fn) {
        if (this._timers[name])
            GLib.source_remove(this._timers[name]);
        this._timers[name] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            delete this._timers[name];
            if (!this._destroyed)
                fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---- building ----
    _buildHero() {
        this._hero = hbox('ts-hero', {x_expand: true});
        this._heroIcon = new St.DrawingArea({style_class: 'ts-hero-icon', y_align: Clutter.ActorAlign.CENTER});
        this._heroIcon.connect('repaint', a => drawMark(a, {active: this._svc.active, needsLogin: this._svc.needsLogin}));
        const labels = vbox('ts-hero-labels', {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._heroTitle = label('Tailscale', 'ts-hero-title');
        this._heroMeta = label('', 'ts-hero-meta');
        labels.add_child(this._heroTitle);
        labels.add_child(this._heroMeta);

        // Compact on/off switch, the header's only cursor target.
        this._switch = new St.Button({style_class: 'ts-switch', y_align: Clutter.ActorAlign.CENTER, can_focus: false, track_hover: true});
        this._track = hbox('ts-switch-track');
        this._knob = new St.Widget({style_class: 'ts-switch-knob', y_align: Clutter.ActorAlign.CENTER});
        this._track.add_child(this._knob);
        this._switch.set_child(this._track);
        this._switch.connect('clicked', () => {
            if (!this._svc.busy)
                this._svc.toggleTailscale();
        });
        this._switch.connect('notify::hover', () => {
            if (this._switch.hover)
                this._setCursor('header', 0);
        });

        this._hero.add_child(this._heroIcon);
        this._hero.add_child(labels);
        this._hero.add_child(this._switch);
        this._column.add_child(this._hero);
    }

    _section(title) {
        const sep = new St.Widget({style_class: 'ts-separator', x_expand: true});
        const box = vbox('ts-section', {x_expand: true});
        const header = label(title, 'ts-section-header');
        box.add_child(header);
        this._column.add_child(sep);
        this._column.add_child(box);
        return {sep, box, header};
    }

    _buildConnections() {
        this._conn = this._section(T.connections);
        this._accountBox = vbox('ts-list ts-account-list', {x_expand: true});
        this._conn.box.add_child(this._accountBox);
    }

    _buildExitNodes() {
        this._exit = this._section(T.exitNodes);
        this._exitBox = vbox('ts-list', {x_expand: true});
        this._exit.box.add_child(this._exitBox);

        this._picker = vbox('ts-list', {x_expand: true});
        this._mullvadSearch = new St.Entry({style_class: 'ts-entry', hint_text: T.searchRegions, can_focus: true, x_expand: true});
        this._mullvadSearch.clutter_text.connect('text-changed', () => {
            this._mullvadQuery = this._mullvadSearch.get_text();
            this._mullvadRegionIndex = 0;
            this.sync();
        });
        this._mullvadSearch.clutter_text.connect('activate', () => this._activateMullvadRegionCursor());
        this._mullvadSearch.clutter_text.connect('key-press-event', (_a, event) => {
            const sym = event.get_key_symbol();
            if (sym === Clutter.KEY_Down) {
                this._moveMullvadRegionCursor(1);
                return Clutter.EVENT_STOP;
            }
            if (sym === Clutter.KEY_Up) {
                this._moveMullvadRegionCursor(-1);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._noRegions = label(T.noRegions, 'ts-empty ts-small');
        this._noRegions.x_align = Clutter.ActorAlign.CENTER;
        this._regionBox = vbox('ts-list', {x_expand: true});
        this._picker.add_child(this._mullvadSearch);
        this._picker.add_child(this._noRegions);
        this._picker.add_child(this._regionBox);
        this._exitBox.add_child(this._picker);
    }

    _buildMachines() {
        this._mach = this._section(T.machines);
        this._peerSearch = new St.Entry({style_class: 'ts-entry', hint_text: T.searchMachines, can_focus: true, x_expand: true});
        this._peerSearch.clutter_text.connect('text-changed', () => {
            this._peerQuery = this._peerSearch.get_text();
            this._peerIndex = 0;
            this.sync();
            this._scrollToActor(this._peerSearch);
        });
        this._peerSearch.clutter_text.connect('activate', () => {
            this._setCursor('peers', 0, true);
            this.actor.grab_key_focus();
        });
        this._peerSearch.clutter_text.connect('key-press-event', (_a, event) => {
            const sym = event.get_key_symbol();
            if (sym === Clutter.KEY_Down) {
                this._setCursor('peers', 0, true);
                this.actor.grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            if (sym === Clutter.KEY_Up) {
                this.actor.grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._noMachines = label(T.noMachines, 'ts-empty');
        this._loadingMachines = label(T.loadingMachines, 'ts-empty');
        this._noMatch = label(T.noMatchingMachines, 'ts-empty ts-small');
        for (const l of [this._noMachines, this._loadingMachines, this._noMatch])
            l.x_align = Clutter.ActorAlign.CENTER;
        this._peerBox = vbox('ts-list', {x_expand: true});
        for (const a of [this._peerSearch, this._noMachines, this._loadingMachines, this._noMatch, this._peerBox])
            this._mach.box.add_child(a);
    }

    // A row: hover moves the panel cursor, the main area is one button, and
    // inline action buttons sit beside it (never nested inside it).
    _row(styleClass, onHover, onClick) {
        const row = hbox(`ts-row ${styleClass}`, {reactive: true, track_hover: true, x_expand: true});
        const main = new St.Button({style_class: 'ts-row-main', x_expand: true, can_focus: false, track_hover: true});
        const inner = hbox('ts-row-inner', {x_expand: true});
        main.set_child(inner);
        row.add_child(main);
        row.connect('notify::hover', () => {
            if (row.hover && !this._copyPeerId)
                onHover();
            this._paint();
        });
        main.connect('clicked', () => {
            // Like Omarchy's modal copy popup: a click elsewhere only closes it.
            if (this._copyPeerId) {
                this._closeCopyMenu();
                return;
            }
            onClick();
        });
        return {row, main, inner};
    }

    _actionButton(iconName, onClick) {
        const button = new St.Button({
            style_class: 'ts-action', can_focus: false, track_hover: true, y_align: Clutter.ActorAlign.CENTER,
            child: icon(iconName, 'ts-action-icon'),
        });
        button.connect('clicked', () => {
            if (this._copyPeerId && button._tsKeepCopy !== true) {
                this._closeCopyMenu();
                return;
            }
            onClick();
        });
        return button;
    }

    _rebuildAccounts() {
        this._rebuilding = true;
        this._accountBox.destroy_all_children();
        this._accountRows = [];
        this._svc.accounts.forEach((account, index) => {
            const id = String(account.id || '');
            const selected = account.selected === true;
            const switching = this._svc.switchingAccountId === id;
            const renameInFlight = this._svc.renamingAccountId === id;
            const renaming = this._editingAccountId === id;
            const text = Model.accountLabel(account);
            const {row, main, inner} = this._row('ts-account-row',
                () => this._setCursor('accounts', index),
                () => {
                    if (!renaming && !this._svc.switchingAccountId && !this._svc.renamingAccountId)
                        this._svc.switchAccount(id);
                });
            const glyph = icon('avatar-default-symbolic', 'ts-glyph');
            setPseudo(glyph, 'on', selected || switching);
            inner.add_child(glyph);
            setLoop(glyph, switching || renameInFlight ? 'pulse' : null);

            let entry = null;
            if (renaming) {
                main.x_expand = false;
                entry = new St.Entry({style_class: 'ts-entry ts-rename-entry', can_focus: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
                entry.set_text(this._editingDraft);
                entry.clutter_text.connect('text-changed', () => {
                    this._editingDraft = entry.get_text();
                });
                entry.clutter_text.connect('activate', () => this._finishRename(true));
                entry.clutter_text.connect('key-focus-out', () => {
                    if (!this._rebuilding && this._editingAccountId === id)
                        this._finishRename(false);
                });
                row.add_child(entry);
            } else {
                const name = label(text, selected ? 'ts-name ts-bold' : 'ts-name');
                name.x_expand = true;
                inner.add_child(name);
            }

            const pen = this._actionButton('document-edit-symbolic', () => this._beginRename(index));
            pen.visible = !renaming && !switching;
            row.add_child(pen);
            this._accountBox.add_child(row);
            this._accountRows.push({row, pen, entry, account});
        });
        this._rebuilding = false;
        const editing = this._accountRows.find(r => r.entry);
        if (editing) {
            editing.entry.clutter_text.grab_key_focus();
            editing.entry.clutter_text.set_selection(0, -1);
        }
    }

    _rebuildExitNodes() {
        for (const r of this._exitRows)
            r.row.destroy();
        this._exitRows = [];
        this._exitNodes.forEach((peer, index) => {
            const add = peer.AddMullvad === true;
            const isActive = peer.ExitNode === true;
            const setting = this._svc.settingExitNodeId === String(peer.id || '');
            const {row, inner} = this._row('ts-exit-row',
                () => this._setCursor('exitNodes', index),
                () => this._chooseExitNode(peer));
            let glyph;
            if (add)
                glyph = label('+', 'ts-glyph ts-glyph-text');
            else
                glyph = icon(peer.Mullvad === true ? 'network-vpn-symbolic' : 'globe-symbolic', 'ts-glyph');
            setPseudo(glyph, 'on', isActive || setting || add);
            inner.add_child(glyph);
            setLoop(glyph, setting ? 'spin' : null);
            const name = label(String(peer.DisplayName || peer.HostName || T.unknown), isActive ? 'ts-name ts-bold' : 'ts-name');
            name.x_expand = true;
            inner.add_child(name);
            this._exitBox.insert_child_below(row, this._picker);
            this._exitRows.push({row, peer, add, isActive, setting});
        });
    }

    _rebuildRegions() {
        this._regionBox.destroy_all_children();
        this._regionRows = [];
        this._filteredRegions.forEach((peer, index) => {
            const isActive = peer.ExitNode === true;
            const setting = this._svc.settingExitNodeId === String(peer.id || '');
            const {row, inner} = this._row('ts-region-row',
                () => {
                    this._mullvadRegionIndex = index;
                },
                () => this._chooseExitNode(peer));
            const glyph = icon('network-vpn-symbolic', 'ts-glyph');
            inner.add_child(glyph);
            const col = vbox('ts-row-text', {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            col.add_child(label(Model.mullvadRegionTitle(peer), isActive ? 'ts-name ts-bold' : 'ts-name'));
            const detail = Model.mullvadRegionSubtitle(peer);
            if (detail !== '')
                col.add_child(label(detail, 'ts-sub'));
            inner.add_child(col);
            this._regionBox.add_child(row);
            this._regionRows.push({row, glyph, isActive, setting});
        });
    }

    _rebuildPeers() {
        this._peerBox.destroy_all_children();
        this._peerRows = [];
        this._copyRows = [];
        this._copyBox = null;
        this._filteredPeers.forEach((peer, index) => {
            const {row, inner} = this._row('ts-peer-row',
                () => this._setCursor('peers', index),
                () => {
                    this._setCursor('peers', index);
                    this._openCopyMenu(peer);
                });
            inner.add_child(icon(Model.osIconName(peer.OS), 'ts-os-icon'));
            const col = vbox('ts-row-text', {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            col.add_child(label(String(peer.DisplayName || peer.HostName || T.unknown), 'ts-name'));
            const ip = peer.TailscaleIPs?.length > 0 ? String(peer.TailscaleIPs[0]) : '';
            col.add_child(label([ip, peer.DNSName || ''].filter(s => s !== '').join(' · '), 'ts-sub'));
            inner.add_child(col);
            if (this._svc.canSendFiles(peer))
                row.add_child(this._actionButton('document-send-symbolic', () => this._sendPeerFile(peer)));
            const copy = this._actionButton('edit-copy-symbolic', () => {
                if (this._copyPeerId === String(peer.id)) {
                    this._closeCopyMenu();
                    return;
                }
                this._setCursor('peers', index);
                this._openCopyMenu(peer);
            });
            copy._tsKeepCopy = true;
            row.add_child(copy);
            this._peerBox.add_child(row);
            this._peerRows.push({row, peer});
        });
        if (this._copyPeerId) {
            const peer = this._filteredPeers.find(p => String(p.id) === this._copyPeerId);
            if (peer)
                this._buildCopyMenu(peer);
            else
                this._copyPeerId = '';
        }
    }

    // ---- copy menu (Omarchy's shared copy popup, shown under the row) ----
    _openCopyMenu(peer) {
        if (!peer || Model.copyOptionsFor(peer).length === 0)
            return;
        if (this._copyPeerId !== String(peer.id))
            this._copyIndex = 0;
        this._copyPeerId = String(peer.id);
        this._buildCopyMenu(peer);
        this._paint();
    }

    _buildCopyMenu(peer) {
        this._copyBox?.destroy();
        this._copyRows = [];
        const options = Model.copyOptionsFor(peer);
        this._copyIndex = Math.max(0, Math.min(this._copyIndex, options.length - 1));
        const box = vbox('ts-copy-menu', {x_align: Clutter.ActorAlign.END});
        options.forEach((option, index) => {
            const choice = new St.Button({style_class: 'ts-copy-choice', can_focus: false, x_expand: true, track_hover: true});
            const inner = hbox('ts-copy-inner', {x_expand: true});
            const text = label(option.label, 'ts-name');
            text.x_expand = true;
            inner.add_child(text);
            inner.add_child(icon('edit-copy-symbolic', 'ts-os-icon'));
            choice.set_child(inner);
            choice.connect('notify::hover', () => {
                if (choice.hover) {
                    this._copyIndex = index;
                    this._paint();
                }
            });
            choice.connect('clicked', () => this._copyOption(option.kind));
            box.add_child(choice);
            this._copyRows.push(choice);
        });
        const rowIndex = this._peerRows.findIndex(r => String(r.peer.id) === String(peer.id));
        if (rowIndex === -1) {
            box.destroy();
            this._copyPeerId = '';
            return;
        }
        this._peerBox.insert_child_above(box, this._peerRows[rowIndex].row);
        this._copyBox = box;
        this._scrollToActor(box);
    }

    _closeCopyMenu() {
        this._copyPeerId = '';
        this._copyRows = [];
        this._copyBox?.destroy();
        this._copyBox = null;
        this._paint();
    }

    _copyOption(kind) {
        const peer = this._filteredPeers.find(p => String(p.id) === this._copyPeerId);
        if (peer) {
            if (kind === 'name')
                this._svc.copyPeerName(peer);
            else if (kind === 'dns')
                this._svc.copyPeerDnsName(peer);
            else if (kind === 'ipv6')
                this._svc.copyToClipboard(peer.TailscaleIPv6?.[0] || '');
            else if (kind === 'ip')
                this._svc.copyPeerIp(peer);
        }
        this._closeCopyMenu();
    }

    _copyCurrentOption() {
        const peer = this._filteredPeers.find(p => String(p.id) === this._copyPeerId);
        const options = Model.copyOptionsFor(peer);
        if (options.length === 0)
            return;
        this._copyIndex = Math.max(0, Math.min(this._copyIndex, options.length - 1));
        this._copyOption(options[this._copyIndex].kind);
    }

    // ---- sync ----
    sync() {
        if (this._destroyed)
            return;
        const svc = this._svc;
        const active = svc.active;

        // Hero
        this._heroTitle.text = svc.installed ? svc.selfName || 'Tailscale' : 'Tailscale';
        this._heroMeta.text = (active ? Model.PHRASES[this._phraseIndex % Model.PHRASES.length]
            : T.disconnectedMeta).toUpperCase();
        setPseudo(this._heroIcon, 'dim', !active);
        this._heroIcon.opacity = active ? 255 : 128;
        this._heroIcon.queue_repaint();
        this._switch.visible = svc.installed;
        this._switch.accessible_name = active ? T.turnOff : svc.needsLogin ? T.authorizeDevice : T.turnOn;
        this._setSwitch(active);
        this._syncPhraseTimer();

        // Status line and missing CLI
        const statusText = svc.actionStatus !== '' ? svc.actionStatus : svc.lastError;
        this._status.visible = statusText !== '';
        this._status.text = statusText;
        setPseudo(this._status, 'error', svc.lastError !== '' && svc.actionStatus === '');
        this._missing.visible = !svc.installed;

        // Connections
        const showConnections = svc.accounts.length > 1;
        this._conn.sep.visible = this._conn.box.visible = showConnections;
        this._maybeRebuild('accounts', [svc.accounts, svc.switchingAccountId, svc.renamingAccountId,
            this._editingAccountId], () => this._rebuildAccounts());

        // Exit nodes
        this._exitNodes = Model.displayExitNodes(svc.tailnetExitNodes, svc.mullvadRegions, this._recentMullvad);
        this._filteredRegions = Model.filterMullvadRegions(svc.mullvadRegions, this._mullvadQuery);
        const showExit = active && (this._exitNodes.length > 0 || svc.mullvadRegions.length > 0);
        this._exit.sep.visible = this._exit.box.visible = showExit;
        this._picker.visible = this._mullvadPickerOpen;
        this._noRegions.visible = this._filteredRegions.length === 0;
        this._maybeRebuild('exit', [this._exitNodes, svc.settingExitNodeId], () => this._rebuildExitNodes());
        this._maybeRebuild('regions', [this._filteredRegions, svc.settingExitNodeId], () => this._rebuildRegions());

        // Machines
        const showMachines = svc.installed && active;
        this._mach.sep.visible = this._mach.box.visible = showMachines;
        this._filteredPeers = Model.filterPeers(svc.peers, this._peerQuery);
        this._mach.header.text = Model.machinesHeader(svc.peers.length, this._filteredPeers.length, this._peerQuery);
        const searchVisible = svc.peers.length > 8;
        if (!searchVisible && this._peerSearch.get_text() !== '') {
            // A filter with no visible box would look like missing machines.
            this._peerSearch.set_text('');
            return; // text-changed re-entered sync()
        }
        this._peerSearch.visible = searchVisible;
        this._noMachines.visible = showMachines && svc.peersLoaded && svc.peers.length === 0;
        this._loadingMachines.visible = showMachines && !svc.peersLoaded && svc.peers.length === 0;
        this._noMatch.visible = svc.peers.length > 0 && this._filteredPeers.length === 0;
        this._peerBox.visible = active && this._filteredPeers.length > 0;
        this._maybeRebuild('peers', [this._filteredPeers, svc.fileSharing, svc.running, svc.selfUserId],
            () => this._rebuildPeers());

        this._ensureCursor();
        this._paint();
    }

    _maybeRebuild(name, data, rebuild) {
        const sig = JSON.stringify(data);
        if (this._sigs[name] === sig)
            return;
        this._sigs[name] = sig;
        rebuild();
    }

    _setSwitch(checked) {
        setPseudo(this._track, 'checked', checked);
        setPseudo(this._knob, 'checked', checked);
        const x = checked ? KNOB_TRAVEL : 0;
        if (this._knobX === x)
            return;
        this._knobX = x;
        if (this._knob.mapped)
            this._knob.ease({translation_x: x, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        else
            this._knob.translation_x = x;
    }

    _syncPhraseTimer() {
        const want = this._open && this._svc.active;
        if (want && !this._timers.phrase) {
            this._timers.phrase = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PHRASE_MS, () => {
                this._swapPhrase();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!want && this._timers.phrase) {
            GLib.source_remove(this._timers.phrase);
            delete this._timers.phrase;
        }
    }

    _swapPhrase() {
        const next = () => {
            this._phraseIndex = (this._phraseIndex + 1) % Model.PHRASES.length;
            if (this._svc.active)
                this._heroMeta.text = Model.PHRASES[this._phraseIndex].toUpperCase();
        };
        if (!this._heroMeta.mapped) {
            next();
            return;
        }
        this._heroMeta.ease({
            opacity: 0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onComplete: () => {
                next();
                this._heroMeta.ease({opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
            },
        });
    }

    // ---- cursor ----
    _showConnections() {
        return this._svc.accounts.length > 1;
    }

    _showExitNodes() {
        return this._svc.active && (this._exitNodes.length > 0 || this._svc.mullvadRegions.length > 0);
    }

    _showPeers() {
        return this._svc.active && this._filteredPeers.length > 0;
    }

    _ensureCursor() {
        const accounts = this._svc.accounts.length;
        const showExit = this._showExitNodes();
        const showPeers = this._showPeers();
        this._accountIndex = Math.max(0, Math.min(this._accountIndex, accounts - 1));
        this._peerIndex = Math.max(0, Math.min(this._peerIndex, this._filteredPeers.length - 1));
        this._exitNodeIndex = Math.max(0, Math.min(this._exitNodeIndex, this._exitNodes.length - 1));
        this._mullvadRegionIndex = Math.max(0, Math.min(this._mullvadRegionIndex, this._filteredRegions.length - 1));
        if (this._focusSection === 'accounts' && accounts <= 1)
            this._focusSection = showExit ? 'exitNodes' : showPeers ? 'peers' : 'header';
        if (this._focusSection === 'peers' && !showPeers)
            this._focusSection = showExit ? 'exitNodes' : accounts > 1 ? 'accounts' : 'header';
        if (this._focusSection === 'exitNodes' && !showExit)
            this._focusSection = showPeers ? 'peers' : accounts > 1 ? 'accounts' : 'header';
    }

    _moveCursor(dy) {
        this._cursorActive = true;
        this._ensureCursor();
        const accounts = this._svc.accounts.length;
        const showExit = this._showExitNodes();
        const showPeers = this._showPeers();
        const s = this._focusSection;
        if (s === 'header') {
            if (dy > 0) {
                if (accounts > 1)
                    this._focusSection = 'accounts';
                else if (showExit)
                    this._focusSection = 'exitNodes';
                else if (showPeers)
                    this._focusSection = 'peers';
            }
        } else if (s === 'accounts') {
            if (dy < 0) {
                if (this._accountIndex <= 0)
                    this._focusSection = 'header';
                else
                    this._accountIndex--;
            } else if (this._accountIndex < accounts - 1) {
                this._accountIndex++;
            } else if (showExit) {
                this._focusSection = 'exitNodes';
            } else if (showPeers) {
                this._focusSection = 'peers';
            }
        } else if (s === 'peers') {
            if (dy < 0) {
                if (this._peerIndex <= 0)
                    this._focusSection = showExit ? 'exitNodes' : accounts > 1 ? 'accounts' : 'header';
                else
                    this._peerIndex--;
            } else if (this._peerIndex < this._filteredPeers.length - 1) {
                this._peerIndex++;
            }
        } else if (s === 'exitNodes') {
            if (dy < 0) {
                if (this._exitNodeIndex <= 0)
                    this._focusSection = accounts > 1 ? 'accounts' : 'header';
                else
                    this._exitNodeIndex--;
            } else if (this._exitNodeIndex < this._exitNodes.length - 1) {
                this._exitNodeIndex++;
            } else if (showPeers) {
                this._focusSection = 'peers';
            }
        }
        this._ensureCursor();
        this._paint();
        this._scrollCursorIntoView();
    }

    _setCursor(section, index, scroll = false) {
        this._cursorActive = true;
        this._focusSection = section;
        if (section === 'accounts')
            this._accountIndex = index;
        else if (section === 'peers')
            this._peerIndex = index;
        else if (section === 'exitNodes')
            this._exitNodeIndex = index;
        this._paint();
        if (scroll)
            this._scrollCursorIntoView();
    }

    _has(section, index) {
        return this._cursorActive && this._focusSection === section &&
            (section === 'header' || this._indexFor(section) === index);
    }

    _indexFor(section) {
        if (section === 'accounts')
            return this._accountIndex;
        if (section === 'peers')
            return this._peerIndex;
        return this._exitNodeIndex;
    }

    // Single highlight on screen: visuals come from the panel cursor, never
    // from raw hover (Omarchy's CursorSurface contract).
    _paint() {
        if (this._destroyed)
            return;
        setPseudo(this._switch, 'cursor', this._has('header', 0) && this._svc.installed);
        this._accountRows.forEach((r, i) => {
            const cursor = this._has('accounts', i);
            setPseudo(r.row, 'cursor', cursor);
            setPseudo(r.row, 'current', r.account.selected === true);
            // The pen shows on hover or cursor; its space stays reserved.
            const hot = r.row.hover || cursor;
            r.pen.opacity = hot ? 255 : 0;
            r.pen.reactive = hot && !this._svc.busy;
        });
        this._exitRows.forEach((r, i) => {
            setPseudo(r.row, 'cursor', this._has('exitNodes', i));
            setPseudo(r.row, 'current', r.isActive || r.setting || (r.add && this._mullvadPickerOpen));
        });
        this._regionRows.forEach((r, i) => {
            const current = r.isActive || r.setting || (this._mullvadPickerOpen && this._mullvadRegionIndex === i);
            setPseudo(r.row, 'current', current);
            setPseudo(r.glyph, 'on', current);
        });
        this._peerRows.forEach((r, i) => setPseudo(r.row, 'cursor', this._has('peers', i)));
        this._copyRows.forEach((c, i) => setPseudo(c, 'cursor', i === this._copyIndex));
    }

    _scrollToActor(actor) {
        if (!actor || !actor.mapped)
            return;
        // Fresh rows have no allocation until the next layout pass.
        this._later('scroll', 30, () => {
            try {
                if (actor.mapped)
                    ensureActorVisibleInScrollView(this._scroll, actor);
            } catch (_e) {
                // actor left the scroll view in the meantime
            }
        });
    }

    _scrollCursorIntoView() {
        let actor = null;
        if (this._focusSection === 'peers')
            actor = this._peerRows[this._peerIndex]?.row;
        else if (this._focusSection === 'exitNodes')
            actor = this._exitRows[this._exitNodeIndex]?.row;
        else if (this._focusSection === 'accounts')
            actor = this._accountRows[this._accountIndex]?.row;
        else
            actor = this._hero;
        this._scrollToActor(actor);
    }

    // ---- actions ----
    _selectedPeer() {
        if (this._filteredPeers.length === 0)
            return null;
        return this._filteredPeers[Math.max(0, Math.min(this._peerIndex, this._filteredPeers.length - 1))];
    }

    _activateCursor() {
        this._ensureCursor();
        const s = this._focusSection;
        if (s === 'header') {
            this._svc.toggleTailscale();
        } else if (s === 'accounts') {
            const account = this._svc.accounts[this._accountIndex];
            if (account)
                this._svc.switchAccount(account.id);
        } else if (s === 'peers') {
            const peer = this._selectedPeer();
            if (peer) {
                this._scrollCursorIntoView();
                this._openCopyMenu(peer);
            }
        } else if (s === 'exitNodes') {
            this._chooseExitNode(this._exitNodes[this._exitNodeIndex]);
        }
    }

    _chooseExitNode(peer) {
        if (!peer)
            return;
        if (peer.AddMullvad === true) {
            this._mullvadPickerOpen = !this._mullvadPickerOpen;
            this._mullvadRegionIndex = 0;
            this.sync();
            if (this._mullvadPickerOpen) {
                this._later('focusMullvad', 0, () => {
                    this._mullvadSearch.clutter_text.grab_key_focus();
                    this._scrollToActor(this._mullvadSearch);
                });
            }
            return;
        }
        if (peer.Mullvad === true) {
            this._recentMullvad = Model.nextRecentMullvad(this._recentMullvad, Model.mullvadRegionKey(peer));
            this._saveRecent();
        }
        this._svc.setExitNode(peer);
        this._mullvadPickerOpen = false;
        this.sync();
    }

    _moveMullvadRegionCursor(delta) {
        if (this._filteredRegions.length === 0)
            return;
        this._cursorActive = true;
        this._mullvadRegionIndex = Math.max(0, Math.min(this._filteredRegions.length - 1, this._mullvadRegionIndex + delta));
        this._paint();
        this._scrollToActor(this._regionRows[this._mullvadRegionIndex]?.row);
    }

    _activateMullvadRegionCursor() {
        const region = this._filteredRegions[this._mullvadRegionIndex];
        if (region) {
            this.actor.grab_key_focus();
            this._chooseExitNode(region);
        }
    }

    _beginRename(index) {
        const account = this._svc.accounts[index];
        if (!account)
            return;
        const id = String(account.id || '');
        if (this._svc.switchingAccountId === id || this._svc.renamingAccountId === id)
            return;
        this._setCursor('accounts', index);
        // Seed the draft with the current label.
        this._editingDraft = Model.accountLabel(account);
        this._editingAccountId = id;
        this.sync();
    }

    // Enter renames; Escape or clicking away keeps the old name.
    _finishRename(save) {
        if (!this._editingAccountId)
            return;
        const account = this._svc.accounts.find(a => String(a.id || '') === this._editingAccountId);
        const value = this._editingDraft.trim();
        const id = this._editingAccountId;
        this._editingAccountId = '';
        this._editingDraft = '';
        this.actor.grab_key_focus();
        this.sync();
        if (save && account && value !== '' && value !== Model.accountLabel(account))
            this._svc.renameAccount(id, value);
    }

    _sendPeerFile(peer) {
        if (!this._svc.canSendFiles(peer))
            return;
        // The file picker takes over from here, so get the panel out of the way.
        this._indicator.menu.close();
        this._svc.sendFile(peer);
    }

    _loadRecent() {
        try {
            const [ok, bytes] = GLib.file_get_contents(RECENT_FILE);
            if (ok) {
                const list = JSON.parse(new TextDecoder().decode(bytes));
                if (Array.isArray(list))
                    return list.map(String).slice(0, 5);
            }
        } catch (_e) {
            // no recent regions yet
        }
        return [];
    }

    _saveRecent() {
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(RECENT_FILE), 0o700);
            GLib.file_set_contents(RECENT_FILE, JSON.stringify(this._recentMullvad));
        } catch (e) {
            console.error(`${UUID}: cannot save recent regions: ${e}`);
        }
    }

    // ---- open / close / keys ----
    onOpen() {
        this._open = true;
        this._cursorActive = false;
        this._scroll.vadjustment.value = 0;
        this._svc.peersWanted = true;
        this._svc.refresh(false, true);
        this.sync();
        // The menu manager focuses the menu itself right after this signal;
        // take the keyboard on the next main-loop turn.
        this._later('focus', 0, () => {
            if (this._open)
                this.actor.grab_key_focus();
        });
    }

    onClose() {
        this._open = false;
        this._svc.peersWanted = false;
        // An unfinished rename or a search must not survive the panel.
        this._editingAccountId = '';
        this._editingDraft = '';
        this._copyPeerId = '';
        if (this._peerSearch.get_text() !== '')
            this._peerSearch.set_text('');
        this.sync();
    }

    // Runs before the menu manager's own handler, which closes the menu on
    // Escape: inner states (copy menu, rename, search) take Escape first.
    onCapturedEvent(event) {
        if (event.type() !== Clutter.EventType.KEY_PRESS || event.get_key_symbol() !== Clutter.KEY_Escape)
            return Clutter.EVENT_PROPAGATE;
        const focus = global.stage.get_key_focus();
        if (this._copyPeerId) {
            this._closeCopyMenu();
            return Clutter.EVENT_STOP;
        }
        if (this._editingAccountId) {
            this._finishRename(false);
            return Clutter.EVENT_STOP;
        }
        if (focus === this._peerSearch.clutter_text) {
            if (this._peerSearch.get_text() !== '')
                this._peerSearch.set_text('');
            else
                this.actor.grab_key_focus();
            return Clutter.EVENT_STOP;
        }
        if (focus === this._mullvadSearch.clutter_text) {
            this._mullvadPickerOpen = false;
            this.actor.grab_key_focus();
            this.sync();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _onKeyPress(event) {
        const state = event.get_state() &
            (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK);
        if (state)
            return Clutter.EVENT_PROPAGATE;
        const sym = event.get_key_symbol();
        const isEnter = sym === Clutter.KEY_Return || sym === Clutter.KEY_KP_Enter || sym === Clutter.KEY_ISO_Enter;
        const down = sym === Clutter.KEY_Down || sym === Clutter.KEY_j;
        const up = sym === Clutter.KEY_Up || sym === Clutter.KEY_k;

        // The copy menu holds the keyboard while it is open.
        if (this._copyPeerId) {
            const peer = this._filteredPeers.find(p => String(p.id) === this._copyPeerId);
            const count = Model.copyOptionsFor(peer).length;
            if (down || up) {
                this._copyIndex = Math.max(0, Math.min(count - 1, this._copyIndex + (down ? 1 : -1)));
                this._paint();
            } else if (isEnter || sym === Clutter.KEY_space) {
                this._copyCurrentOption();
            }
            return Clutter.EVENT_STOP;
        }

        if (down || up) {
            // The first move only shows the cursor.
            if (!this._cursorActive) {
                this._cursorActive = true;
                this._paint();
            } else {
                this._moveCursor(down ? 1 : -1);
            }
            return Clutter.EVENT_STOP;
        }
        if (isEnter || sym === Clutter.KEY_space) {
            if (this._cursorActive)
                this._activateCursor();
            return Clutter.EVENT_STOP;
        }
        if (sym === Clutter.KEY_Tab || sym === Clutter.KEY_ISO_Left_Tab)
            return Clutter.EVENT_STOP;

        switch (sym) {
        case Clutter.KEY_t:
        case Clutter.KEY_T:
            this._svc.toggleTailscale();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_c:
        case Clutter.KEY_C:
            this._svc.copyPeerIp(this._selectedPeer());
            return Clutter.EVENT_STOP;
        case Clutter.KEY_n:
        case Clutter.KEY_N:
            this._svc.copyPeerName(this._selectedPeer());
            return Clutter.EVENT_STOP;
        case Clutter.KEY_d:
        case Clutter.KEY_D:
            this._svc.copyPeerDnsName(this._selectedPeer());
            return Clutter.EVENT_STOP;
        case Clutter.KEY_s:
        case Clutter.KEY_S:
            this._sendPeerFile(this._selectedPeer());
            return Clutter.EVENT_STOP;
        case Clutter.KEY_r:
        case Clutter.KEY_R:
            if (this._focusSection === 'accounts' && this._cursorActive)
                this._beginRename(this._accountIndex);
            else
                this._svc.refresh(false, true);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_slash:
            if (this._peerSearch.visible && this._mach.box.visible) {
                this._peerSearch.clutter_text.grab_key_focus();
                this._scrollToActor(this._peerSearch);
            }
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }
}

// ---------------------------------------------------------------- indicator
const TailscaleIndicator = GObject.registerClass(
class TailscaleIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Tailscale', false);
        this._pulsing = false;

        this._icon = new St.DrawingArea({style_class: 'ts-icon', y_align: Clutter.ActorAlign.CENTER});
        this._icon.connect('repaint', a => drawMark(a, {active: this._svc.active, needsLogin: this._svc.needsLogin}));
        this.add_child(this._icon);

        // GNOME 50 panel buttons use click gestures: menu on left click only,
        // right click toggles, middle click refreshes (like Omarchy).
        this._clickGesture?.set_required_button(Clutter.BUTTON_PRIMARY);
        for (const [button, fn] of [[Clutter.BUTTON_SECONDARY, () => this._svc.toggleTailscale()],
            [Clutter.BUTTON_MIDDLE, () => this._svc.refresh(false, true)]]) {
            const g = new Clutter.ClickGesture({required_button: button, recognize_on_press: true});
            g.connect('recognize', fn);
            this.add_action(g);
        }

        this._svc = new TailscaleService(() => this._onChanged(), () => this._onBusy());
        this._panel = new TailscalePanel(this._svc, this);
        this.menu.actor.add_style_class_name('ts-menu');
        this.menu.box.add_child(this._panel.actor);
        // Connected before the panel's menu manager adds its own handler.
        this.menu.actor.connect('captured-event', (_a, event) => this._panel.onCapturedEvent(event));
        this.menu.connect('open-state-changed', (_m, open) => {
            if (open)
                this._panel.onOpen();
            else
                this._panel.onClose();
        });
        this._svc.start();
    }

    _onChanged() {
        if (!this._icon)
            return;
        this._icon.queue_repaint();
        this._panel.sync();
    }

    _onBusy() {
        if (!this._icon)
            return;
        if (this._svc.busy && !this._pulsing) {
            this._pulsing = true;
            this._pulseStep(PULSE_LOW);
        }
        this._panel._paint();
    }

    _pulseStep(target) {
        if (!this._icon)
            return;
        // ease() on an unmapped actor completes at once and would recurse; only pulse on screen.
        if (!this._icon.mapped) {
            this._pulsing = false;
            this._icon.opacity = 255;
            return;
        }
        if (!this._svc.busy && target === PULSE_LOW) {
            this._pulsing = false;
            this._icon.ease({opacity: 255, duration: PULSE_MS / 2, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            return;
        }
        this._icon.ease({
            opacity: target, duration: PULSE_MS, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            onComplete: () => this._pulseStep(target === 255 ? PULSE_LOW : 255),
        });
    }

    destroy() {
        this._svc.destroy();
        this._panel.destroy();
        this._icon = null;
        super.destroy();
    }
});

export default class TailscaleExtension extends Extension {
    enable() {
        this._indicator = new TailscaleIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
