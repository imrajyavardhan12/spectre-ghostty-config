import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const picker = (page: Page) => page.getByRole("combobox", { name: /^Keybind action/ });

/** Opens the picker and chooses an action, all with the keyboard. */
async function chooseAction(page: Page, action: string) {
  await page.goto("/editor");
  await page.getByRole("button", { name: /Keybinds/ }).click();
  await picker(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByPlaceholder("Search actions...")).toBeFocused();
  await page.keyboard.type(action);
  await expect(page.getByRole("option", { selected: true })).toContainText(action);
  await page.keyboard.press("Enter");
}

test("a keyboard user picks an action's option", async ({ page }) => {
  await chooseAction(page, "goto_split");
  const options = page.getByRole("listbox");
  await expect(options).toBeFocused();

  const second = page.getByRole("option").nth(1);
  await page.keyboard.press("ArrowDown");
  await expect(second).toHaveAttribute("aria-selected", "true");
  // What a screen reader announces while the list has focus.
  await expect(options).toHaveAttribute("aria-activedescendant", (await second.getAttribute("id"))!);
  const option = (await second.textContent())!.trim();
  await page.keyboard.press("Enter");

  await expect(picker(page)).toBeFocused();
  await expect(picker(page)).toHaveAccessibleName(`Keybind action: goto_split:${option}`);
});

test("a keyboard user moves between Back and the options", async ({ page }) => {
  await chooseAction(page, "goto_split");
  const back = page.getByRole("button", { name: /Back/ });
  await page.keyboard.press("Shift+Tab");
  await expect(back).toBeFocused();

  // The pointer highlights an option without taking focus from Back.
  const third = page.getByRole("option").nth(2);
  await third.hover();
  await expect(third).toHaveAttribute("aria-selected", "true");
  await expect(back).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("listbox")).toBeFocused();
  const option = (await page.getByRole("option").nth(3).textContent())!.trim();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveAccessibleName(`Keybind action: goto_split:${option}`);
});

test("a keyboard user types an action's parameter", async ({ page }) => {
  await chooseAction(page, "goto_tab");
  await page.keyboard.type("3");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(picker(page)).toBeFocused();
  await expect(picker(page)).toHaveAccessibleName("Keybind action: goto_tab:3");
});

for (const action of ["goto_split", "goto_tab"]) {
  test(`a keyboard user goes back from ${action} to the search`, async ({ page }) => {
    await chooseAction(page, action);
    await expect(page.getByPlaceholder("Search actions...")).toHaveCount(0);
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: /Back/ })).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByPlaceholder("Search actions...")).toBeFocused();
    await expect(picker(page)).toHaveAccessibleName("Keybind action: Select action...");
  });

  test(`the ${action} parameter step meets WCAG A and AA`, async ({ page }) => {
    await chooseAction(page, action);
    await expect(page.getByRole("button", { name: /Back/ })).toBeVisible();
    // The popover fades in, and axe reads colors as they are at that moment.
    await page.locator("[data-slot=popover-content]").evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished))
    );
    const results = await new AxeBuilder({ page })
      .include("[data-slot=popover-content]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test("the action picker fits on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await chooseAction(page, "goto_tab");
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeInViewport({ ratio: 1 });
  const popover = page.locator("[data-slot=popover-content]");
  await expect.poll(async () => {
    const box = (await popover.boundingBox())!;
    return box.x >= 0 && box.x + box.width <= 360;
  }).toBe(true);
});
