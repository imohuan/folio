from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("console", lambda m: errors.append(m.text[:160]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.goto("http://127.0.0.1:8317/", wait_until="networkidle")
    page.evaluate("""async () => {
      const makeFile = (name, text) => ({ kind: 'file', name, getFile: async () => new File([text], name) });
      const dir = (name, children) => ({
        kind: 'directory', name,
        values: async function* () { for (const c of children) yield c; }
      });
      const deep = dir('deep', [makeFile('hidden.md', '# deep'), makeFile('data.json', '{}')]);
      const src = dir('src', [makeFile('main.js', 'export const a = 1'), deep]);
      const root = dir('lazy-project', [src, makeFile('README.md', '# hello lazy')]);
      await Folio._vm.loadDirectoryHandle(root);
    }""")
    page.wait_for_timeout(1200)
    state = page.evaluate("""() => {
      const vm = Folio._vm;
      return {
        top: vm.root.children.map(c => [c.name, c.kind, c.loaded, c.children === null]),
        indexed: vm.indexEntries.length,
        indexing: vm.indexState.running,
      };
    }""")
    print("initial lazy state:", state)
    page.screenshot(path="shots/lazy-root.png")
    page.locator('.tree-row', has_text='src').first.click()
    page.wait_for_timeout(800)
    print("after src toggle:", page.evaluate("() => { const n = Folio._vm.findTreeNode('src'); return [n.loaded, (n.children||[]).map(c => c.name)]; }"))
    page.locator('.tree-row', has_text='deep').first.click()
    page.wait_for_timeout(800)
    print("after deep toggle:", page.evaluate("() => { const n = Folio._vm.findTreeNode('src/deep'); return [n.loaded, (n.children||[]).map(c => c.name)]; }"))
    page.screenshot(path="shots/lazy-expanded.png")
    page.locator('.sidebar__search input').fill('hidden')
    page.wait_for_timeout(500)
    print("search rows:", page.locator('.tree-row').count())
    print("errors:", errors[:5])
    b.close()
