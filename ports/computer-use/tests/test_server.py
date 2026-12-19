"""Unit tests for the pure helpers. Run: uv run --no-project --with pytest pytest -q tests"""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import server  # noqa: E402


def test_hidpi_stage_layout():
    # 3024x1964 panel at scale 2: the stage is 1512x982 logical pixels
    lay = server.layout_from_stage(1512, 982)
    assert lay.factor == pytest.approx(1456 / 1512)
    assert lay.shot_size == (1456, 946)


def test_coordinates_round_trip():
    lay = server.layout_from_stage(1512, 982)
    assert lay.to_logical(1456, 946) == (1512, 982)
    assert lay.to_shot(200, 150) == (193, 144)
    for x, y in [(0, 0), (1455, 945), (123, 456)]:
        assert lay.to_shot(*lay.to_logical(x, y)) == pytest.approx((x, y), abs=1)


def test_small_stage_is_not_upscaled():
    lay = server.layout_from_stage(1280, 800)
    assert lay.factor == 1.0
    assert lay.shot_size == (1280, 800)


def test_empty_stage_raises():
    with pytest.raises(RuntimeError):
        server.layout_from_stage(0, 0)


def test_parse_combo():
    assert server.parse_combo("super+Return") == [125, 28]
    assert server.parse_combo("Ctrl + Shift + T") == [29, 42, 20]
    assert server.parse_combo("F12") == [88]


@pytest.mark.parametrize("bad", ["", "ctrl+nope", "hyper+a"])
def test_parse_combo_rejects_unknown(bad):
    with pytest.raises(ValueError):
        server.parse_combo(bad)


def test_scroll_steps():
    assert server.scroll_steps("down", 3) == (0, 3)
    assert server.scroll_steps("up", 2) == (0, -2)
    assert server.scroll_steps("left", 1) == (-1, 0)
    with pytest.raises(ValueError):
        server.scroll_steps("sideways", 1)


WINS = [
    {"id": 7, "title": "Inbox - Mail", "wm_class": "thunderbird", "workspace": 0,
     "x": 100, "y": 50, "width": 800, "height": 600, "focused": True, "minimized": False},
    {"id": 3, "title": "Terminal", "wm_class": "org.gnome.Ptyxis", "workspace": -1,
     "x": 0, "y": 0, "width": 1512, "height": 982, "focused": False, "minimized": True},
]


def test_format_windows_in_screenshot_pixels():
    out = server.format_windows(WINS, server.layout_from_stage(1512, 982)).splitlines()
    assert out[0] == "#7 [ws 1] thunderbird — Inbox - Mail @ (96, 48) 770x578 (focused)"
    assert out[1] == "#3 [ws all] org.gnome.Ptyxis — Terminal @ (0, 0) 1456x946 (minimized)"
    assert server.format_windows([], server.layout_from_stage(1512, 982)) == "no windows"


def test_pick_window():
    assert server.pick_window(WINS, "#3")["id"] == 3
    assert server.pick_window(WINS, "7")["id"] == 7
    assert server.pick_window(WINS, "ptyxis")["id"] == 3
    assert server.pick_window(WINS, "MAIL")["id"] == 7
    with pytest.raises(ValueError):
        server.pick_window(WINS, "firefox")
