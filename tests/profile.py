"""A small Telegram viewport, simulated business metrics, no Telegram requests."""
from datetime import date, timedelta
import os
from playwright.sync_api import sync_playwright, expect

def screenshot(name):
    target = os.getenv("FINLAD_SCREENSHOTS")
    if target:
        page.set_viewport_size({"width":390, "height":920})
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(target,"FinLad-"+name+".png"))
        page.set_viewport_size({"width":320,"height":620})

def button(name):
    return panel.get_by_role("button", name=name,exact=True)

def fits():
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert panel.evaluate("(el)=>el.scrollWidth <= el.clientWidth")

def mock_admin(route):
    body = route.request.post_data_json
    days = body["days"]
    searches.append(body)
    if len(searches)==1:
        return route.fulfill(status=503,json={})
    series = [{"day":str(date(2026,12,23)-timedelta(days=days-i-1)),
               "people":5+(i%30)//3+(i*7%9)} for i in range(days)]
    n=sum(row["people"] for row in series)
    data = {"days":days,"bot":bot,"series":series,"total":1646,"activeUsers":678,"buyers":80,"subscribers":95,
            "subscribed":381,"failed":2,"households":243,"orders":123,"pending":1,"price":99,"test":True,
            "free":3,"gross":8514,"refunded":198,"net":8316,"payments":86,"returns":2,
            "bySource":[{"source":tag,"people":people,"buyers":paid,"paid":paid,"net":paid*99}
                for tag,people,paid in [("reels_dec",round(n*.54),21),("Реферальная ссылка",round(n*.29),17),
                    ("Без метки",n-round(n*.54)-round(n*.29),3)]],
            "people":[{"telegramId":body.get("search","123456789"),"source":"reels_dec","channel":"app","plus":True,
                      "registered":"2026-12-01T00:00:00Z","lastActive":"2026-12-22T00:00:00Z","referrer":"8403"}]}
    route.fulfill(json=data)

def mock_reminders(route):
    profile.update(route.request.post_data_json)
    route.fulfill(json={"ok":True})

def remove(route):
    erased.append(route.request.post_data_json)
    route.fulfill(json={"deleted":True})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":620},is_mobile=True,timezone_id="Asia/Almaty")
    page.set_default_timeout(10000)
    errors,searches,erased=[],[],[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    bot="https://t.me/finlad_test_bot"
    profile={"admin":False,"support":"test_support","bot":bot,"link":bot+"?start=ref_00000000-0000-4000-8000-000000000001",
        "invites":8,"paid":3,"bonus":3,"maxBonus":5,"started":False,"stars":True,"available":True,
        "remind":False,"family":False,"hour":9,"lead":1,"delivery":None,"zone":"UTC"}
    wallet="00000000-0000-4000-8000-000000000003"
    space={"id":"00000000-0000-4000-8000-000000000004","kind":"personal","role":"owner","revision":1,
        "accounts":[{"id":wallet,"group":"personal","kind":"Карта","name":"Карта","opening":20000,"currency":"RUB"}],
        "entries":[],"labels":[],"budgets":[],"plans":[]}
    page.route("https://telegram.org/**",lambda r:r.fulfill(body=""))
    page.route("**/api/session",lambda r:r.fulfill(json={"token":"test"}))
    page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space]}))
    page.route("**/api/profile",lambda r:r.fulfill(json=profile))
    page.route("**/api/admin/overview",mock_admin)
    page.route("**/api/reminders",mock_reminders)
    page.route("**/api/account/delete",remove)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")+"/?view=plan#tgWebAppVersion=8.0&tgWebAppData=test")
    expect(page.locator("#new-plan")).to_be_visible()
    panel=page.locator("#settings-panel")
    page.click("#settings")
    expect(panel.get_by_text("В разработке")).to_be_visible()
    expect(button("Админ-панель")).to_have_count(0)
    fits()
    panel.get_by_text("Напоминания").click()
    expect(button("Проверить подключение")).to_be_visible()
    profile["started"]=True
    button("Проверить подключение").click()
    panel.get_by_label("Каждый день в 20:00").check()
    expect(panel.get_by_label("Часовой пояс")).to_be_visible()
    panel.get_by_label("Сроки по плану").check()
    panel.get_by_label("Время").select_option("10")
    panel.get_by_label("Когда напомнить").select_option("3")
    fits()
    screenshot("reminders")
    button("Сохранить").click()
    expect(panel.get_by_text("10:00")).to_be_visible()
    assert profile["zone"]=="Asia/Almaty" and profile["lead"]==3 and profile["remind"] and profile["daily"]
    panel.get_by_text("Пригласить друзей").click()
    expect(panel.get_by_label("Ссылка",exact=True)).to_have_value(profile["link"])
    expect(panel.get_by_text("+3 из 5")).to_be_visible()
    fits()
    screenshot("invite")
    button("Закрыть").click()
    profile["admin"]=True
    page.click("#settings")
    button("Админ-панель").click()
    expect(panel.get_by_role("alert")).to_be_visible()
    button("Повторить").click()
    expect(panel.locator(".admin-hero")).to_be_visible()
    fits()
    screenshot("admin")
    button("7 дней").click()
    expect(panel.locator(".admin-plot input")).to_have_attribute("max","6")
    button("90 дней").click()
    expect(panel.locator(".admin-plot input")).to_have_attribute("max","89")
    button("Источники").click()
    code=panel.get_by_placeholder("Например, reels_june")
    code.fill("зима")
    expect(panel.get_by_role("alert")).to_be_visible()
    code.fill("reels_dec")
    expect(panel.get_by_label("Ссылка",exact=True)).to_have_value(bot+"?start=src_reels_dec")
    fits()
    code.blur()
    screenshot("sources")
    button("Mini App").click()
    expect(panel.get_by_label("Ссылка",exact=True)).to_have_value(bot+"?startapp=src_reels_dec")
    button("Люди").click()
    page.fill(".admin-find input","ABC")
    expect(button("Найти")).to_be_disabled()
    page.fill(".admin-find input","34567")
    button("Найти").click()
    expect(panel.get_by_text("ID 34567",exact=True)).to_be_visible()
    assert searches[-1]=={"days":90,"search":"34567"}
    fits()
    button("Назад").click()
    button("Удалить профиль").click()
    expect(button("Удалить навсегда")).to_be_disabled()
    panel.get_by_label("Введи УДАЛИТЬ").fill("УДАЛИТЬ")
    button("Удалить навсегда").click()
    expect(page.get_by_text("Профиль удалён")).to_be_visible()
    assert erased==[{"confirmation":"УДАЛИТЬ","personalId":space["id"],"revision":1,"family":None}]
    assert not errors,errors
    print("Profile, opt-in, referrals, source links, owner panel, search, data deletion OK")
    browser.close()
