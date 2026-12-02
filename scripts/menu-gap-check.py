from playwright.sync_api import sync_playwright

JS_SETUP = """async () => {
  const vm = Folio._vm;
  const list = ['alpha', 'beta', 'gamma'].map((name, i) => ({ handle: null, name, at: Date.now() - i * 1000 }));
  await Folio.db.set('recentFolders', list);
  await vm.refreshRecentList();
  const make = (name) => ({ kind: 'file', name, getFile: async () => new File(['# x'], name) });
  const folder = (name) => ({ kind: 'directory', name, values: async function* () {
    yield make('README.md');
    yield make('diagram.svg');
  } });
  await vm.loadDirectoryHandle(folder('alpha'));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.goto("http://127.0.0.1:8317/?v=270", wait_until="networkidle")
    page.evaluate(JS_SETUP)
    page.wait_for_timeout(900)
    page.locator(".appbar__folder--button").click()
    page.wait_for_timeout(500)
    gaps = page.evaluate("""() => {
      const rows = [...document.querySelectorAll('.folder-menu__row')];
      return rows.slice(1).map((r, i) => Math.round(r.getBoundingClientRect().top - rows[i].getBoundingClientRect().bottom));
    }""")
    print("row gaps:", gaps)
    page.screenshot(path="shots/menu-gap.png")
    page.keyboard.press("Escape")
    page.locator(".folder-card").click()
    page.wait_for_timeout(400)
    rows = page.locator(".overview .recent-item").filter(has_text="diagram.svg")
    if rows.count():
        rows.first.click()
        page.wait_for_timeout(1200)
    page.locator(".view-switch").click()
    page.wait_for_timeout(400)
    view_gaps = page.evaluate("""() => {
      const items = [...document.querySelectorAll('.docbar .popmenu .popmenu__item')];
      return items.slice(1).map((n, i) => Math.round(n.getBoundingClientRect().top - items[i].getBoundingClientRect().bottom));
    }""")
    print("view menu gaps:", view_gaps)
    print("errors:", errors[:4])
    b.close()
