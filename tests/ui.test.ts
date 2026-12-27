import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { confirm, describeError, hideNotice, place, setBusy, showNotice } from '../src/ui';

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('setBusy', () => {
  it('should disable the button, mark it busy and swap the label', () => {
    const button = document.createElement('button');
    button.textContent = 'パスキーでログイン';

    setBusy(button, true, '認証しています');

    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toBe('認証しています');
  });

  it('should restore the original label, even if it was made busy twice', () => {
    const button = document.createElement('button');
    button.textContent = 'パスキーでログイン';

    setBusy(button, true, '認証しています');
    setBusy(button, true, '認証しています');
    setBusy(button, false);

    expect(button.disabled).toBe(false);
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.textContent).toBe('パスキーでログイン');
  });

  it('should restore the elements in the button, not only its text', () => {
    const button = document.createElement('button');
    button.innerHTML = '<img class="ecauth-ui-icon" alt=""> パスキーでログイン';
    const icon = button.querySelector('img');

    setBusy(button, true, '認証しています');
    expect(button.querySelector('img')).toBeNull();
    setBusy(button, false);

    expect(button.querySelector('img')).toBe(icon);
    expect(button.textContent).toBe(' パスキーでログイン');
  });

  it('should restore the button in a browser without replaceChildren()', () => {
    const button = document.createElement('button');
    button.innerHTML = '<img alt=""> パスキーでログイン';
    Object.defineProperty(button, 'replaceChildren', { value: undefined });

    setBusy(button, true, '認証しています');
    setBusy(button, false);

    expect(button.querySelector('img')).not.toBeNull();
    expect(button.disabled).toBe(false);
  });

  it('should keep the label when no busy label is given', () => {
    const button = document.createElement('button');
    button.textContent = 'パスキーを作成';

    setBusy(button, true);

    expect(button.textContent).toBe('パスキーを作成');
    expect(button.disabled).toBe(true);
  });
});

describe('showNotice / hideNotice', () => {
  it('should show the text with the class of its kind only', () => {
    const notice = document.createElement('div');
    notice.hidden = true;

    showNotice(notice, 'success', '作成しました');
    showNotice(notice, 'error', '作成できませんでした');

    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toBe('作成できませんでした');
    expect(notice.className).toBe('ecauth-ui-notice ecauth-ui-notice--error');
  });

  it('should not interpret the text as HTML', () => {
    const notice = document.createElement('div');

    showNotice(notice, 'error', '<img src=x onerror=alert(1)>');

    expect(notice.children).toHaveLength(0);
  });

  it('should hide the notice', () => {
    const notice = document.createElement('div');
    showNotice(notice, 'info', 'x');

    hideNotice(notice);

    expect(notice.hidden).toBe(true);
  });
});

describe('describeError', () => {
  const messages = {
    cancelled: '中止しました',
    already_registered: '登録済みです',
    too_many_requests: '回数が多すぎます',
    payment_required: '受け付けていません',
    unknown_credential: '登録されていません',
    error: '失敗しました',
  };

  it.each([
    [{ name: 'NotAllowedError' }, messages.cancelled],
    [{ name: 'InvalidStateError' }, messages.already_registered],
    [{ status: 429 }, messages.too_many_requests],
    [{ status: 402 }, messages.payment_required],
    [{ status: 400, code: 'unknown_credential' }, messages.unknown_credential],
  ])('should pick the message for %o', (error, expected) => {
    expect(describeError(error, messages)).toBe(expected);
  });

  it('should fall back to the generic message and log the error', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = { status: 500, code: 'server_error' };

    expect(describeError(error, messages)).toBe(messages.error);
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
  });

  it('should not pick an inherited property as a message', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(describeError({ status: 400, code: 'constructor' }, messages)).toBe(messages.error);
  });

  it('should fall back when the message for the case is not given', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(describeError({ name: 'NotAllowedError' }, { error: '失敗しました' })).toBe('失敗しました');
  });
});

