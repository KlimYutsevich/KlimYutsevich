"""Simulate the Telegram invoice UI. This test makes no requests to Telegram."""
import os
from playwright.sync_api import sync_playwright,expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True)
    page.set_default_timeout(10000)
    wallet="00000000-0000-4000-8000-000000000001"
    access={"plus":False,"free":1,"price":50,"support":"test_support","terms":"https://example.org/terms","until":None}
    space={"id":"00000000-0000-4000-8000-000000000002","kind":"personal","role":"owner","revision":1,
           "accounts":[{"id":wallet,"group":"personal","kind":"Карта","name":"Карта","opening":20000,"currency":"RUB"}],
           "entries":[],"labels":[],"budgets":[],"access":access,
           "plans":[{"id":"00000000-0000-4000-8000-000000000003","revision":0,"kind":"bill","name":"Кино",
                "amount":300,"installment":0,"due":"2027-01-19","created":1000,"payments":[],"archived":False,
                "funded":False,"accountId":wallet,"group":"personal"}]}
    page.route("https://telegram.org/**",lambda r:r.fulfill(body="""window.Telegram={WebApp:{
      ready(){}, expand(){}, openInvoice(url,done){window.testLink=url;done('paid')}
    }}"""))
    page.route("**/api/session",lambda r:r.fulfill(json={"token":"test"}))
    page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space],"ai":True}))
    prices=[]
    def invoice(route):
        assert route.request.post_data_json["consent"] is True and route.request.post_data_json["terms"]==access["terms"]
        prices.append(route.request.post_data_json["price"])
        if len(prices)==1:
            access["price"]=99
            route.fulfill(status=409,json={})
        else:
            route.fulfill(json={"url":"https://t.me/$test_invoice"})
    page.route("**/api/billing/invoice",invoice)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")+"/#tgWebAppVersion=8.0&tgWebAppData=test")
    page.click("[data-tab=more]")
    page.click("[data-tab=plus]")
    expect(page.locator("#buy-plus")).to_be_visible()
    expect(page.locator("#buy-plus")).to_be_disabled()
    assert not prices
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")+"/?view=plus#tgWebAppVersion=8.0&tgWebAppData=test")
    expect(page.locator("#buy-plus")).to_be_visible()
    expect(page.locator("#buy-plus")).to_be_disabled()
    assert not prices
    page.click("[data-tab=home]")
    page.click("#open-plan")
    page.click("#new-plan")
    expect(page.locator("#buy-plus")).to_be_visible()
    expect(page.locator("#plan-editor")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(page.locator("#buy-plus")).to_be_disabled()
    page.check("#accept-plus")
    page.click("#buy-plus")
    expect(page.locator("#buy-plus")).to_contain_text("99")
    assert not page.evaluate("window.testLink")
    expect(page.locator("#buy-plus")).to_be_disabled()
    page.check("#accept-plus")
    page.click("#buy-plus")
    expect(page.locator("#plus-panel [role=status]")).to_contain_text("Ожидаем")
    assert prices==[50,99]
    assert page.evaluate("window.testLink")=="https://t.me/$test_invoice"
    # The JS callback alone cannot activate extra plans.
    expect(page.locator("#plus-panel summary")).to_contain_text("1 из 1")
    def renewal(route):
        assert route.request.post_data_json=={"subscription":space["id"],"cancel":True}
        access["canceled"]=True
        route.fulfill(json={"canceled":True})
    page.route("**/api/billing/renewal",renewal)
    page.route("**/api/billing/receipts",lambda r:r.fulfill(json={"items":[{"reference":space["id"],"price":99,"refunded":False,"expires":None,"receivedAt":"2026-01-01T10:00:00.000Z"}]}))
    access.update(plus=True, subscription=space["id"], until="2030-01-01T10:00:00.000Z")
    page.reload()
    expect(page.locator("#plus-panel summary")).to_contain_text("активен")
    expect(page.locator(".plus-chip")).to_have_count(0)
    page.click("[data-tab=home]")
    page.click("#open-plan")
    expect(page.locator("#plus-panel summary")).to_contain_text("активен")
    page.click("#plus-panel summary")
    page.click("#renew")
    page.click(".renew-choice .text-button")
    expect(page.locator("#renew")).to_contain_text("Возобновить")
    page.click("#receipts")
    expect(page.locator(".receipts")).to_contain_text("Оплачено")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#new-plan")
    expect(page.locator("#plan-editor")).to_be_visible()
    page.click("#plan-editor .close")
    page.click("[data-tab=home]")
    page.click("#add")
    page.click("#quick-open")
    page.fill("#phrase","электричка 71")
    requests=[]
    def suggest(route):
        requests.append(route.request.post_data_json)
        if len(requests)==1:
            route.fulfill(status=503,json={})
        else:
            route.fulfill(json={"suggestion":"transport"})
    page.route("**/api/suggest",suggest)
    page.click("#quick summary")
    assert not requests
    page.click("#ask-ai")
    expect(page.locator("#quick [role=alert]")).to_contain_text("недоступна")
    page.click("#ask-ai")
    expect(page.locator("#category")).to_have_value("Транспорт")
    expect(page.locator("#amount")).to_have_value("71,00")
    assert requests==[{"consent":True,"description":"электричка","spaceId":space["id"]}]*2
    page.click("#editor .close")
    expect(page.locator("#balance")).to_have_text("200 ₽")
    browser.close()
    print("Mocked invoice, untrusted callback and confirmed access passed")
