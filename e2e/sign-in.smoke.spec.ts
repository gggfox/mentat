import { expect, test } from "@playwright/test";

test("the sign-in page renders and logs no console error", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));

  const response = await page.goto("/sign-in");
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("Sign in to your account")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();

  await page.waitForLoadState("networkidle");
  expect(problems).toEqual([]);
});
