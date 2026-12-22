"""One customization control shared by all three creation forms."""
import os
from playwright.sync_api import sync_playwright, expect


def choose(page):
    page.click(".appearance-toggle")
    page.click('.icon-grid [aria-label="Самолёт"]')
    page.click('.icon-grid [aria-label="Фиолетовый"]')
    expect(page.locator(".appearance-toggle i")).to_have_attribute("data-icon", "plane")
    assert page.evaluate("document.querySelector('dialog[open]').scrollWidth <= innerWidth")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True)
    page.set_default_timeout(10000)
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    page.click("#add")
    page.fill("#amount", "119")
    choose(page)
    page.click("#form .primary")
    page.click(".wallet")
    choose(page)
    page.click("#account-editor .primary")
    page.click("#open-plan")
    page.click("#new-plan")
    page.select_option("#plan-kind", "goal")
    page.fill("#plan-name", "На отдых")
    page.fill("#plan-amount", "100")
    choose(page)
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor")).to_have_count(0)
    page.reload()
    icon = 'i[data-icon=plane][data-color=violet]'
    expect(page.locator(".wallet " + icon)).to_have_count(1)
    expect(page.locator("#rows " + icon)).to_have_count(1)
    page.click(".edit-row")
    page.click(".appearance-toggle")
    page.click(".appearance .text-button")
    page.click("#form .primary")
    expect(page.locator("#rows " + icon)).to_have_count(0)
    page.click("#open-plan")
    expect(page.locator(".plan-row " + icon)).to_have_count(1)
    browser.close()
    print("Operation, account and plan icons passed")
