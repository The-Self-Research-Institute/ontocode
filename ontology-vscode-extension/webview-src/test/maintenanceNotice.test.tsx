import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('../services/apiClient', () => ({
  default: { get: getMock },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type NoticeModule = typeof import('../utils/maintenanceNotice');
type PageModule = typeof import('../components/MaintenancePage');

const HOUR = 60 * 60 * 1000;
const BACK_AT = 'OntoCode is down for maintenance and will be back at 14:00 UTC.';

let notice: NoticeModule;
let MaintenancePage: PageModule['default'];
let container: HTMLDivElement;
let root: Root;
let reload: ReturnType<typeof vi.fn>;
const originalLocation = window.location;

const networkError = () => Object.assign(new Error('Network error'), { status: undefined, code: 'ERR_NETWORK' });
const badGateway = () => Object.assign(new Error('Bad gateway'), { status: 502 });

async function renderPage(message?: string) {
  await act(async () => root.render(<MaintenancePage message={message} />));
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
  vi.resetModules();
  getMock.mockReset();
  localStorage.clear();
  reload = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, reload } });
  notice = await import('../utils/maintenanceNotice');
  MaintenancePage = (await import('../components/MaintenancePage')).default;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.useRealTimers();
});

describe('maintenance page during an outage', () => {
  it('stores the message when the status says maintenance is on', async () => {
    getMock.mockResolvedValue({ active: true, message: BACK_AT });
    await renderPage('System is under maintenance.');
    expect(container.textContent).toContain(BACK_AT);
    expect(notice.recallMaintenance()).toBe(BACK_AT);
  });

  it('keeps showing the stored message while status polls fail, backing off', async () => {
    notice.rememberMaintenance(BACK_AT);
    getMock.mockRejectedValue(networkError());
    await renderPage('The server is busy or this request took too long. Please wait a moment and try again.');
    expect(container.textContent).toContain(BACK_AT);
    expect(getMock).toHaveBeenCalledTimes(1);
    await advance(5_000);
    expect(getMock).toHaveBeenCalledTimes(2);
    await advance(9_999);
    expect(getMock).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(getMock).toHaveBeenCalledTimes(3);
    getMock.mockRejectedValue(badGateway());
    await advance(20_000);
    expect(getMock).toHaveBeenCalledTimes(4);
    expect(container.textContent).toContain('Under Maintenance');
    expect(container.textContent).toContain(BACK_AT);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads into the app and forgets the message once the status says maintenance is off', async () => {
    notice.rememberMaintenance(BACK_AT);
    getMock.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ active: false, message: '' });
    await renderPage(BACK_AT);
    expect(reload).not.toHaveBeenCalled();
    await advance(5_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(notice.recallMaintenance()).toBeNull();
  });

  it('shows the generic retry state when no maintenance was announced', async () => {
    getMock.mockRejectedValue(networkError());
    await renderPage(notice.UNREACHABLE_NOTICE);
    expect(container.textContent).toContain("Can't reach OntoCode");
    expect(container.textContent).toContain("OntoCode can't be reached right now. Retrying…");
  });
});

describe('routing failed API calls', () => {
  it('shows the remembered message after one failed status check', async () => {
    notice.rememberMaintenance(BACK_AT);
    const onMaintenance = vi.fn();
    const probe = vi.fn().mockRejectedValue(badGateway());
    notice.routeServerFailure({ status: 502 }, onMaintenance, probe);
    await advance(0);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(onMaintenance).toHaveBeenCalledWith(BACK_AT);
  });

  it('needs three failed status checks before showing the generic state', async () => {
    const onMaintenance = vi.fn();
    const probe = vi.fn().mockRejectedValue(networkError());
    notice.routeServerFailure({ code: 'ERR_NETWORK' }, onMaintenance, probe);
    await advance(5_000);
    expect(onMaintenance).not.toHaveBeenCalled();
    await advance(10_000);
    expect(probe).toHaveBeenCalledTimes(3);
    expect(onMaintenance).toHaveBeenCalledWith(notice.UNREACHABLE_NOTICE);
  });

  it('does not reuse a message older than three hours', async () => {
    notice.rememberMaintenance(BACK_AT, Date.now() - 3 * HOUR - 1);
    expect(notice.recallMaintenance()).toBeNull();
    const onMaintenance = vi.fn();
    notice.routeServerFailure({ status: 504 }, onMaintenance, vi.fn().mockRejectedValue(badGateway()));
    await advance(15_000);
    expect(onMaintenance).toHaveBeenCalledTimes(1);
    expect(onMaintenance).toHaveBeenCalledWith(notice.UNREACHABLE_NOTICE);
  });

  it('leaves normal error handling alone when the status check answers', async () => {
    notice.rememberMaintenance(BACK_AT);
    const onMaintenance = vi.fn();
    const probe = vi.fn().mockResolvedValue({ active: false });
    notice.routeServerFailure({ status: 503 }, onMaintenance, probe);
    await advance(0);
    expect(onMaintenance).not.toHaveBeenCalled();
    expect(notice.recallMaintenance()).toBeNull();
    notice.routeServerFailure({ status: 500 }, onMaintenance, probe);
    notice.routeServerFailure({ status: 404 }, onMaintenance, probe);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('remembers a 503 maintenance response and checks at most once per cooldown', async () => {
    const onMaintenance = vi.fn();
    const probe = vi.fn().mockResolvedValue({ active: false });
    notice.routeServerFailure({ status: 503, data: { maintenance: true, message: BACK_AT } }, onMaintenance, probe);
    expect(onMaintenance).toHaveBeenCalledWith(BACK_AT);
    expect(notice.recallMaintenance()).toBe(BACK_AT);
    notice.routeServerFailure({ status: 502 }, onMaintenance, probe);
    await advance(0);
    notice.routeServerFailure({ status: 502 }, onMaintenance, probe);
    await advance(0);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('ignores failures while the maintenance page is already polling', async () => {
    const probe = vi.fn();
    notice.setMaintenancePageShown(true);
    notice.routeServerFailure({ status: 502 }, vi.fn(), probe);
    notice.setMaintenancePageShown(false);
    expect(probe).not.toHaveBeenCalled();
  });
});
