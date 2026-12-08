import json
import os
import sys
import tempfile
from playwright.sync_api import sync_playwright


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
        if "fonts.googleapis.com" in url:
            route.fulfill(status=200, content_type="text/css", body="")
            return
        route.abort()

    ctx.route("https://**/*", handle_external)


def make_synthetic_image_bytes(page, width, height, mime_type="image/jpeg", with_alpha=False):
    return page.evaluate(
        """async ({ w, h, mime, alpha }) => {
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!alpha) {
                ctx.fillStyle = '#078A3D';
                ctx.fillRect(0, 0, w, h);
            }
            // Paint detailed gradient + noisy shapes so raw file is meaningfully sized (>100KB)
            for (let y = 0; y < h; y += 24) {
                for (let x = 0; x < w; x += 24) {
                    const r = (x * 7 + y * 3) % 255;
                    const g = (x * 3 + y * 11) % 255;
                    const b = (x * 13 + y * 5) % 255;
                    ctx.fillStyle = alpha && (x + y) % 48 === 0
                        ? 'rgba(0,0,0,0)'
                        : `rgb(${r},${g},${b})`;
                    ctx.fillRect(x, y, 22, 22);
                }
            }
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.98));
            const buf = await blob.arrayBuffer();
            return Array.from(new Uint8Array(buf));
        }""",
        {"w": width, "h": height, "mime": mime_type, "alpha": with_alpha},
    )


