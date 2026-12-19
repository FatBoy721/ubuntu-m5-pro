// My Agents: Omarchy's agents panel, rebuilt for GNOME Shell.
// Display only: it reads the JSON records omarchy-agent-usage-update writes to
// ~/.local/state/omarchy/agents/usage/ and runs that updater every 5 minutes.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Cairo from 'cairo';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const REFRESH_SECONDS = 300;
const METER_WIDTH = 120;
const UPDATER = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'agents-usage-update']);
const ACCOUNT_USE = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'agents-account-use']);
const MUSE_CHAT = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'muse-chat']);

function usageDir() {
    return GLib.build_filenamev([GLib.get_user_state_dir(), 'omarchy', 'agents', 'usage']);
}

function level(percent) {
    if (percent >= 90)
        return 'alarm';
    if (percent >= 70)
        return 'warn';
    return '';
}

function untilText(iso) {
    if (!iso)
        return '';
    const t = Date.parse(iso);
    if (Number.isNaN(t))
        return '';
    let mins = Math.round((t - Date.now()) / 60000);
    if (mins <= 0)
        return 'now';
    const d = Math.floor(mins / 1440);
    mins -= d * 1440;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (d > 0)
        return `${d}d ${h}h`;
    if (h > 0)
        return `${h}h ${m}m`;
    return `${m}m`;
}

function compact(n) {
    n = Number(n) || 0;
    if (n >= 1e9)
        return `${(n / 1e9).toFixed(1)}B`;
    if (n >= 1e6)
        return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3)
        return `${(n / 1e3).toFixed(1)}k`;
    return `${n}`;
}

function readRecords() {
    const records = [];
    const dir = Gio.File.new_for_path(usageDir());
    let en;
    try {
        en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    } catch {
        return records;
    }
    let info;
    while ((info = en.next_file(null)) !== null) {
        const name = info.get_name();
        if (!name.endsWith('.json') || name.startsWith('.'))
            continue;
        try {
            const [, bytes] = dir.get_child(name).load_contents(null);
            const rec = JSON.parse(new TextDecoder().decode(bytes));
            if (rec && rec.ready)
                records.push(rec);
        } catch {
            // a record mid-write or broken: skip it until the next change
        }
    }
    en.close(null);
    const weight = r => (r.limits?.length || r.accounts?.length || r.balance ? 0 : 1);
    records.sort((a, b) => weight(a) - weight(b) || String(a.name).localeCompare(String(b.name)));
    return records;
}

// Records carry percent as a 0-1 fraction; a window whose reset time has
// passed has started over, as Omarchy's panel treats it.
function pctOf(limit) {
    const t = Date.parse(limit.resetsAt || '');
    if (!Number.isNaN(t) && t <= Date.now())
        return 0;
    return Math.max(0, Math.min(100, Math.round((Number(limit.percent) || 0) * 100)));
}

function activeLimits(rec) {
    const accounts = rec.accounts || [];
    const active = accounts.find(a => a.active);
    return active?.limits?.length ? active.limits : (rec.limits || []);
}

const COLORS = {
    '': [0x89 / 255, 0xb4 / 255, 0xfa / 255],
    warn: [0xf9 / 255, 0xe2 / 255, 0xaf / 255],
    alarm: [0xf3 / 255, 0x8b / 255, 0xa8 / 255],
};

// The robot's outline in a 16x16 box: antenna, head, ears.
function robotPath(cr) {
    const rr = (x, y, w, h, r) => {
        cr.newSubPath();
        cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
        cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
        cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
        cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
        cr.closePath();
    };
    cr.newPath();
    rr(1.5, 3.5, 13, 10.5, 2.5);
    rr(7.25, 1.2, 1.5, 2.6, 0.5);
    cr.newSubPath();
    cr.arc(8, 1.2, 1.1, 0, 2 * Math.PI);
    rr(0, 7, 1.4, 3.5, 0.6);
    rr(14.6, 7, 1.4, 3.5, 0.6);
}

// Draw the robot filled from the bottom up to `percent` (null: no data).
function drawGauge(area, percent) {
    const cr = area.get_context();
    const [w, h] = area.get_surface_size();
    const s = Math.min(w, h) / 16;
    cr.translate((w - 16 * s) / 2, (h - 16 * s) / 2);
    cr.scale(s, s);
    const [r, g, b] = COLORS[level(percent ?? 0)];

    robotPath(cr);
    cr.setSourceRGBA(0.80, 0.84, 0.96, 0.22);   // the empty part, dim
    cr.fillPreserve();
    cr.save();
    cr.clip();
    if (percent !== null && percent > 0) {
        // the head is the gauge (y 3.5-14); at 100 % the antenna lights too
        const top = percent >= 100 ? 0 : 14 - 10.5 * percent / 100;
        cr.rectangle(0, top, 16, 16 - top);
        cr.setSourceRGBA(r, g, b, 1);
        cr.fill();
    }
    cr.restore();

    robotPath(cr);                               // bright outline
    cr.setLineWidth(1.1);
    cr.setSourceRGBA(0.85, 0.88, 0.97, 1);
    cr.stroke();

    cr.setSourceRGBA(0.07, 0.07, 0.11, 0.95);   // eyes and mouth
    cr.newPath();
    cr.arc(5.5, 8.2, 1.3, 0, 2 * Math.PI);
    cr.fill();
    cr.arc(10.5, 8.2, 1.3, 0, 2 * Math.PI);
    cr.fill();
    cr.rectangle(5.5, 10.9, 5, 1.1);
    cr.fill();
    cr.$dispose();
}

