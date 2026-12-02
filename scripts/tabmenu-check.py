from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.on("console", lambda m: errors.append(m.text[:160]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=240", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    for target in ["code/theme.js", "assets/cover.png", "docs/getting-started.md", "assets/diagram.svg", "docs/plugin-guide.md", "docs/publishing.md", "code/sample.json", "code/pipeline.py", "assets/ambient.mp3"]:
        page.evaluate(f"Folio.open('{target}')")
        page.wait_for_timeout(220)
    page.wait_for_timeout(600)
    print("tabs:", page.locator(".tab").count())
    page.locator("button", has_text="切换视图").click()
    page.wait_for_timeout(400)
    hit = page.evaluate("""() => {
      const menu = document.querySelector('.docbar .popmenu');
      if (!menu) return { open: false };
      const r = menu.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + 24);
      return { open: true, z: getComputedStyle(menu).zIndex, hit: el ? (el.closest('.popmenu') ? 'menu' : el.className) : 'none' };
    }""")
    print("viewer menu:", hit)
    items = page.locator(".docbar .popmenu .popmenu__item").all_inner_texts()
    print("menu items:", [t.replace(chr(10), ' ').strip() for t in items])
    page.screenshot(path="shots/menu-on-tabs.png")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    bar = page.locator(".tabbar__scroll")
    before = bar.evaluate("el => el.scrollLeft")
    box = bar.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.wheel(0, 300)
    page.wait_for_timeout(400)
    after = bar.evaluate("el => el.scrollLeft")
    print("wheel scroll:", before, "->", after)
    print("scrollbar height:", bar.evaluate("el => el.offsetHeight - el.clientHeight"))
    page.screenshot(path="shots/tabs-scrolled.png")
    print("errors:", errors[:4])
    b.close()
