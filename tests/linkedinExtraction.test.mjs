import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";

import { isLinkedInUrl, waitForLinkedInJob, extractLinkedInJobText } from "../src/lib/linkedinExtraction.mjs";
const description = "Build and test software with our engineering team. Collaborate on API design, debugging, documentation, and reliable production systems. This internship is based in New York.";
const loginPage = '<html><body><h1>Welcome to your professional community</h1><a href="/login">Sign in with email</a></body></html>';
const jobPage = '<html><body><main><div class="job-details-jobs-unified-top-card"><h1>Software Engineering Intern</h1><span>Example Company</span></div><section id="job-details">' + description + '</section></main></body></html>';

test("only LinkedIn hostnames are accepted", () => {
  assert.equal(isLinkedInUrl("https://www.linkedin.com/jobs/view/123/"), true);
  assert.equal(isLinkedInUrl("https://linkedin.com.evil.invalid/"), false);
  assert.equal(isLinkedInUrl("https://example.com/?linkedin.com"), false);
});

test('LinkedIn-style sign-in page is not job content', () => assert.equal(extractLinkedInJobText(loginPage), ""));
test('LinkedIn-style job page produces title, company, and description', () => {
  const text = extractLinkedInJobText(jobPage);
  assert.match(text, /Software Engineering Intern/);
  assert.match(text, /Example Company/);
  assert.ok(text.includes(description));
});

test('real Chromium waits across login redirect and reuses authenticated profile', async () => {
  const server = createServer((req,res) => {
    if (req.url === '/login') {
      res.writeHead(302, { 'Set-Cookie': 'session=fixture; Path=/; Max-Age=3600; HttpOnly', Location: '/jobs/view/123/' }); res.end(); return;
    }
    if (req.url === '/jobs/view/123/' && !(req.headers.cookie || '').includes('session=fixture')) {
      res.writeHead(302, { Location: '/' }); res.end(); return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(req.url === '/jobs/view/123/' ? jobPage : loginPage);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const profile = await mkdtemp(join(tmpdir(), 'tracker-test-'));
  let browser;
  try {
    const launch = async () => {
      let executablePath;
      let args = [];
      try {
        const bundled = await import("puppeteer");
        executablePath = bundled.executablePath();
      } catch {
        executablePath = await chromium.executablePath();
        args = chromium.args;
      }
      return puppeteer.launch({ executablePath, headless: true, args, userDataDir: profile });
    };
    browser = await launch();
    let page = await browser.newPage();
    await page.goto(url + '/jobs/view/123/', { waitUntil: 'domcontentloaded' });
    assert.equal(extractLinkedInJobText(await page.content()), "");
    await assert.rejects(waitForLinkedInJob(page, 300), /timeout/i);
    const waiting = waitForLinkedInJob(page, 5000);
    // Click the fixture sign-in link to simulate a user completing legitimate login.
    await page.click('a');
    await waiting;
    assert.match(extractLinkedInJobText(await page.content()), /Example Company/);
    await browser.close(); browser = await launch();
    page = await browser.newPage();
    await page.goto(url + '/jobs/view/123/', { waitUntil: 'domcontentloaded' });
    await waitForLinkedInJob(page, 5000);
    assert.match(extractLinkedInJobText(await page.content()), /Example Company/);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
    await rm(profile, {recursive:true, force:true});
  }
});
