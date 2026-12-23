import json
import os
import sys
from playwright.sync_api import sync_playwright

VIEWPORTS = [
    {"name": "xs-mobile-320", "width": 320, "height": 568},
    {"name": "mobile-375", "width": 375, "height": 812},
    {"name": "lg-mobile-414", "width": 414, "height": 896},
    {"name": "tablet-768", "width": 768, "height": 1024},
    {"name": "laptop-1024", "width": 1024, "height": 768},
    {"name": "desktop-1440", "width": 1440, "height": 900},
]

PUBLIC_ROUTES = [
    "/",
    "/products",
    "/category/tablets-capsules",
    "/product/medicsys-daily-multivitamin",
    "/doctor-consultancy",
    "/lab-tests",
    "/physiotherapy",
    "/vaccination",
    "/prescription-medicines",
    "/otc-health-products",
    "/wellness-nutrition",
    "/baby-care-products",
    "/personal-care",
    "/health-devices",
    "/about",
    "/contact",
    "/scan-qr",
    "/login",
    "/signup",
    "/account",
    "/privacy-policy",
    "/admin/login",
    "/error",
    "/unknown-page-404",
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


def install_external_stubs(ctx):
    def handle_external(route):
        url = route.request.url
        if "challenges.cloudflare.com/turnstile" in url:
            route.fulfill(
                status=200,
                content_type="application/javascript",
                body="""
                window.turnstile = {
                  render: function(el, opts) {
                    if (el) {
                      el.innerHTML = '<div style="width:100%;max-width:300px;height:65px;border:1px solid #ccc;display:flex;align-items:center;justify-content:center;font-size:12px;">Turnstile Mock</div>';
                    }
                    if (opts && opts.callback) setTimeout(function() { opts.callback('mock-turnstile-token'); }, 10);
                    return 'mock-widget-1';
                  },
                  reset: function() {},
                  remove: function() {}
                };
                """,
            )
            return
        if "checkout.razorpay.com/v1/checkout.js" in url:
            route.fulfill(
                status=200,
                content_type="application/javascript",
                body="""
                window.Razorpay = function(opts) {
                  this._opts = opts || {};
                  this._listeners = {};
                  this.on = function(ev, cb) { this._listeners[ev] = cb; };
                  this.open = function() {
                    var existing = document.getElementById('rzp-e2e-stub');
                    if (existing) existing.remove();
                    var backdrop = document.createElement('div');
                    backdrop.id = 'rzp-e2e-stub';
                    backdrop.className = 'overlay-backdrop';
                    var panel = document.createElement('div');
                    panel.className = 'modal-panel';
                    panel.innerHTML = '<h3 class="modal-title">Razorpay Checkout Stub</h3><button type="button" id="rzp-e2e-pay-btn" class="btn btn--accent">Complete Razorpay Payment</button>';
                    backdrop.appendChild(panel);
                    document.body.appendChild(backdrop);
                    var payBtn = document.getElementById('rzp-e2e-pay-btn');
                    payBtn.addEventListener('click', function() {
                      backdrop.remove();
                      if (opts && opts.handler) {
                        opts.handler({
                          razorpay_order_id: opts.order_id,
                          razorpay_payment_id: 'pay_E2EResponsive01',
                          razorpay_signature: 'a'.repeat(64)
                        });
                      }
                    });
                  };
                };
                """,
            )
            return
        if "fonts.googleapis.com" in url:
            route.fulfill(status=200, content_type="text/css", body="")
            return
        route.abort()

    ctx.route("https://**/*", handle_external)


def navigate_and_wait(page, url):
    page.goto(url, wait_until="load")
    page.wait_for_selector("#root > *")
    page.wait_for_function("() => !document.querySelector('[data-route-loading]')", timeout=15000)
    page.evaluate("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")


def assert_no_horizontal_overflow(page, label):
    metrics = page.evaluate(
        """() => {
            const bar = document.querySelector('.header-bar');
            const actions = document.querySelector('.header-actions');
            const loginBtn = document.querySelector('.header-login-btn');
            const loginVisible = Boolean(loginBtn && window.getComputedStyle(loginBtn).display !== 'none');
            return {
                innerWidth: window.innerWidth,
                docScrollWidth: document.documentElement.scrollWidth,
                bodyScrollWidth: document.body.scrollWidth,
                headerRect: bar?.getBoundingClientRect() || null,
                headerScrollWidth: bar ? bar.scrollWidth : 0,
                headerClientWidth: bar ? bar.clientWidth : 0,
                headerActionsRect: actions?.getBoundingClientRect() || null,
                loginRect: loginVisible ? loginBtn.getBoundingClientRect() : null,
                adminTopbarRect: document.querySelector('.admin-topbar__inner')?.getBoundingClientRect() || null,
            };
        }"""
    )
    vw = metrics["innerWidth"]
    assert metrics["docScrollWidth"] <= vw, (
        f"[{label}] Horizontal overflow on documentElement: scrollWidth={metrics['docScrollWidth']} > innerWidth={vw}"
    )
    assert metrics["bodyScrollWidth"] <= vw, (
        f"[{label}] Horizontal overflow on body: scrollWidth={metrics['bodyScrollWidth']} > innerWidth={vw}"
    )
    for key in ("headerRect", "adminTopbarRect"):
        rect = metrics[key]
        if rect:
            assert rect["left"] >= -1 and rect["right"] <= vw + 1, (
                f"[{label}] {key} clips viewport bounds: left={rect['left']}, right={rect['right']}, vw={vw}"
            )
    header_rect = metrics["headerRect"]
    if header_rect:
        assert metrics["headerScrollWidth"] <= metrics["headerClientWidth"] + 1, (
            f"[{label}] .header-bar horizontal overflow: scrollWidth={metrics['headerScrollWidth']} > clientWidth={metrics['headerClientWidth']}"
        )
        actions_rect = metrics["headerActionsRect"]
        if actions_rect:
            assert actions_rect["right"] <= header_rect["right"] - 4, (
                f"[{label}] .header-actions overflows .header-bar right edge: actionsRight={actions_rect['right']}, headerRight={header_rect['right']}"
            )
        login_rect = metrics["loginRect"]
        if login_rect:
            assert login_rect["right"] <= header_rect["right"] - 4, (
                f"[{label}] .header-login-btn overflows .header-bar right edge: loginRight={login_rect['right']}, headerRight={header_rect['right']}"
            )


def assert_images_loaded(page, label):
    # Scroll through page with animation frames so IntersectionObserver triggers loading="lazy" images
    page.evaluate(
        """async () => {
            const imgs = Array.from(document.querySelectorAll('img'));
            for (const img of imgs) {
                if (!img.complete) {
                    img.scrollIntoView({ behavior: 'instant', block: 'center' });
                    await new Promise((r) => setTimeout(r, 25));
                }
            }
            await Promise.all(
                imgs.map((img) => {
                    if (img.complete) return Promise.resolve();
                    return new Promise((resolve) => {
                        const done = () => resolve();
                        img.addEventListener('load', done, { once: true });
                        img.addEventListener('error', done, { once: true });
                        setTimeout(done, 1500);
                    });
                })
            );
            window.scrollTo(0, 0);
        }"""
    )
    broken = page.evaluate(
        """() => {
            const imgs = Array.from(document.querySelectorAll('img'));
            return imgs
              .filter((img) => {
                  const style = window.getComputedStyle(img);
                  const rect = img.getBoundingClientRect();
                  return style.display !== 'none' && style.visibility !== 'hidden' && (rect.width > 0 || rect.height > 0);
              })
              .filter((img) => !img.complete || img.naturalWidth === 0)
              .map((img) => img.getAttribute('src'));
        }"""
    )
    assert len(broken) == 0, f"[{label}] Broken visible images: {broken}"

    cropped = page.evaluate(
        """() => {
            const imgs = Array.from(document.querySelectorAll('img'));
            return imgs
              .filter((img) => {
                  const style = window.getComputedStyle(img);
                  const rect = img.getBoundingClientRect();
                  return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
              })
              .map((img) => {
                  const style = window.getComputedStyle(img);
                  const rect = img.getBoundingClientRect();
                  const naturalRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
                  const renderedRatio = rect.width / Math.max(1, rect.height);
                  return {
                      src: img.getAttribute('src'),
                      objectFit: style.objectFit,
                      naturalRatio,
                      renderedRatio,
                  };
              })
              .filter((item) => item.objectFit === 'cover' || item.objectFit === 'fill');
        }"""
    )
    assert len(cropped) == 0, f"[{label}] Images must never be cropped (object-fit cover/fill): {cropped}"


def assert_a11y_basics(page, label):
    info = page.evaluate(
        """() => {
            const h1s = document.querySelectorAll('h1');
            const buttons = Array.from(document.querySelectorAll('button'));
            const unlabeledBtns = buttons.filter((b) => {
                const style = window.getComputedStyle(b);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
                const txt = (b.innerText || b.textContent || '').trim();
                const aria = (b.getAttribute('aria-label') || '').trim();
                const title = (b.getAttribute('title') || '').trim();
                return !txt && !aria && !title;
            });
            return {
                lang: document.documentElement.getAttribute('lang'),
                title: document.title,
                h1Count: h1s.length,
                unlabeledCount: unlabeledBtns.length,
            };
        }"""
    )
    assert info["lang"] == "en-IN", f"[{label}] Missing lang='en-IN'"
    assert len(info["title"]) > 0, f"[{label}] Empty document title"
    assert info["h1Count"] >= 1, f"[{label}] Expected at least 1 <h1> heading"
    assert info["unlabeledCount"] == 0, f"[{label}] Found {info['unlabeledCount']} unlabeled visible buttons"


def get_grid_column_count(page, selector):
    return page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cols = window.getComputedStyle(el).gridTemplateColumns;
            if (!cols || cols === 'none') return 0;
            return cols.trim().split(/\\s+/).length;
        }""",
        selector,
    )


def assert_box_within_viewport(page, selector, label):
    box = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, vw: window.innerWidth, vh: window.innerHeight };
        }""",
        selector,
    )
    assert box is not None, f"[{label}] Expected element {selector} to be rendered"
    assert box["left"] >= -1 and box["right"] <= box["vw"] + 1, (
        f"[{label}] Element {selector} exceeds viewport width: left={box['left']}, right={box['right']}, vw={box['vw']}"
    )
    assert box["width"] > 0 and box["height"] > 0, f"[{label}] Element {selector} has zero dimensions"


