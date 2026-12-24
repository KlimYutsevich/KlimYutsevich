"""Fresh preview is opt-in and never replaces an existing demo."""
import os
from playwright.sync_api import sync_playwright, expect

url = os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080").rstrip("/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width":320,"height":568}, is_mobile=True, reduced_motion="reduce")
    page.set_default_timeout(10000)
    errors = []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto(url)
    initial = page.inner_text("#balance")
    page.goto(url + "/?start=1")
    page.get_by_text("Пропустить",exact=True).click()
    expect(page.locator("#balance")).to_have_text("0 ₽")
    expect(page.locator("[data-group=family]")).to_have_count(0)
    page.click("#setup-open")
    page.select_option("#setup-currency","KZT")
    page.fill("#setup-opening","1 200 000,55")
    page.click("#setup-add-goal")
    page.fill("#setup-target","5 000")
    page.click("#setup .primary")
    expect(page.locator("#setup [role=alert]")).to_contain_text("накопить")
    page.fill("#setup-name","Море")
    page.click("#setup-add-goal")
    page.click("#setup .primary")
    expect(page.locator("#balance")).to_have_text("1 200 000,55 KZT")
    expect(page.locator("#income")).to_have_text("0 KZT")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#open-plan")
    expect(page.locator(".plan-row")).to_have_count(0)
    page.reload()
    expect(page.locator("#balance")).to_have_text("1 200 000,55 KZT")
    expect(page.locator("#setup-open,#tour")).to_have_count(0)
    page.goto(url)
    assert page.inner_text("#balance")==initial
    assert not errors, errors
    browser.close()
    print("Isolated start preview, goal validation, large pasted balance and reload passed")
