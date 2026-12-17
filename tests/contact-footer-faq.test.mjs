import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';

import worker from '../worker/index.js';
import { companyInfo } from '../src/data/siteData.js';
import { getRouteMeta } from '../src/seo/routeMeta.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function createContactEnv(overrides = {}) {
  return {
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    MAILJET_API_KEY: 'test-mj-key',
    MAILJET_SECRET_KEY: 'test-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    MAILJET_FROM_NAME: 'Medicsys Pharmacy',
    ...overrides,
  };
}

function withMockedFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

async function callContact(env, { method = 'POST', body, url = 'https://medicsyspharmacy.in/api/contact' } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const json = await res.json();
  return { res, status: res.status, json };
}

test('Contact API 01: delivers phone enquiry directly to raju@medicsyspharmacy.in after Turnstile check', async () => {
  const env = createContactEnv();
  const captured = { turnstile: null, mailjet: null };

  await withMockedFetch(
    async (url, init) => {
      const target = String(url);
      if (target.includes('siteverify')) {
        captured.turnstile = JSON.parse(init.body);
        return new Response(JSON.stringify({ success: true, action: 'contact_enquiry' }), {
          status: 200,
        });
      }
      if (target.includes('mailjet.com')) {
        captured.mailjet = {
          url: target,
          auth: init.headers.Authorization,
          body: JSON.parse(init.body),
        };
        return new Response(
          JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 98765 }] }] }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch: ${target}`);
    },
    async () => {
      const { status, json, res } = await callContact(env, {
        body: {
          name: '  Suresh   Kumar ',
          phoneOrEmail: '9876543210',
          message: 'Do you have Dolo 650 and BP monitor in stock?',
          toEmail: 'attacker@evil.example', // Must be ignored
          turnstileToken: 'tok-valid',
        },
      });

      assert.equal(status, 201);
      assert.equal(json.ok, true);
      assert.equal(json.recipient, 'raju@medicsyspharmacy.in');
      assert.match(json.referenceNumber, /^ENQ-\d{8}-[A-Z0-9]{6}$/);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');

      assert.equal(captured.turnstile.response, 'tok-valid');
      const msg = captured.mailjet.body.Messages[0];
      assert.equal(msg.From.Email, 'no-reply@medicsyspharmacy.in');
      assert.deepEqual(msg.To, [
        { Email: 'raju@medicsyspharmacy.in', Name: 'Raju Kumar — Medicsys Pharmacy' },
      ]);
      assert.equal(msg.ReplyTo, undefined);
      assert.match(msg.TextPart, /Suresh Kumar/);
      assert.match(msg.TextPart, /\+919876543210/);
      assert.match(msg.TextPart, /Dolo 650/);
      assert.match(msg.HTMLPart, /href="tel:\+919876543210"/);
    }
  );
});

test('Contact API 02: email enquiry sets ReplyTo and escapes HTML injection cleanly', async () => {
  const env = createContactEnv();
  let capturedMsg = null;

  await withMockedFetch(
    async (url, init) => {
      if (String(url).includes('siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'contact_enquiry' }), { status: 200 });
      }
      capturedMsg = JSON.parse(init.body).Messages[0];
      return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), { status: 200 });
    },
    async () => {
      const { status } = await callContact(env, {
        body: {
          name: 'Anita <script>alert(1)</script>',
          phoneOrEmail: 'Anita.Sharma@Example.com',
          message: 'Need <img src=x onerror=alert(1)> prescription inquiry.',
          turnstileToken: 'tok-ok',
        },
      });

      assert.equal(status, 201);
      assert.deepEqual(capturedMsg.To, [
        { Email: 'raju@medicsyspharmacy.in', Name: 'Raju Kumar — Medicsys Pharmacy' },
      ]);
      assert.deepEqual(capturedMsg.ReplyTo, {
        Email: 'anita.sharma@example.com',
        Name: 'Anita <script>alert(1)</script>',
      });
      assert.equal(/<script>/i.test(capturedMsg.HTMLPart), false);
      assert.equal(/<img src=x/i.test(capturedMsg.HTMLPart), false);
      assert.ok(capturedMsg.HTMLPart.includes('&lt;script&gt;'));
      assert.match(capturedMsg.HTMLPart, /mailto:anita\.sharma%40example\.com/i);
    }
  );
});

test('Contact API 03: enforces method guard, validation, Turnstile check, and zero vendor leaks on errors', async () => {
  const env = createContactEnv();

  const getRes = await callContact(env, { method: 'GET' });
  assert.equal(getRes.status, 405);

  const missingTurnstile = await callContact(env, {
    body: { name: 'Ramesh Kumar', phoneOrEmail: '9876543210', message: 'Hello pharmacy', turnstileToken: '' },
  });
  assert.equal(missingTurnstile.status, 400);

  await withMockedFetch(
    async (url) => {
      if (String(url).includes('siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'contact_enquiry' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ErrorMessage: 'Mailjet auth failure' }), { status: 500 });
    },
    async () => {
      const badPayloads = [
        { name: 'A', phoneOrEmail: '9876543210', message: 'Valid message here' },
        { name: 'Ramesh Kumar', phoneOrEmail: '123', message: 'Valid message here' },
        { name: 'Ramesh Kumar', phoneOrEmail: 'bad@email', message: 'Valid message here' },
        { name: 'Ramesh Kumar', phoneOrEmail: '9876543210', message: 'Hi' },
        { name: 'Ramesh Kumar', phoneOrEmail: '9876543210', message: 'x'.repeat(2001) },
      ];
      for (const payload of badPayloads) {
        const res = await callContact(env, { body: { ...payload, turnstileToken: 'ok' } });
        assert.equal(res.status, 400);
      }

      const upstreamFail = await callContact(env, {
        body: {
          name: 'Ramesh Kumar',
          phoneOrEmail: '9876543210',
          message: 'Please confirm store availability.',
          turnstileToken: 'ok',
        },
      });
      assert.equal(upstreamFail.status, 502);
      assert.equal(/mailjet|turnstile|supabase/i.test(upstreamFail.json.error), false);
    }
  );

  const noTurnstileSecret = await callContact(
    createContactEnv({ TURNSTILE_SECRET_KEY: '' }),
    { body: { name: 'Ramesh', phoneOrEmail: '9876543210', message: 'Hello store', turnstileToken: 'ok' } }
  );
  assert.equal(noTurnstileSecret.status, 503);
  assert.equal(/mailjet|turnstile|supabase/i.test(noTurnstileSecret.json.error), false);

  await withMockedFetch(
    async () => new Response(JSON.stringify({ success: true, action: 'contact_enquiry' }), { status: 200 }),
    async () => {
      const missingMailRes = await callContact(
        createContactEnv({ MAILJET_API_KEY: '', MAILJET_SECRET_KEY: '' }),
        { body: { name: 'Ramesh', phoneOrEmail: '9876543210', message: 'Hello store', turnstileToken: 'ok' } }
      );
      assert.equal(missingMailRes.status, 503);
      assert.equal(/mailjet|turnstile|supabase/i.test(missingMailRes.json.error), false);
    }
  );
});

test('Contact API 04: blocks spoofed DEV_MAILJET_SEND_URL on public hosts and allows loopback dev proxy', async () => {
  const env = createContactEnv({ DEV_MAILJET_SEND_URL: 'http://127.0.0.1:4567/mailjet/send' });
  const calledUrls = [];

  await withMockedFetch(
    async (url) => {
      calledUrls.push(String(url));
      if (String(url).includes('siteverify')) {
        return new Response(JSON.stringify({ success: true, action: 'contact_enquiry' }), { status: 200 });
      }
      return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), { status: 200 });
    },
    async () => {
      await callContact(env, {
        url: 'https://medicsyspharmacy.in/api/contact',
        body: { name: 'Ramesh', phoneOrEmail: '9876543210', message: 'Check stock', turnstileToken: 'ok' },
      });
      assert.ok(calledUrls.includes('https://api.mailjet.com/v3.1/send'));

      calledUrls.length = 0;
      await callContact(env, {
        url: 'http://127.0.0.1:5173/api/contact',
        body: { name: 'Ramesh', phoneOrEmail: '9876543210', message: 'Check stock', turnstileToken: 'ok' },
      });
      assert.ok(calledUrls.includes('http://127.0.0.1:4567/mailjet/send'));
    }
  );
});

test('UI Regression 05: Footer social links point to profiles (never /contact), Footer renders responsive mini map, FAQ redirects to /contact, and ContactPage is cleaned', async () => {
  assert.equal(companyInfo.socialProfiles.instagram, 'https://www.instagram.com/medicsys7254063005/');
  const homeMeta = getRouteMeta({ pathname: '/' });
  const orgNode = homeMeta.jsonLd['@graph'].find((n) => n['@type'] === 'Organization');
  assert.ok(orgNode.sameAs?.includes('https://www.instagram.com/medicsys7254063005/'));

  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });

  try {
    const { Footer } = await vite.ssrLoadModule('/src/components/Footer.jsx');
    const {
      StoreMapEmbed,
      buildGoogleMapsEmbedUrl,
      DEFAULT_MAP_ZOOM,
      MIN_MAP_ZOOM,
      MAX_MAP_ZOOM,
    } = await vite.ssrLoadModule('/src/components/StoreMapEmbed.jsx');
    const { FAQ } = await vite.ssrLoadModule('/src/components/FAQ.jsx');
    const { WhyChooseUs } = await vite.ssrLoadModule('/src/components/WhyChooseUs.jsx');
    const { ContactPage } = await vite.ssrLoadModule('/src/pages/ContactPage.jsx');
    const { RouterProvider } = await vite.ssrLoadModule('/src/router/RouterContext.jsx');

    const wrapRouter = (el) => React.createElement(RouterProvider, { initialPath: '/' }, el);

    // 1. StoreMapEmbed zoom +/- & satellite URL generation
    assert.equal(buildGoogleMapsEmbedUrl({ zoom: DEFAULT_MAP_ZOOM, satellite: false }), companyInfo.googleMapsEmbedUrl);
    const zoomedInUrl = buildGoogleMapsEmbedUrl({ zoom: DEFAULT_MAP_ZOOM + 1 });
    const zoomedOutUrl = buildGoogleMapsEmbedUrl({ zoom: DEFAULT_MAP_ZOOM - 1 });
    const satUrl = buildGoogleMapsEmbedUrl({ zoom: DEFAULT_MAP_ZOOM, satellite: true });
    const baseDist = Number(companyInfo.googleMapsEmbedUrl.match(/!1m3!1d([\d.]+)/)[1]);
    const inDist = Number(zoomedInUrl.match(/!1m3!1d([\d.]+)/)[1]);
    const outDist = Number(zoomedOutUrl.match(/!1m3!1d([\d.]+)/)[1]);
    assert.ok(inDist < baseDist, 'Zooming in must reduce !1d distance');
    assert.ok(outDist > baseDist, 'Zooming out must increase !1d distance');
    assert.match(satUrl, /!5e1/);
    assert.equal(
      buildGoogleMapsEmbedUrl({ zoom: 99 }),
      buildGoogleMapsEmbedUrl({ zoom: MAX_MAP_ZOOM }),
      'Zoom must clamp at MAX_MAP_ZOOM'
    );
    assert.equal(
      buildGoogleMapsEmbedUrl({ zoom: 1 }),
      buildGoogleMapsEmbedUrl({ zoom: MIN_MAP_ZOOM }),
      'Zoom must clamp at MIN_MAP_ZOOM'
    );

    const mapWidgetHtml = renderToStaticMarkup(React.createElement(StoreMapEmbed, { variant: 'footer' }));
    assert.match(mapWidgetHtml, /aria-label="Zoom in map"/);
    assert.match(mapWidgetHtml, /aria-label="Zoom out map"/);
    assert.match(mapWidgetHtml, /aria-label="Recenter map on Medicsys Pharmacy"/);

    // 2. Footer: Instagram links directly to profile, never /contact; mini map placed in right column with +/- controls
    const footerHtml = renderToStaticMarkup(wrapRouter(React.createElement(Footer, { onOpenCookiePrefs: () => {} })));
    assert.ok(footerHtml.includes('href="https://www.instagram.com/medicsys7254063005/"'));
    assert.doesNotMatch(footerHtml, /link pending/i);
    assert.doesNotMatch(footerHtml, /class="footer-social-btn"[^>]*href="\/contact"/);
    assert.match(footerHtml, /class="footer-col--right"[\s\S]*class="footer-map-card"/);
    assert.doesNotMatch(footerHtml, /class="footer-brand"[\s\S]*class="footer-map-card"[\s\S]*Shop &amp; Bookings/);
    assert.match(footerHtml, /<iframe[^>]+google\.com\/maps\/embed/i);
    assert.match(footerHtml, /loading="lazy"/i);
    assert.match(footerHtml, /aria-label="Zoom in map"/);
    assert.match(footerHtml, /aria-label="Zoom out map"/);

    // 2. FAQ & WhyChooseUs redirect directly to /contact via links
    const faqHtml = renderToStaticMarkup(wrapRouter(React.createElement(FAQ, {})));
    assert.match(faqHtml, /<a[^>]+href="\/contact"[^>]*>[\s\S]*Contact Support/i);

    const whyHtml = renderToStaticMarkup(wrapRouter(React.createElement(WhyChooseUs, {})));
    assert.match(whyHtml, /<a[^>]+href="\/contact"[^>]*>[\s\S]*Contact Us/i);

    // 3. ContactPage is cleaned up & wires Turnstile + enquiry form
    const contactHtml = renderToStaticMarkup(wrapRouter(React.createElement(ContactPage, {})));
    assert.doesNotMatch(contactHtml, /\[DRUG LICENCE NO\.\]/);
    assert.doesNotMatch(contactHtml, /\[GSTIN\]/);
    assert.doesNotMatch(contactHtml, /Quick Store Facts/);
    assert.doesNotMatch(contactHtml, /Coordinates:/);
    assert.doesNotMatch(contactHtml, /About Our Pharmacy/);
    assert.doesNotMatch(contactHtml, /View Shipping/);
    assert.match(contactHtml, /Send an Enquiry/);
    assert.match(contactHtml, /turnstile-box/);
    assert.match(contactHtml, /Raju Kumar \(Reg\. No\. 42866\)/);
  } finally {
    await vite.close();
  }

  const componentsCss = readFileSync(join(PROJECT_ROOT, 'src/styles/components.css'), 'utf8');
  assert.match(componentsCss, /\.footer-map-card\s*\{/);
  assert.match(componentsCss, /\.footer-map-card__frame\s*\{/);
  assert.match(componentsCss, /\.footer-map-card__frame iframe\s*\{/);
});