def assert_services_cta_no_overlap(page, label, expect_scan_button=False):
    info = page.evaluate(
        """() => {
            const group = document.querySelector('#services .services-cta-group');
            const header = document.querySelector('#services .section-header');
            if (!group || !header) return null;
            const btns = Array.from(group.querySelectorAll('.btn')).map((btn) => {
                const r = btn.getBoundingClientRect();
                return {
                    text: (btn.innerText || '').trim(),
                    left: r.left,
                    right: r.right,
                    top: r.top,
                    bottom: r.bottom,
                    width: r.width,
                    height: r.height,
                    scrollWidth: btn.scrollWidth,
                    clientWidth: btn.clientWidth,
                };
            });
            const hRect = header.getBoundingClientRect();
            return {
                vw: window.innerWidth,
                headerRect: { left: hRect.left, right: hRect.right, top: hRect.top, bottom: hRect.bottom },
                btns,
            };
        }"""
    )
    assert info is not None, f"[{label}] Missing #services .services-cta-group or .section-header"
    vw = info["vw"]
    btns = info["btns"]
    has_scan = any("QR" in b["text"] for b in btns)
    assert has_scan == expect_scan_button, (
        f"[{label}] Expected QR button presence={expect_scan_button}, got buttons={[b['text'] for b in btns]}"
    )

    h = info["headerRect"]
    for i, b in enumerate(btns):
        assert b["left"] >= 0 and b["right"] <= vw + 1, (
            f"[{label}] Button '{b['text']}' clipped/outside viewport: left={b['left']}, right={b['right']}, vw={vw}"
        )
        assert b["scrollWidth"] <= b["clientWidth"] + 2, (
            f"[{label}] Button '{b['text']}' horizontal text clipped: scrollWidth={b['scrollWidth']} > clientWidth={b['clientWidth']}"
        )
        # Must not overlap section header
        overlap_h = min(b["right"], h["right"]) - max(b["left"], h["left"]) > 2 and min(b["bottom"], h["bottom"]) - max(b["top"], h["top"]) > 2
        assert not overlap_h, f"[{label}] Button '{b['text']}' overlaps section header"
        # Must not overlap sibling buttons
        for j in range(i + 1, len(btns)):
            b2 = btns[j]
            overlap = min(b["right"], b2["right"]) - max(b["left"], b2["left"]) > 2 and min(b["bottom"], b2["bottom"]) - max(b["top"], b2["top"]) > 2
            assert not overlap, f"[{label}] Buttons '{b['text']}' and '{b2['text']}' overlap"


