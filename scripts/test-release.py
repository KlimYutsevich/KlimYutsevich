"""Build and smoke-test the shipped Compose stack without using the operator's settings."""
import importlib.util
import os
from pathlib import Path
import secrets
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("remote", root / "scripts/test-remote.py")
remote = importlib.util.module_from_spec(spec)
spec.loader.exec_module(remote)


def run():
    project = "finlad_qa_" + secrets.token_hex(8)
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(("FINLAD_", "TELEGRAM_", "POSTGRES_", "COMPOSE_"))}
    env.update(POSTGRES_PASSWORD=secrets.token_hex(24), TELEGRAM_BOT_TOKEN=remote.secret,
               FINLAD_ADMIN_IDS="721", FINLAD_BOT_ENABLED="0", FINLAD_STARS_ENABLED="0")
    with TemporaryDirectory() as tmp:
        override = Path(tmp) / "qa.yaml"
        override.write_text("""services:
  db:
    ports: !override []
  app:
    ports: !override ["127.0.0.1::3100"]
    restart: "no"
""")
        command = ["docker", "compose", "--env-file", os.devnull, "-p", project,
                   "-f", "compose.yaml", "-f", "compose.app.yaml", "-f", str(override)]

        def compose(*args, capture=False):
            return subprocess.run(command + list(args), check=True, cwd=root, env=env,
                                  text=True, stdout=subprocess.PIPE if capture else None).stdout

        ca = os.getenv("FINLAD_BUILD_CA")
        args = ["--secret", "id=ca,src="+ca] if ca else []
        subprocess.run(["docker", "build", *args, "-t", project+"-app", "."],
                       check=True, cwd=root, env=env)
        try:
            def start():
                compose("up", "--no-build", "-d", "--wait", "--wait-timeout", "150")
                address = compose("port", "app", "3100", capture=True).strip()
                assert address.startswith("127.0.0.1:")
                remote.base = "http://" + address
                for route in ["/api/health", "/terms", "/privacy"]:
                    with remote.client.open(remote.base + route, timeout=10) as response:
                        assert response.status == 200

            start()
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
                remote.check_start(browser)
                remote.check_family(browser)
                remote.check_access(browser)
                page = remote.open_page(browser, 732)
                page.click("[data-tab=more]")
                page.click("[data-tab=shopping]")
                page.fill("#shop-name", "Лимон")
                page.click(".shop-form .primary")
                expect(page.locator(".shop-line")).to_have_count(1)
                page.close()
                compose("stop", "app")
                start()
                page = remote.open_page(browser, 732, first=False)
                expect(page.locator("#setup-open")).to_be_visible()
                page.click("[data-tab=more]")
                page.click("[data-tab=shopping]")
                expect(page.locator(".shop-line")).to_contain_text("Лимон")
                browser.close()
            print("Isolated release stack, repeated migrations and shopping list after restart passed")
        finally:
            # Remove only the random project and test volume created above.
            compose("down", "--volumes", "--rmi", "local")


if __name__ == "__main__":
    run()
