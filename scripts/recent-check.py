from playwright.sync_api import sync_playwright

JS_SETUP = """async () => {
  const vm = Folio._vm;
  const names = ['project-alpha', 'project-beta', 'project-gamma'];
  const list = names.map((name, i) => ({ handle: null, name, at: Date.now() - i * 1000 }));
  await Folio.db.set('recentFolders', list);
  await vm.refreshRecentList();
  const make = (name, text) => ({ kind: 'file', name, getFile: async () => new File([text], name) });
  const folder = (name, files) => ({ kind: 'directory', name, values: async function* () { for (const f of files) yield f; } });
  await vm.loadDirectoryHandle(folder('project-alpha', [make('README.md', '# alpha')]));
  await vm.loadDirectoryHandle(folder('project-beta', [make('notes.md', '# beta')]));
  await vm.loadDirectoryHandle(folder('project-gamma', [make('todo.md', '# gamma')]));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/?v=260", wait_until="networkidle")
    page.evaluate(JS_SETUP)
    page.wait_for_timeout(1200)
    names = page.evaluate("Folio._vm.recentFolders.map(r => r.name)")
    print("recent list:", names)
    page.evaluate("Folio._vm.showOverview(); Folio._vm.recentMenuOpen = true")
    page.wait_for_timeout(600)
    print("rows:", page.locator(".folder-menu__row").count())
    page.screenshot(path="shots/recent-menu.png")
    page.evaluate("Folio._vm.recentMenuOpen = true")
    page.wait_for_timeout(400)
    page.locator(".folder-menu__row").nth(1).hover()
    page.wait_for_timeout(300)
    print("remove visible:", page.locator(".folder-menu__remove.is-visible").count())
    page.screenshot(path="shots/recent-hover.png")
    page.locator(".folder-menu__remove.is-visible").click()
    page.wait_for_timeout(800)
    print("after remove:", page.evaluate("Folio._vm.recentFolders.map(r => r.name)"))
    page.evaluate("Folio._vm.recentMenuOpen = false")
    page.wait_for_timeout(300)
    print("header folder button:", page.locator(".appbar__folder--button").count())
    page.locator(".appbar__folder--button").click()
    page.wait_for_timeout(500)
    print("header menu rows:", page.locator(".folder-menu__row").count())
    page.screenshot(path="shots/recent-menu-header.png")
    # Welcome page inline list (no dropdown)
    page.evaluate("Folio._vm.root = null; Folio._vm.recentMenuOpen = false")
    page.wait_for_timeout(500)
    print("welcome dropdowns:", page.locator(".welcome__recent-anchor").count())
    print("welcome inline rows:", page.locator(".recent-home__row").count())
    print("welcome remove buttons:", page.locator(".recent-home__remove").count())
    page.screenshot(path="shots/recent-menu-welcome.png")
    print("errors:", errors[:4])
    b.close()