def assert_laptop_nav_dropdowns(page, label):
    # Test hover gap fix + click pin + Products-only / Services-only links on desktop/laptop screens
    nav = page.locator(".header-nav")
    products_btn = nav.locator("button.nav-link", has_text="Products")
    products_btn.hover()
    prod_menu = nav.locator(".nav-dropdown")
    prod_menu.wait_for(state="visible", timeout=3000)

    # Moving cursor directly onto the first link inside dropdown must NOT collapse it
    first_prod_link = prod_menu.locator(".nav-dropdown__link").first
    first_prod_link.hover()
    page.wait_for_timeout(200)
    assert prod_menu.is_visible(), f"[{label}] Products dropdown collapsed while moving pointer into menu"

    # Clicking already-hovered button keeps it pinned open instead of snapping shut immediately
    products_btn.click()
    page.wait_for_timeout(120)
    assert prod_menu.is_visible(), f"[{label}] Clicking hovered Products button unexpectedly closed dropdown"

    prod_texts = [t.strip() for t in prod_menu.locator(".nav-dropdown__link").all_inner_texts()]
    assert "All Pharmacy Products" in prod_texts, f"[{label}] Missing 'All Pharmacy Products' in {prod_texts}"
    assert "Medicsys Daily Multivitamin" in prod_texts, f"[{label}] Expected active product in Products dropdown: {prod_texts}"
    assert "Tablets & Capsules" not in prod_texts, f"[{label}] Category name must NOT appear in Products dropdown: {prod_texts}"

    # Switch to Services dropdown
    services_btn = nav.locator("button.nav-link", has_text="Services")
    services_btn.hover()
    svc_menu = nav.locator(".nav-dropdown")
    svc_menu.wait_for(state="visible", timeout=3000)
    svc_texts = [t.strip() for t in svc_menu.locator(".nav-dropdown__link").all_inner_texts()]
    assert "Physiotherapy" in svc_texts, f"[{label}] Missing 'Physiotherapy' in Services dropdown: {svc_texts}"
    assert "Vaccination" in svc_texts, f"[{label}] Missing 'Vaccination' in Services dropdown: {svc_texts}"
    assert "Lab Tests" in svc_texts, f"[{label}] Missing 'Lab Tests' in Services dropdown: {svc_texts}"
    assert "OTC Health Guidelines" not in svc_texts, f"[{label}] Category-named guide must NOT remain in Services dropdown: {svc_texts}"
    assert "Wellness & Nutrition" not in svc_texts, f"[{label}] Category-named guide must NOT remain in Services dropdown: {svc_texts}"

    # Hover down onto Physiotherapy link & click to navigate cleanly
    physio_link = svc_menu.locator(".nav-dropdown__link", has_text="Physiotherapy")
    physio_link.hover()
    page.wait_for_timeout(180)
    assert physio_link.is_visible(), f"[{label}] Services dropdown closed before clicking Physiotherapy"
    physio_link.click()
    page.wait_for_url("**/physiotherapy", timeout=5000)
    page.locator("h1", has_text="Physiotherapy").wait_for(timeout=5000)


