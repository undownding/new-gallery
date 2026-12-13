#!/usr/bin/python3 -I
"""Persist the gallery's HTTPS site on this host. Never change public DNS routing."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import ProxyHandler, build_opener

DOMAIN = "pic.undownding.dev"
ROOT = Path("/etc/caddy")
MAIN = ROOT / "Caddyfile"
SITE = ROOT / (DOMAIN + ".caddy")
SOURCE = Path(__file__).resolve().with_name(SITE.name)
ENV = ROOT / "cloudflare.env"
API = "http://127.0.0.1:2019/config/"
BACKUPS = Path("/var/backups/new-gallery-caddy")
SYSTEMCTL = "/usr/bin/systemctl"
CADDY = "/usr/bin/caddy"
LOCAL = build_opener(ProxyHandler({}))


def command(argv, data=None, timeout=35):
    result = subprocess.run(argv, input=data, cwd=ROOT, capture_output=True, timeout=timeout)
    if result.returncode:
        # Caddy errors can contain expanded credentials. Do not dump the environment or logs.
        raise RuntimeError(f"命令失败（退出码 {result.returncode}） {' '.join(map(str, argv))}")
    return result.stdout


def caddy(*args, data=None):
    prefix = ["/usr/sbin/runuser", "-u", "caddy", "--"] if os.geteuid() == 0 else []
    return command([*prefix, CADDY, *args], data)


def validate(text):
    caddy("validate", "--adapter", "caddyfile", "--config", "-", "--envfile", ENV, data=text)


def adapt(text):
    return json.loads(caddy("adapt", "--adapter", "caddyfile", "--config", "-", data=text))


def live():
    with LOCAL.open(API, timeout=8) as response:
        return json.load(response)


def plan(original, fragment):
    directive = f"import {SITE}".encode()
    matches = list(re.finditer(rb"(?m)^[ \t]*" + re.escape(directive) + rb"[ \t]*(?:#[^\n]*)?$", original))
    if len(matches) > 1:
        raise RuntimeError("主配置中有重复的画廊 import，请先检查。")
    if not matches and DOMAIN.encode() in original:
        raise RuntimeError("主配置已包含同名站点，请先检查，避免重复配置。")
    main = original if matches else original.rstrip(b"\n") + b"\n\n" + directive + b"\n"
    if matches:
        match = matches[0]
        merged = original[:match.start()] + fragment.rstrip() + original[match.end():]
    else:
        merged = original + b"\n" + fragment
    return main, merged


def atomic(path, data, metadata=None):
    fd, name = tempfile.mkstemp(prefix=".gallery-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as tmp:
            tmp.write(data)
            tmp.flush()
            if metadata:
                os.fchown(fd, metadata.st_uid, metadata.st_gid)
            os.fchmod(fd, (metadata.st_mode & 0o777) if metadata else 0o644)
            os.fsync(fd)
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def update(check):
    for path in (MAIN, SITE):
        if path.is_symlink() or (path.exists() and not path.is_file()):
            raise RuntimeError(f"拒绝覆盖非普通文件 {path}")
    command([SYSTEMCTL, "is-active", "--quiet", "caddy"])
    original = MAIN.read_bytes()
    previous = SITE.read_bytes() if SITE.exists() else None
    fragment = SOURCE.read_bytes()
    main, merged = plan(original, fragment)
    validate(merged)
    target = adapt(merged)
    disk = adapt(original)
    running = live()
    if running != disk and running != target:
        raise RuntimeError("运行配置与磁盘、预期配置均不一致，已停止以保护其他站点。")
    changed = original != main or previous != fragment
    reload_needed = running != target
    print("配置校验通过。%s，%s。" % (
        "需要更新磁盘配置" if changed else "磁盘配置已一致",
        "需要重载" if reload_needed else "无需重载"
    ))
    if check or not (changed or reload_needed):
        return

    BACKUPS.mkdir(mode=0o700, parents=True, exist_ok=True)
    backup = Path(tempfile.mkdtemp(prefix=time.strftime("%Y%m%d-%H%M%S-"), dir=BACKUPS))
    shutil.copy2(MAIN, backup / MAIN.name)
    if previous is not None:
        shutil.copy2(SITE, backup / SITE.name)
    print(f"原配置备份保存在 {backup}")
    main_stat = MAIN.stat()
    site_stat = SITE.stat() if previous is not None else None
    if (MAIN.read_bytes() != original or (SITE.read_bytes() if SITE.exists() else None) != previous
            or live() != running):
        raise RuntimeError("检测到并发配置变更，未写入。")
    try:
        if previous != fragment:
            atomic(SITE, fragment, site_stat)
        if original != main:
            atomic(MAIN, main, main_stat)
        caddy("validate", "--config", MAIN, "--envfile", ENV)
        if adapt(MAIN.read_bytes()) != target or live() != running:
            raise RuntimeError("磁盘配置或运行配置发生意外变化。")
        if reload_needed:
            command([SYSTEMCTL, "reload", "caddy"], timeout=60)
        if live() != target:
            raise RuntimeError("Caddy 运行配置与预期不一致。")
        print(f"已持久化 {DOMAIN} 的 443 站点，公网解析未改动。")
    except (Exception, KeyboardInterrupt):
        print("更新失败，正在恢复原配置。", file=sys.stderr)
        if original != main:
            atomic(MAIN, original, main_stat)
        if previous != fragment:
            if previous is None:
                SITE.unlink(missing_ok=True)
            else:
                atomic(SITE, previous, site_stat)
        if reload_needed and live() == target:
            command([SYSTEMCTL, "reload", "caddy"], timeout=60)
        if live() != running:
            raise RuntimeError(f"请检查运行状态，原文件备份在 {backup}")
        print("已恢复更新前的配置。", file=sys.stderr)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只检查，不改文件或重载服务")
    args = parser.parse_args()
    if os.geteuid() != 0 and not args.check:
        parser.error("写入 /etc/caddy 需要 sudo，预检可用 --check。")
    os.umask(0o077)
    fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        update(args.check)
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(f"更新未完成：{error}")
