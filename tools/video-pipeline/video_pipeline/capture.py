"""Real-UI capture with Playwright (PO-A2).

Viewport 390x844 (9:16-ish phone). Each ui_capture scene gets its own
recorded video clip (webm) via Playwright's video recording. Selectors
use data-testid anchors verified in src/app/app-chrome.tsx:
stage-loop-sentence, stage-rate / stage-rate-option-0.75, self-grade-tap,
self-grade-stopped (Ổn / Chưa ổn text buttons).
"""
from __future__ import annotations

from pathlib import Path


class CaptureError(RuntimeError):
    pass


def _dismiss_speaking_prompt(page) -> None:
    off = page.locator("[data-testid='speaking-prompt-off']")
    if off.count() == 0:
        return  # LOCAL PATCH: seed already has prompt off; avoid 4s waits
    try:
        off.first.wait_for(state="visible", timeout=4_000)
        off.first.click(timeout=5_000)
        page.locator("[data-testid='speaking-prompt']").wait_for(state="hidden", timeout=5_000)
    except Exception:
        pass  # prompt absent or already gone; grade flow still tries its rows
    page.wait_for_timeout(400)


def _dismiss_player_tour(page) -> None:
    # LOCAL RENDER PATCH (uncommitted): first-run player tour card would
    # cover the bottom of every practice clip; skip it for the sample.
    try:
        skip = page.locator("[data-testid='player-tour-skip']")
        if skip.count():
            skip.first.click(timeout=3_000)
            page.wait_for_timeout(400)
    except Exception:
        pass


def _pause_playback(page) -> None:
    # LOCAL RENDER PATCH: freeze the sentence counter for the progress scene.
    try:
        page.locator("button[aria-label='Tạm dừng nhanh']").first.click(timeout=3_000)
    except Exception:
        try:
            page.evaluate("""() => {
              const b = [...document.querySelectorAll('button')].find(x =>
                /tạm dừng|pause/i.test(x.getAttribute('aria-label') || ''));
              if (b) b.click();
            }""")
        except Exception:
            pass
    page.wait_for_timeout(400)


def _open_practice(page, base_url: str) -> None:
    page.goto(base_url + "/", wait_until="networkidle")
    # Sample lesson is auto-seeded by providers.tsx on first load; its
    # "Phát" (Play) button opens the practice stage.
    page.locator("button", has_text="Phát").first.click()
    # LOCAL RENDER PATCH (uncommitted): stage-en only renders at reveal;
    # listen/speak phases use stage-en-listening/-speaking. Accept any.
    page.wait_for_selector("[data-testid='stage-en'], [data-testid='stage-en-listening'], [data-testid='stage-en-speaking']", timeout=60_000)
    _dismiss_player_tour(page)
    _dismiss_speaking_prompt(page)
    # The speaking prompt can re-appear once playback starts/reveals;
    # dismiss again shortly after opening so clips start modal-free.
    page.wait_for_timeout(800)
    _dismiss_speaking_prompt(page)


def _ensure_practice_stage(page, base_url: str) -> None:
    if page.locator("[data-testid='stage-en'], [data-testid='stage-en-listening'], [data-testid='stage-en-speaking']").count() == 0:
        _open_practice(page, base_url)


APP_REGION_W = 499
CAPTURE_W, CAPTURE_H = 390, 844
def _map_rect(rect):
    s = 1080 / CAPTURE_H
    return {'x': round(rect['x']*s), 'y': round(rect['y']*s), 'width': round(rect['width']*s), 'height': round(rect['height']*s)}
def _rect(page, locator):
    return _map_rect(locator.first.evaluate("e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}}"))
def _counter_rect(page):
    return _map_rect(page.evaluate("()=>{const h=[...document.querySelectorAll('h2')].find(e=>/Câu/.test(e.textContent||'')); if(!h) throw new Error('counter h2 not found'); const r=h.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}}"))

