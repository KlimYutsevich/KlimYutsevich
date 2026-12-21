"""Run against the local demo in a fresh Chromium context."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    page.set_default_timeout(3000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    page.wait_for_selector("li")
    page.screenshot(path="/tmp/finlad.png")
    assert not page.locator(".earned").count()
    before = page.inner_text("#balance")
    page.click("[data-group=family]")
    page.click("#add")
    page.fill("#amount", "0")
    page.click("#form .primary")
    assert page.inner_text("#error")
    page.fill("#amount", "25,51")
    page.click("#form .primary")
    page.wait_for_selector("#editor", state="detached")
    assert page.locator(".earned").count() == 1
    page.reload()
    assert page.inner_text("#balance") == before
    page.click("[data-group=family]")
    assert "44174,49" in "".join(page.inner_text("#balance").split())
    page.click("#eye")
    amounts = page.locator("#balance, #income, #expense, #rows b").all_text_contents()
    assert amounts == ["•••••"] * 7
    assert "₽" not in page.inner_text("main")
    page.click("#eye")
    page.set_viewport_size({"width": 320, "height": 568})
    page.click("#add")
    page.click("[data-kind=income]")
    page.fill("#amount", "300")
    page.click("#form .primary")
    page.wait_for_selector("#editor", state="detached")
    assert "44474,49" in "".join(page.inner_text("#balance").split())
    page.click("#more")
    assert page.locator("li").count() == 5
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path="/tmp/finlad-mini.png")
    page.click("#add")
    assert page.input_value("#amount") == ""
    assert page.get_attribute("[data-kind=expense]", "aria-pressed") == "true"
    page.click("#editor .close")
    page.click("#award")
    assert "Получено" in page.inner_text("#hint")
    page.click("#achievements .close")
    # Read a record in the original demo format, then preserve it on save.
    page.evaluate("""localStorage.setItem('finlad.demo.v1', JSON.stringify([
        {group:'personal',category:'Продукты',amount:-1234,time:1000}
    ]))""")
    page.reload()
    assert "125127,16" in "".join(page.inner_text("#balance").split())
    page.click("#add")
    page.fill("#amount", "1")
    page.click("#form .primary")
    page.wait_for_selector("#editor", state="detached")
    page.reload()
    assert "125126,16" in "".join(page.inner_text("#balance").split())
    page.evaluate("localStorage.setItem('finlad.demo.v1', '{')")
    page.reload()
    assert page.locator("#add").is_disabled()
    assert page.evaluate("localStorage.getItem('finlad.demo.v1')") == "{"
    assert not errors, errors
    browser.close()
    print("Mobile smoke passed")
