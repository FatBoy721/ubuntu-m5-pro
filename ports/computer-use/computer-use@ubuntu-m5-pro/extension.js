// Computer Use: the GNOME Shell side of the computer-use MCP server.
// Exports org.ubuntum5pro.ComputerUse on the session bus (inside org.gnome.Shell):
// full-screen screenshots, a Clutter virtual pointer and keyboard, and the
// window list. Every coordinate here is a stage (logical) coordinate.
// A top-bar icon shows while an agent is using it; its switch (or the file
// ~/.config/computer-use/off) turns every method off.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

Gio._promisify(Shell.Screenshot.prototype, 'screenshot');

const IFACE = `<node><interface name="org.ubuntum5pro.ComputerUse">
  <method name="Geometry"><arg type="i" direction="out" name="width"/>
    <arg type="i" direction="out" name="height"/></method>
  <method name="Screenshot"><arg type="s" direction="in" name="path"/>
    <arg type="i" direction="out" name="width"/><arg type="i" direction="out" name="height"/></method>
  <method name="Move"><arg type="d" direction="in" name="x"/><arg type="d" direction="in" name="y"/></method>
  <method name="Click"><arg type="d" direction="in" name="x"/><arg type="d" direction="in" name="y"/>
    <arg type="u" direction="in" name="button"/><arg type="u" direction="in" name="count"/></method>
  <method name="Drag"><arg type="d" direction="in" name="x1"/><arg type="d" direction="in" name="y1"/>
    <arg type="d" direction="in" name="x2"/><arg type="d" direction="in" name="y2"/></method>
  <method name="Scroll"><arg type="d" direction="in" name="x"/><arg type="d" direction="in" name="y"/>
    <arg type="i" direction="in" name="dx"/><arg type="i" direction="in" name="dy"/></method>
  <method name="Key"><arg type="au" direction="in" name="keycodes"/></method>
  <method name="Type"><arg type="s" direction="in" name="text"/></method>
  <method name="Pointer"><arg type="d" direction="out" name="x"/><arg type="d" direction="out" name="y"/></method>
  <method name="Windows"><arg type="s" direction="out" name="json"/></method>
  <method name="Focus"><arg type="u" direction="in" name="id"/><arg type="s" direction="out" name="title"/></method>
</interface></node>`;
const PATH = '/org/ubuntum5pro/ComputerUse';
const ERROR = 'org.ubuntum5pro.ComputerUse.Error';
const OFF_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'computer-use', 'off']);
const BUTTONS = [Clutter.BUTTON_PRIMARY, Clutter.BUTTON_MIDDLE, Clutter.BUTTON_SECONDARY]; // 1, 2, 3
const SHOW_SECONDS = 8;
const OUT_SIG = {Geometry: 'ii', Screenshot: 'ii', Pointer: 'dd', Windows: 's', Focus: 's'};
const LISTED = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG,
    Meta.WindowType.UTILITY];

const now = () => GLib.get_monotonic_time();

function sleep(ms) {
    return new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
}

const Indicator = GObject.registerClass(
class ComputerUseIndicator extends PanelMenu.Button {
    _init(onSwitch) {
        super._init(0.5, 'Computer Use');
        this._icon = new St.Icon({icon_name: 'input-mouse-symbolic', style_class: 'system-status-icon'});
        this.add_child(this._icon);
        this._status = new PopupMenu.PopupMenuItem('An agent is using this computer', {reactive: false});
        this.menu.addMenuItem(this._status);
        this._switch = new PopupMenu.PopupSwitchMenuItem('Allow computer use', true);
        this._switch.connect('toggled', (_item, state) => onSwitch(state));
        this.menu.addMenuItem(this._switch);
    }

    sync(allowed) {
        this._switch.setToggleState(allowed);
        this._status.label.text = allowed ? 'An agent is using this computer' : 'Computer use is off';
        this._icon.opacity = allowed ? 255 : 110;
    }
});

class Service {
    constructor(indicator) {
        this._indicator = indicator;
        this._pointer = null;
        this._keyboard = null;
        this._ready = null;
        this._hideId = 0;
        this._alive = true;
        if (!this.allowed())
            this._show();
    }

