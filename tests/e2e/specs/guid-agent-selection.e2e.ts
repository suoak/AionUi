/**
 * Guid Assistant Selection — 3.0 V6 composer agent pill.
 *
 * Verifies that Guid exposes no direct agent pills and that the assistant
 * menu under the composer agent pill is the only runtime entry on the page.
 */
import { test, expect } from '../fixtures';
import { goToGuid, openAssistantPicker, AGENT_PILL, ASSISTANT_PICKER, ASSISTANT_PILL, GUID_INPUT } from '../helpers';

test.describe('Guid Assistant Selection', () => {
  test('guid renders the agent pill and no direct agent pills', async ({ page }) => {
    await goToGuid(page);

    await expect(page.locator(ASSISTANT_PICKER)).toBeVisible({ timeout: 12_000 });
    await expect(page.locator(AGENT_PILL)).toHaveCount(0);
  });

  test('selecting an assistant keeps guid input usable', async ({ page }) => {
    await goToGuid(page);
    await openAssistantPicker(page);

    const items = page.locator(ASSISTANT_PILL);
    await expect(items.first()).toBeVisible({ timeout: 12_000 });
    const last = items.last();
    const label = (await last.textContent())?.trim();
    const assistantId = await last.getAttribute('data-assistant-id');
    expect(label).toBeTruthy();

    await last.click();

    await expect(page.locator(GUID_INPUT)).toBeVisible();
    await expect(page.locator(ASSISTANT_PICKER)).toHaveAttribute('data-assistant-id', assistantId!);
    await expect(page.locator(ASSISTANT_PICKER)).toContainText(label!);
    await expect(page.locator(AGENT_PILL)).toHaveCount(0);
  });

  test('assistant menu lists assistants only', async ({ page }) => {
    await goToGuid(page);
    await openAssistantPicker(page);

    const items = page.locator(ASSISTANT_PILL);
    await expect(items.first()).toBeVisible({ timeout: 8_000 });
    expect(await items.count()).toBeGreaterThanOrEqual(1);
    await expect(page.locator(AGENT_PILL)).toHaveCount(0);
  });
});
