"""Headless smoke test for Folio (Playwright + bundled Chromium).

Run: python scripts/smoke.py [base-url]
"""

import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8317"


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 940}, device_scale_factor=1)
        errors = []
        page.on("console", lambda msg: errors.append("console:" + msg.type + ":" + msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: errors.append("pageerror:" + str(err)))

        page.goto(BASE + "/", wait_until="networkidle")
        page.screenshot(path="shots/welcome.png")
        page.get_by_role("button", name="浏览示例").click()
        page.wait_for_selector(".markdown-body h1", timeout=15000)
        page.wait_for_timeout(1200)
        page.screenshot(path="shots/readme.png")
        print("title:", page.title())
        print("outline items:", page.locator(".toc__item").count())
        print("tree rows:", page.locator(".tree-row").count())

        # open code file via search palette
        page.keyboard.press("Control+k")
        page.wait_for_selector(".palette input")
        page.keyboard.type("theme.js")
        page.wait_for_timeout(400)
        page.screenshot(path="shots/palette.png")
        page.keyboard.press("Enter")
        page.wait_for_selector(".code-panel", timeout=12000)
        page.wait_for_timeout(600)
        page.screenshot(path="shots/code.png")
        page.wait_for_timeout(2000)
        print("monaco mounted:", page.locator(".monaco-editor").count())

        # image
        page.evaluate("Folio.open('assets/cover.png')")
        page.wait_for_selector(".image-stage img")
        page.wait_for_timeout(1200)
        before = page.evaluate("document.querySelector('.image-toolbar__label').textContent")
        box = page.locator(".image-stage").bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.wheel(0, -400)
        page.wait_for_timeout(300)
        after = page.evaluate("document.querySelector('.image-toolbar__label').textContent")
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] / 2 + 80, box["y"] + box["height"] / 2 + 40, steps=5)
        page.mouse.up()
        transform = page.evaluate("document.querySelector('.image-stage .zoom-content').style.transform")
        print("image zoom:", before, "->", after, "| drag:", transform[:60])
        page.screenshot(path="shots/image.png")

        # svg
        page.evaluate("Folio.open('assets/diagram.svg')")
        page.wait_for_selector(".svg-viewer svg")
        page.wait_for_timeout(700)
        page.screenshot(path="shots/svg.png")

        # plugin panel: load CSV plugin via the real UI path
        page.get_by_role("button", name="查看器与插件").click()
        page.wait_for_selector(".modal--plugins")
        page.get_by_role("button", name="载入插件").first.click()
        page.wait_for_timeout(1200)
        print("csv plugin loaded:", page.evaluate("!!Folio.viewers.get('csv')"))
        page.locator(".modal--plugins .icon-btn").first.click()
        page.get_by_role("button", name="查看器与插件").click()
        page.wait_for_selector(".modal--plugins")
        page.get_by_role("button", name="载入插件").first.click()
        page.wait_for_timeout(2000)
        print("mermaid plugin loaded:", page.evaluate("!!Folio.viewers.get('mermaid')"))
        page.locator(".modal--plugins .icon-btn").first.click()
        page.evaluate("Folio.open('data/reading-list.csv')")
        page.wait_for_selector("table.data-table", timeout=12000)
        page.wait_for_timeout(500)
        page.screenshot(path="shots/csv.png")

        page.evaluate("Folio.open('data/flow.mmd')")
        page.wait_for_selector(".mermaid-stage", timeout=20000)
        page.wait_for_timeout(3000)
        print("mermaid rendered:", page.locator(".mermaid-stage svg").count(), page.locator(".mermaid-error").count())
        print("mermaid zoom label:", page.locator(".zoom-toolbar .image-toolbar__label").all_inner_texts())
        print("mermaid html:", page.locator(".viewer-stage").inner_html()[:400])
        if page.locator(".mermaid-error p").count():
            print("mermaid error:", page.locator(".mermaid-error p").inner_text())
        page.screenshot(path="shots/mermaid.png")
        page.wait_for_timeout(800)

        # video
        page.evaluate("Folio.open('assets/clip.webm')")
        page.wait_for_selector(".media-viewer video")
        page.wait_for_timeout(1200)
        page.screenshot(path="shots/video.png")

        # overview + dark mode
        page.evaluate("window.scrollTo(0,0)")
        page.locator(".crumb--root").click()
        page.wait_for_timeout(500)
        page.screenshot(path="shots/overview.png")
        page.keyboard.press("Shift+d")
        page.wait_for_timeout(500)
        page.screenshot(path="shots/overview-dark.png")
        page.evaluate("Folio.open('README.md')")
        page.wait_for_selector(".markdown-body h1")
        page.wait_for_timeout(800)
        page.screenshot(path="shots/markdown-dark.png")

        print("errors:", errors[:8])

        # image inside markdown, relative path resolution
        page.evaluate("Folio.open('README.md')")
        page.wait_for_selector(".markdown-body h1")
        page.wait_for_timeout(900)
        page.evaluate("document.querySelector('.markdown-body img').scrollIntoView()")
        page.wait_for_timeout(1100)
        img = page.evaluate("""() => {
            const el = document.querySelector('.markdown-body img');
            return el ? { blob: el.src.slice(0, 5), natural: el.naturalWidth } : null;
        }""")
        print("markdown image:", img)
        page.screenshot(path="shots/markdown-image.png")
        browser.close()


if __name__ == "__main__":
    main()
