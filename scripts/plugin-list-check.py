from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.goto("http://127.0.0.1:8317/?v=140", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    page.get_by_role("button", name="查看器与插件").click()
    page.wait_for_selector(".modal--plugins")
    def loaded_names():
        return page.locator(".plugin-list").nth(0).locator(".plugin-row__name").all_inner_texts()

    before = loaded_names()
    print("before loaded:", before)
    page.get_by_role("button", name="载入插件").first.click()
    page.wait_for_timeout(1500)
    after = loaded_names()
    print("after loaded:", after)
    print("grew:", len(after) > len(before))
    page.screenshot(path="shots/plugins-list.png")
    print("errors:", errors[:4])
    b.close()
