import { test, expect, type Page } from "@playwright/test";
const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click({ timeout: 6000 });
async function move(page: Page, from: string, to: string) {
  await expect(page.getByText("Your turn", { exact: true })).toBeVisible({
    timeout: 8000,
  });
  await page.locator('[data-square="' + from + '"]').click();
  await page.locator('[data-square="' + to + '"]').click();
}
test("two independent browsers finish by king capture and keep a private replay", async ({
  browser,
  page,
}) => {
  const black = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const stranger = await browser.newPage();
  await page.goto("/");
  await click(page, "Play with a friend");
  await click(page, "White");
  await click(page, "5 min");
  await click(page, "Create game");
  await expect(
    page.getByText("Invite a friend", { exact: true }),
  ).toBeVisible();
  const link = page.url();
  await black.goto(link);
  await click(black, "Join game");
  await click(black, "Ready");
  await click(page, "Ready");
  await expect(page.getByText("Your turn")).toBeVisible({ timeout: 7000 });
  await move(page, "e2", "e4");
  await expect(black.locator('[data-square="e4"]')).toHaveAccessibleName(
    "e4 fog",
  );
  await black.reload();
  await move(black, "f7", "f6");
  const second = await page.context().newPage();
  await second.goto(link);
  await expect(second.getByText("Your turn")).toBeVisible();
  await click(page, "Take control");
  await expect(second.getByText("Game active in another tab")).toBeVisible();
  await move(page, "d1", "h5");
  await move(black, "a7", "a6");
  await move(page, "h5", "e8");
  for (const p of [page, black])
    await expect(p.getByText("White wins by king capture")).toBeVisible();
  await click(black, "Previous");
  await expect(black.getByText("Move 4 / 5")).toBeVisible();
  await stranger.goto(link);
  await expect(stranger.getByText("This game is full")).toBeVisible();
  await click(page, "Request rematch");
  await click(black, "Accept rematch");
  await page.getByText("Open rematch").click();
  await expect(page.getByText("You play Black.")).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("White wins by king capture")).toBeVisible();
  await black.close();
  await stranger.close();
});

test("automatic reconnect retries a dropped acknowledgment without replaying the move", async ({
  browser,
  page,
}) => {
  const black = await browser.newPage();
  const attempts: string[] = [];
  let dropped = false;
  let deliverOffer: (() => void) | undefined;
  await page.routeWebSocket("**/socket?*", (route) => {
    const server = route.connectToServer();
    route.onMessage((data) => {
      const command = JSON.parse(data.toString());
      if (command.action.type === "move") attempts.push(command.id);
      server.send(data);
    });
    server.onMessage((data) => {
      const update = JSON.parse(data.toString());
      if (!dropped && update.ack && update.snapshot.revision === 1) {
        dropped = true;
        void route.close({ code: 4000, reason: "Lost connection" });
        void server.close();
      } else if (update.ack && update.snapshot.offer === "White") {
        deliverOffer = () => route.send(data);
      } else route.send(data);
    });
  });
  await page.goto("/");
  await click(page, "Play with a friend");
  await click(page, "White");
  await click(page, "Create game");
  await expect(
    page.getByText("Invite a friend", { exact: true }),
  ).toBeVisible();
  await black.goto(page.url());
  await click(black, "Join game");
  await click(black, "Ready");
  await click(page, "Ready");
  await move(page, "e2", "e4");
  await expect(page.getByText("Reconnecting…")).toBeVisible();
  await expect.poll(() => attempts.length).toBe(2);
  expect(attempts[0]).toBe(attempts[1]);
  await expect(page.getByText("Opponent’s turn")).toBeVisible();
  await move(black, "a7", "a6");
  await expect(page.getByText("Your turn")).toBeVisible();
  await click(page, "Offer draw");
  await expect.poll(() => !!deliverOffer).toBe(true);
  await expect(page.locator('[data-square="b1"]')).toBeDisabled();
  deliverOffer!();
  await expect(page.locator('[data-square="b1"]')).toBeEnabled();
  await click(black, "Accept draw");
  await expect(page.getByText("Move 2 / 2")).toBeVisible();
  await black.close();
});

test("a guest can reload after losing the join response", async ({
  browser,
  page,
}) => {
  await page.goto("/");
  await click(page, "Play with a friend");
  await click(page, "Create game");
  await expect(
    page.getByText("Invite a friend", { exact: true }),
  ).toBeVisible();
  const guest = await browser.newPage();
  await guest.goto(page.url());
  await guest.route("**/join", async (route) => {
    // Make the server commit with exactly the cookies already in the browser.
    const request = route.request();
    const response = await fetch(request.url(), {
      method: "POST",
      headers: {
        origin: new URL(request.url()).origin,
        cookie: (await request.headerValue("cookie")) ?? "",
      },
    });
    expect(await response.json()).toEqual({ status: "seated" });
    await route.abort();
  });
  await click(guest, "Join game");
  await expect(guest.getByText("Couldn’t open game")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("Both seats taken")).toBeVisible();
  await click(page, "Cancel game");
  await expect(guest.getByText("Game cancelled")).toBeVisible();
  await guest.close();
});
