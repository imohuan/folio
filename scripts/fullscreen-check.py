from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=180", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    page.evaluate("Folio.loadScript('plugins/mermaid-viewer.js')")
    page.wait_for_timeout(600)
    page.evaluate("Folio.open('data/flow.mmd')")
    page.wait_for_timeout(4000)
    metrics = page.evaluate("""() => {
      const stage = document.querySelector('.viewer-stage');
      const wrap = document.querySelector('.mermaid-wrap');
      const ms = document.querySelector('.mermaid-stage');
      const svg = document.querySelector('.mermaid-stage svg');
      const body = document.querySelector('.docscroll');
      return {
        fullbleed: stage.classList.contains('is-fullbleed'),
        scrollCls: document.querySelector('.docbody').className,
        stageH: Math.round(stage.getBoundingClientRect().height),
        wrapH: wrap ? Math.round(wrap.getBoundingClientRect().height) : 0,
        msH: ms ? Math.round(ms.getBoundingClientRect().height) : 0,
        svg: !!svg,
        bodyOverflowY: getComputedStyle(body).overflowY,
        pageScroll: document.documentElement.scrollHeight - window.innerHeight
      };
    }""")
    print(metrics)
    page.screenshot(path="shots/mermaid-full.png")
    print("errors:", errors[:4])
    b.close()
