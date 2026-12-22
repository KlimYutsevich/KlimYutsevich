"""Currency is editable without silently converting amounts or the other space."""
import os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True)
    page.set_default_timeout(8000)
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    page.click("#add")
    page.fill("#amount", "1.23")
    page.click("#form .primary")
    page.click(".wallet")
    page.select_option("#currency", "BYN")
    expect(page.locator("#account-editor .primary")).to_be_disabled()
    page.check("#confirm-currency")
    page.click("#account-editor .primary")
    expect(page.locator("#balance")).to_contain_text("BYN")
    page.reload()
    expect(page.locator(".wallet b")).to_contain_text("BYN")
    expect(page.locator("#rows")).to_contain_text("1,23")
    page.click("[data-group=family]")
    expect(page.locator(".wallet b")).to_contain_text("₽")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("Account currency correction passed")
