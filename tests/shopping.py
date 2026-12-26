"""Shopping with no financial side effects, small phones and private scopes."""
import os
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True,has_touch=True)
    page.set_default_timeout(10000)
    errors, requests=[], []
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("request",lambda r:requests.append(r.url) if "/api/" in r.url else None)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080"))

    def capture(name):
        if folder := os.getenv("FINLAD_SCREENSHOTS"):
            page.set_viewport_size({"width":390,"height":844})
            page.screenshot(path=os.path.join(folder,"FinLad-"+name+".png"))
            page.set_viewport_size({"width":320,"height":620})

    def add(text):
        page.fill("#shop-name",text)
        page.click(".shop-form .primary")

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    before=page.inner_text("#balance")
    page.click(".home-ai")
    expect(page.locator("#phrase")).to_be_focused()
    page.click("#quick .close")
    assert not requests
    fits()
    page.click("[data-tab=more]")
    page.click("[data-tab=shopping]")
    page.click("#add")
    expect(page.locator("#shop-name")).to_be_focused()
    add("   ")
    expect(page.locator(".shopping [role=alert]")).to_contain_text("название")
    for item in ["Молоко 1 л","Хлеб","Яблоки 1 кг","Сыр","Кофе"]:
        add(item)
    expect(page.locator(".shop-line")).to_have_count(5)
    add("  Яблоки   1 КГ ")
    expect(page.locator(".shopping [role=alert]")).to_contain_text("уже есть")
    page.fill("#shop-name","")
    page.get_by_role("checkbox",name="Хлеб").click()
    page.get_by_role("checkbox",name="Молоко 1 л").click()
    expect(page.locator("#shop-clear")).to_contain_text("(2)")
    fits()
    page.reload()
    page.click("[data-tab=more]")
    capture("more")
    page.click("[data-tab=shopping]")
    expect(page.locator(".shopping [aria-checked=true]")).to_have_count(2)
    capture("shopping")
    page.click("[data-group=family]")
    expect(page.locator(".shop-line")).to_have_count(0)
    add("А"*80)
    expect(page.locator(".shop-line")).to_have_count(1)
    fits()
    page.click(".visibility")
    assert "А"*80 not in page.inner_text("main")
    page.click(".visibility")
    page.click("[data-group=personal]")
    page.click("#shop-clear")
    page.get_by_text("Отмена",exact=True).click()
    expect(page.locator(".shop-line")).to_have_count(5)
    page.click("#shop-clear")
    page.click(".shop-yes")
    expect(page.locator(".shop-line")).to_have_count(3)
    page.get_by_label("Удалить Сыр").click()
    page.click(".shop-yes")
    expect(page.locator(".shop-line")).to_have_count(2)
    page.click(".back-more")
    page.click("[data-tab=plus]")
    expect(page.locator(".plus-off")).to_contain_text("Telegram")
    page.click("[data-tab=home]")
    assert page.inner_text("#balance")==before
    expect(page.locator("#rows .edit-row")).to_have_count(0)
    assert not errors,errors
    browser.close()
    print("Shopping, checked state, cleanup, scope, masking, voice entry and no transactions passed")
