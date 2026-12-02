from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=220", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")

    def chip(target):
        page.evaluate(f"Folio.open('{target}')")
        page.wait_for_timeout(1800)
        return page.evaluate("""() => {
          const c = document.querySelector('.info-chip');
          if (!c) return null;
          return { cls: c.className, text: c.innerText.replace(/\s+/g, ' ').trim(), pos: getComputedStyle(c).position };
        }""")

    print("image:", chip("assets/cover.png"))
    print("svg:", chip("assets/diagram.svg"))
    print("video:", chip("assets/clip.webm"))
    print("audio:", chip("assets/ambient.mp3"))
    page.evaluate("Folio.loadScript('plugins/mermaid-viewer.js')")
    page.wait_for_timeout(600)
    print("mermaid:", chip("data/flow.mmd"))
    print("outer scroll:", page.evaluate("document.documentElement.scrollHeight - window.innerHeight"))
    print("errors:", errors[:4])
    b.close()
