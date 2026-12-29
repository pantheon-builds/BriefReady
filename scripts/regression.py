#!/usr/bin/env python3
"""Run the offline Round 3 regression gate and save results. Never deploys."""
import argparse
import datetime
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import time
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
BROWSER = ROOT / "qa" / "browser"
NPM = shutil.which("npm")
NODE = shutil.which("node")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quick", action="store_true", help="Skip build/browser; not a full release gate")
    parser.add_argument("--install", action="store_true", help="Install QA dependencies in active Python environment")
    args = parser.parse_args()
    if not NPM or not NODE:
        parser.error("Node.js and npm are required")
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    out = ROOT / ".qa-results" / stamp
    out.mkdir(parents=True)
    env = os.environ.copy()
    env.update(GEMINI_API_KEY="", GOOGLE_API_KEY="", APP_ENV="development",
               NEXT_TELEMETRY_DISABLED="1", NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:8765",
               NEXT_PUBLIC_USE_MOCK_FALLBACK="false",
               BRIEFREADY_TEST_URL="http://127.0.0.1:3017",
               BRIEFREADY_TEST_API="http://127.0.0.1:8765",
               BRIEFREADY_MATRIX_LOG=str(out/"controlled-matrix.jsonl"),
               BRIEFREADY_QA_OUTPUT=str(out))
    env.setdefault("BROWSER_TEST_MODULES", str(BROWSER/"node_modules"))
    steps = []
    servers = []
    completed = False

    def run(name, cmd, cwd, timeout=360):
        started = time.monotonic()
        print(f"\n=== {name} ===", flush=True)
        log = out / f"{name}.log"
        try:
            with log.open("w", encoding="utf-8") as fh:
                result = subprocess.run(cmd, cwd=cwd, env=env, stdout=fh, stderr=subprocess.STDOUT, timeout=timeout)
            code = result.returncode
        except subprocess.TimeoutExpired:
            code = 124
        except OSError as exc:
            log.write_text(str(exc), encoding="utf-8")
            code = 1
        print(log.read_text(encoding="utf-8", errors="replace"), end="", flush=True)
        steps.append({"name":name,"status":"pass" if code==0 else "fail","exit_code":code,
                      "seconds":round(time.monotonic()-started,2),"log":log.name})
        return code == 0

    def serve(name, cmd, cwd, url):
        log = (out/f"{name}.log").open("w", encoding="utf-8")
        try:
            proc = subprocess.Popen(cmd,cwd=cwd,env=env,stdout=log,stderr=subprocess.STDOUT,
                  start_new_session=(os.name!="nt"))
        finally:
            log.close()
        servers.append(proc)
        deadline = time.monotonic()+60
        while time.monotonic()<deadline:
            if proc.poll() is not None:
                break
            try:
                with urlopen(url,timeout=2) as response:
                    if response.status==200:
                        return
            except (OSError, ValueError):
                time.sleep(.3)
        raise RuntimeError(f"{name} did not become ready; check its log")

    try:
        if args.install:
            if not run("install-python",[sys.executable,"-m","pip","install","-r",str(ROOT/"qa"/"requirements.txt")],ROOT): return 1
            if not run("install-frontend",[NPM,"ci"],FRONTEND): return 1
            if not args.quick and not run("install-browser",[NPM,"ci"],BROWSER): return 1
        backend_ok = run("backend",[sys.executable,"-m","pytest","tests","ai_ml/tests","-q"],BACKEND)
        run("offline-evaluator",[sys.executable,"-c",
            "from ai_ml.evaluation.evaluator import run_input_safety_checks, run_quality_checks; "
            "r=[run_input_safety_checks(),run_quality_checks()]; print(r); "
            "raise SystemExit(int(any(x['failed'] for x in r)))"],BACKEND)
        for name in ["unit","integrations"]:
            run(f"frontend-{name}",[NODE,f"tests/round3-{name}.cjs"],FRONTEND)
        run("frontend-release-config",[NODE,"tests/round3-release-config.cjs"],FRONTEND)
        run("release-smoke",[sys.executable,"scripts/release_smoke.py"],ROOT)
        run("typescript",[NODE,"node_modules/typescript/bin/tsc","--noEmit"],FRONTEND)
        if backend_ok:
            run("cross-contract",[NODE,"tests/round3-cross-contract.cjs",str(out/"controlled-matrix.jsonl")],FRONTEND)
        else:
            steps.append({"name":"cross-contract","status":"blocked","reason":"backend suite failed"})
        if not args.quick:
            built=run("production-build",[NPM,"run","build"],FRONTEND,timeout=420)
            if built:
                for port in (3017,8765):
                    with socket.socket() as sock:
                        try: sock.bind(("127.0.0.1",port))
                        except OSError: raise RuntimeError(f"QA port {port} in use; stop your own server and retry")
                serve("backend-server",[sys.executable,"tests/local_qa_server.py"],BACKEND,env["BRIEFREADY_TEST_API"]+"/health")
                serve("frontend-server",[NODE,"node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3017"],FRONTEND,env["BRIEFREADY_TEST_URL"])
                for name in ["browser","local-browser","axe"]:
                    run(f"browser-{name}",[NODE,f"tests/round3-{name}.cjs"],FRONTEND,timeout=300)
                for mode in ["ui","scene"]:
                    run(f"winter-{mode}",[NODE,"tests/round3-winter.cjs",f"--{mode}-only"],FRONTEND,timeout=360)
                run("performance-lifecycle",[NODE,"tests/round3-performance.cjs"],FRONTEND,timeout=180)
            else:
                steps.append({"name":"browser-suite","status":"blocked","reason":"production build failed"})
        completed = True
        return 0 if all(s["status"]=="pass" for s in steps) else 1
    except (RuntimeError,OSError) as exc:
        print(f"QA infrastructure error: {exc}",file=sys.stderr)
        steps.append({"name":"infrastructure","status":"fail","reason":str(exc)})
        return 1
    finally:
        for proc in reversed(servers):
            if proc.poll() is None:
                try:
                    if os.name!="nt": os.killpg(proc.pid,signal.SIGTERM)
                    else: proc.terminate()
                    proc.wait(timeout=8)
                except (OSError,subprocess.TimeoutExpired):
                    if proc.poll() is None:
                        if os.name!="nt": os.killpg(proc.pid,signal.SIGKILL)
                        else: proc.kill()
                        proc.wait()
        report={"scope":"offline-controlled; no real Gemini calls","mode":"quick" if args.quick else "full",
                "completed":completed, "passed":completed and bool(steps) and all(s["status"]=="pass" for s in steps),"steps":steps}
        (out/"summary.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
        print(f"\nQA report: {out}/summary.json",flush=True)

if __name__=="__main__":
    sys.exit(main())
