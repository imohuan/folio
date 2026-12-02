from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    page.evaluate("Folio.open('code/theme.js')")
    page.wait_for_timeout(1500)
    page.evaluate("Folio.open('assets/cover.png')")
    page.wait_for_timeout(800)
    print("tabs:", page.evaluate("[...document.querySelectorAll('.tab__name')].map(n => n.textContent)"))
    print("tabbar order:", page.evaluate("""() => {
      const bar = document.querySelector('.tabbar');
      const body = document.querySelector('.docbody');
      const head = document.querySelector('.docbar');
      return [head.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING ? 'bar-after-docbar' : 'bad', bar.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING ? 'body-after-bar' : 'bad'];
    }"""))
    page.locator(".tab").first.click()
    page.wait_for_timeout(500)
    print("active tab:", page.evaluate("document.querySelector('.tab.is-active .tab__name').textContent"))
    page.locator(".tab").nth(1).click(button="right")
    page.wait_for_timeout(400)
    print("context menu:", page.locator(".tabmenu").count())
    page.screenshot(path="shots/tabs-menu.png")
    page.get_by_role("button", name="关闭其他").click()
    page.wait_for_timeout(400)
    print("tabs after close others:", page.locator(".tab").count())
    print("errors:", errors[:5])
    b.close()
