"""Check the offline admin preview without any real traffic or credentials."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

document = (Path(__file__).resolve().parents[1] / "apps/web/dist/FinLad-admin.html").read_bytes()
url = "http://127.0.0.1/FinLad-admin.html"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(viewport={"width":320,"height":680},is_mobile=True)
    errors,requests = [],[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.route("**/*", lambda r:r.fulfill(body=document,content_type="text/html; charset=utf-8") if r.request.url==url else r.abort())
    page.set_default_timeout(10000)
    page.goto(url)
    expect(page.locator(".admin-hero")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_text("7 дней",exact=True).click()
    expect(page.locator(".admin-plot input")).to_have_attribute("max","6")
    page.get_by_text("Источники",exact=True).click()
    page.fill(".maker input","video_a")
    expect(page.locator(".share-link input")).to_have_value("https://t.me/finlad_demo_placeholder_bot?start=src_video_a")
    page.get_by_text("Люди",exact=True).click()
    page.fill(".admin-find input","7002")
    page.get_by_role("button",name="Найти").click()
    expect(page.locator(".admin-person")).to_have_count(1)
    expect(page.locator(".admin-person")).to_contain_text("Реферальная ссылка")
    page.get_by_text("Пригласил ID 7001").click()
    expect(page.locator(".admin-person")).to_contain_text("reels_dec")
    assert requests==[url],requests
    assert not errors,errors
    browser.close()
    print("Standalone owner dashboard passed without external requests")
