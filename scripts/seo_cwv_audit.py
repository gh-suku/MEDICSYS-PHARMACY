import json
import sys
import time
from playwright.sync_api import sync_playwright

INIT_PERF_OBSERVER_JS = """
(() => {
  window.__cwv = { lcpMs: 0, lcpTag: '', cls: 0, fcpMs: 0, maxEventInpMs: 0, shifts: [] };
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) {
        window.__cwv.lcpMs = last.startTime;
        window.__cwv.lcpTag = last.element ? last.element.tagName : '';
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__cwv.cls += entry.value;
          window.__cwv.shifts.push({
            v: Number(entry.value.toFixed(4)),
            t: Math.round(entry.startTime),
            nodes: (entry.sources || []).map((s) => ({
              node: s.node ? `${s.node.tagName}.${s.node.className}` : '',
              prevY: s.previousRect ? s.previousRect.y : null,
              curY: s.currentRect ? s.currentRect.y : null,
              prevH: s.previousRect ? s.previousRect.height : null,
              curH: s.currentRect ? s.currentRect.height : null
            }))
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          window.__cwv.fcpMs = entry.startTime;
        }
      }
    }).observe({ type: 'paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.interactionId && entry.duration > window.__cwv.maxEventInpMs) {
          window.__cwv.maxEventInpMs = entry.duration;
        }
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch {}
})();
"""

AUDIT_ROUTES = [
    "/",
    "/products",
    "/doctor-consultancy",
    "/lab-tests",
    "/prescription-medicines",
    "/about",
    "/contact",
    "/editorial-policy",
    "/health-tips/eat-nutritious-food",
]


def measure_cwv(browser, base_url, slow_4g=False):
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
    )
    ctx.add_init_script(INIT_PERF_OBSERVER_JS)
    page = ctx.new_page()

    # Stub only offline external requests cleanly so localhost timing mirrors local assets without hangs
    def handle_route(route):
        req_url = route.request.url
        if req_url.startswith(base_url) or req_url.startswith("data:") or req_url.startswith("blob:"):
            route.continue_()
        else:
            route.abort()

    page.route("**/*", handle_route)

    if slow_4g:
        cdp = ctx.new_cdp_session(page)
        cdp.send("Network.enable")
        cdp.send(
            "Network.emulateNetworkConditions",
            {
                "offline": False,
                "latency": 150,
                "downloadThroughput": int(1.6 * 1024 * 1024 / 8),
                "uploadThroughput": int(750 * 1024 / 8),
            },
        )
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})

    t0 = time.perf_counter()
    resp = page.goto(f"{base_url}/", wait_until="load")
    assert resp is not None and resp.status == 200
    page.wait_for_timeout(450)

    # Measure real user click interaction latency after scrolling FAQ into view
    second_faq = page.locator("details.faq-item summary").nth(1)
    second_faq.scroll_into_view_if_needed()
    page.wait_for_timeout(120)
    t_click_start = time.perf_counter()
    second_faq.click()
    page.wait_for_function(
        "() => document.querySelectorAll('details.faq-item')[1]?.hasAttribute('open') === true"
    )
    page.wait_for_timeout(50)
    inp_proxy_ms = round((time.perf_counter() - t_click_start) * 1000, 1)

    metrics = page.evaluate(
        """() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const heroImg = document.querySelector('.hero-visual__img--doctor');
          return {
            ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
            dclMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
            loadMs: nav ? Math.round(nav.loadEventEnd) : 0,
            fcpMs: Math.round(window.__cwv.fcpMs || 0),
            lcpMs: Math.round(window.__cwv.lcpMs || 0),
            lcpTag: window.__cwv.lcpTag || '',
            cls: Number((window.__cwv.cls || 0).toFixed(4)),
            shifts: window.__cwv.shifts || [],
            eventInpMs: Math.round(window.__cwv.maxEventInpMs || 0),
            heroSrc: heroImg ? (heroImg.currentSrc || heroImg.getAttribute('src') || '') : '',
            overflowPx: document.documentElement.scrollWidth - window.innerWidth
          };
        }"""
    )
    metrics["inpProxyMs"] = metrics["eventInpMs"] if metrics["eventInpMs"] > 0 else inp_proxy_ms
    metrics["wallMs"] = round((time.perf_counter() - t0) * 1000, 1)
    ctx.close()
    return metrics


