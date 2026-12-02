from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=130", wait_until="networkidle")
    page.get_by_role("button", name="浏览示例").click()
    page.wait_for_selector(".markdown-body h1")
    page.wait_for_timeout(500)
    page.evaluate("Folio.open('assets/cover.png')")
    page.wait_for_selector(".image-stage img")
    page.wait_for_timeout(1200)
    metrics = page.evaluate("""() => {
      const bar = document.querySelector('.docbar');
      const stage = document.querySelector('.image-stage');
      const cap = document.querySelector('.info-chip--floating');
      return {
        docbar: Math.round(bar.getBoundingClientRect().height),
        stage: Math.round(stage.getBoundingClientRect().height),
        captionPos: getComputedStyle(cap).position,
        toolsInBar: !!document.querySelector('.docbar .viewer-tools .image-toolbar'),
        barRows: Math.round(bar.getBoundingClientRect().height),
      };
    }""")
    print(metrics)
    page.screenshot(path="shots/layout-image.png")
    page.evaluate("Folio.open('docs/folio-overview.pdf')")
    page.wait_for_selector(".pdf-canvas", timeout=25000)
    page.wait_for_timeout(800)
    print("pdf tools in bar:", page.locator('.docbar .pdf-toolbar').count())
    page.screenshot(path="shots/layout-pdf.png")
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("Folio.open('README.md')")
    page.wait_for_timeout(600)
    print("mobile overflow:", page.evaluate("document.documentElement.scrollWidth - window.innerWidth"))
    page.screenshot(path="shots/layout-mobile.png")
    print("errors:", errors[:5])
    b.close()
