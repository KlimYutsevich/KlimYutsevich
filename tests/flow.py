"""Synthetic demo transactions, chart privacy and responsive drilldown."""
from playwright.sync_api import sync_playwright,expect
import os

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport={"width":320,"height":680},is_mobile=True,has_touch=True)
    page.set_default_timeout(12000)
    page.goto(os.getenv("FINLAD_TEST_URL","http://127.0.0.1:8080"))
    page.evaluate("""() => {
      const now=new Date();
      const entries=[ [42,32],[50,41],[51,37],[59,39],[50,32],[65,43] ].flatMap(([a,b],i)=>
        [a,-b].map(amount=>({time:+new Date(now.getFullYear(),now.getMonth()-5+i,1),amount:amount*100000,
            group:"personal",category:amount>0?"Зарплата":"Дом"})));
      localStorage.setItem("finlad.demo.v1",JSON.stringify(entries));
    }""")
    page.reload()
    page.click("[data-tab=analytics]")
    page.click('button:text-is("Динамика")')
    expect(page.locator(".net")).to_have_text("+22 000 ₽")
    page.locator(".columns button").first.click()
    expect(page.locator(".net")).to_have_text("+10 000 ₽")
    page.click(".show-flow")
    expect(page.locator("#rows li")).to_have_count(2)
    page.click(".visibility")
    expect(page.locator(".columns")).to_have_count(0)
    assert "42 000" not in page.inner_text("main")
    page.click(".visibility")
    page.click("[data-period=year]")
    expect(page.locator(".columns button")).to_have_count(12)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("[data-period=month]")
    expect(page.locator(".net")).to_have_text("+22 000 ₽")
    page.click("[data-period=all]")
    page.set_viewport_size({"width":390,"height":932})
    page.evaluate("window.scrollTo(0,0)")
    page.screenshot(path=os.getenv("FINLAD_SCREENSHOTS","/tmp")+"/FinLad-charts.png")
    page.click("[data-group=family]")
    page.click('button:text-is("Динамика")')
    expect(page.locator(".flow-empty")).to_be_visible()
    browser.close()
    print("Cash flow drilldown, date ranges, masking and budget isolation passed")