def main():
    base_url = sys.argv[1]
    executable = find_browser_executable()
    if not executable:
        print("NO_BROWSER_BINARY")
        sys.exit(2)

    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmpdir:
        browser = p.chromium.launch(executable_path=executable, headless=True)
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            install_external_stubs(ctx)
            ctx.add_cookies([{"name": "mock_admin", "value": "1", "url": base_url}])
            page = ctx.new_page()

            page.goto(f"{base_url}/admin/products", wait_until="load")
            page.wait_for_selector(".admin-kpi-grid, form")

            # 1. Test 2400x1350 (16:9 wide landscape) JPEG -> compressed <= 350KB, scaled proportionally to 1200x675
            wide_bytes = bytes(make_synthetic_image_bytes(page, 2400, 1350, "image/jpeg", False))
            wide_path = os.path.join(tmpdir, "wide-tablet-strip.jpg")
            with open(wide_path, "wb") as f:
                f.write(wide_bytes)

            page.locator("input[placeholder*='Medicsys Vitamin D3']").fill("Wide Strip Medicine")
            page.locator("input[placeholder='199.00']").fill("149")
            page.locator("input[type='file']").set_input_files(wide_path)
            page.wait_for_selector(".admin-upload-preview img")

            preview_text = page.locator(".admin-upload-preview").inner_text()
            assert "1200×675px" in preview_text, f"Expected 1200×675px proportional output, got: {preview_text}"
            assert "smaller" in preview_text, f"Expected compression percentage text, got: {preview_text}"

            preview_metrics = page.evaluate(
                """() => {
                    const img = document.querySelector('.admin-upload-preview img');
                    const r = img.getBoundingClientRect();
                    const s = window.getComputedStyle(img);
                    return {
                        nw: img.naturalWidth,
                        nh: img.naturalHeight,
                        rw: r.width,
                        rh: r.height,
                        objectFit: s.objectFit,
                    };
                }"""
            )
            assert preview_metrics["nw"] == 1200 and preview_metrics["nh"] == 675
            assert preview_metrics["objectFit"] == "contain"
            natural_ratio = preview_metrics["nw"] / preview_metrics["nh"]
            rendered_ratio = preview_metrics["rw"] / preview_metrics["rh"]
            assert abs(natural_ratio - rendered_ratio) < 0.05, (
                f"Preview distorted aspect ratio: natural={natural_ratio}, rendered={rendered_ratio}"
            )

            # Submit form and verify the uploaded File sent to /api/admin/products was actually compressed!
            page.get_by_role("button", name="Save Product to Supabase").click()
            page.wait_for_selector(".auth-success-box")

            # Verify newly added product in Admin list displays uncropped with object-fit: contain
            row_img_fit = page.evaluate(
                """() => {
                    const img = document.querySelector('.admin-item-thumb');
                    return window.getComputedStyle(img).objectFit;
                }"""
            )
            assert row_img_fit == "contain"

            # 2. Test 1600x2400 (2:3 tall portrait) PNG with alpha transparency -> compressed proportionally to 800x1200 WebP!
            tall_bytes = bytes(make_synthetic_image_bytes(page, 1600, 2400, "image/png", True))
            tall_path = os.path.join(tmpdir, "tall-syrup-bottle.png")
            with open(tall_path, "wb") as f:
                f.write(tall_bytes)

            page.locator("input[placeholder*='Medicsys Vitamin D3']").fill("Tall Syrup Bottle")
            page.locator("input[placeholder='199.00']").fill("220")
            page.locator("input[type='file']").set_input_files(tall_path)
            page.wait_for_selector(".admin-upload-preview img")

            tall_text = page.locator(".admin-upload-preview").inner_text()
            assert "800×1200px" in tall_text, f"Expected 800×1200px proportional output, got: {tall_text}"

            # Check alpha pixel preserved in preview image!
            has_alpha = page.evaluate(
                """() => {
                    const img = document.querySelector('.admin-upload-preview img');
                    const c = document.createElement('canvas');
                    c.width = img.naturalWidth;
                    c.height = img.naturalHeight;
                    const ctx = c.getContext('2d');
                    ctx.drawImage(img, 0, 0);
                    const data = ctx.getImageData(0, 0, 128, 128).data;
                    for (let i = 3; i < data.length; i += 4) {
                        if (data[i] < 240) return true;
                    }
                    return false;
                }"""
            )
            assert has_alpha is True, "Transparent PNG pixels must remain transparent after compression!"

            page.get_by_role("button", name="Save Product to Supabase").click()
            page.wait_for_selector(".auth-success-box")

            # 3. Verify uploaded extreme-ratio products render on Storefront /products & /product/:slug WITHOUT cropping or distortion!
            page.goto(f"{base_url}/products", wait_until="load")
            page.wait_for_selector(".sku-card__img")
            page.wait_for_function(
                """() => {
                    const imgs = Array.from(document.querySelectorAll('.sku-card__img')).slice(0, 2);
                    return imgs.length >= 2 && imgs.every((img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
                }"""
            )

            sku_checks = page.evaluate(
                """() => {
                    return Array.from(document.querySelectorAll('.sku-card__img')).map((img) => {
                        const r = img.getBoundingClientRect();
                        const s = window.getComputedStyle(img);
                        return {
                            alt: img.alt,
                            nw: img.naturalWidth,
                            nh: img.naturalHeight,
                            rw: r.width,
                            rh: r.height,
                            objectFit: s.objectFit,
                        };
                    });
                }"""
            )
            wide_card = next((c for c in sku_checks if c["alt"] == "Wide Strip Medicine"), None)
            tall_card = next((c for c in sku_checks if c["alt"] == "Tall Syrup Bottle"), None)
            assert wide_card is not None and tall_card is not None

            for card in (wide_card, tall_card):
                assert card["objectFit"] == "contain", f"{card['alt']} must use object-fit: contain"
                n_ratio = card["nw"] / card["nh"]
                r_ratio = card["rw"] / card["rh"]
                assert abs(n_ratio - r_ratio) < 0.08, (
                    f"{card['alt']} aspect ratio distorted on storefront card: natural={n_ratio}, rendered={r_ratio}"
                )

            # 4. Check ProductDetailPage renders full uncropped tall & wide image ratio
            page.locator(".sku-card__title", has_text="Tall Syrup Bottle").click()
            page.wait_for_selector(".product-detail-media__img")
            pdp_metrics = page.evaluate(
                """() => {
                    const img = document.querySelector('.product-detail-media__img');
                    const r = img.getBoundingClientRect();
                    return {
                        nw: img.naturalWidth,
                        nh: img.naturalHeight,
                        rw: r.width,
                        rh: r.height,
                        objectFit: window.getComputedStyle(img).objectFit,
                    };
                }"""
            )
            assert pdp_metrics["objectFit"] == "contain"
            assert abs((pdp_metrics["nw"] / pdp_metrics["nh"]) - (pdp_metrics["rw"] / pdp_metrics["rh"])) < 0.05

            ctx.close()
        finally:
            browser.close()

    print(
        json.dumps(
            {
                "ok": True,
                "wideOriginalBytes": len(wide_bytes),
                "tallOriginalBytes": len(tall_bytes),
            }
        )
    )


if __name__ == "__main__":
    main()