def measure_seo_score(browser, base_url):
    ctx = browser.new_context(
        java_script_enabled=False,
        viewport={"width": 390, "height": 844},
    )
    page = ctx.new_page()
    total_checks = 0
    passed_checks = 0
    failures = []

    def check(cond, label):
        nonlocal total_checks, passed_checks
        total_checks += 1
        if cond:
            passed_checks += 1
        else:
            failures.append(label)

    for route in AUDIT_ROUTES:
        resp = page.goto(f"{base_url}{route}", wait_until="domcontentloaded")
        check(resp is not None and resp.status == 200, f"{route}: status 200")
        audit = page.evaluate(
            """() => {
              const title = document.title || '';
              const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
              const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
              const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
              const htmlLang = document.documentElement.getAttribute('lang') || '';
              const h1s = document.querySelectorAll('h1').length;
              const links = document.querySelectorAll('a[href]').length;
              const imgsWithoutAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
              const ld = document.querySelector('script[type="application/ld+json"]')?.textContent || '';
              return { title, desc, canonical, robots, htmlLang, h1s, links, imgsWithoutAlt, hasLd: ld.includes('"@graph"') };
            }"""
        )
        check(10 <= len(audit["title"]) <= 60, f"{route}: title length {len(audit['title'])}")
        check(40 <= len(audit["desc"]) <= 155, f"{route}: desc length {len(audit['desc'])}")
        check(audit["canonical"].startswith("https://medicsyspharmacy.in"), f"{route}: canonical")
        check("noindex" not in audit["robots"], f"{route}: indexable")
        check(audit["htmlLang"].lower() == "en-in", f"{route}: lang=en-IN")
        check(audit["h1s"] == 1, f"{route}: single h1 ({audit['h1s']})")
        check(audit["links"] >= 5, f"{route}: internal links >= 5")
        check(audit["imgsWithoutAlt"] == 0, f"{route}: img alt text")
        check(audit["hasLd"], f"{route}: JSON-LD @graph")

    # Private & 404 checks
    r404 = page.goto(f"{base_url}/nonexistent-seo-audit-url", wait_until="domcontentloaded")
    check(r404 is not None and r404.status == 404, "unknown URL returns 404")

    r_priv = page.goto(f"{base_url}/checkout", wait_until="domcontentloaded")
    x_robots = r_priv.headers.get("x-robots-tag", "") if r_priv else ""
    check("noindex" in x_robots, "private /checkout sends X-Robots-Tag: noindex")

    ctx.close()
    seo_score = round((passed_checks / max(1, total_checks)) * 100)
    return {"seoScore": seo_score, "passedChecks": passed_checks, "totalChecks": total_checks, "failures": failures}


def main():
    base_url = sys.argv[1].rstrip("/")
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            unthrottled = measure_cwv(browser, base_url, slow_4g=False)
            slow4g = measure_cwv(browser, base_url, slow_4g=True)
            seo = measure_seo_score(browser, base_url)
        finally:
            browser.close()

    report = {
        "unthrottled": unthrottled,
        "slow4g": slow4g,
        "seo": seo,
    }
    print(json.dumps(report, indent=2))

    errors = []
    if seo["seoScore"] < 95:
        errors.append(f"SEO score {seo['seoScore']} < 95 ({seo['failures']})")
    if slow4g["lcpMs"] > 2500:
        errors.append(f"Slow 4G LCP {slow4g['lcpMs']}ms > 2500ms budget")
    if slow4g["cls"] >= 0.1:
        errors.append(f"Slow 4G CLS {slow4g['cls']} >= 0.1 budget")
    if slow4g["inpProxyMs"] > 200:
        errors.append(f"Slow 4G INP proxy {slow4g['inpProxyMs']}ms > 200ms budget")
    if slow4g["overflowPx"] > 1:
        errors.append(f"Mobile horizontal overflow detected: {slow4g['overflowPx']}px")

    if errors:
        sys.stderr.write("CWV/SEO budget regression: " + "; ".join(errors) + "\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
