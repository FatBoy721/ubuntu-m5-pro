// gnome-shell --automation-script for the computer-use extension test.
// Builds a target box and an entry, records every pointer/key event the stage
// sees, and exports org.cutest.Probe so the Python client can read the state.
// The shell exits when the client calls Finish (or after 240 s).
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

export const METRICS = {};
const UUID = 'computer-use@ubuntu-m5-pro';
const PROBE = `<node><interface name="org.cutest.Probe">
  <method name="State"><arg type="s" direction="out"/></method>
  <method name="Reset"/>
  <method name="FocusEntry"/>
  <method name="ToggleSwitch"/>
  <method name="Finish"><arg type="s" direction="in"/></method>
</interface></node>`;

export async function run() {
    const log = s => print(`CUTEST ${s}`);
    await Scripting.sleep(1000);
    let ext = Main.extensionManager.lookup(UUID);
    if (ext && ext.state !== 1) {
        Main.extensionManager.enableExtension(UUID);
        await Scripting.sleep(1000);
        ext = Main.extensionManager.lookup(UUID);
    }
    log(`extension state=${ext?.state} error=${ext?.error ?? ''}`);
    Main.overview.hide();

    const target = new St.Widget({reactive: true, x: 100, y: 100, width: 200, height: 100,
        style: 'background-color: #c03030;'});
    const entry = new St.Entry({x: 100, y: 300, width: 500, height: 40, can_focus: true,
        style: 'background-color: white; color: black;'});
    Main.layoutManager.addTopChrome(target);
    Main.layoutManager.addTopChrome(entry);

    let events = [];
    const T = Clutter.EventType;
    global.stage.connect('captured-event', (_s, ev) => {
        const type = ev.type();
        const [x, y] = ev.get_coords();
        const rec = {x: Math.round(x), y: Math.round(y), time: ev.get_time()};
        if (type === T.BUTTON_PRESS || type === T.BUTTON_RELEASE)
            events.push({...rec, t: type === T.BUTTON_PRESS ? 'press' : 'release', b: ev.get_button(),
                onTarget: global.stage.get_event_actor(ev) === target});
        else if (type === T.SCROLL)
            events.push({...rec, t: 'scroll', d: ev.get_scroll_direction()});
        else if (type === T.KEY_PRESS)
            events.push({t: 'key', sym: ev.get_key_symbol(), state: ev.get_state()});
        return Clutter.EVENT_PROPAGATE;
    });

    let finished;
    const done = new Promise(resolve => (finished = resolve));
    const probe = Gio.DBusExportedObject.wrapJSObject(PROBE, {
        State() {
            const ind = Main.panel.statusArea[UUID];
            const [px, py] = global.get_pointer();
            return JSON.stringify({
                events, entry: entry.get_text(), pointer: [px, py],
                stage: global.stage.get_size(),
                scale: St.ThemeContext.get_for_stage(global.stage).scale_factor,
                indicator: ind ? {visible: ind.container.visible && ind.visible,
                    mapped: ind.container.mapped, switchOn: ind._switch.state,
                    status: ind._status.label.text} : null,
                keyFocus: global.stage.get_key_focus() === entry.clutter_text,
                focusApp: global.display.focus_window?.get_title() ?? null,
            });
        },
        Reset() {
            events = [];
            entry.set_text('');
        },
        ToggleSwitch() {
            Main.panel.statusArea[UUID]._switch.toggle();
        },
        FocusEntry() {
            global.stage.set_key_focus(entry.clutter_text);
        },
        Finish(msg) {
            log(`finish ${msg}`);
            finished();
        },
    });
    probe.export(Gio.DBus.session, '/org/cutest/Probe');
    const file = `${GLib.getenv('CUTEST_DIR')}/ready`;
    GLib.file_set_contents(file, Gio.DBus.session.get_unique_name() ?? 'ready');
    log('ready');
    await Promise.race([done, Scripting.sleep(240000)]);
    probe.unexport();
}
