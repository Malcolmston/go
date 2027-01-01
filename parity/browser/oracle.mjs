// Actual upstream oracle: puppeteer-core pinned by package-lock.json, using an
// already-installed Chromium. All content is provided inline or by httptest.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: process.env.PUPPETEER_CHROME_PATH,
  headless: true,
  timeout: 15000,
  args: ['--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check'],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(5000);
  const url = process.argv[2];
  await page.goto(url);
  const html = '<title>Fixture</title><h1 class="target">Static</h1><a href="/next">Next</a>';
  await page.setContent(html);
  const result = {
    browser: await browser.version(),
    title: await page.title(),
    heading: await page.$eval('h1', el => el.textContent),
    count: (await page.$$('.target')).length,
    preservedURL: page.url() === url,
    relativeURL: await page.$eval('a', el => el.href),
    immediateWait: !!await page.waitForSelector('.target'),
    content: await page.content(),
  };
  await page.setContent('<h1>Static</h1><script>document.querySelector("h1").textContent="Dynamic"</script>');
  result.scriptHeading = await page.$eval('h1', el => el.textContent);
  await page.setContent('<script>setTimeout(()=>{const el=document.createElement("div");el.id="later";document.body.append(el)},20)</script>');
  result.dynamicWait = !!await page.waitForSelector('#later', {timeout: 1000});
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
