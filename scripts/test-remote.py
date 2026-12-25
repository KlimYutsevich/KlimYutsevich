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
        # Starting the TS loader on a cold Docker host can take more than 8 s.
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError("Server failed to start")
            try:
                with client.open(url, timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(0.1)
        else:
            raise TimeoutError(f"{directory} did not become ready in 45 s")
        assert proc.poll() is None
        yield
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def open_page(browser, actor, expired=False, source=None, first=True):
    data = {"auth_date": str(int(time.time()) - (600 if expired else 0)),
            "user": json.dumps({"id": actor})}
    if source:
        data["start_param"] = source
    check = "\n".join(f"{key}={value}" for key, value in sorted(data.items()))
    derived = hmac.new(b"WebAppData", secret.encode(), hashlib.sha256).digest()
    data["hash"] = hmac.new(derived, check.encode(), hashlib.sha256).hexdigest()
    fragment = urlencode({"tgWebAppVersion": "8.0", "tgWebAppData": urlencode(data)})
    page = browser.new_page(viewport={"width": 360, "height": 700}, is_mobile=True)
    page.set_default_timeout(10000)
    page.route("https://telegram.org/**", lambda route: route.fulfill(status=200, body=""))
    page.add_init_script("location.hash=" + json.dumps(fragment))
    page.goto(base)
    if not expired:
        page.wait_for_selector("#tour[open], #balance")
        if first:
            with page.expect_response("**/api/tour/finish") as response:
                page.get_by_text("Пропустить", exact=True).click()
            assert response.value.ok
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
    expect(page.locator("#tour")).to_have_count(0)
    page.click("#settings")
    page.get_by_text("Как пользоваться").click()
    expect(page.locator("#tour")).to_be_visible()
    page.click("#tour .primary")
    page.click("#tour .primary")
    page.get_by_text("Начать пользоваться").click()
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


def check_start(browser):
    page = open_page(browser, 730)
    stale = open_page(browser, 730, first=False)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_viewport_size({"width": 390, "height": 844})

    def capture(name):
        if folder := os.getenv("FINLAD_SCREENSHOTS"):
            page.screenshot(path=os.path.join(folder, "FinLad-" + name + ".png"))

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator("dialog[open]").evaluate_all("(dialogs)=>dialogs.every(d=>d.scrollWidth <= d.clientWidth)")

    capture("welcome")
    for p in (page, stale):
        p.click("#setup-open")
    page.select_option("#setup-currency", "BYN")
    page.fill("#setup-opening", "1 230,50")
    page.click("#setup-add-goal")
    page.fill("#setup-name", "На отпуск")
    page.fill("#setup-target", "2 500")
    capture("setup")
    page.set_viewport_size({"width": 320, "height": 568})
    fits()
    page.fill("#setup-opening", "12 30")
    page.click("#setup .primary")
    expect(page.locator("#setup [role=alert]")).to_contain_text("остаток")
    page.fill("#setup-opening", "1 230,50")
    page.fill("#setup-target", "0")
    page.click("#setup .primary")
    expect(page.locator("#setup [role=alert]")).to_contain_text("цели")
    page.fill("#setup-target", "2 500")
    expected = page.inner_text("#setup-daily")
    page.click("#setup .primary")
    expect(page.locator("#setup")).to_have_count(0)
    expect(page.locator("#balance")).to_have_text("1 230,50 BYN")
    expect(page.locator("#income")).to_have_text("0 BYN")
    assert page.inner_text("#home-daily") == expected
    fits()
    expect(stale.locator("#balance")).to_have_text("1 230,50 BYN", timeout=10000)
    stale.fill("#setup-opening", "5")
    stale.click("#setup .primary")
    expect(stale.locator("#setup [role=alert]")).to_contain_text("уже изменился")
    stale.close()

    page.click("#new-account")
    expect(page.locator("#currency")).to_have_value("BYN")
    page.click("#account-editor .close")
    page.click("#add")
    page.fill("#amount", "14,50")
    page.select_option("#category", "Кафе")
    page.fill("#note", "Завтрак")
    page.click("#form .primary")
    expect(page.locator("#balance")).to_have_text("1 216 BYN")
    expect(page.locator("#expense")).to_have_text("14,50 BYN")
    page.reload()
    expect(page.locator("#balance")).to_have_text("1 216 BYN")
    expect(page.locator("#tour, #setup-open")).to_have_count(0)
    assert page.evaluate("localStorage.length") == 0
    fits()
    page.click("#eye")
    expect(page.locator("#home-daily")).to_have_text("•••••")
    page.click("#eye")
    page.set_viewport_size({"width": 390, "height": 844})
    capture("first-expense")
    page.click("#open-plan")
    expect(page.locator(".plan-row")).to_contain_text("На отпуск")
    page.click(".plan-row")
    page.fill("#plan-amount", "216")
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor")).to_have_count(0)
    daily = page.inner_text("#daily")
    page.click("[data-tab=home]")
    assert page.inner_text("#home-daily") == daily
    assert balance(page) == "1216BYN"
    days = page.evaluate("()=>{const d=new Date();return new Date(d.getFullYear(), d.getMonth()+1,0).getDate()-d.getDate()+1}")
    assert float("".join(daily.split()).replace("BYN", "").replace(",", ".")) == (100000 // days) / 100
    assert not errors, errors
    page.close()
    print("First personal budget, concurrent setup, savings, spending and daily totals passed")


def check_access(browser):
    person = open_page(browser, 720, source="src_newsletter")
    other = open_page(browser, 720, source="src_later", first=False)
    expect(other.locator("#tour")).to_have_count(0)
    owner = open_page(browser, 721)
    assert balance(other) == "0₽"
    person.click("#settings")
    expect(person.locator(".pref-list")).to_have_count(2)
    expect(person.get_by_text("Админ-панель")).to_have_count(0)
    owner.click("#settings")
    owner.get_by_text("Админ-панель").click()
    expect(owner.locator(".admin-chart")).to_be_visible(timeout=10000)
    owner.get_by_role("button", name="Люди", exact=True).click()
    owner.fill(".admin-find input","720")
    owner.get_by_role("button", name="Найти", exact=True).click()
    expect(owner.locator(".admin-person")).to_have_count(1)
    expect(owner.locator(".admin-person")).to_contain_text("newsletter")
    person.get_by_text("Удалить профиль").click()
    person.get_by_label("Введи УДАЛИТЬ").fill("УДАЛИТЬ")
    person.get_by_text("Удалить навсегда").click()
    expect(person.get_by_text("Профиль удалён")).to_be_visible()
    expect(other.get_by_text("Нужен новый вход")).to_be_visible(timeout=10000)
    owner.get_by_role("button", name="Обновить", exact=True).click()
    expect(owner.get_by_text("Пользователи не найдены.")).to_be_visible()
    for tab in (person, other, owner):
        tab.close()
    print("Signed first touch, restricted admin panel and deletion in two sessions passed")


def check_family(browser):
    owner = open_page(browser, 710)
    guest = open_page(browser, 711)
    owner.set_viewport_size({"width": 320, "height": 640})
    owner.click("#add")
    owner.fill("#amount", "125")
    owner.fill("#note", "Личный билет")
    owner.click("#form .primary")
    expect(owner.locator("#editor")).to_have_count(0)
    owner.click("#family-menu")
    owner.fill("#nickname", "Клим")
    owner.click(".family-panel .primary")
    expect(owner.locator("[data-group=family]")).to_be_visible()
    owner.click("#family-menu")
    owner.click("#issue")
    code = owner.inner_text("#invite-code")
    guest.click("#family-menu")
    guest.get_by_text("По коду", exact=True).click()
    guest.fill("#nickname", "Анна")
    guest.fill("#join-code", code)
    guest.click(".family-panel .primary")
    expect(guest.locator("[data-group=family]")).to_be_visible()
    expect(owner.locator(".member")).to_have_count(2)
    expect(owner.locator("#invite-code")).to_have_count(0)
    owner.click(".family-panel .close")
    assert balance(owner) == "−125₽"
    assert balance(guest) == "0₽"
    for tab in [owner, guest]:
        tab.click("[data-group=family]")
        assert balance(tab) == "0₽"
        assert "Личный билет" not in tab.inner_text("main")
    for tab in [owner, guest]:
        tab.click("[data-tab=more]")
        tab.click("[data-tab=shopping]")
        expect(tab.locator(".shop-line")).to_have_count(0)
    owner.fill("#shop-name", "Яблоки 1 кг")
    owner.click(".shop-form .primary")
    row = guest.get_by_role("checkbox", name="Яблоки 1 кг")
    expect(row).to_be_visible(timeout=5000)
    row.click()
    expect(owner.locator(".shop-line [role=checkbox]")).to_have_attribute("aria-checked","true")
    owner.click("#shop-clear")
    row.click()
    expect(owner.locator(".shop-line [role=checkbox]")).to_have_attribute("aria-checked","false")
    owner.click(".shop-yes")
    expect(owner.locator(".shopping [role=alert]")).to_contain_text("изменился")
    guest.click("[data-group=personal]")
    expect(guest.locator(".shop-line")).to_have_count(0)
    guest.click("[data-group=family]")
    expect(row).to_be_visible()
    for tab in [owner,guest]:
        tab.click("[data-tab=home]")
        assert balance(tab)=="0₽"
    guest.click("#add")
    guest.fill("#amount", "55")
    guest.fill("#note", "Общий билет")
    guest.click("#form .primary")
    expect(guest.locator("#editor")).to_have_count(0)
    expect(owner.locator("#rows")).to_contain_text("Общий билет", timeout=5000)
    assert balance(owner) == "−55₽"

    # Both dialogs were opened on the same entry before the owner's edit.
    guest.click(".edit-row")
    owner.click(".edit-row")
    owner.fill("#note", "Общий билет в театр")
    owner.click("#form .primary")
    expect(guest.locator("#rows")).to_contain_text("Общий билет в театр", timeout=5000)
    guest.fill("#amount", "57")
    guest.click("#form .primary")
    expect(guest.locator("#error")).to_contain_text("изменилась")
    guest.click("#editor .close")
    assert balance(guest) == "−55₽"
    expect(guest.locator("#rows")).to_contain_text("Общий билет в театр")

    owner.click("#new-budget")
    owner.fill("#budget-amount", "100")
    owner.click("#budget-editor .primary")
    expect(guest.locator(".budget b")).to_have_text("Осталось 45 ₽", timeout=5000)
    guest.click(".budget")
    owner.click(".budget")
    owner.fill("#budget-amount", "50")
    owner.click("#budget-editor .primary")
    expect(guest.locator(".budget b")).to_have_text("Сверх лимита 5 ₽", timeout=5000)
    guest.fill("#budget-amount", "200")
    guest.click("#budget-editor .primary")
    expect(guest.locator("#budget-editor [role=alert]")).to_contain_text("изменились")
    guest.click("#budget-editor .close")
    guest.click(".budget")
    guest.fill("#budget-amount", "60")
    guest.click("#budget-editor .primary")
    expect(owner.locator(".budget b")).to_have_text("Осталось 5 ₽", timeout=5000)
    owner.click("[data-group=personal]")
    expect(owner.locator(".budget")).to_have_count(0)
    owner.click("[data-group=family]")
    expect(owner.locator(".budget b")).to_have_text("Осталось 5 ₽")
    owner.click("#open-plan")
    owner.click("#new-plan")
    owner.fill("#plan-name", "На поездку")
    owner.fill("#plan-amount", "200")
    owner.click("#plan-editor .primary")
    expect(guest.locator("#balance")).to_have_text("145 ₽")
    guest.click("#open-plan")
    guest.click(".plan-row")
    guest.fill("#plan-amount", "80")
    guest.click("#plan-editor .primary")
    expect(owner.locator(".plan-row b")).to_have_text("120 ₽")
    for tab in [owner, guest]:
        tab.click("[data-tab=home]")
        expect(tab.locator("#balance")).to_have_text("65 ₽")
        expect(tab.locator(".budget b")).to_have_text("Осталось 5 ₽")
    guest.click(".edit-row")
    owner.click("#family-menu")
    owner.click(".member .remove")
    owner.click(".family-panel .danger")
    expect(guest.locator("[data-group=family]")).to_have_count(0, timeout=5000)
    expect(guest.locator("#editor")).to_have_count(0)
    assert balance(guest) == "0₽"
    guest.reload()
    assert balance(guest) == "0₽"
    assert "Общий билет" not in guest.inner_text("main")
    assert "На поездку" not in guest.inner_text("main")
    expect(guest.locator(".budget")).to_have_count(0)
    guest.click("[data-tab=more]")
    guest.click("[data-tab=shopping]")
    expect(guest.locator("#shop-name")).to_be_visible()
    assert "Яблоки" not in guest.inner_text("main")
    assert owner.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("Family join, shared budget updates, conflict, privacy and revocation passed")


if __name__ == "__main__":
    if os.getenv("FINLAD_DISPOSABLE_DB") != "1":
        raise RuntimeError("Use bash scripts/test-db.sh")
    with process("apps/api", ["node_modules/.bin/tsx", "src/main.ts"],
                 "http://127.0.0.1:3100/api/health", {**os.environ, "TELEGRAM_BOT_TOKEN": secret, "FINLAD_ADMIN_IDS":"721",
                 "FINLAD_STARS_ENABLED":"0", "FINLAD_BOT_ENABLED":"0"}), \
         process("apps/web", ["node_modules/.bin/vite", "preview", "--host", "127.0.0.1",
                               "--port", "4173", "--strictPort"], base, os.environ), \
         sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
        check_start(browser)
        check_personal(browser)
        check_family(browser)
        check_access(browser)
        browser.close()
