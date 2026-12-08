import { expect, test } from "@playwright/test";
import {
  apiCreateProject,
  apiListSegments,
  apiSignup,
  injectAuth,
  uniqueEmail,
} from "./helpers";

test.describe("compact editor", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("creates, edits and scrubs a caption in the same project on phone and desktop", async ({ page }) => {
    const { token } = await apiSignup(uniqueEmail(), "password1234");
    const project = await apiCreateProject(token, "Portrait caption edit", {
      canvas: { width: 1080, height: 1920, fps: 30 },
    });
    await injectAuth(page, token);
    await page.goto(`/projects/${project.id}`);

    const editor = page.getByTestId("editor-root");
    const tools = page.getByRole("navigation", { name: "Editor tools" });
    const preview = page.getByTestId("preview-frame");
    const position = page.getByRole("slider", { name: "Playback position" });
    await expect(tools).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden();
    const frame = await preview.boundingBox();
    expect(frame).not.toBeNull();
    expect(frame!.width / frame!.height).toBeCloseTo(1080 / 1920, 2);

    await tools.getByRole("button", { name: "Add segment" }).tap();
    const text = page.getByRole("textbox", { name: "Text", exact: true });
    await expect(text).toBeVisible();
    await text.pressSequentially("A line from the phone");
    await expect(text).toHaveValue("A line from the phone");
    await expect(preview.getByText("A line from the phone")).toBeVisible();
    await page.getByRole("button", { name: "Done" }).tap();

    await tools.getByRole("button", { name: "Add segment" }).tap();
    await expect(text).toHaveValue("");
    await page.getByRole("button", { name: "Done" }).tap();
    await expect(position).toHaveAttribute("aria-valuenow", "3000");
    await position.press("Home");
    await expect(position).toHaveAttribute("aria-valuenow", "0");
    await expect(preview.getByText("A line from the phone")).toBeVisible();

    await page.getByRole("button", { name: "Zoom in timeline" }).tap();
    expect(await page.getByTestId("timeline-bar").evaluate((track) => track.clientWidth))
      .toBeGreaterThan(390);
    await tools.getByRole("button", { name: "Segments" }).tap();
    await page.getByRole("option", { name: /A line from the phone/ }).tap();
    await expect(text).toHaveValue("A line from the phone");

    await expect.poll(async () => (await apiListSegments(token, project.id)).segments.map((segment) => ({
      start: segment.startMs,
      end: segment.endMs,
      text: (segment.blocks as Array<{ text?: string }>)[0]?.text,
    }))).toEqual([
      { start: 0, end: 3000, text: "A line from the phone" },
      { start: 3000, end: 6000, text: "" },
    ]);

    await page.setViewportSize({ width: 700, height: 390 });
    await expect(text).toHaveValue("A line from the phone");
    await expect.poll(async () => (await preview.boundingBox())?.height ?? 0).toBeGreaterThan(180);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tools).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
    await expect(page.getByRole("listbox", { name: "Segments" })).toBeVisible();
    await expect(text).toHaveValue("A line from the phone");
    await expect(editor).toBeVisible();
  });

  test("keeps setup and save accessible on a 320px screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const { token } = await apiSignup(uniqueEmail(), "password1234");
    const project = await apiCreateProject(token, "Project with a long name on a narrow screen");
    await injectAuth(page, token);
    await page.goto(`/projects/${project.id}`);
    await page.getByRole("button", { name: "Setup", exact: true }).tap();
    await expect(page.getByRole("heading", { name: "Project setup" })).toBeVisible();
    const settings = page.getByTestId("settings-panel");
    await settings.getByRole("textbox", { name: "Name" }).fill("Renamed on mobile");
    await page.getByRole("button", { name: "Save changes" }).tap();
    await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
    await page.getByRole("button", { name: "Styles", exact: true }).tap();
    await page.getByTestId("new-style").tap();
    await expect(page.getByRole("heading", { name: "New Style", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});
