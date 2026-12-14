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
    try:
        off.first.wait_for(state="visible", timeout=4_000)
        off.first.click(timeout=5_000)
        page.locator("[data-testid='speaking-prompt']").wait_for(state="hidden", timeout=5_000)
    except Exception:
        pass  # prompt absent or already gone; grade flow still tries its rows
    page.wait_for_timeout(400)


def _open_practice(page, base_url: str) -> None:
    page.goto(base_url + "/", wait_until="networkidle")
    # Sample lesson is auto-seeded by providers.tsx on first load; its
    # "Phát" (Play) button opens the practice stage.
    page.locator("button", has_text="Phát").first.click()
    page.wait_for_selector("[data-testid='stage-en']", timeout=15_000)
    _dismiss_speaking_prompt(page)
    # The speaking prompt can re-appear once playback starts/reveals;
    # dismiss again shortly after opening so clips start modal-free.
    page.wait_for_timeout(800)
    _dismiss_speaking_prompt(page)


def _ensure_practice_stage(page, base_url: str) -> None:
    if page.locator("[data-testid='stage-en']").count() == 0:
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
) -> tuple[Path, dict | None]:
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
        try:
            if ui_action == "open_practice":
                page.goto(base_url + "/", wait_until="networkidle")
                play = page.locator("button", has_text="Phát").first
                highlight = _rect(page, play)
                play.click()
                page.wait_for_selector("[data-testid='stage-en']", timeout=15_000)
                _dismiss_speaking_prompt(page); page.wait_for_timeout(800); _dismiss_speaking_prompt(page)
                page.wait_for_timeout(1200)
            elif ui_action == "show_progress":
                _ensure_practice_stage(page, base_url)
                page.wait_for_timeout(600)
                highlight = _counter_rect(page)
                page.wait_for_timeout(1200)
            elif ui_action == "toggle_loop_sentence":
                _ensure_practice_stage(page, base_url)
                loop = page.locator("[data-testid='stage-loop-sentence']").first
                highlight = _rect(page, loop)
                loop.click(timeout=10_000)
                page.wait_for_timeout(1000)
            elif ui_action == "set_speed_075":
                _ensure_practice_stage(page, base_url)
                rate = page.locator("[data-testid='stage-rate']").first
                if rate.count() == 0:
                    raise CaptureError("speed affordance absent: [data-testid='stage-rate'] not found")
                highlight = _rect(page, rate)
                rate.click(timeout=10_000)
                opt = page.locator("[data-testid='stage-rate-option-0.75']")
                if opt.count() == 0:
                    raise CaptureError("0.75x option absent in speed picker")
                opt.first.click(timeout=10_000)
                page.wait_for_timeout(1000)
            elif ui_action in ("tap_grade_ok", "tap_grade_not_ok"):
                _ensure_practice_stage(page, base_url)
                label = "Ổn" if ui_action == "tap_grade_ok" else "Chưa ổn"
                stopped = page.locator("[data-testid='self-grade-stopped']")
                try:
                    _b = stopped.get_by_role("button", name=label, exact=True).first
                    _b.wait_for(state="visible", timeout=3_000)
                    highlight = _rect(page, _b)
                except Exception:
                    pass
                if stopped.get_by_role("button", name=label, exact=True).count():
                    stopped.get_by_role("button", name=label, exact=True).first.click(timeout=10_000)
                else:
                    # Playing path: grade tap appears at the reveal phase.
                    page.locator("[data-testid='self-grade-tap']").first.wait_for(
                        state="visible", timeout=30_000)
                    page.locator("[data-testid='self-grade-tap']").first.click(timeout=10_000)
                    page.wait_for_timeout(600)
                    page.locator("[data-testid='self-grade']").get_by_role(
                        "button", name=label, exact=True).first.click(timeout=10_000)
                page.wait_for_timeout(1000)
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
    return Path(clip_path), highlight