const AgentsIndicator = GObject.registerClass(
class AgentsIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.0, 'My Agents');
        this._ext = ext;
        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._worst = null;
        this._gauge = new St.DrawingArea({style_class: 'my-agents-gauge', y_align: Clutter.ActorAlign.CENTER});
        this._gauge.connect('repaint', area => drawGauge(area, this._worst));
        box.add_child(this._gauge);
        this._label = new St.Label({text: '', y_align: Clutter.ActorAlign.CENTER, style_class: 'my-agents-label'});
        box.add_child(this._label);
        this.add_child(box);

        this._section = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._section);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._refreshItem = this.menu.addAction('Refresh now', () => this.refresh(true));
        if (GLib.file_test(MUSE_CHAT, GLib.FileTest.IS_EXECUTABLE))
            this.menu.addAction('Muse Chat (local AI)', () => this._spawn([MUSE_CHAT]));
        this.menu.addAction('Open usage folder', () =>
            Gio.AppInfo.launch_default_for_uri(`file://${usageDir()}`, null));

        this.menu.connect('open-state-changed', (_m, open) => {
            if (open && Date.now() - this._lastRun > 60000)
                this.refresh(false);
        });

        this._lastRun = 0;
        this._running = false;
        this._watch();
        this._render();
        this.refresh(false);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => {
            this.refresh(false);
            return GLib.SOURCE_CONTINUE;
        });
    }

    _useAccount(rec, acct) {
        let proc;
        try {
            proc = Gio.Subprocess.new([ACCOUNT_USE, rec.id, String(acct.id)],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        } catch (e) {
            Main.notify('My Agents', `Could not switch account: ${e.message}`);
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            let out = '';
            try {
                [, out] = p.communicate_utf8_finish(res);
            } catch (e) {
                out = e.message;
            }
            // Omarchy's script sends its own notification on success; only report failures.
            if (!p.get_successful())
                Main.notify(rec.name || 'My Agents', (out || '').trim().split('\n').pop() || 'Switch failed');
            this.refresh(true);
        });
    }

    _spawn(argv) {
        try {
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
        } catch (e) {
            logError(e, 'my-agents');
        }
    }

    _watch() {
        GLib.mkdir_with_parents(usageDir(), 0o755);
        this._monitor = Gio.File.new_for_path(usageDir()).monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this._monitor.connect('changed', () => {
            if (this._debounce)
                return;
            this._debounce = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
                this._debounce = 0;
                this._render();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    refresh(force) {
        if (this._running || !GLib.file_test(UPDATER, GLib.FileTest.IS_EXECUTABLE))
            return;
        this._running = true;
        this._lastRun = Date.now();
        this._refreshItem.label.text = 'Refreshing…';
        const argv = force ? [UPDATER, '--force'] : [UPDATER];
        try {
            const proc = Gio.Subprocess.new(argv,
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            proc.wait_async(null, () => {
                this._running = false;
                this._refreshItem.label.text = 'Refresh now';
                this._render();
            });
        } catch (e) {
            this._running = false;
            this._refreshItem.label.text = 'Refresh now';
            logError(e, 'my-agents');
        }
    }

    _icon(id) {
        const f = this._ext.dir.get_child('assets').get_child(`${id}.svg`);
        return new St.Icon({
            gicon: f.query_exists(null) ? Gio.FileIcon.new(f) : Gio.ThemedIcon.new('applications-system-symbolic'),
            icon_size: 16,
        });
    }

    _textItem(text, style) {
        const item = new PopupMenu.PopupMenuItem(text, {reactive: false, can_focus: false});
        if (style)
            item.label.add_style_class_name(style);
        this._section.addMenuItem(item);
        return item;
    }

    _limitRow(limit) {
        const pct = pctOf(limit);
        const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        const row = new St.BoxLayout({style_class: 'my-agents-row', x_expand: true});
        row.add_child(new St.Label({text: String(limit.label || ''), style_class: 'my-agents-limit-label',
            y_align: Clutter.ActorAlign.CENTER}));
        const meter = new St.Widget({style_class: 'my-agents-meter', y_align: Clutter.ActorAlign.CENTER});
        const fill = new St.Widget({style_class: `my-agents-fill ${level(pct)}`});
        fill.set_width(Math.max(2, Math.round(METER_WIDTH * pct / 100)) * St.ThemeContext.get_for_stage(global.stage).scale_factor);
        meter.add_child(fill);
        row.add_child(meter);
        row.add_child(new St.Label({text: `${pct}%`, style_class: 'my-agents-pct', y_align: Clutter.ActorAlign.CENTER}));
        const until = untilText(limit.resetsAt);
        row.add_child(new St.Label({text: until ? `resets ${until}` : '', style_class: 'my-agents-reset',
            y_align: Clutter.ActorAlign.CENTER}));
        item.add_child(row);
        this._section.addMenuItem(item);
    }

    _render() {
        this._section.removeAll();
        const records = readRecords();
        let worst = -1;

        if (records.length === 0) {
            this._textItem('No agent usage yet', 'my-agents-dim');
            this._textItem('Install and sign in to Claude Code or Codex, then Refresh.', 'my-agents-dim');
        }

        for (const rec of records) {
            const head = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
            const hb = new St.BoxLayout({style_class: 'my-agents-row'});
            hb.add_child(this._icon(rec.id));
            hb.add_child(new St.Label({text: String(rec.name || rec.id), style_class: 'my-agents-header',
                y_align: Clutter.ActorAlign.CENTER}));
            const plan = rec.tierLabel || rec.accountName || '';
            if (plan)
                hb.add_child(new St.Label({text: plan, style_class: 'my-agents-plan', y_align: Clutter.ActorAlign.CENTER}));
            head.add_child(hb);
            this._section.addMenuItem(head);

            const status = rec.usageStatusText || (rec.limitsStale ? 'Limits not current' : '');
            if (status)
                this._textItem(status, 'my-agents-dim');

            const accounts = rec.accounts || [];
            if (accounts.length > 1) {
                for (const acct of accounts) {
                    // Click a non-active account to make new sessions use it (Omarchy's "use this account").
                    const ai = new PopupMenu.PopupBaseMenuItem({reactive: !acct.active, can_focus: !acct.active});
                    const ab = new St.BoxLayout({x_expand: true});
                    ab.add_child(new St.Label({text: `${acct.label}${acct.plan ? ` · ${acct.plan}` : ''}`,
                        y_align: Clutter.ActorAlign.CENTER}));
                    ab.add_child(new St.Widget({x_expand: true}));
                    if (acct.active)
                        ab.add_child(new St.Label({text: 'ACTIVE', style_class: 'my-agents-active',
                            y_align: Clutter.ActorAlign.CENTER}));
                    else
                        ab.add_child(new St.Label({text: 'Use this account', style_class: 'my-agents-use',
                            y_align: Clutter.ActorAlign.CENTER}));
                    ai.add_child(ab);
                    if (!acct.active)
                        ai.connect('activate', () => this._useAccount(rec, acct));
                    this._section.addMenuItem(ai);
                    for (const l of acct.limits || [])
                        this._limitRow(l);
                }
            } else {
                for (const l of rec.limits || [])
                    this._limitRow(l);
            }

            for (const l of activeLimits(rec))
                worst = Math.max(worst, pctOf(l));

            const bal = rec.balance;
            if (bal && bal.remaining !== undefined) {
                const cur = bal.currency === 'USD' || !bal.currency ? '$' : `${bal.currency} `;
                const funded = bal.funded ? ` of ${cur}${Number(bal.funded).toFixed(2)}` : '';
                this._textItem(`Balance ${cur}${Number(bal.remaining).toFixed(2)}${funded}`, 'my-agents-dim');
            }

            if (rec.hasLocalStats && (rec.todayTotalTokens || rec.todayPrompts || rec.todaySessions)) {
                const bits = [];
                if (rec.todayTotalTokens)
                    bits.push(`${compact(rec.todayTotalTokens)} tokens`);
                if (rec.hasPromptStats && rec.todayPrompts)
                    bits.push(`${rec.todayPrompts} prompts`);
                if (rec.todaySessions)
                    bits.push(`${rec.todaySessions} sessions`);
                this._textItem(`Today: ${bits.join(' · ')}`, 'my-agents-dim');
            }
            if (rec.authHelpText && !(rec.limits || []).length && !accounts.length)
                this._textItem(rec.authHelpText, 'my-agents-dim');
        }

        this._label.remove_style_class_name('warn');
        this._label.remove_style_class_name('alarm');
        this._worst = worst >= 0 ? worst : null;
        this._gauge.queue_repaint();
        if (worst >= 0) {
            this._label.text = `${Math.round(worst)}%`;
            const lv = level(worst);
            if (lv)
                this._label.add_style_class_name(lv);
        } else {
            this._label.text = '';
        }
    }

    destroy() {
        if (this._timer)
            GLib.source_remove(this._timer);
        if (this._debounce)
            GLib.source_remove(this._debounce);
        this._monitor?.cancel();
        super.destroy();
    }
});

export default class MyAgentsExtension extends Extension {
    enable() {
        this._indicator = new AgentsIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
