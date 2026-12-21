"""A new exchange must not revalue an old posting."""
import os
from playwright.sync_api import sync_playwright, expect


def exchange(page, spent, received):
    page.click("#add")
    page.click("[data-kind=transfer]")
    page.fill("#amount", spent)
    page.click("#form .primary")
    expect(page.locator("#error")).to_contain_text("зачисления")
    page.fill("#received", received)
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)


def amounts(page, selector):
    return ["".join(text.split()) for text in page.locator(selector).all_text_contents()]


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True)
    page.set_default_timeout(5000)
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    page.click("#new-account")
    page.fill("#account-name", "Валюта")
    page.select_option("#currency", "USD")
    page.click("#account-editor .primary")
    expect(page.locator(".wallet")).to_have_count(2)
    exchange(page, "900", "10")
    exchange(page, "1000", "10")
    page.reload()
    expect(page.locator("#rows")).to_contain_text("0,01111111 USD")
    expect(page.locator("#rows")).to_contain_text("0,01 USD")
    assert amounts(page, ".wallet b") == ["123239,50₽", "20USD"]
    page.click(".currencies button:text-is('USD')")
    assert amounts(page, "#balance, .stats b") == ["20USD", "0USD", "0USD"]
    page.locator(".wallet").last.click()
    expect(page.locator("#currency")).to_be_disabled()
    page.click("#account-editor .close")
    page.click("#add")
    expect(page.locator("#form")).to_contain_text("Сумма, USD")
    page.fill("#amount", "0.01")
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)
    assert amounts(page, "#balance, .stats b") == ["19,99USD", "0USD", "0,01USD"]
    page.click("#eye")
    assert "0,01111111" not in page.inner_text("main")
    page.click("#eye")
    page.locator(".edit-row").nth(1).click()
    assert page.input_value("#received") == "10,00"
    page.click(".remove")
    page.click("#confirm .danger")
    expect(page.locator("#editor")).to_have_count(0)
    assert amounts(page, ".wallet b") == ["124239,50₽", "9,99USD"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("[data-group=family]")
    expect(page.locator(".currencies")).to_have_count(0)
    browser.close()
    print("Multi-currency ledger and historical exchange rates passed")
