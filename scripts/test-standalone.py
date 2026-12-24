"""Run the MVP checklist against a single HTML document with no external requests."""
import csv
from pathlib import Path
import os
from playwright.sync_api import sync_playwright,expect

document = (Path(__file__).resolve().parents[1] / "apps/web/dist/FinLad.html").read_bytes()
url = "http://127.0.0.1/FinLad.html"


def new_plan(kind, name, amount, due="", payment=""):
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


def record(kind, amount=""):
    page.click(f".plan-row[data-kind={kind}]")
    if amount:
        page.fill("#plan-amount",amount)
    page.click("#plan-editor .primary")
    expect(page.locator("#plan-editor")).to_have_count(0)


def capture(name):
    if folder := os.getenv("FINLAD_SCREENSHOTS"):
        page.screenshot(path=str(Path(folder) / ("FinLad-"+name+".png")))


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":390,"height":864},is_mobile=True,has_touch=True,device_scale_factor=2)
    errors=[]
    requests=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("request",lambda r:requests.append(r.url))
    page.route("**/*",lambda r:r.fulfill(body=document,content_type="text/html; charset=utf-8") if r.request.url==url else r.abort())
    page.set_default_timeout(12000)
    page.goto(url)
    page.click("[data-group=family]")
    today=page.evaluate("new Date().toLocaleDateString('sv-SE')")
    end=page.evaluate("new Date(new Date().getFullYear(),new Date().getMonth()+1,0).toLocaleDateString('sv-SE')")
    page.click("#open-plan")
    new_plan("borrow","Анна","4500",today)
    record("borrow","1500")
    new_plan("goal","Отпуск","60000")
    record("goal","15000")
    new_plan("credit","Автокредит","110000",end,"8200")
    new_plan("bill","Музыка","299",end)
    page.reload()
    page.click("[data-group=family]")
    expect(page.locator("#balance")).to_have_text("47 200 ₽")
    capture("main")
    page.click("#open-plan")
    expect(page.locator(".plan-row")).to_have_count(4)
    expect(page.locator(".forecast summary")).to_contain_text("20 701 ₽")
    capture("plan")
    page.click(".forecast summary")
    capture("calculation")
    record("bill")
    expect(page.locator(".forecast summary")).to_contain_text("20 701 ₽")
    page.click("[data-tab=home]")
    expect(page.locator("#balance")).to_have_text("46 901 ₽")
    page.click("#add")
    page.click("#quick-open")
    page.fill("#phrase","кофе 250")
    page.click("#quick .primary")
    expect(page.locator("#amount")).to_have_value("250,00")
    page.fill("#amount","200")
    page.click("#form .primary")
    expect(page.locator("#editor")).to_have_count(0)
    page.click("[data-tab=analytics]")
    page.click("[data-period=month]")
    expect(page.locator("#out-total")).to_have_text("499 ₽")
    page.click("[data-tab=history]")
    page.click("#filters")
    page.select_option("#category-filter","Кафе")
    with page.expect_download() as downloaded:
        page.click("#export")
    with open(downloaded.value.path(),encoding="utf-8-sig",newline="") as stream:
        rows=list(csv.reader(stream,delimiter=";"))
    assert len(rows)==2 and rows[1][4:6]==["-200,00","RUB"]
    assert requests==[url,url],requests
    assert not errors,errors
    document = (Path(__file__).resolve().parents[1] / "apps/web/dist/FinLad-start.html").read_bytes()
    page.goto(url)
    page.get_by_text("Пропустить", exact=True).click()
    expect(page.locator("#balance")).to_have_text("0 ₽")
    page.click("#setup-open")
    page.select_option("#setup-currency","BYN")
    page.fill("#setup-opening","1 234,50")
    page.click("#setup-add-goal")
    page.fill("#setup-name","Море")
    page.fill("#setup-target","5 000")
    page.click("#setup .primary")
    expect(page.locator("#balance")).to_have_text("1 234,50 BYN")
    page.reload()
    expect(page.locator("#balance")).to_have_text("1 234,50 BYN")
    expect(page.locator("#setup-open,#tour")).to_have_count(0)
    page.click("#open-plan")
    expect(page.locator(".plan-row")).to_contain_text("Море")
    assert requests == [url] * 4, requests
    assert not errors, errors
    browser.close()
    print("Standalone MVP checklist passed, including family plan and CSV with no external requests")
