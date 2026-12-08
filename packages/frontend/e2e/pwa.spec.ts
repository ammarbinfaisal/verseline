import { expect, test } from "@playwright/test";

test("publishes the standalone manifest and install icons", async ({ page, request }) => {
  await page.goto("/");
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute("href", "/manifest.webmanifest");
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();

  expect(manifest).toMatchObject({
    name: "Verseline",
    start_url: "/projects",
    scope: "/",
    display: "standalone",
    icons: expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    ]),
  });
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );

  const icons = await page.evaluate(async (items: Array<{ src: string; sizes: string }>) => {
    return Promise.all(items.map(async ({ src, sizes }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return { declared: sizes, actual: `${image.naturalWidth}x${image.naturalHeight}` };
    }));
  }, manifest.icons);

  for (const icon of icons) expect(icon.actual).toBe(icon.declared);
});

test("opens the offline fallback and retries the same route after reconnecting", async ({ page, context }) => {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toMatch(/\/sw\.js$/);
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "How Verseline works" })).toBeVisible();

  const cachedPaths = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("verseline-offline-"));
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map((request) => new URL(request.url).pathname);
  });
  expect(cachedPaths).toEqual(["/offline.html"]);

  await context.setOffline(true);
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await expect(page).toHaveURL(/\/projects$/);

  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});
