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

/** 処理中の文言に替える前の、ボタンの中身。アイコンなどの要素ごと取っておく */
const savedContent = new WeakMap<HTMLElement, Node[]>();

/** 答えを待っている確認。同じ panel でもう一度呼ばれたら、先の確認を取り消しとして閉じる */
const pendingConfirm = new WeakMap<HTMLElement, (result: boolean) => void>();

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
 * 処理中は押せなくし、回る印を出す。busyLabel を渡すと中身を文言に替え、戻すときに元の中身
 * （アイコンなどの要素を含む）に戻す。
 */
export function setBusy(button: HTMLElement, busy: boolean, busyLabel?: string): void {
  if (busy) {
    if (busyLabel !== undefined && !savedContent.has(button)) {
      savedContent.set(button, Array.from(button.childNodes));
      button.textContent = busyLabel;
    }
    button.setAttribute('aria-busy', 'true');
  } else {
    const content = savedContent.get(button);
    if (content !== undefined) {
      button.replaceChildren(...content);
      savedContent.delete(button);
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
 * 部品自身や部品の中にある目印と候補は、そこへは移せないので飛ばす。
 */
export function place(element: Element, options: PlaceOptions): boolean {
  const slot = options.slot
    ? document.querySelector(`[data-ecauth-slot="${options.slot.replace(/"/g, '\\"')}"]`)
    : null;
  if (slot && slot !== element && !element.contains(slot)) {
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
 * 部品の囲み（.ecauth-ui）が載っている背景の明るさを調べて、data-ecauth-tone に書く。
 *
 * 背景が暗ければ light、明るければ dark を書く。スタイルシートはこの印で、色を変えられない
 * パスキーのアイコン（配布されている黒と白）と、塗りつぶしたボタンを切り替える。
 * 塗りつぶしたボタンには、その塗りの明るさで同じ印を付ける。中のアイコンは塗りに合わせて選ぶ。
 *
 * 部品は文字色を継承するが、継承した色が背景に対して読めないことがある（親が、自分の
 * 塗りつぶしたボタンのために白い文字色を指定している、など）。そのときだけ、囲みに
 * 読める文字色を直接指定する。
 */
export function applyTone(element: HTMLElement): Tone {
  const background = effectiveBackground(element);
  const text = parseColor(getComputedStyle(element).color);
  const backgroundLuminance = background ? luminance(background) : 1;
  const tone: Tone = backgroundLuminance < 0.4 ? 'light' : 'dark';

  if (text && contrastRatio(luminance(text), backgroundLuminance) < 4.5) {
    element.style.color = tone === 'light' ? '#f2f2f2' : '#1f2328';
  }
  element.dataset.ecauthTone = tone;

  // 囲みの印でボタンの塗りが決まるので、印を書いた後に調べる
  for (const button of Array.from(element.querySelectorAll<HTMLElement>('.ecauth-ui-button--primary'))) {
    const fill = parseColor(getComputedStyle(button).backgroundColor);
    button.dataset.ecauthTone = fill && luminance(fill) < 0.4 ? 'light' : 'dark';
  }

  return tone;
}

/**
 * 画面の中で確認を取る。window.confirm の代わりに使う。
 *
 * panel は、[data-ecauth-confirm] と [data-ecauth-cancel] のボタンを持つ、隠してある要素。
 * 確認されたら true、取り消すか Escape を押したら false で解決し、panel を隠す。
 * 答えを待っている panel でもう一度呼ぶと、先の呼び出しは false で解決する。1 回の確定で
 * 2 つの処理が続かないようにするため。
 */
export function confirm(panel: HTMLElement): Promise<boolean> {
  pendingConfirm.get(panel)?.(false);

  return new Promise((resolve) => {
    const yes = panel.querySelector<HTMLElement>('[data-ecauth-confirm]');
    const no = panel.querySelector<HTMLElement>('[data-ecauth-cancel]');
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const finish = (result: boolean) => {
      pendingConfirm.delete(panel);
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
    pendingConfirm.set(panel, finish);
    panel.hidden = false;
    (no ?? yes)?.focus();
  });
}

type Rgb = [number, number, number];

/** getComputedStyle が返す色の形。rgb(r, g, b) か rgba(r, g, b, a) */
const COLOR = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/;

/** 透けていない背景色を持つ、いちばん近い祖先の色。見つからなければ null（白とみなす） */
function effectiveBackground(element: Element): Rgb | null {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const match = COLOR.exec(getComputedStyle(node).backgroundColor);
    // 4 つめの値は不透明度。半分より透けている色は、下の背景のほうが見えている
    if (match && (match[4] === undefined || Number(match[4]) >= 0.5)) {
      return [Number(match[1]), Number(match[2]), Number(match[3])];
    }
  }

  return null;
}

/** rgb() / rgba() を読む。読み取れなければ null */
function parseColor(color: string): Rgb | null {
  const match = COLOR.exec(color);

  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** 相対輝度（0〜1） */
function luminance(color: Rgb): number {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
