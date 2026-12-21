"""Corrections, deletion and stale writes in two independent tabs."""
import os
from playwright.sync_api import sync_playwright, expect


def balance(page):
    return "".join(page.inner_text("#balance").split())


def save(page, value):
    page.fill("#amount", value)
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    context = browser.new_context(viewport={"width": 320, "height": 568}, is_mobile=True, has_touch=True)
    context.set_default_timeout(4000)
    page = context.new_page()
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    expect(page.locator("#rows li")).to_have_count(4)
    assert page.locator(".edit-row").count() == 0
    before = balance(page)
    page.click("#add")
    page.select_option("#category", "Кафе")
    save(page, "20,50")
    assert balance(page) == "125119,00₽" or balance(page) == "125119₽"
    page.click("#eye")
    expect(page.locator(".edit-row")).to_be_disabled()
    page.click("#eye")
    page.click(".edit-row")
    assert page.input_value("#amount") == "20,50"
    page.click(".remove")
    page.click("#confirm button:text-is('Отмена')")
    expect(page.locator("#editor")).to_be_visible()
    page.click("#editor .close")
    page.reload()
    page.click(".edit-row")
    assert page.input_value("#category") == "Кафе"

    other = context.new_page()
    other.goto(page.url)
    other.click(".edit-row")
    other.click("[data-kind=income]")
    other.select_option("#category", "Подарок")
    save(other, "50,01")
    assert balance(other) == "125189,51₽"
    page.fill("#amount", "40")
    page.click("#form .primary")
    expect(page.locator("#error")).to_contain_text("другой вкладке")
    page.click("#editor .close")
    page.reload()
    assert balance(page) == "125189,51₽"
    assert "Подарок" in page.inner_text("#rows")
    page.click(".edit-row")
    page.click(".remove")
    page.click("#confirm .danger")
    expect(page.locator("#editor")).to_have_count(0)
    assert balance(page) == before
    page.reload()
    expect(page.locator(".edit-row")).to_have_count(0)
    assert balance(page) == before
    page.click("[data-group=family]")
    assert balance(page) == "44200₽"
    browser.close()
    print("Edit, cancel, concurrent conflict and delete passed")
