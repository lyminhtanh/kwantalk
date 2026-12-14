"""CLI: run the graph; human_review is resolved via a JSON state file.

Usage:
  python -m video_pipeline.cli --workdir out --approve
  python -m video_pipeline.cli --workdir out --review-file review.json
review.json: {"action":"approve"} | {"action":"edit","scenes":[...]} | {"action":"abort"}
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

from langgraph.types import Command

from .graph import build_graph
from .state import default_state


def _wait_for_server(url: str, timeout_s: float = 120.0) -> bool:
    import urllib.request

    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as resp:
                if resp.status < 600:  # any HTTP response (even 500 shell) = server up
                    return True
        except urllib.error.HTTPError:
            return True  # any HTTP response (even 500 shell) = server up
        except Exception:
            time.sleep(2)
    return False


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="video-pipeline")
    ap.add_argument("--workdir", default="out")
    ap.add_argument("--base-url", default="http://127.0.0.1:3210")
    ap.add_argument("--thread-id", default="sample-1")
    ap.add_argument("--approve", action="store_true", help="auto-approve at human_review")
    ap.add_argument("--review-file", help="JSON {action, scenes?} for human_review")
    ap.add_argument("--start-dev-server", action="store_true",
                    help="start `npm run dev` from repo root if base-url unreachable")
    ap.add_argument("--topic", default="Hướng dẫn luyện tập câu bằng KwanTalk")
    args = ap.parse_args(argv)

    workdir = Path(args.workdir).resolve()
    workdir.mkdir(parents=True, exist_ok=True)

    server_proc = None
    if args.start_dev_server and not _wait_for_server(args.base_url, timeout_s=5):
        repo_root = Path(__file__).resolve().parents[3]
        port = args.base_url.rsplit(":", 1)[-1].strip("/")
        print(f"starting dev server on port {port} from {repo_root}", flush=True)
        server_proc = subprocess.Popen(
            ["npm", "run", "dev", "--", "-H", "127.0.0.1", "-p", port],
            cwd=str(repo_root),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if not _wait_for_server(args.base_url, timeout_s=180):
            print("dev server did not come up", file=sys.stderr)
            server_proc.terminate()
            return 2

    try:
        state = default_state(str(workdir), base_url=args.base_url)
        state["topic"] = args.topic
        graph = build_graph()
        config = {"configurable": {"thread_id": args.thread_id}}

        result = graph.invoke(state, config)
        rounds = 0
        while result.get("__interrupt__") and rounds < 10:
            rounds += 1
            interrupt = result["__interrupt__"][0].value
            itype = interrupt.get("type")
            print(f"INTERRUPT {itype}: {json.dumps(interrupt, ensure_ascii=False)[:1000]}", flush=True)
            if itype == "human_review":
                (workdir / "review-scenes.json").write_text(
                    json.dumps(interrupt.get("scenes", []), ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                if args.review_file:
                    decision = json.loads(Path(args.review_file).read_text(encoding="utf-8"))
                elif args.approve:
                    decision = {"action": "approve"}
                else:
                    decision = {"action": "abort"}
                    print("no --approve/--review-file given: aborting at human_review", flush=True)
            elif itype == "agent_review_exhausted":
                decision = {"action": "abort"}
            elif itype == "retry_exhausted":
                decision = {"action": "abort"}
            else:
                decision = {"action": "abort"}
            result = graph.invoke(Command(resume=decision), config)

        final = graph.get_state(config).values
        print(json.dumps(
            {
                "error": final.get("error"),
                "review_status": final.get("review_status"),
                "review_gate": final.get("review_gate"),
                "review_gate_round": final.get("review_gate_round"),
                "review_gate_passing_hash": final.get("review_gate_passing_hash"),
                "output_mp4_path": final.get("output_mp4_path"),
                "srt_path": final.get("srt_path"),
                "retry_counts": final.get("retry_counts"),
                "scenes": [
                    {k: s.get(k) for k in ("id", "kind", "status", "duration_sec", "error")}
                    for s in final.get("scenes", [])
                ],
            },
            ensure_ascii=False, indent=2,
        ))
        return 1 if final.get("error") else 0
    finally:
        if server_proc is not None:
            server_proc.terminate()


if __name__ == "__main__":
    raise SystemExit(main())