def check_homepage_layout_by_viewport(page, vp):
    w = vp["width"]
    label = f"{vp['name']} /"

    nav_display = page.evaluate("() => window.getComputedStyle(document.querySelector('.header-nav')).display")
    toggle_display = page.evaluate("() => window.getComputedStyle(document.querySelector('.mobile-toggle')).display")

    benefits_cols = get_grid_column_count(page, ".benefits-grid")
    services_cols = get_grid_column_count(page, ".services-grid")
    products_cols = get_grid_column_count(page, ".products-grid")
    sku_cols = get_grid_column_count(page, ".sku-grid")
    footer_cols = get_grid_column_count(page, ".footer-grid")

    visible_categories = page.locator("#products .product-card:visible").count()
    visible_popular = page.locator("#popular-products .sku-card:visible").count()

    assert_services_cta_no_overlap(page, label, expect_scan_button=False)

    if w <= 640:
        assert nav_display == "none", f"[{label}] Desktop nav must be hidden on mobile"
        assert toggle_display != "none", f"[{label}] Mobile toggle must be visible on mobile"
        assert benefits_cols == 2, f"[{label}] Expected 2 benefits columns, got {benefits_cols}"
        assert services_cols == 2, f"[{label}] Expected 2 services columns, got {services_cols}"
        assert products_cols == 2, f"[{label}] Expected 2 category columns, got {products_cols}"
        assert sku_cols == 2, f"[{label}] Expected 2 SKU columns, got {sku_cols}"
        assert footer_cols == 2, f"[{label}] Expected 2 footer columns, got {footer_cols}"
        assert visible_categories == 3, f"[{label}] Expected 3 collapsed categories on mobile, got {visible_categories}"
        assert visible_popular == 3, f"[{label}] Expected 3 popular products on mobile, got {visible_popular}"

        # Cookie consent banner fits cleanly within mobile width
        assert_box_within_viewport(page, ".cookie-banner", f"{label} cookie-banner")

        # Mobile hamburger menu opens cleanly without horizontal overflow
        page.locator(".mobile-toggle").click()
        assert_box_within_viewport(page, ".mobile-drawer", f"{label} mobile-drawer")
        assert_no_horizontal_overflow(page, f"{label} mobile-drawer-open")
        page.locator(".mobile-toggle").click()
    elif w <= 960:
        assert nav_display == "none", f"[{label}] Desktop nav must be hidden on tablet <=960px"
        assert toggle_display != "none", f"[{label}] Mobile toggle must be visible on tablet <=960px"
        assert benefits_cols == 2, f"[{label}] Expected 2 benefits columns on tablet, got {benefits_cols}"
        assert services_cols == 2, f"[{label}] Expected 2 services columns on tablet, got {services_cols}"
        assert products_cols == 2, f"[{label}] Expected 2 category columns on tablet, got {products_cols}"
        assert sku_cols == 2, f"[{label}] Expected 2 SKU columns on tablet, got {sku_cols}"
        assert footer_cols == 2, f"[{label}] Expected 2 footer columns on tablet, got {footer_cols}"
    elif w <= 1180:
        assert nav_display != "none", f"[{label}] Desktop nav must be visible at {w}px"
        assert toggle_display == "none", f"[{label}] Mobile toggle must be hidden at {w}px"
        assert benefits_cols == 4, f"[{label}] Expected 4 benefits columns at {w}px, got {benefits_cols}"
        assert products_cols == 3, f"[{label}] Expected 3 category columns at {w}px, got {products_cols}"
        assert sku_cols == 3, f"[{label}] Expected 3 SKU columns at {w}px, got {sku_cols}"
        assert_laptop_nav_dropdowns(page, label)
    else:
        assert nav_display != "none", f"[{label}] Desktop nav must be visible at {w}px"
        assert toggle_display == "none", f"[{label}] Mobile toggle must be hidden at {w}px"
        assert benefits_cols == 4, f"[{label}] Expected 4 benefits columns at {w}px, got {benefits_cols}"
        assert services_cols == 3, f"[{label}] Expected 3 services columns at {w}px, got {services_cols}"
        assert products_cols == 3, f"[{label}] Expected 3 category columns at {w}px, got {products_cols}"
        assert sku_cols == 4, f"[{label}] Expected 4 SKU columns at {w}px, got {sku_cols}"
        assert footer_cols == 5, f"[{label}] Expected 5 footer columns at {w}px, got {footer_cols}"
        assert visible_categories == 3, f"[{label}] Expected 3 collapsed categories on desktop, got {visible_categories}"
        assert visible_popular == 3, f"[{label}] Expected 3 popular products on desktop, got {visible_popular}"
        assert_laptop_nav_dropdowns(page, label)

    # Expand "Load More" to load strictly the next batch of 3 categories (3 -> 6, never all 16)
    if "/physiotherapy" in page.url:
        navigate_and_wait(page, page.url.replace("/physiotherapy", "/"))
    page.locator("#products").get_by_role("button", name="Load More", exact=False).click()
    page.wait_for_function("() => document.querySelectorAll('#products .product-card').length === 6", timeout=5000)
    expanded_count = page.locator("#products .product-card:visible").count()
    assert expanded_count == 6, f"[{label}] Expected 6 categories after Load More, got {expanded_count}"
    assert_no_horizontal_overflow(page, f"{label} expanded-categories")

    # Footer mini-map sits in right column on desktop, stays within viewport, and supports +/- zoom controls
    assert_box_within_viewport(page, ".footer-map-card", f"{label} footer-map-card")
    assert_box_within_viewport(page, ".footer-map-card__frame iframe", f"{label} footer-map-iframe")
    if w > 960:
        footer_pos = page.evaluate(
            """() => {
                const brand = document.querySelector('.footer-brand')?.getBoundingClientRect();
                const map = document.querySelector('.footer-map-card')?.getBoundingClientRect();
                return { brandRight: brand ? brand.right : 0, mapLeft: map ? map.left : 0 };
            }"""
        )
        assert footer_pos["mapLeft"] >= footer_pos["brandRight"] - 1, (
            f"[{label}] Footer map must be on the right side instead of left: {footer_pos}"
        )

    map_iframe = page.locator(".footer-map-card__frame iframe")
    initial_src = map_iframe.get_attribute("src")
    page.locator(".footer-map-card").get_by_label("Zoom in map").click()
    zoomed_in_src = map_iframe.get_attribute("src")
    assert zoomed_in_src != initial_src, f"[{label}] Footer map Zoom In did not update iframe src"
    page.locator(".footer-map-card").get_by_label("Zoom out map").click()
    assert map_iframe.get_attribute("src") == initial_src, f"[{label}] Footer map Zoom Out did not return to default src"
    page.locator(".footer-map-card").get_by_label("Zoom out map").click()
    assert map_iframe.get_attribute("src") != initial_src, f"[{label}] Footer map Zoom Out did not zoom out"
    page.locator(".footer-map-card").get_by_label("Recenter map on Medicsys Pharmacy").click()
    assert map_iframe.get_attribute("src") == initial_src, f"[{label}] Footer map Recenter did not reset iframe src"

    insta_href = page.locator(".footer-social-btn").first.get_attribute("href")
    assert insta_href == "https://www.instagram.com/medicsys7254063005/", (
        f"[{label}] Unexpected footer social link href: {insta_href}"
    )


