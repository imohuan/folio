from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.goto("http://127.0.0.1:8317/", wait_until="networkidle")
    sw = page.evaluate("async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? { scope: r.scope, active: !!r.active } : null; }")
    print("service worker:", sw)
    manifest = page.evaluate("() => document.querySelector('link[rel=manifest]')?.href")
    print("manifest:", manifest)
    icon = page.evaluate("() => fetch('assets/icon-192.png').then(r => r.status)")
    print("icon status:", icon)
    cached = page.evaluate("async () => { const keys = await caches.keys(); if (!keys.length) return []; const c = await caches.open(keys[0]); const all = await c.keys(); return all.length; }")
    print("cached requests:", cached)
    print("errors:", errors[:5])
    b.close()
