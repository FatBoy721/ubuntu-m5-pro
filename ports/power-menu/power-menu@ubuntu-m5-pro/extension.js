// Power Menu: Omarchy's power menu for GNOME Shell. The power button runs
// `power-menu` (a custom shortcut on XF86PowerOff), which calls Show() here.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE = `<node><interface name="org.ubuntum5pro.PowerMenu">
  <method name="Show"/></interface></node>`;
const PATH = '/org/ubuntum5pro/PowerMenu';

function run(argv) {
    try {
        Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
    } catch (e) {
        logError(e, 'power-menu');
    }
}

const ITEMS = [
    ['L', 'Lock', 'system-lock-screen-symbolic', () => Main.screenShield.lock(true)],
    ['S', 'Suspend', 'media-playback-pause-symbolic', () => run(['systemctl', 'suspend'])],
    ['O', 'Log Out', 'system-log-out-symbolic', () => run(['gnome-session-quit', '--logout', '--no-prompt'])],
    ['R', 'Restart', 'system-reboot-symbolic', () => run(['systemctl', 'reboot'])],
    ['P', 'Shut Down', 'system-shutdown-symbolic', () => run(['systemctl', 'poweroff'])],
];

class PowerMenu {
    constructor() {
        this._actor = null;
        this._grab = null;
    }

    toggle() {
        if (this._actor)
            this.close();
        else
            this.open();
    }

    open() {
        const monitor = Main.layoutManager.primaryMonitor;
        this._actor = new St.Widget({
            reactive: true,
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
            style: 'background-color: rgba(0,0,0,0.35);',
            layout_manager: new Clutter.BinLayout(),
        });
        const box = new St.BoxLayout({style_class: 'pm-box', vertical: true,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        box.add_child(new St.Label({text: 'Power', style_class: 'pm-title'}));
        const buttons = [];
        for (const [key, label, icon, action] of ITEMS) {
            const row = new St.BoxLayout({style_class: 'pm-row'});
            row.add_child(new St.Icon({icon_name: icon, icon_size: 18}));
            row.add_child(new St.Label({text: label, x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
            row.add_child(new St.Label({text: key, style_class: 'pm-key', y_align: Clutter.ActorAlign.CENTER}));
            const b = new St.Button({style_class: 'pm-item', child: row, can_focus: true, x_expand: true,
                reactive: true, track_hover: true});
            b.connect('clicked', () => this._do(action));
            b._pmKey = key;
            b._pmAction = action;
            buttons.push(b);
            box.add_child(b);
        }
        this._actor.add_child(box);
        this._actor.connect('button-press-event', (_a, ev) => {
            if (ev.get_source() === this._actor)
                this.close();
            return Clutter.EVENT_PROPAGATE;
        });
        this._actor.connect('key-press-event', (_a, ev) => {
            const sym = ev.get_key_symbol();
            if (sym === Clutter.KEY_Escape) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            const idx = buttons.findIndex(b => b.has_key_focus());
            if (sym === Clutter.KEY_Down || sym === Clutter.KEY_Tab || sym === Clutter.KEY_j) {
                buttons[(idx + 1) % buttons.length].grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            if (sym === Clutter.KEY_Up || sym === Clutter.KEY_ISO_Left_Tab || sym === Clutter.KEY_k) {
                buttons[(idx - 1 + buttons.length) % buttons.length].grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            const ch = String.fromCodePoint(Clutter.keysym_to_unicode(sym) || 32).toUpperCase();
            const hit = buttons.find(b => b._pmKey === ch);
            if (hit) {
                this._do(hit._pmAction);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        Main.layoutManager.addTopChrome(this._actor);
        this._grab = Main.pushModal(this._actor);
        buttons[0].grab_key_focus();
    }

    _do(action) {
        this.close();
        // let the menu leave the screen before locking or suspending
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            action();
            return GLib.SOURCE_REMOVE;
        });
    }

    close() {
        if (!this._actor)
            return;
        if (this._grab)
            Main.popModal(this._grab);
        this._grab = null;
        Main.layoutManager.removeChrome(this._actor);
        this._actor.destroy();
        this._actor = null;
    }
}

export default class PowerMenuExtension extends Extension {
    enable() {
        this._menu = new PowerMenu();
        this._dbus = Gio.DBusExportedObject.wrapJSObject(IFACE, {Show: () => this._menu.toggle()});
        this._dbus.export(Gio.DBus.session, PATH);
    }

    disable() {
        this._dbus?.unexport();
        this._dbus = null;
        this._menu?.close();
        this._menu = null;
    }
}
