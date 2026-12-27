/**
 * 画面部品の動き。見た目は ecauth-auth.css が持つ。
 *
 * 文言と HTML は呼び出す側（各プラグインのテンプレート）が持ち、ここでは要素の状態だけを変える。
 */

export type NoticeKind = 'error' | 'success' | 'info';

export type Tone = 'dark' | 'light';

export interface PlaceAnchor {
  /** 基準にする要素。セレクタで渡すと、最初に見つかった要素を使う */
  target: string | Element | null | undefined;
  /** 基準の要素に対する位置。既定は after */
  position?: 'before' | 'after' | 'append';
}

export interface PlaceOptions {
  /** 店舗がテンプレートに置いた `<div data-ecauth-slot="...">` の名前。あれば anchors より優先する */
  slot?: string;
  /** 置き場所の候補。先頭から順に探す */
  anchors?: PlaceAnchor[];
}

const NOTICE_CLASS = 'ecauth-ui-notice';
const LABEL_KEY = 'ecauthLabel';

/**
 * パスキーを使える画面かどうか。HTTPS でないページでは、ブラウザが対応していても使えない。
 */
export function isSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext !== false &&
    location.protocol === 'https:' &&
    typeof window.PublicKeyCredential !== 'undefined'
  );
}

/**
 * ボタンを処理中の表示にする、または戻す。
 *
 * 処理中は押せなくし、回る印を出す。busyLabel を渡すと文言も替え、戻すときに元の文言に戻す。
 */
export function setBusy(button: HTMLElement, busy: boolean, busyLabel?: string): void {
  if (busy) {
    if (busyLabel !== undefined && button.dataset[LABEL_KEY] === undefined) {
      button.dataset[LABEL_KEY] = button.textContent ?? '';
      button.textContent = busyLabel;
    }
    button.setAttribute('aria-busy', 'true');
  } else {
    const label = button.dataset[LABEL_KEY];
    if (label !== undefined) {
      button.textContent = label;
      delete button.dataset[LABEL_KEY];
    }
    button.removeAttribute('aria-busy');
  }
  if ('disabled' in button) {
    (button as HTMLButtonElement).disabled = busy;
  }
}

/**
 * 知らせを出す。要素の role（alert / status）は呼び出す側が付けておく。
 */
export function showNotice(element: HTMLElement, kind: NoticeKind, text: string): void {
  element.classList.add(NOTICE_CLASS);
  for (const other of ['error', 'success', 'info']) {
    element.classList.toggle(`${NOTICE_CLASS}--${other}`, other === kind);
  }
  element.textContent = text;
  element.hidden = false;
}

export function hideNotice(element: HTMLElement): void {
  element.hidden = true;
}

/**
 * 失敗の内容から、利用者に見せる文言を選ぶ。
 *
 * messages のキー: cancelled（ダイアログを閉じた）、already_registered（登録済みの端末）、
 * too_many_requests（429）、payment_required（402）、サーバーが返した error の値、
 * どれにも当たらないときの error。
 */
export function describeError(error: unknown, messages: Record<string, string>): string {
  const { name, status, code } = (error ?? {}) as { name?: unknown; status?: unknown; code?: unknown };
  const pick = (key: string): string | undefined =>
    Object.prototype.hasOwnProperty.call(messages, key) ? messages[key] : undefined;

  let message: string | undefined;
  if (name === 'NotAllowedError') {
    message = pick('cancelled');
  } else if (name === 'InvalidStateError') {
    message = pick('already_registered');
  } else if (typeof code === 'string' && pick(code) !== undefined) {
    message = pick(code);
  } else if (status === 429) {
    message = pick('too_many_requests');
  } else if (status === 402) {
    message = pick('payment_required');
  }
  if (message !== undefined) {
    return message;
  }
  console.error('Passkey operation failed:', error);

  return pick('error') ?? '';
}

/**
 * 部品を画面の中の決まった場所へ移す。
 *
 * 店舗が置いた目印（data-ecauth-slot）、anchors の順に探す。どれも無ければ動かさずに false を返す。
 * 動かさなかった部品は、テンプレートが出力した場所（ページの末尾）に残る。
 */
export function place(element: Element, options: PlaceOptions): boolean {
  const slot = options.slot
    ? document.querySelector(`[data-ecauth-slot="${options.slot.replace(/"/g, '\\"')}"]`)
    : null;
  if (slot) {
    slot.appendChild(element);

    return true;
  }
  for (const anchor of options.anchors ?? []) {
    const target = typeof anchor.target === 'string' ? document.querySelector(anchor.target) : anchor.target;
    if (!target || target === element || element.contains(target)) {
      continue;
    }
    if (anchor.position === 'append') {
      target.appendChild(element);
    } else if (target.parentNode) {
      target.parentNode.insertBefore(element, anchor.position === 'before' ? target : target.nextSibling);
    } else {
      continue;
    }

    return true;
  }

  return false;
}

/**
 * 部品の囲み（.ecauth-ui）の文字色から、背景の明るさを見積もって data-ecauth-tone に書く。
 *
 * 文字が明るければ背景は暗いとみなし、light を書く。スタイルシートはこの印で、
 * 色を変えられないパスキーのアイコン（配布されている黒と白）と、塗りつぶしたボタンを切り替える。
 */
export function applyTone(element: HTMLElement): Tone {
  const tone = luminance(getComputedStyle(element).color) > 0.4 ? 'light' : 'dark';
  element.dataset.ecauthTone = tone;

  return tone;
}

/**
 * 画面の中で確認を取る。window.confirm の代わりに使う。
 *
 * panel は、[data-ecauth-confirm] と [data-ecauth-cancel] のボタンを持つ、隠してある要素。
 * 確認されたら true、取り消すか Escape を押したら false で解決し、panel を隠す。
 */
export function confirm(panel: HTMLElement): Promise<boolean> {
  return new Promise((resolve) => {
    const yes = panel.querySelector<HTMLElement>('[data-ecauth-confirm]');
    const no = panel.querySelector<HTMLElement>('[data-ecauth-cancel]');
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const finish = (result: boolean) => {
      yes?.removeEventListener('click', onYes);
      no?.removeEventListener('click', onNo);
      panel.removeEventListener('keydown', onKey);
      panel.hidden = true;
      if (!result) {
        opener?.focus();
      }
      resolve(result);
    };
    const onYes = () => finish(true);
    const onNo = () => finish(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        finish(false);
      }
    };

    yes?.addEventListener('click', onYes);
    no?.addEventListener('click', onNo);
    panel.addEventListener('keydown', onKey);
    panel.hidden = false;
    (no ?? yes)?.focus();
  });
}

/** rgb() / rgba() の相対輝度（0〜1）。読み取れなければ 0（暗い文字）とみなす */
function luminance(color: string): number {
  const match = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color);
  if (!match) {
    return 0;
  }
  const [r, g, b] = [match[1], match[2], match[3]].map((value) => {
    const channel = Number(value) / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
