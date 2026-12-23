"""Review is off by default. A simulated preview sends only three signals on consent."""
import os
import time
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":680},is_mobile=True)
    page.set_default_timeout(12000)
    base=os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")
    requests=[]
    def suggest(route):
        requests.append(route.request.post_data_json)
        route.fulfill(json={"focus":"category"})
    page.route("**/api/suggest",suggest)
    page.goto(base)
    page.click("[data-tab=analytics]")
    page.click("[data-period=month]")
    expect(page.locator(".review-teaser")).to_contain_text("В разработке")
    expect(page.locator("#month-review")).to_have_count(0)
    wallet="00000000-0000-4000-8000-000000000001"
    space={"id":"00000000-0000-4000-8000-000000000002","kind":"personal","role":"owner","revision":1,
           "accounts":[{"id":wallet,"group":"personal","kind":"Карта","name":"Карта","opening":20000,"currency":"RUB"}],
           "entries":[{"id":"coffee","accountId":wallet,"group":"personal","time":int(time.time()*1000),
                       "amount":-400,"note":"Только на устройстве","category":"Кафе"}],"labels":[],"budgets":[],"plans":[]}
    page.route("https://telegram.org/**",lambda r:r.fulfill(body=""))
    page.route("**/api/session",lambda r:r.fulfill(json={"token":"test"}))
    page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space],"ai":True,"review":True}))
    page.goto(base+"/?mock=review#tgWebAppVersion=8.0&tgWebAppData=test")
    page.click("[data-tab=analytics]")
    page.click("[data-period=month]")
    page.click("#month-review summary")
    assert not requests
    page.click("#month-review button")
    expect(page.locator("#month-review [role=status]")).to_contain_text("Кафе")
    assert requests==[{"consent":True,"spaceId":space["id"],"profile":{"income":"missing","concentration":"half","limit":"none"}}]
    page.click(".visibility")
    expect(page.locator("#month-review")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    browser.close()
    print("Disabled AI, aggregate-only preview and explicit consent passed")