def check_interactive_flows(base_url, browser):
    # Check Cart -> Checkout (Pickup & Satanpur Delivery) -> Search -> Admin Console across mobile + desktop
    for vp in [
        {"name": "xs-mobile-320", "width": 320, "height": 568},
        {"name": "mobile-375", "width": 375, "height": 812},
        {"name": "tablet-768", "width": 768, "height": 1024},
        {"name": "desktop-1440", "width": 1440, "height": 900},
    ]:
        ctx = browser.new_context(viewport={"width": vp["width"], "height": vp["height"]})
        install_external_stubs(ctx)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))

        # 1. Homepage -> Search Modal
        navigate_and_wait(page, f"{base_url}/")
        page.get_by_label("Search medicines and tips").click()
        assert_box_within_viewport(page, ".modal-panel", f"{vp['name']} SearchModal")
        page.locator(".modal-panel input[type='search']").fill("Vitamin")
        page.locator(".modal-panel .cart-item-row").first.wait_for(timeout=5000)
        assert page.locator(".modal-panel .cart-item-row").count() >= 1
        assert_no_horizontal_overflow(page, f"{vp['name']} SearchModal")
        page.get_by_label("Close Search Medicsys Pharmacy").click()

        # 2. Add popular product to cart -> verify cache across reload -> CartDrawer -> Checkout
        page.locator("#popular-products .sku-card__add-btn").first.click()
        assert page.locator(".cart-badge").inner_text().strip() == "1"
        page.reload(wait_until="load")
        page.wait_for_selector(".cart-badge")
        assert page.locator(".cart-badge").inner_text().strip() == "1", f"[{vp['name']}] Cart items were not preserved across reload"

        page.get_by_label("Shopping cart", exact=False).click()
        assert_box_within_viewport(page, ".drawer-panel", f"{vp['name']} CartDrawer")
        assert_no_horizontal_overflow(page, f"{vp['name']} CartDrawer")
        checkout_drawer_btn = page.get_by_role("button", name="Checkout", exact=False)
        assert checkout_drawer_btn.is_visible(), f"[{vp['name']}] CartDrawer Checkout button not visible"

        checkout_drawer_btn.click()
        page.wait_for_selector(".checkout-layout")
        assert_no_horizontal_overflow(page, f"{vp['name']} CheckoutPage")

        # Verify Bill Summary item product logo & title remain visible (not crushed to 0px on mobile)
        summary_item = page.locator(".checkout-item-compact").first
        summary_item.scroll_into_view_if_needed()
        logo_box = summary_item.locator(".cart-item-thumb").bounding_box()
        title_box = summary_item.locator(".checkout-item-compact__text .tip-row-card__title").bounding_box()
        assert logo_box and logo_box["width"] >= 20 and logo_box["height"] >= 20, (
            f"[{vp['name']}] Checkout summary product logo hidden/crushed: {logo_box}"
        )
        assert title_box and title_box["width"] >= 30 and title_box["height"] >= 10, (
            f"[{vp['name']}] Checkout summary product name hidden/crushed: {title_box}"
        )

        opt_cols = get_grid_column_count(page, ".checkout-option-grid")
        if vp["width"] <= 640:
            assert opt_cols == 1, f"[{vp['name']}] Expected 1 checkout option column on mobile, got {opt_cols}"
        else:
            assert opt_cols == 2, f"[{vp['name']}] Expected 2 checkout option columns, got {opt_cols}"

        # Switch to Home Delivery, test Satanpur validation and 15 km / first 5 km FREE + ₹20/km rule
        page.get_by_role("button", name="Delivery at Home", exact=False).click()
        assert_no_horizontal_overflow(page, f"{vp['name']} Checkout-Delivery")
        page.locator("input[placeholder='Satanpur']").fill("Patna")
        assert page.locator(".auth-error-box").is_visible()
        page.locator("input[placeholder='Satanpur']").fill("Satanpur")
        page.get_by_role("button", name="2 km (FREE)").click()
        assert "FREE" in page.locator(".checkout-summary-sidebar").inner_text()
        page.get_by_role("button", name="8 km (₹60)").click()
        assert "₹60.00" in page.locator(".checkout-summary-sidebar").inner_text()

        # Fill contact & address, confirm submit CTA visibility + Razorpay Checkout popup
        page.locator("input[placeholder='Enter your name']").fill("Ramesh Kumar")
        page.locator("input[placeholder='+91 98XXXXXXXX']").fill("9876543210")
        page.locator("input[placeholder*='House No.']").fill("Ward 4, Near Shiv Mandir, Satanpur")
        submit_btn = page.locator("button[type='submit']")
        submit_btn.scroll_into_view_if_needed()
        assert submit_btn.is_visible(), f"[{vp['name']}] Checkout submit button not visible"
        submit_btn.click()
        page.wait_for_selector("#rzp-e2e-pay-btn", timeout=5000)
        assert_box_within_viewport(page, ".modal-panel", f"{vp['name']} RazorpayModal")
        page.get_by_role("button", name="Complete Razorpay Payment").click()
        page.wait_for_selector(".checkout-confirmation-card")
        assert_no_horizontal_overflow(page, f"{vp['name']} OrderConfirmed")
        cached_orders = page.evaluate("() => localStorage.getItem('medicsys_placed_orders_v1') || ''")
        assert "MED-" in cached_orders, f"[{vp['name']}] Placed order was not saved into browser local cache"

        # 3. Authenticated Admin Console across all 8 tabs
        ctx.add_cookies([{"name": "mock_admin", "value": "1", "url": base_url}])
        navigate_and_wait(page, f"{base_url}/admin")
        page.wait_for_selector(".admin-kpi-grid")
        assert_no_horizontal_overflow(page, f"{vp['name']} Admin-Overview")

        for tab_label in [
            "Categories",
            "Products & Images",
            "Prescriptions (Rx)",
            "Doctors & Slots",
            "Lab Tests & Slots",
            "Physiotherapy & Slots",
            "Vaccination & Slots",
            "Orders",
            "Delivery Partners",
        ]:
            page.locator(".account-nav__btn", has_text=tab_label).click()
            assert_no_horizontal_overflow(page, f"{vp['name']} Admin-{tab_label}")

        # 4. Login redirects directly to Home (`/`) rather than `/account`
        if vp["name"] == "desktop-1440":
            navigate_and_wait(page, f"{base_url}/login")
            page.locator("input[placeholder*='name@example.com']").fill("ramesh@example.com")
            page.locator("input[placeholder='Enter your password']").fill("CustomerPass123!")
            page.wait_for_timeout(120)
            page.locator("button[type='submit']").click()
            page.wait_for_selector("h1.hero-title", timeout=5000)
            assert page.url.rstrip("/") == base_url.rstrip("/"), f"[{vp['name']}] Expected login redirect to Home '/', got {page.url}"

        # 5. Assigned Delivery Staff sees Delivery QR Desk without overlap & can open /scan-qr
        ctx.clear_cookies()
        ctx.add_cookies([{"name": "mock_staff", "value": "1", "url": base_url}])
        navigate_and_wait(page, f"{base_url}/")
        assert_services_cta_no_overlap(page, f"{vp['name']} Staff-Home", expect_scan_button=True)
        navigate_and_wait(page, f"{base_url}/scan-qr")
        assert "Scan & Confirm" in page.locator("h1").inner_text()
        assert_no_horizontal_overflow(page, f"{vp['name']} Staff-ScanQR")

        # 6. FAQ Contact Support redirects to /contact and enquiry form submits cleanly
        navigate_and_wait(page, f"{base_url}/")
        faq_contact_link = page.locator("#faq a[href='/contact']")
        faq_contact_link.scroll_into_view_if_needed()
        faq_contact_link.click()
        page.wait_for_url("**/contact", timeout=5000)
        page.wait_for_selector("#contact-name", timeout=5000)
        assert_no_horizontal_overflow(page, f"{vp['name']} ContactPage")
        assert_box_within_viewport(page, ".contact-map-frame", f"{vp['name']} ContactMap")
        page.locator("#contact-name").fill("Ramesh Kumar")
        page.locator("#contact-reply").fill("9876543210")
        page.locator("#contact-message").fill("Do you have paracetamol 650mg tablets available?")
        page.wait_for_timeout(120)
        page.locator("button[type='submit']").click()
        page.wait_for_selector(".auth-success-box", timeout=5000)
        assert "ENQ-20261216-E2E001" in page.locator(".auth-success-box").inner_text()

        assert len(errors) == 0, f"[{vp['name']}] Uncaught pageerrors: {errors}"
        ctx.close()


