"""Exercise SDK capability gates and ensure broken haptics cannot undo a write."""
import os
from playwright.sync_api import sync_playwright, expect

sdk = """
window.calls = [];
window.Telegram={WebApp:{
  ready(){calls.push('ready')},expand(){calls.push('expand')},
  isVersionAtLeast(v){return Number(v)<=window.version},
  setHeaderColor(c){calls.push('header'+c)}, setBackgroundColor(c){calls.push('background'+c)},
  setBottomBarColor(c){calls.push('bar'+c)},
  requestFullscreen(){calls.push('full');document.documentElement.style.setProperty('--tg-content-safe-area-inset-top','52px')},
  HapticFeedback:{
    selectionChanged(){calls.push('select')},impactOccurred(v){calls.push(v)},
    notificationOccurred(v){calls.push(v); throw Error('unsupported')}
  }
}}
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for version in [8, 6]:
        page = browser.new_page(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True)
        page.set_default_timeout(10000)
        page.add_init_script("window.version=" + str(version))
        errors=[]
        page.on("pageerror", lambda e: errors.append(str(e)))
        space={"id":"00000000-0000-4000-8000-000000000001","kind":"personal","role":"owner","revision":0,
            "accounts":[{"id":"00000000-0000-4000-8000-000000000002","group":"personal","kind":"Карта","name":"Карта","opening":0,"currency":"RUB"}],
            "entries":[],"labels":[],"budgets":[],"plans":[]}
        page.route("https://telegram.org/**", lambda r:r.fulfill(body=sdk))
        page.route("**/api/session",lambda r:r.fulfill(json={"token":"test"}))
        page.route("**/api/book",lambda r:r.fulfill(json={"spaces":[space],"ai":False}))
        def change(route):
            space["entries"].append(route.request.post_data_json["action"]["entry"])
            space["revision"]+=1
            route.fulfill(json={})
        page.route("**/api/changes",change)
        page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080")+"/#tgWebAppVersion=8.0&tgWebAppData=test")
        page.wait_for_selector("#add")
        if version==8:
            assert page.locator("header").bounding_box()["y"]>=52
        page.click("#add")
        page.click("[data-kind=income]")
        page.fill("#amount","12")
        page.click("#form .primary")
        expect(page.locator("#balance")).to_have_text("12 ₽")
        expect(page.locator("#editor")).to_have_count(0)
        calls=page.evaluate("window.calls")
        assert not errors, errors
        if version==8:
            assert set(["full","header#f5f6fa","background#f5f6fa","bar#ffffff","select","light","success"])<=set(calls), calls
        else:
            assert calls==["ready","expand"], calls
        page.close()
    browser.close()
    print("SDK fullscreen, colors, feedback and old client fallback passed")
