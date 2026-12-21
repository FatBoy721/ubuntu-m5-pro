# Animated text screensaver for GNOME

Text effects on a black screen, on every display, in the style of Omarchy's screensaver. The effects come from
[TerminalTextEffects](https://github.com/ChrisBuilds/terminaltexteffects) (Ubuntu package `python3-terminaltexteffects`).

- `./install.sh` installs it for your user; `./install.sh --undo` removes it.
- It starts after 2.5 minutes without input and closes on any key, mouse movement or when the screen locks. GNOME's own
  screen-off and lock times stay as they are. It does not start while an app keeps the screen on, such as a video.
- Your text: `~/.config/text-screensaver/text.txt`. Show it now: the "Screensaver" app.

Tested on Ubuntu 26.04 (GNOME 50) with the built-in display: idle start, close on mouse movement, close on lock, no start
while locked. It uses about 70% of one core while shown. Not tested: a second display, a playing video.
