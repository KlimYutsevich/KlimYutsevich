"""One spoken-style entry, always preview, never writes before confirmation."""
import os
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True)
    page.set_default_timeout(8000)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080"))
    before=page.inner_text("#balance")
    page.click("#add")
    page.screenshot(path="/tmp/fin-phrase-start.png")
    page.click("#quick-open")
    page.fill("#phrase","кофе 120 и такси 300")
    page.click("#quick .primary")
    expect(page.locator("#quick [role=alert]")).to_contain_text("одну сумму")
    page.fill("#phrase","кофе 250,11 ₽")
    expect(page.locator("#ask-ai")).to_have_count(0)
    page.click("#quick .primary")
    expect(page.locator("#amount")).to_have_value("250,11")
    expect(page.locator("#category")).to_have_value("Кафе")
    expect(page.locator("#note")).to_have_value("кофе")
    assert page.inner_text("#balance")==before
    assert page.evaluate("localStorage.length")==0
    page.fill("#amount","200")
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)
    expect(page.locator(".edit-row")).to_have_count(1)
    page.click("#add")
    page.click("#quick-open")
    page.fill("#phrase","зарплата 87000")
    page.press("#phrase","Enter")
    expect(page.locator("#category")).to_have_value("Зарплата")
    page.click("#editor .close")
    page.reload()
    expect(page.locator(".edit-row")).to_have_count(1)
    expect(page.locator("#balance")).to_have_text("124 939,50 ₽")
    browser.close()
    print("Local phrase ambiguity, confirmation, correction and cancellation passed")
