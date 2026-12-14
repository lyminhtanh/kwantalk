"""agent_review gate (ADR 0167): score (brief, scenes) against C1-C10.

Machine criteria are a hard veto (PO-R4) computed from validate_brief /
validate_script logic. Agent criteria go through AgentReviewer adapter
(PO-R8) so tests inject a fake; the built-in heuristic adapter reads the
same text fields a human reviewer would (narration/callout/purpose) and
always cites evidence (PO-R6: no evidence = not scored).
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Protocol

from .state import UI_ACTIONS, VideoPipelineState, validate_brief, validate_script

CRITERIA_IDS = [f"C{i}" for i in range(1, 11)]
AGENT_IDS = {"C3", "C4", "C5", "C6", "C7", "C9"}
DURATION_TOLERANCE = 0.20  # C8, PO proposal adopted for batch 1


def scenes_hash(scenes: list) -> str:
    return hashlib.sha256(json.dumps(scenes, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()[:16]


class AgentReviewer(Protocol):
    def review(self, brief: dict, scenes: list[dict]) -> list[dict]:
        """Return [{id, pass, evidence, detail?, score?}] for AGENT_IDS."""
        ...


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[^\W\d_]+", text.lower()) if len(w) > 2}


class HeuristicReviewer:
    """Deterministic stand-in adapter: checks anchors/hook/CTA textually."""

    def review(self, brief: dict, scenes: list[dict]) -> list[dict]:
        out: list[dict] = []
        # C3 purpose names the highlighted element
        bad3 = [s["id"] for s in scenes if not str(s.get("purpose") or "").strip()]
        out.append({"id": "C3", "pass": not bad3, "evidence": str((scenes[0].get("purpose") if scenes else "") or ""),
                    "detail": f"missing purpose: {bad3}" if bad3 else "all scenes carry a purpose"})
        # C4 narration anchors the visible element («...» quote or callout word overlap)
        bad4, ev4 = [], ""
        for s in scenes:
            if s.get("kind") != "ui_capture":
                continue
            narr = str(s.get("narration_vi") or "")
            callout = s.get("callout") or {}
            quoted = "«" in narr
            overlap = bool(_words(narr) & _words(f"{callout.get('title','')} {callout.get('body','')}"))
            if not (quoted or overlap):
                bad4.append(s["id"])
            elif not ev4:
                ev4 = narr
        out.append({"id": "C4", "pass": not bad4, "evidence": ev4,
                    "detail": f"unanchored narration: {bad4}" if bad4 else "every ui_capture narration names its element"})
        # C5 hook: brand + a question/doord pain in scene 0, not a button instruction
        first = str(scenes[0].get("narration_vi") or "") if scenes else ""
        out.append({"id": "C5", "pass": bool(scenes) and "?" in first and "KwanTalk" in first,
                    "evidence": first, "detail": "hook must name brand and pose the pain question first"})
        # C6 ABCD order: title hook -> ui_capture beats -> title CTA last
        kinds = [s.get("kind") for s in scenes]
        ok6 = bool(scenes) and kinds[0] == "title" and "ui_capture" in kinds and bool(scenes[-1].get("cta_text"))
        out.append({"id": "C6", "pass": ok6, "evidence": ",".join(str(s.get("id")) for s in scenes),
                    "detail": f"kinds={kinds}"})
        # C7 CTA consistency: last narration == cta_text
        last = scenes[-1] if scenes else {}
        out.append({"id": "C7", "pass": bool(last.get("cta_text")) and str(last.get("cta_text")).strip().rstrip(".") == str(last.get("narration_vi") or "").strip().rstrip("."),
                    "evidence": str(last.get("cta_text") or ""), "detail": "final narration/cta_text must be the single action"})
        # C9 callout does not contradict narration (word overlap with callout body/title)
        bad9, ev9 = [], ""
        for s in scenes:
            if s.get("kind") != "ui_capture":
                continue
            c = s.get("callout") or {}
            if not (_words(str(s.get("narration_vi") or "")) & _words(f"{c.get('title','')} {c.get('body','')}")):
                bad9.append(s["id"])
            elif not ev9:
                ev9 = str(c.get("title") or "")
        out.append({"id": "C9", "pass": not bad9, "evidence": ev9,
                    "detail": f"callout unrelated to narration: {bad9}" if bad9 else "callouts match narration"})
        return out


def _machine_criteria(state: VideoPipelineState, scenes: list[dict]) -> dict[str, dict]:
    errs = validate_script(scenes)  # type: ignore[arg-type]
    brief_errs = validate_brief(state)
    bad_c1 = [s.get("id") for s in scenes if (s.get("kind") == "ui_capture" and s.get("ui_action") not in UI_ACTIONS)
              or (s.get("kind") != "ui_capture" and s.get("ui_action") is not None)]
    kinds = [s.get("kind") for s in scenes]
    cta_scenes = [s.get("id") for s in scenes if str(s.get("cta_text") or "").strip()]
    planned = sum(float(s.get("planned_duration_sec") or 0) for s in scenes)
    target = float(state.get("target_duration_sec") or 0)
    within = target > 0 and abs(planned - target) <= DURATION_TOLERANCE * target
    bad_c9 = [s.get("id") for s in scenes if s.get("kind") == "ui_capture"
              and not all(str((s.get("callout") or {}).get(k) or "").strip() for k in ("kicker", "title", "body"))]
    return {
        "C1": {"pass": not bad_c1, "evidence": "; ".join(errs) or "all ui_action in closed enum", "detail": f"bad ui_action scenes: {bad_c1}"},
        "C2": {"pass": not errs, "evidence": "; ".join(errs) or "ids unique, kinds valid, narration/overlay present", "detail": "; ".join(errs)},
        "C3": {"pass": all(str(s.get("purpose") or "").strip() for s in scenes) and bool(scenes),
               "evidence": "purpose present on all scenes" if scenes else "", "detail": "machine: purpose exists per scene"},
        "C6": {"pass": bool(scenes) and kinds[0] == "title" and "ui_capture" in kinds and bool(scenes[-1].get("cta_text")),
               "evidence": f"title={kinds.count('title')} ui_capture={kinds.count('ui_capture')}", "detail": "machine: ABCD structure present"},
        "C7": {"pass": len(cta_scenes) == 1 and bool(scenes) and scenes[-1].get("id") == cta_scenes[0],
               "evidence": f"cta scenes: {cta_scenes}", "detail": "exactly one cta_text, on the last scene"},
        "C8": {"pass": within, "evidence": f"planned={planned:.1f}s target={target:.1f}s tol={DURATION_TOLERANCE:.0%}",
               "detail": f"planned {planned:.1f}s vs target {target:.1f}s"},
        "C9": {"pass": not bad_c9, "evidence": f"callout incomplete: {bad_c9}" if bad_c9 else "kicker/title/body on every ui_capture",
               "detail": f"incomplete callouts: {bad_c9}"},
        "C10": {"pass": not brief_errs, "evidence": "; ".join(brief_errs) or "brief valid", "detail": "; ".join(brief_errs)},
    }


def evaluate_review_gate(state: VideoPipelineState, reviewer: AgentReviewer) -> dict[str, Any]:
    scenes = [dict(s) for s in state.get("scenes", [])]
    machine = _machine_criteria(state, scenes)
    agent_raw = reviewer.review(dict(state), scenes)
    agent = {a["id"]: a for a in agent_raw if a.get("id") in AGENT_IDS}
    criteria: list[dict] = []
    incomplete = False
    for cid in CRITERIA_IDS:
        m = machine.get(cid)
        a = agent.get(cid)
        kind = "machine" if m is not None and a is None else ("agent" if a is not None and m is None else "hybrid")
        passed = True
        if m is not None:
            passed = passed and bool(m["pass"])
        evidence = ((m or {}).get("evidence") or "") if m else ""
        if a is not None:
            if not str(a.get("evidence") or "").strip():
                incomplete = True  # PO-R6: verdict without citation = not scored
                passed = False
            passed = passed and bool(a.get("pass"))
            if a.get("evidence"):
                evidence = f"{evidence} | agent: {a['evidence']}" if evidence else str(a["evidence"])
        elif cid in AGENT_IDS and m is None:
            incomplete = True
            passed = False
        criteria.append({"id": cid, "kind": kind, "pass": passed,
                         "score": (a or {}).get("score"), "evidence": evidence,
                         "detail": " ".join(x for x in [(m or {}).get("detail"), (a or {}).get("detail")] if x)})
    verdict = "pass" if all(c["pass"] for c in criteria) and not incomplete else "fail"
    return {"verdict": verdict, "criteria": criteria, "scenes_hash": scenes_hash(scenes),
            "incomplete": incomplete}
