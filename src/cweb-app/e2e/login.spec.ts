import {expect, test} from '@playwright/test';
import {installMockWebSocket} from './fixtures';

test('uses the server cooldown and enables sign-in again when it expires', async ({page}) => {
  await page.clock.install();
  const ws = await installMockWebSocket(page);
  await page.goto('login');
  const login = page.locator('input[name=login]');
  const password = page.locator('input[name=password]');
  const submit = page.getByRole('button', {name: 'Sign in'});
  const submissions = () => ws.received.filter(message => message.event === 'login').length;
  await login.fill('admin');
  await password.fill('test-only');

  const release = ws.holdNext('login');
  ws.replyNext('login', {
    token: null,
    error: 'Too many login attempts',
    error_code: 'login_rate_limited',
    retryable: true,
    retry_after_seconds: 6,
  });
  await submit.click();
  await expect.poll(submissions).toBe(1);
  await expect(submit).toBeDisabled();
  release();
  await expect(page.getByText('Sign-in attempts are temporarily paused.')).toBeVisible();
  await expect(page.getByText(/Try again in [1-6] s\./)).toBeVisible();
  await expect(submit).toBeDisabled();
  await password.press('Enter');
  expect(submissions()).toBe(1);

  await page.clock.fastForward(6000);
  await expect(page.getByText('Sign-in attempts are temporarily paused.')).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await password.fill('accepted-by-test');
  await submit.click();
  await expect(page).toHaveURL(/\/cweb\/dashboard$/);
  expect(submissions()).toBe(2);
});
