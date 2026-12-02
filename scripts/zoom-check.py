from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=170", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")

    def zoom_click(target_url):
        page.evaluate(f"Folio.open('{target_url}')")
        page.wait_for_timeout(1600)
        box = page.locator(".zoom-stage").first.bounding_box()
        before = page.locator(".zoom-toolbar .image-toolbar__label").first.inner_text()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.wheel(0, -400)
        page.wait_for_timeout(300)
        after = page.locator(".zoom-toolbar .image-toolbar__label").first.inner_text()
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] / 2 + 60, box["y"] + box["height"] / 2 + 30, steps=5)
        page.mouse.up()
        transform = page.locator(".zoom-content").first.get_attribute("style")
        print(target_url, before, "->", after, "|", transform[:64])

    zoom_click("assets/diagram.svg")
    page.screenshot(path="shots/svg-zoom.png")
    zoom_click("assets/cover.png")
    page.screenshot(path="shots/image-zoom.png")
    print("errors:", errors[:5])
    b.close()
