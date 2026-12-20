"""Real NestJS, PostgreSQL and bundled client. Only the Telegram launch is simulated."""
import hashlib
import hmac
import json
import os
import secrets
import subprocess
import time
from contextlib import contextmanager
from urllib.parse import urlencode
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright, expect

secret = secrets.token_hex(32)
client = build_opener(ProxyHandler({}))
base = "http://127.0.0.1:4173"


@contextmanager
def process(directory, command, url, env):
    proc = subprocess.Popen(command, cwd=directory, env=env)
    try:
        for _ in range(80):
            if proc.poll() is not None:
                raise RuntimeError("Server failed to start")
            try:
                with client.open(url, timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(0.1)
        else:
            raise TimeoutError("Server not ready")
        assert proc.poll() is None
        yield
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def open_page(browser, actor, expired=False):
    data = {"auth_date": str(int(time.time()) - (600 if expired else 0)),
            "user": json.dumps({"id": actor})}
    check = "\n".join(f"{key}={value}" for key, value in data.items())
    derived = hmac.new(b"WebAppData", secret.encode(), hashlib.sha256).digest()
    data["hash"] = hmac.new(derived, check.encode(), hashlib.sha256).hexdigest()
    fragment = urlencode({"tgWebAppVersion": "8.0", "tgWebAppData": urlencode(data)})
    page = browser.new_page(viewport={"width": 360, "height": 700}, is_mobile=True)
    page.set_default_timeout(5000)
    page.route("https://telegram.org/**", lambda route: route.fulfill(status=200, body=""))
    page.add_init_script("location.hash=" + json.dumps(fragment))
    page.goto(base)
    return page


def balance(page):
    return "".join(page.inner_text("#balance").split())


def check_personal(browser):
    expired = open_page(browser, 602, expired=True)
    expect(expired.get_by_text("Нужен новый вход")).to_be_visible()
    assert expired.locator("#balance").count() == 0
    page = open_page(browser, 601)
    assert balance(page) == "0₽"
    assert "Демо" not in page.inner_text("main")
    page.click("#add")
    page.fill("#amount", "27,56")
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)
    assert balance(page) == "−27,56₽"
    assert page.evaluate("localStorage.length") == 0
    page.reload()
    assert balance(page) == "−27,56₽"
    other = open_page(browser, 602)
    assert balance(other) == "0₽"
    page.click(".edit-row")
    page.fill("#amount", "10")
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)
    assert balance(page) == "−10₽"
    page.click(".edit-row")
    page.click(".remove")
    page.click("#confirm .danger")
    expect(page.locator("#editor")).to_have_count(0)
    assert balance(page) == "0₽"
    print("Remote session, isolation and transaction lifecycle passed")


if __name__ == "__main__":
    if os.getenv("FINLAD_DISPOSABLE_DB") != "1":
        raise RuntimeError("Use bash scripts/test-db.sh")
    with process("apps/api", ["node_modules/.bin/tsx", "src/main.ts"],
                 "http://127.0.0.1:3100/api/health", {**os.environ, "TELEGRAM_BOT_TOKEN": secret}), \
         process("apps/web", ["node_modules/.bin/vite", "preview", "--host", "127.0.0.1",
                               "--port", "4173", "--strictPort"], base, os.environ), \
         sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
        check_personal(browser)
        browser.close()