def main():
    base_url = sys.argv[1]
    executable = find_browser_executable()
    if not executable:
        print("NO_BROWSER_BINARY")
        sys.exit(2)

    results = {"viewports_tested": 0, "routes_tested": 0, "checks": 0}

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=executable, headless=True)
        try:
            for vp in VIEWPORTS:
                results["viewports_tested"] += 1
                ctx = browser.new_context(viewport={"width": vp["width"], "height": vp["height"]})
                install_external_stubs(ctx)
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))

                for route in PUBLIC_ROUTES:
                    results["routes_tested"] += 1
                    navigate_and_wait(page, f"{base_url}{route}")
                    label = f"{vp['name']} {route}"
                    assert_no_horizontal_overflow(page, label)
                    assert_images_loaded(page, label)
                    assert_a11y_basics(page, label)
                    results["checks"] += 3

                    if route == "/":
                        check_homepage_layout_by_viewport(page, vp)
                        results["checks"] += 1

                    if route == "/products":
                        sku_cols = get_grid_column_count(page, ".sku-grid")
                        if vp["width"] <= 960:
                            assert sku_cols == 2, f"[{label}] Expected 2 SKU cols, got {sku_cols}"
                        elif vp["width"] <= 1180:
                            assert sku_cols == 3, f"[{label}] Expected 3 SKU cols, got {sku_cols}"
                        else:
                            assert sku_cols == 4, f"[{label}] Expected 4 SKU cols, got {sku_cols}"
                        results["checks"] += 1

                    if route in ("/login", "/account", "/privacy-policy", "/product/medicsys-daily-multivitamin"):
                        if vp["width"] <= 960:
                            for sel in (".auth-layout", ".account-layout", ".policy-grid", ".product-detail-grid"):
                                cols = get_grid_column_count(page, sel)
                                if cols is not None:
                                    assert cols == 1, f"[{label}] Expected single column for {sel} at {vp['width']}px, got {cols}"

                assert len(errors) == 0, f"[{vp['name']}] Uncaught pageerrors: {errors}"
                ctx.close()

            check_interactive_flows(base_url, browser)
            results["checks"] += 12
        finally:
            browser.close()

    print(json.dumps({"ok": True, **results}))


if __name__ == "__main__":
    main()
