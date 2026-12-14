import json
import os
import sys
from playwright.sync_api import sync_playwright

PUBLIC_ROUTES = [
    "/",
    "/products",
    "/category/fever-pain-relief",
    "/product/medicsys-vitamin-c-500mg",
    "/doctor-consultancy",
    "/lab-tests",
    "/prescription-medicines",
    "/otc-health-products",
    "/wellness-nutrition",
    "/baby-care-products",
    "/privacy-policy",
]


def find_browser_executable():
    candidates = [
        os.environ.get("CHROME_BIN", ""),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]
    for path in candidates:
        if path and os.path.exists(path):
            return path
    return None


def main():
    base_url = sys.argv[1].rstrip("/")
    executable = find_browser_executable()
    if not executable:
        print("NO_BROWSER_BINARY")
        sys.exit(2)

    no_js_results = []
    hydrated_results = []
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=executable, headless=True)
        try:
            # 1. Zero-JS crawler simulation across all static + dynamic routes + 404
            no_js_ctx = browser.new_context(
                java_script_enabled=False,
                viewport={"width": 1280, "height": 800},
            )
            no_js_page = no_js_ctx.new_page()

            for route in PUBLIC_ROUTES:
                resp = no_js_page.goto(f"{base_url}{route}", wait_until="domcontentloaded")
                assert resp is not None, f"[No-JS] Null response for {route}"
                assert resp.status == 200, f"[No-JS] Expected 200 for {route}, got {resp.status}"

                data = no_js_page.evaluate(
                    """() => {
                        const root = document.getElementById('root');
                        const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
                        const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
                        const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
                        const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
                        const ldEl = document.getElementById('medicsys-jsonld');
                        let jsonLdValid = false;
                        if (ldEl && ldEl.textContent) {
                            try {
                                const parsed = JSON.parse(ldEl.textContent);
                                jsonLdValid = Boolean(parsed && parsed['@graph']);
                            } catch {}
                        }
                        return {
                            title: document.title,
                            desc,
                            canonical,
                            robots,
                            ogTitle,
                            h1Count: document.querySelectorAll('h1').length,
                            h1Text: (document.querySelector('h1')?.textContent || '').trim(),
                            linkCount: document.querySelectorAll('a[href]').length,
                            bodyTextLen: (document.body?.innerText || '').trim().length,
                            bodyText: (document.body?.innerText || '').trim(),
                            prerenderedAttr: root?.getAttribute('data-prerendered') || '',
                            jsonLdValid,
                        };
                    }"""
                )

                assert len(data["title"]) > 10, f"[No-JS {route}] Missing <title>"
                assert len(data["desc"]) > 30, f"[No-JS {route}] Missing meta description"
                assert data["canonical"].startswith("https://medicsyspharmacy.in"), (
                    f"[No-JS {route}] Bad canonical: {data['canonical']}"
                )
                assert "index" in data["robots"] and "noindex" not in data["robots"], (
                    f"[No-JS {route}] Unexpected robots meta: {data['robots']}"
                )
                assert len(data["ogTitle"]) > 0, f"[No-JS {route}] Missing og:title"
                assert data["h1Count"] == 1, f"[No-JS {route}] Expected 1 <h1>, got {data['h1Count']}"
                assert len(data["h1Text"]) > 2, f"[No-JS {route}] Empty <h1>"
                assert data["linkCount"] >= 5, f"[No-JS {route}] Expected >=5 internal links"
                assert data["prerenderedAttr"] == "react", f"[No-JS {route}] Expected data-prerendered='react'"
                assert data["jsonLdValid"], f"[No-JS {route}] Invalid/missing JSON-LD"

                if route == "/":
                    assert "Satanpur" in data["bodyText"], "[No-JS /] Missing Satanpur copy"
                    assert "₹20/km" in data["bodyText"] or "20/km" in data["bodyText"], (
                        "[No-JS /] Missing delivery fee copy"
                    )
                    assert "store pickup" in data["bodyText"].lower(), "[No-JS /] Missing FAQ answer text in HTML"

                no_js_results.append({"route": route, "h1": data["h1Text"], "len": data["bodyTextLen"]})

            # Check true 404 without JS
            res_404 = no_js_page.goto(f"{base_url}/unknown-crawl-route-xyz", wait_until="domcontentloaded")
            assert res_404 is not None and res_404.status == 404, f"[No-JS 404] Expected 404, got {res_404.status if res_404 else None}"
            no_js_ctx.close()

            # 2. Full JS hydration verification (React 19 hydrateRoot + interactivity + zero console/hydration errors)
            js_ctx = browser.new_context(
                java_script_enabled=True,
                viewport={"width": 1280, "height": 800},
            )
            js_page = js_ctx.new_page()

            hydration_warnings = []

            def on_console(msg):
                txt = msg.text
                if msg.type == "error":
                    # Ignore external font orfavicon 404 warnings if any when offline
                    if "fonts.googleapis" not in txt and "fonts.gstatic" not in txt:
                        console_errors.append(txt)
                elif "hydrat" in txt.lower() or "did not match" in txt.lower():
                    hydration_warnings.append(txt)

            js_page.on("console", on_console)
            js_page.on("pageerror", lambda err: page_errors.append(str(err)))

            for route in ["/", "/products", "/category/fever-pain-relief", "/product/medicsys-vitamin-c-500mg", "/doctor-consultancy", "/privacy-policy"]:
                resp = js_page.goto(f"{base_url}{route}", wait_until="networkidle")
                assert resp is not None and resp.status == 200, f"[Hydrate] Expected 200 for {route}"
                js_page.wait_for_timeout(150)

                if route == "/":
                    # Test interactive FAQ <details> and navigation
                    second_summary = js_page.locator("details.faq-item summary").nth(1)
                    second_summary.click()
                    is_open = js_page.locator("details.faq-item").nth(1).evaluate("el => el.hasAttribute('open')")
                    assert is_open, "[Hydrate /] Second FAQ <details> did not toggle open on click"

                    # Client navigation to /lab-tests after hydrating prerendered home page
                    js_page.locator("a[href='/lab-tests']:visible").first.click()
                    js_page.locator("h1", has_text="Lab Tests").wait_for(timeout=5000)
                    assert "/lab-tests" in js_page.url, f"[Hydrate Nav] Failed navigating to /lab-tests: {js_page.url}"

                hydrated_results.append(route)

            # Check private noindex meta on client /checkout navigation or direct hit
            priv_res = js_page.goto(f"{base_url}/checkout", wait_until="domcontentloaded")
            assert priv_res is not None and priv_res.status == 200
            robots_priv = js_page.evaluate(
                "() => document.querySelector('meta[name=\"robots\"]')?.getAttribute('content') || ''"
            )
            assert "noindex" in robots_priv, f"[Hydrate /checkout] Expected noindex meta, got {robots_priv}"

            js_ctx.close()
        finally:
            browser.close()

    assert len(page_errors) == 0, f"Uncaught page errors during hydration: {page_errors}"
    assert len(hydration_warnings) == 0, f"React hydration warnings detected: {hydration_warnings}"
    assert len(console_errors) == 0, f"Console/hydration errors detected: {console_errors}"

    print(
        json.dumps(
            {
                "ok": True,
                "noJsCount": len(no_js_results),
                "hydratedCount": len(hydrated_results),
            }
        )
    )


if __name__ == "__main__":
    main()
