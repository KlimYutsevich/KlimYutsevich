"""Verify the actual file a user gets, including filter scope and privacy."""
import csv
import os
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True)
    page.set_default_timeout(10000)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080"))
    for group,note,category in [("family","Чужой бюджет","Кафе"),("personal","Другая категория","Дом"),("personal",'=Тест; "кавычки"',"Кафе")]:
        page.click(f"[data-group={group}]")
        page.click("#add")
        page.fill("#amount","25,51")
        page.select_option("#category",category)
        page.fill("#note",note)
        page.click("#form .primary")
        expect(page.locator("#editor")).to_have_count(0)
    page.click("[data-tab=history]")
    page.click("#filters")
    page.select_option("#category-filter","Кафе")
    expect(page.locator("#export")).to_contain_text("Личное (1)")
    page.click(".visibility")
    expect(page.locator("#export")).to_have_count(0)
    page.click(".visibility")
    with page.expect_download() as downloaded:
        page.click("#export")
    file=downloaded.value
    assert file.suggested_filename.startswith("FinLad-personal-")
    with open(file.path(),encoding="utf-8-sig",newline="") as stream:
        rows=list(csv.reader(stream,delimiter=";"))
    assert len(rows)==2 and len(rows[1])==10
    assert rows[1][1:6]==["Расход","Кафе","Основная карта","-25,51","RUB"]
    assert rows[1][-1]==chr(39)+note
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("Filtered CSV download, scope and formula protection passed")
