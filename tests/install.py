"""Simulate Telegram mobile SDK states. Never launch an actual OS install."""
import os
from playwright.sync_api import sync_playwright,expect

url = os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080").rstrip("/") + "/#tgWebAppVersion=8.0&tgWebAppData=test"
sdk = """
window.installs=0
window.telegramEvents={}
window.Telegram={WebApp:{
  platform:window.platform, ready(){}, expand(){},
  isVersionAtLeast(v){return Number(v)<=window.version},
  checkHomeScreenStatus(done){done(window.placement)},
  addToHomeScreen(){window.installs++; if(window.breakInstall)throw Error('unsupported')},
  onEvent(k,cb){window.telegramEvents[k]=cb},
  offEvent(k,cb){if(telegramEvents[k]===cb)delete telegramEvents[k]}
}}
"""
space={"id":"00000000-0000-4000-8000-000000000001","kind":"personal","role":"owner","revision":0,
    "accounts":[{"id":"00000000-0000-4000-8000-000000000002","group":"personal","kind":"Карта","name":"Карта","opening":0,"currency":"RUB"}],
    "entries":[],"labels":[],"budgets":[],"plans":[]}

def capture(name):
    if folder := os.getenv("FINLAD_SCREENSHOTS"):
        page.set_viewport_size({"width":390,"height":844})
        page.screenshot(path=os.path.join(folder,"FinLad-"+name+".png"))
        page.set_viewport_size({"width":320,"height":568})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for platform,version,status in [("ios",8,"missed"), ("android",8,"unknown"), ("ios",8,"added"),
                                     ("android",8,"unsupported"), ("tdesktop",8,"unknown"),("android",7,"missed")]:
        page=browser.new_page(viewport={"width":320,"height":568}, is_mobile=True,has_touch=True,reduced_motion="reduce")
        page.set_default_timeout(10000)
        page.add_init_script(f"window.platform='{platform}';window.placement='{status}';window.version={version}")
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.route("https://telegram.org/**",lambda r:r.fulfill(body=sdk))
        page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space]}))
        page.route("**/api/session",lambda r:r.fulfill(json={"token":"test","tour":platform=="ios" and status=="missed"}))
        page.route("**/api/tour/finish",lambda r:r.fulfill(json={}))
        page.goto(url)
        page.wait_for_selector("#balance")
        hint=page.locator(".install-hint")
        if platform=="ios" and status=="missed":
            expect(page.locator("#tour")).to_be_visible()
            expect(hint).to_have_count(0)
            page.get_by_text("Пропустить",exact=True).click()
            expect(hint).to_be_visible()
            assert page.locator(".phone-icon").evaluate("el=>getComputedStyle(el).animationName")=="none"
            capture("install-start")
            page.emulate_media(reduced_motion="no-preference")
            page.click(".install-info")
            assert page.locator(".phone-icon").evaluate("el=>getComputedStyle(el).animationName")=="icon-land"
            page.emulate_media(reduced_motion="reduce")
            capture("install")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert page.evaluate("installs") == 0
            page.click("#install")
            expect(page.locator("#install")).to_be_disabled()
            assert page.evaluate("installs")==1
            page.evaluate("telegramEvents.homeScreenAdded()")
            expect(page.locator(".install-guide [role=status]")).to_contain_text("уже добавлен")
            expect(page.locator("#install")).to_have_count(0)
            page.click("[data-tab=home]")
            expect(hint).to_have_count(0)
        elif platform=="android" and status=="unknown":
            page.get_by_label("Скрыть подсказку").click()
            page.reload()
            page.wait_for_selector("#balance")
            expect(hint).to_have_count(0)
            page.click("[data-tab=more]")
            page.click("[data-tab=install]")
            page.click("#install")
            expect(page.locator(".install-guide [role=status]")).to_contain_text("не всегда",timeout=8000)
            page.evaluate("window.breakInstall=true")
            page.click("#install")
            expect(page.locator(".install-guide")).to_contain_text("не поддерживает")
            expect(page.locator("#install")).to_have_count(0)
        else:
            expect(hint).to_have_count(0)
            page.click("[data-tab=more]")
            page.click("[data-tab=install]")
            expect(page.locator(".install-guide")).to_contain_text("уже добавлен" if status=="added" else "не поддерживает")
            expect(page.locator("#install")).to_have_count(0)
            assert page.evaluate("installs")==0
        assert not errors,errors
        page.close()
    browser.close()
    print("Mobile install animation, skip, SDK states, user-only prompt, confirmation, timeout and unsupported clients passed")