    destroy() {
        this._alive = false;
        if (this._hideId)
            GLib.source_remove(this._hideId);
        this._hideId = 0;
        this._pointer = this._keyboard = this._ready = null;
    }

    // --- guard and indicator

    allowed() {
        return !GLib.file_test(OFF_FILE, GLib.FileTest.EXISTS);
    }

    setAllowed(allowed) {
        try {
            if (allowed) {
                Gio.File.new_for_path(OFF_FILE).delete(null);
            } else {
                GLib.mkdir_with_parents(GLib.path_get_dirname(OFF_FILE), 0o700);
                GLib.file_set_contents(OFF_FILE, '');
            }
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                logError(e, 'computer-use');
        }
        this._show();
    }

    _check() {
        if (!this.allowed()) {
            this._show();
            throw new Error(`computer use is off (top-bar switch, or remove ${OFF_FILE})`);
        }
        this._show();
    }

    _show() {
        const allowed = this.allowed();
        this._indicator.sync(allowed);
        this._indicator.container.show();
        if (this._hideId)
            GLib.source_remove(this._hideId);
        this._hideId = 0;
        if (!allowed)
            return; // stays visible while off, so it can be switched back on
        this._hideId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SHOW_SECONDS, () => {
            if (this._indicator.menu.isOpen)
                return GLib.SOURCE_CONTINUE;
            this._hideId = 0;
            this._indicator.container.hide();
            return GLib.SOURCE_REMOVE;
        });
    }

    // --- virtual devices (created on first use; fresh devices drop their first events)

    async _devices() {
        if (!this._ready) {
            const seat = Clutter.get_default_backend().get_default_seat();
            this._pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            this._ready = sleep(300);
        }
        await this._ready;
        if (!this._alive)
            throw new Error('computer-use extension was disabled');
    }

    // The first motion of the first virtual pointer in a session can lose an
    // axis, so check where the pointer landed and resend if needed.
    async _moveTo(x, y) {
        await this._devices();
        for (let i = 0; i < 3; i++) {
            this._pointer.notify_absolute_motion(now(), x, y);
            await sleep(50);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) <= 1 && Math.abs(py - y) <= 1)
                return;
        }
    }

    // --- methods (sync ones may throw; async ones return a promise)

    Geometry() {
        this._check();
        return global.stage.get_size().map(Math.round);
    }

    async Screenshot(path) {
        this._check();
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.PRIVATE, null);
        try {
            await new Shell.Screenshot().screenshot(false, stream);
        } finally {
            stream.close(null);
        }
        // the PNG is in device pixels; read its size from the IHDR header
        const input = Gio.File.new_for_path(path).read(null);
        const head = input.read_bytes(24, null).toArray();
        input.close(null);
        const view = new DataView(head.buffer, head.byteOffset, 24);
        return [view.getUint32(16), view.getUint32(20)];
    }

    async Move(x, y) {
        this._check();
        await this._moveTo(x, y);
    }

    async Click(x, y, button, count) {
        this._check();
        const b = BUTTONS[button];
        if (b === undefined)
            throw new Error('button must be 0 (left), 1 (middle) or 2 (right)');
        await this._moveTo(x, y);
        for (let i = 0; i < Math.max(1, Math.min(count, 3)); i++) {
            if (i)
                await sleep(80);
            this._pointer.notify_button(now(), b, Clutter.ButtonState.PRESSED);
            await sleep(20);
            this._pointer.notify_button(now(), b, Clutter.ButtonState.RELEASED);
        }
        await sleep(30);
    }

    async Drag(x1, y1, x2, y2) {
        this._check();
        await this._moveTo(x1, y1);
        this._pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        try {
            for (let i = 1; i <= 10; i++) {
                await sleep(30);
                this._pointer.notify_absolute_motion(now(), x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10);
            }
            await sleep(50);
        } finally {
            this._pointer?.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        }
    }

    async Scroll(x, y, dx, dy) {
        this._check();
        await this._moveTo(x, y);
        const steps = [[dy, Clutter.ScrollDirection.UP, Clutter.ScrollDirection.DOWN],
            [dx, Clutter.ScrollDirection.LEFT, Clutter.ScrollDirection.RIGHT]];
        for (const [n, neg, pos] of steps) {
            for (let i = 0; i < Math.min(Math.abs(n), 50); i++) {
                this._pointer.notify_discrete_scroll(now(), n < 0 ? neg : pos, Clutter.ScrollSource.WHEEL);
                await sleep(20);
            }
        }
    }

    // evdev keycodes (US physical positions): press in order, release in reverse
    async Key(codes) {
        this._check();
        await this._devices();
        for (const c of codes) {
            this._keyboard.notify_key(now(), c, Clutter.KeyState.PRESSED);
            await sleep(20);
        }
        for (const c of [...codes].reverse()) {
            this._keyboard.notify_key(now(), c, Clutter.KeyState.RELEASED);
            await sleep(20);
        }
    }

    // ASCII goes out as key presses through the current layout (mutter picks
    // the keycode and Shift level). Other text is committed through the input
    // method when the focused client supports it, as the on-screen keyboard does.
    async Type(text) {
        this._check();
        await this._devices();
        for (const run of text.match(/[\x00-\x7f]+|[^\x00-\x7f]+/gu) ?? []) {
            if (!/^[\x00-\x7f]/.test(run) && Main.inputMethod.currentFocus) {
                await sleep(50); // let earlier key events land first
                Main.inputMethod.commit(run);
                await sleep(50);
                continue;
            }
            for (const ch of run) {
                let keyval = Clutter.unicode_to_keysym(ch.codePointAt(0));
                if (ch === '\n')
                    keyval = Clutter.KEY_Return;
                else if (ch === '\t')
                    keyval = Clutter.KEY_Tab;
                this._keyboard.notify_keyval(now(), keyval, Clutter.KeyState.PRESSED);
                await sleep(4);
                this._keyboard.notify_keyval(now(), keyval, Clutter.KeyState.RELEASED);
                await sleep(8);
            }
        }
    }

    Pointer() {
        this._check();
        const [x, y] = global.get_pointer();
        return [x, y];
    }

    _windows() {
        const wins = global.display.list_all_windows()
            .filter(w => LISTED.includes(w.get_window_type()) && !w.is_skip_taskbar());
        return global.display.sort_windows_by_stacking(wins).reverse(); // topmost first
    }

    Windows() {
        this._check();
        return JSON.stringify(this._windows().map(w => {
            const r = w.get_frame_rect();
            return {
                id: w.get_stable_sequence(), title: w.get_title() ?? '', wm_class: w.get_wm_class() ?? '',
                workspace: w.get_workspace()?.index() ?? -1, x: r.x, y: r.y, width: r.width,
                height: r.height, focused: w.has_focus(), minimized: w.minimized,
            };
        }));
    }

    Focus(id) {
        this._check();
        const w = this._windows().find(win => win.get_stable_sequence() === id);
        if (!w)
            throw new Error(`no window with id ${id}`);
        Main.activateWindow(w);
        return w.get_title() ?? '';
    }
}

export default class ComputerUseExtension extends Extension {
    enable() {
        this._indicator = new Indicator(state => this._service.setAllowed(state));
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._indicator.container.hide(); // shown only while an agent is using it
        this._service = new Service(this._indicator);
        const svc = this._service;
        const methods = {};
        for (const name of ['Geometry', 'Screenshot', 'Move', 'Click', 'Drag', 'Scroll', 'Key', 'Type',
            'Pointer', 'Windows', 'Focus']) {
            methods[`${name}Async`] = async (params, invocation) => {
                try {
                    const out = await svc[name](...params);
                    const sig = OUT_SIG[name];
                    invocation.return_value(sig ? new GLib.Variant(`(${sig})`,
                        sig.length === 1 ? [out] : out) : null);
                } catch (e) {
                    invocation.return_dbus_error(ERROR, e.message);
                }
            };
        }
        this._dbus = Gio.DBusExportedObject.wrapJSObject(IFACE, methods);
        this._dbus.export(Gio.DBus.session, PATH);
    }

    disable() {
        this._dbus?.unexport();
        this._dbus = null;
        this._service?.destroy();
        this._service = null;
        this._indicator?.destroy();
        this._indicator = null;
    }
}
