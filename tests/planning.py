"""One plan, separate from normal expenses. Uses a fresh test profile."""
import os
from playwright.sync_api import sync_playwright, expect


def add(page, kind, name, amount, due="", payment=""):
    page.click("#new-plan")
    page.select_option("#plan-kind",kind)
    page.fill("#plan-name",name)
    page.fill("#plan-amount",amount)
    if due:
        page.fill("#plan-due",due)
    if payment:
        page.fill("#plan-extra",payment)
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor")).to_have_count(0)


def record(page, kind, amount="", fee=""):
    page.click(f".plan-row[data-kind={kind}]")
    if amount:
        page.fill("#plan-amount",amount)
    if fee:
        page.fill("#plan-extra",fee)
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor")).to_have_count(0)


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True,has_touch=True)
    page.set_default_timeout(10000)
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080"))
    today=page.evaluate("new Date().toLocaleDateString('sv-SE')")
    page.click("#new-budget")
    page.fill("#budget-amount","2000")
    page.click("#budget-editor .primary")
    page.click("#open-plan")
    add(page,"lend","Алексей","500",today)
    record(page,"lend","125")
    page.click(".plan-row")
    page.fill("#plan-amount","375.01")
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor [role=alert]")).to_contain_text("Максимум")
    page.click("#plan-editor .close")
    page.click("[data-tab=home]")
    expect(page.locator("#balance")).to_have_text("124 764,50 ₽")
    expect(page.locator(".budget b")).to_have_text("Осталось 2 000 ₽")
    page.reload()
    page.click("#open-plan")
    record(page,"lend","375")
    expect(page.locator(".plan-archive")).to_be_visible()
    add(page,"credit","Банк","10000",today,"500")
    record(page,"credit","500","30")
    expect(page.locator("[data-kind=credit] b")).to_contain_text("9 530 ₽")
    add(page,"bill","Фильмы","150",today)
    page.click(".forecast summary")
    expect(page.locator(".forecast summary")).to_contain_text("1 820 ₽")
    record(page,"bill")
    expect(page.locator(".forecast summary")).to_contain_text("1 820 ₽")
    add(page,"goal","Море","6000")
    record(page,"goal","450")
    expect(page.locator(".forecast dd").nth(1)).to_have_text("450 ₽")
    page.click(".visibility")
    assert "₽" not in page.inner_text("main")
    assert "Море" not in page.inner_text("main")
    page.click(".visibility")
    page.click("[data-group=family]")
    expect(page.locator(".plan-row")).to_have_count(0)
    page.click("[data-group=personal]")
    page.click(".plan-row[data-kind=goal]")
    page.click(".plan-tools summary")
    page.click("#undo-plan")
    page.click("#plan-editor .danger")
    expect(page.locator("#plan-editor")).to_have_count(0)
    page.click(".plan-row[data-kind=goal]")
    page.click("#archive-plan")
    page.click("#plan-editor .danger")
    expect(page.locator(".plan-archive")).to_contain_text("Завершённые (2)")
    page.click("[data-tab=home]")
    expect(page.locator("#balance")).to_have_text("124 489,50 ₽")
    expect(page.locator(".budget b")).to_have_text("Осталось 1 820 ₽")
    page.click("[data-tab=analytics]")
    page.click("[data-period=month]")
    expect(page.locator("#out-total")).to_have_text("180 ₽")
    expect(page.locator("#in-total")).to_have_text("0 ₽")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors,errors
    browser.close()
    print("Planning, partial repayment, commitments and savings passed")