def capture_scene(
    ui_action: str,
    out_dir: Path,
    base_url: str,
    viewport: tuple[int, int] = (390, 844),
) -> tuple[Path, dict | None, float]:
    # LOCAL RENDER PATCH (uncommitted): also returns action_at_sec (clip
    # seconds when the anchor tap happens) so render can align highlight.
    import time as _time

    _t0 = _time.monotonic()

    def _now() -> float:
        return _time.monotonic() - _t0
    from playwright.sync_api import sync_playwright

    out_dir.mkdir(parents=True, exist_ok=True)
    launch_kwargs: dict = {
        "args": ["--autoplay-policy=no-user-gesture-required", "--mute-audio",
                 "--disable-gpu", "--no-sandbox"]
    }
    # The headless-shell build crashes when the player stage opens on this
    # host (verified); prefer the full Chromium build when present.
    import glob as _glob
    import os

    override = os.environ.get("VIDEO_PIPELINE_CHROMIUM")
    candidates = [override] if override else sorted(
        _glob.glob(str(Path.home() / ".cache/ms-playwright/chromium-*/chrome-linux64/chrome"))
    )
    candidates = [c for c in candidates if c and Path(c).exists()]
    if candidates:
        launch_kwargs["executable_path"] = candidates[-1]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**launch_kwargs)
        context = browser.new_context(
            viewport={"width": viewport[0], "height": viewport[1]},
            record_video_dir=str(out_dir),
            record_video_size={"width": viewport[0], "height": viewport[1]},
            device_scale_factor=2,
        )
        page = context.new_page()
        # Headless Chromium's speechSynthesis may never fire onend (the app
        # has a watchdog for exactly this, ADR 0085). Complete utterances
        # quickly so the real UI can reach the reveal/grade phases.
        from .seed import seed_init_script
        page.add_init_script(seed_init_script())
        page.add_init_script(
            """
            try { localStorage.setItem('kwankii.playerTourSeen.v1', '1'); } catch(e) {}
            window.speechSynthesis = window.speechSynthesis || {};
            window.speechSynthesis.speak = function(u) {
              if (u) setTimeout(function(){ try { u.onend && u.onend(); } catch(e){} }, 250);
            };
            window.speechSynthesis.cancel = function(){};
            window.speechSynthesis.getVoices = function(){ return []; };
            window.speechSynthesis.pause = function(){};
            window.speechSynthesis.resume = function(){};
            """
        )
        highlight = None
        action_at = 0.0
        _t0 = _time.monotonic()  # LOCAL PATCH: exclude browser launch skew
        try:
            if ui_action == "open_practice":
                page.goto(base_url + "/", wait_until="networkidle")
                play = page.locator("button", has_text="Phát").first
                highlight = _rect(page, play)
                page.wait_for_timeout(900)
                action_at = _now()
                play.click()
                page.wait_for_selector("[data-testid='stage-en'], [data-testid='stage-en-listening'], [data-testid='stage-en-speaking']", timeout=60_000)
                _dismiss_player_tour(page)
                _dismiss_speaking_prompt(page); page.wait_for_timeout(800); _dismiss_speaking_prompt(page)
                page.wait_for_timeout(2000)
            elif ui_action == "show_progress":
                _ensure_practice_stage(page, base_url)
                highlight = _counter_rect(page)
                action_at = _now()
                page.wait_for_timeout(2600)
            elif ui_action == "toggle_loop_sentence":
                _ensure_practice_stage(page, base_url)
                loop = page.locator("[data-testid='stage-loop-sentence']").first
                page.wait_for_timeout(900)
                action_at = _now()
                loop.click(timeout=10_000)
                page.wait_for_timeout(400)
                highlight = _rect(page, loop)
                page.wait_for_timeout(1800)
            elif ui_action == "set_speed_075":
                _ensure_practice_stage(page, base_url)
                rate = page.locator("[data-testid='stage-rate']").first
                if rate.count() == 0:
                    raise CaptureError("speed affordance absent: [data-testid='stage-rate'] not found")
                highlight = _rect(page, rate)
                page.wait_for_timeout(900)
                action_at = _now()
                rate.click(timeout=10_000)
                page.wait_for_timeout(600)
                opt = page.locator("[data-testid='stage-rate-option-0.75']")
                if opt.count() == 0:
                    raise CaptureError("0.75x option absent in speed picker")
                opt.first.click(timeout=10_000)
                page.wait_for_timeout(2200)
            elif ui_action in ("tap_grade_ok", "tap_grade_not_ok"):
                _ensure_practice_stage(page, base_url)
                label = "Ổn" if ui_action == "tap_grade_ok" else "Chưa ổn"
                stopped = page.locator("[data-testid='self-grade-stopped']")
                if stopped.get_by_role("button", name=label, exact=True).count():
                    _b = stopped.get_by_role("button", name=label, exact=True).first
                    highlight = _rect(page, _b)
                    page.wait_for_timeout(900)
                    action_at = _now()
                    _b.click(timeout=10_000)
                else:
                    # Playing path: reveal shows «Tự chấm» tap; after tapping
                    # it the grade row appears — anchor on «Ổn» (re-measured).
                    tap = page.locator("[data-testid='self-grade-tap']").first
                    tap.wait_for(state="visible", timeout=60_000)
                    page.wait_for_timeout(900)
                    tap.click(timeout=10_000)
                    page.wait_for_timeout(900)
                    ok = page.locator("[data-testid='self-grade']").get_by_role(
                        "button", name=label, exact=True).first
                    ok.wait_for(state="visible", timeout=10_000)
                    highlight = _rect(page, ok)
                    page.wait_for_timeout(900)
                    action_at = _now()
                    ok.click(timeout=10_000)
                page.wait_for_timeout(2200)
            else:
                raise CaptureError(f"unknown ui_action: {ui_action}")
            video = page.video
            context.close()
            clip_path = video.path() if video else None
            browser.close()
        except Exception:
            try:
                context.close()
                browser.close()
            except Exception:
                pass
            raise
    if not clip_path:
        raise CaptureError("no video recorded")
    return Path(clip_path), highlight, action_at
