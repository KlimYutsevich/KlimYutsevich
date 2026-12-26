"""Exercise the quick link, signed session UI with fixtures, and live forecast at 320px."""
import os
import secrets
from playwright.sync_api import sync_playwright,expect

base=os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True,has_touch=True)
    page.set_default_timeout(10000)
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("[...document.querySelectorAll('dialog[open]')].every(el=>el.scrollWidth <= el.clientWidth)")
    def capture(name):
        fits()
        if folder:=os.getenv("FINLAD_SCREENSHOTS"):
            page.set_viewport_size({"width":390,"height":844})
            page.wait_for_timeout(800)
            page.screenshot(path=os.path.join(folder,"FinLad-"+name+".png"))
            page.set_viewport_size({"width":320,"height":620})
    page.goto(base)
    before=page.inner_text("#balance")
    page.click(".home-ai")
    page.fill("#phrase","Кофе двести пятьдесят рублей.")
    expect(page.locator(".receipt-row")).to_contain_text("Кафе")
    after=page.inner_text("#predicted-daily")
    balance=page.inner_text("#predicted-balance")
    assert before==page.inner_text("#balance")
    page.click("#quick .primary")
    page.click("#form .primary")
    expect(page.locator("#balance")).to_have_text(balance)
    expect(page.locator("#home-daily")).to_have_text(after)
    page.reload()
    page.click("#award")
    expect(page.locator(".habit-days [data-active=true]")).to_have_count(1)
    page.click("#achievements .close")
    page.click("#eye")
    page.click(".home-ai")
    page.fill("#phrase","Кофе 100")
    expect(page.locator(".receipt")).to_be_visible()
    expect(page.locator("#predicted-balance")).to_have_count(0)
    page.close()

    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True,has_touch=True)
    page.set_default_timeout(10000)
    page.on("pageerror",lambda e: errors.append(str(e)))
    bot="https://t.me/finlad_test_bot"
    profile={"admin":False,"support":"test_support","bot":bot,"link":bot+"?start=ref_00000000-0000-4000-8000-000000000001",
        "invites":4,"paid":2,"bonus":2,"maxBonus":5,"started":True,"stars":True,"available":True,
        "daily":True,"remind":False,"family":False,"hour":9,"lead":1,"delivery":None,"zone":"Europe/Minsk",
        "shortcutUrl":"https://example.org/api/shortcut","shortcutUntil":None,"voice":True,"aiConsent":False}
    now=page.evaluate("Date.now()")
    wallet="00000000-0000-4000-8000-000000000003"
    space={"id":"00000000-0000-4000-8000-000000000004","kind":"personal","role":"owner","revision":5,
        "accounts":[{"id":wallet,"group":"personal","kind":"Карта","name":"Основная карта","opening":4580000,"currency":"RUB"}],
        "entries":[{"id":str(i),"group":"personal","amount":value,"category":category,"time":now-i*86400000,"accountId":wallet}
          for i,(category,value) in enumerate([("Кафе",-29000),("Транспорт",-42000),("Продукты",-135000),("Зарплата",4800000)])],
        "labels":[],"budgets":[],"plans":[],
        "access":{"plus":False,"free":5,"price":99,"support":"test_support","terms":"https://example.org/terms","until":None}}
    page.route("https://telegram.org/**",lambda r:r.fulfill(body="window.Telegram={WebApp:{ready(){},expand(){},initDataUnsafe:{user:{first_name:'Алексей'}}}}"))
    page.route("**/api/session",lambda r:r.fulfill(json={"token":"test","tour":True}))
    page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space],"ai":True}))
    page.route("**/api/profile",lambda r:r.fulfill(json=profile))
    key="fl_"+secrets.token_urlsafe(32)
    def respond(route):
        enable=route.request.post_data_json["enable"]
        profile["shortcutUntil"]="2030-01-01T00:00:00.000Z" if enable else None
        route.fulfill(json={"key":key if enable else None,"until":profile["shortcutUntil"]})
    page.route("**/api/shortcut/key",respond)
    page.goto(base+"/?view=quick#tgWebAppVersion=8.0&tgWebAppData=test")
    expect(page.locator("#phrase")).to_be_focused()
    expect(page.locator("#tour")).to_have_count(0)
    page.fill("#phrase","Такси четыреста двадцать")
    expect(page.locator(".receipt-row")).to_contain_text("Транспорт")
    capture("quick")
    page.click("#quick .close")
    page.click("#add")
    expect(page.locator("#amount")).to_be_visible()
    page.click("#editor .close")
    expect(page.locator(".plus-chip")).to_contain_text("Купить Plus")
    capture("dashboard")
    for tab in ["history","analytics","more"]:
        page.click(f"[data-tab={tab}]")
        expect(page.locator(".plus-chip")).to_be_visible()
        fits()
    page.click("#open-profile")
    panel=page.locator("#settings-panel")
    expect(panel.locator(".habit-days [data-active=true]")).to_have_count(4)
    capture("profile")
    panel.get_by_text("Голос и команды").click()
    expect(panel.get_by_text("Создать ключ")).to_be_visible()
    capture("shortcuts")
    panel.get_by_text("Создать ключ").click()
    expect(panel.get_by_label("Authorization",exact=True)).to_have_value("Bearer "+key)
    fits()
    assert key not in page.url and key not in page.evaluate("JSON.stringify(localStorage)")
    panel.get_by_role("button",name="Назад").click()
    panel.get_by_text("Голос и команды").click()
    expect(panel.get_by_label("Authorization",exact=True)).to_have_count(0)
    panel.get_by_text("Отозвать ключ").click()
    panel.get_by_text("Отозвать",exact=True).click()
    expect(panel.get_by_text("Создать ключ")).to_be_visible()
    panel.get_by_role("button",name="Закрыть").click()
    page.click(".plus-chip")
    expect(page.locator("#buy-plus")).to_be_disabled()
    fits()
    assert not errors,errors
    browser.close()
    print("Forecast, masking, quick link, streak, profile, key rotation UI and Plus entry passed")
