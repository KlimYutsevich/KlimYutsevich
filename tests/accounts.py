"""Exercise both legs of a transfer, without using the JS finance module."""
import os
from playwright.sync_api import sync_playwright, expect


def amounts(page, selector):
    return ["".join(text.split()) for text in page.locator(selector).all_text_contents()]


def submit(page):
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width": 360, "height": 720}, is_mobile=True, has_touch=True)
    page.set_default_timeout(5000)
    page.goto(os.getenv("FINLAD_TEST_URL", "http://127.0.0.1:8080"))
    page.click("#add")
    page.click("[data-kind=transfer]")
    expect(page.locator("#form .primary")).to_be_disabled()
    page.click("#editor .close")
    page.click("#new-account")
    page.fill("#account-name", "Основная карта")
    page.click("#account-editor .primary")
    expect(page.locator("#account-editor [role=alert]")).to_contain_text("уже есть")
    page.fill("#account-name", "Резерв")
    page.select_option("#account-kind", "Накопления")
    page.fill("#opening", "100")
    page.click("#account-editor .primary")
    expect(page.locator(".wallet")).to_have_count(2)
    assert amounts(page, ".wallet b") == ["125139,50₽", "100₽"]
    days = page.evaluate("()=>{const d=new Date();return new Date(d.getFullYear(), d.getMonth()+1,0).getDate()-d.getDate()+1}")
    daily = f"{(12523950 // days) / 100:.2f}".replace(".", ",").removesuffix(",00") + "₽"
    expected = ["125239,50₽", daily, "85000₽", "2360,50₽"]
    assert amounts(page, "#balance, #home-daily, #income, #expense") == expected
    page.click("#add")
    page.fill("#amount", "10,25")
    page.click("[data-kind=transfer]")
    expect(page.locator("#target option")).to_have_count(1)
    submit(page)
    assert amounts(page, ".wallet b") == ["125129,25₽", "110,25₽"]
    assert amounts(page, "#balance, #home-daily, #income, #expense") == expected
    page.reload()
    page.click(".edit-row")
    page.fill("#amount", "50")
    submit(page)
    assert amounts(page, ".wallet b") == ["125089,50₽", "150₽"]
    page.click(".edit-row")
    page.click("#editor .remove")
    page.click("#confirm .danger")
    expect(page.locator("#editor")).to_have_count(0)
    assert amounts(page, ".wallet b") == ["125139,50₽", "100₽"]
    assert amounts(page, "#balance, #home-daily, #income, #expense") == expected
    page.click("#add")
    page.fill("#amount", "19,99")
    page.select_option("#account", index=1)
    submit(page)
    assert amounts(page, ".wallet b") == ["125139,50₽", "80,01₽"]
    page.locator(".wallet").last.click()
    page.fill("#account-name", "Заначка")
    page.click("#account-editor .primary")
    expect(page.locator("#account-editor")).to_have_count(0)
    page.reload()
    expect(page.locator("#rows")).to_contain_text("Заначка")
    page.click("#eye")
    assert amounts(page, ".wallet b") == ["•••••", "•••••"]
    page.click("#eye")
    page.click("[data-group=family]")
    expect(page.locator(".wallet")).to_have_count(1)
    assert "Заначка" not in page.inner_text("main")
    browser.close()
    print("Accounts and transfers passed")
