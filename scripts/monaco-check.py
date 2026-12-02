from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=280", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    page.evaluate("Folio.open('code/theme.js')")
    page.wait_for_selector(".monaco-editor", timeout=25000)
    page.wait_for_timeout(1500)
    info = page.evaluate("""() => ({
      minimap: !!document.querySelector('.monaco-editor .minimap'),
      lineNumbers: !!document.querySelector('.monaco-editor .line-numbers'),
      gutterFallback: !!document.querySelector('.code-gutter'),
    })""")
    print(info)
    box = page.locator(".monaco-editor").first.bounding_box()
    page.mouse.move(box["x"] + 300, box["y"] + 200)
    page.keyboard.down("Control")
    page.mouse.wheel(0, -300)
    page.keyboard.up("Control")
    page.wait_for_timeout(400)
    page.screenshot(path="shots/monaco-zoom.png")
    print("errors:", errors[:4])
    b.close()
