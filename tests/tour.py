"""Guided examples never create financial records."""
import os
from playwright.sync_api import sync_playwright,expect

url = os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080").rstrip("/")+"/?tour"
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":568}, is_mobile=True, reduced_motion="reduce")
    page.set_default_timeout(10000)
    page.goto(url)
    tour=page.locator("#tour")
    expect(tour).to_be_visible()
    expect(tour).to_have_attribute("data-paused","true")
    before=page.inner_text("#balance")
    for title in ("Запиши расход","Сколько можно сегодня?","Веди бюджет вместе"):
        expect(page.locator("#tour-title")).to_have_text(title)
        assert tour.evaluate("el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight+1")
        page.click("#tour .primary")
    expect(tour).to_have_count(0)
    assert page.inner_text("#balance")==before
    page.click("#add")
    expect(page.locator("#amount")).to_be_visible()
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size({"width":390,"height":844})
    page.reload()
    page.get_by_label("Приостановить показ").click()
    expect(tour).to_have_attribute("data-paused","true")
    page.click("#tour .primary")
    page.locator('#tour [aria-label="Назад"]').click()
    expect(page.locator("#tour-title")).to_have_text("Запиши расход")
    page.get_by_label("Продолжить показ").click()
    for i,title in enumerate(("Запиши расход","Сколько можно сегодня?","Веди бюджет вместе")):
        expect(page.locator("#tour-title")).to_have_text(title,timeout=10000)
        if folder:=os.getenv("FINLAD_SCREENSHOTS"):
            page.wait_for_timeout(2750)
            page.screenshot(path=os.path.join(folder,"tour-"+str(i)+".png"))
    expect(tour).to_have_count(0,timeout=10000)
    assert page.inner_text("#balance")==before
    browser.close()
    print("Tour navigation, reduced motion, narrow screen, automatic completion and balance passed")