describe('place', () => {
  const setup = (html: string) => {
    document.body.innerHTML = `${html}<div id="part"></div>`;

    return document.getElementById('part') as HTMLElement;
  };

  it('should prefer the slot the shop put in its template', () => {
    const part = setup('<div data-ecauth-slot="login"></div><form><button id="submit"></button></form>');

    expect(place(part, { slot: 'login', anchors: [{ target: '#submit' }] })).toBe(true);
    expect(part.parentElement?.getAttribute('data-ecauth-slot')).toBe('login');
  });

  it('should skip a slot that is the part itself or inside it', () => {
    document.body.innerHTML =
      '<form><button id="submit"></button></form><div id="part" data-ecauth-slot="login"><div data-ecauth-slot="inner"></div></div>';
    const part = document.getElementById('part') as HTMLElement;

    expect(place(part, { slot: 'login', anchors: [{ target: '#submit' }] })).toBe(true);
    expect(document.getElementById('submit')?.nextSibling).toBe(part);
    expect(place(part, { slot: 'inner' })).toBe(false);
  });

  it('should use the first anchor that exists', () => {
    const part = setup('<form><p><button id="submit"></button></p></form>');

    expect(place(part, { slot: 'login', anchors: [{ target: '#missing' }, { target: '#submit' }] })).toBe(true);
    expect(part.previousElementSibling?.id).toBe('submit');
  });

  it('should support before, append and element targets', () => {
    const part = setup('<div id="a"></div><div id="b"></div>');

    place(part, { anchors: [{ target: '#b', position: 'before' }] });
    expect(part.nextElementSibling?.id).toBe('b');

    place(part, { anchors: [{ target: document.getElementById('a'), position: 'append' }] });
    expect(part.parentElement?.id).toBe('a');
  });

  it('should leave the part where it is when nothing matches', () => {
    const part = setup('<main></main>');

    expect(place(part, { slot: 'login', anchors: [{ target: '#missing' }, { target: null }] })).toBe(false);
    expect(part.parentElement).toBe(document.body);
  });
});

describe('confirm', () => {
  const setup = () => {
    document.body.innerHTML =
      '<button id="open"></button>' +
      '<div id="panel" hidden><button data-ecauth-confirm></button><button data-ecauth-cancel></button></div>';
    const opener = document.getElementById('open') as HTMLElement;
    opener.focus();

    return { opener, panel: document.getElementById('panel') as HTMLElement };
  };

  it('should resolve true when confirmed, and hide the panel', async () => {
    const { panel } = setup();
    const result = confirm(panel);

    expect(panel.hidden).toBe(false);
    expect(document.activeElement).toBe(panel.querySelector('[data-ecauth-cancel]'));
    panel.querySelector<HTMLElement>('[data-ecauth-confirm]')?.click();

    await expect(result).resolves.toBe(true);
    expect(panel.hidden).toBe(true);
  });

  it('should resolve false when cancelled, and return the focus', async () => {
    const { opener, panel } = setup();
    const result = confirm(panel);

    panel.querySelector<HTMLElement>('[data-ecauth-cancel]')?.click();

    await expect(result).resolves.toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('should resolve false on Escape, and answer only once', async () => {
    const { panel } = setup();
    const first = confirm(panel);

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await expect(first).resolves.toBe(false);

    const second = confirm(panel);
    panel.querySelector<HTMLElement>('[data-ecauth-confirm]')?.click();
    await expect(second).resolves.toBe(true);
  });

  it('should cancel the pending call when it is called again for the same panel', async () => {
    const { panel } = setup();
    const first = confirm(panel);
    const second = confirm(panel);

    await expect(first).resolves.toBe(false);
    expect(panel.hidden).toBe(false);

    panel.querySelector<HTMLElement>('[data-ecauth-confirm]')?.click();
    await expect(second).resolves.toBe(true);
    expect(panel.hidden).toBe(true);
  });
});
