import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';
import type * as EcAuthModule from '../../src/index';

/*
 * ビルドしたスタイルシートを、店舗のテーマを模した画面に載せて確かめる。
 * 見た目の好みではなく、読めること・押せること・店舗が上書きできることを数値で見る。
 */

declare const EcAuth: typeof EcAuthModule;

const read = (name: string) => readFileSync(fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)), 'utf8');
const CSS = read('ecauth-auth.css');
const UMD = read('ecauth-auth.umd.js');

const themes = {
  // テーマの CSS が無い店舗
  明るい背景: 'body { background: #fff; color: #222; }',
  濃い背景: 'body { background: #14161a; color: #f2f2f2; }',
  // 文字色が薄めの店舗。部品が文字をさらに薄くすると読めなくなる
  薄めの文字色: 'body { background: #fff; color: #666; }',
  // 要素セレクタでボタンや文字を強く装飾するテーマ
  要素を装飾するテーマ: `
    body { background: #fff; color: #333; font-family: serif; }
    button, input { background: #c00; color: #fff; border: 0; border-radius: 20px; font-size: 11px; padding: 0; }
    a { color: #f0f; }
    div, ul, li { display: block; }
  `,
};

const BODY = `
  <div class="ecauth-ui" id="root">
    <button type="button" class="ecauth-ui-button" id="outline">パスキーでログイン</button>
    <button type="button" class="ecauth-ui-button ecauth-ui-button--primary" id="primary">パスキーを設定する</button>
    <a class="ecauth-ui-link" id="link" href="#">今はしない</a>
    <div class="ecauth-ui-hint" id="hint">パスキーは、マイページから登録できます。</div>
    <div class="ecauth-ui-item-meta" id="meta">2026/12/27 に作成</div>
    <ol class="ecauth-ui-steps"><li class="ecauth-ui-step" id="step">パスワード</li><li class="ecauth-ui-step" aria-current="step">パスキー</li></ol>
    <div class="ecauth-ui-notice ecauth-ui-notice--error" id="error">失敗しました</div>
    <div class="ecauth-ui-notice ecauth-ui-notice--success" id="success">作成しました</div>
    <div class="ecauth-ui-notice" id="info">このブラウザでは使えません</div>
    <input type="password" class="ecauth-ui-input" id="input">
    <div id="concealed" hidden>見えない</div>
  </div>
`;

async function open(page: Page, theme: string, extra = ''): Promise<void> {
  await page.setContent(
    `<!doctype html><html lang="ja"><head><style>${theme}</style><style>${CSS}</style><style>${extra}</style></head>` +
      `<body>${BODY}<script>${UMD}</script></body></html>`,
  );
}

/** 要素の文字と、その下に見えている背景とのコントラスト比 */
async function contrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const parse = (color: string) => {
      const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/.exec(color);
      if (!m) throw new Error(`unreadable color: ${color}`);
      return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) };
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const over = (top: number[], alpha: number, bottom: number[]) => top.map((v, i) => v * alpha + bottom[i] * (1 - alpha));
    // ページの地から要素まで、ブラウザが描く順に重ねる。opacity は、その要素と中身をまとめて下の色に近づける
    const chain: HTMLElement[] = [];
    for (let node = document.querySelector(sel) as HTMLElement | null; node; node = node.parentElement) {
      chain.unshift(node);
    }
    const paint = (index: number, backdrop: number[]): { background: number[]; text: number[] } => {
      const computed = getComputedStyle(chain[index]);
      const layer = parse(computed.backgroundColor);
      const own = over(layer.rgb, layer.alpha, backdrop);
      let painted: { background: number[]; text: number[] };
      if (index === chain.length - 1) {
        const text = parse(computed.color);
        painted = { background: own, text: over(text.rgb, text.alpha, own) };
      } else {
        painted = paint(index + 1, own);
      }
      const opacity = Number(computed.opacity);
      return { background: over(painted.background, opacity, backdrop), text: over(painted.text, opacity, backdrop) };
    };
    const { background, text } = paint(0, [255, 255, 255]);
    const a = luminance(text);
    const b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, selector);
}

const style = (page: Page, selector: string, property: string) =>
  page.evaluate(
    ([sel, prop]) => getComputedStyle(document.querySelector(sel) as Element).getPropertyValue(prop),
    [selector, property],
  );

const height = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())?.height ?? 0;

for (const [name, theme] of Object.entries(themes)) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      await open(page, theme);
    });

    test('文字と知らせが読める', async ({ page }) => {
      for (const selector of ['#outline', '#primary', '#link', '#hint', '#meta', '#step', '#error', '#success', '#info']) {
        expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
      }
    });

    test('塗りつぶしたボタンのフォーカスの枠は、まわりの背景から見分けられる', async ({ page }) => {
      await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(page.locator('#primary')).toBeFocused();

      const ratio = await page.evaluate(() => {
        const luminance = (color: string) => {
          const [r, g, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
            const c = Number(v) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ring = getComputedStyle(document.getElementById('primary') as Element);
        if (ring.outlineStyle === 'none' || parseFloat(ring.outlineWidth) < 2) return 0;
        const a = luminance(ring.outlineColor);
        const b = luminance(getComputedStyle(document.body).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });

      expect(ratio).toBeGreaterThanOrEqual(3);
    });

    test('枠線のボタンは、店舗の文字色と書体をそのまま使う', async ({ page }) => {
      expect(await style(page, '#outline', 'color')).toBe(await style(page, 'body', 'color'));
      expect(await style(page, '#outline', 'font-family')).toBe(await style(page, 'body', 'font-family'));
      expect(await style(page, '#outline', 'background-color')).toBe('rgba(0, 0, 0, 0)');
      expect(await style(page, '#outline', 'border-top-color')).toBe(await style(page, 'body', 'color'));
    });

    test('押せるものは高さ 44px 以上で、入力欄は 16px 以上', async ({ page }) => {
      for (const selector of ['#outline', '#primary', '#input']) {
        expect(await height(page, selector), selector).toBeGreaterThanOrEqual(44);
      }
      expect(parseFloat(await style(page, '#input', 'font-size'))).toBeGreaterThanOrEqual(16);
    });

    test('hidden の要素は出ない', async ({ page }) => {
      await expect(page.locator('#concealed')).toBeHidden();
    });

    test('処理中は押せず、回る印が出る', async ({ page }) => {
      await page.evaluate(() => EcAuth.ui.setBusy(document.getElementById('outline') as HTMLElement, true, '認証しています'));

      await expect(page.locator('#outline')).toBeDisabled();
      await expect(page.locator('#outline')).toHaveText('認証しています');
      const spinner = await page.evaluate(() => getComputedStyle(document.getElementById('outline') as Element, '::before').animationName);
      expect(spinner).toBe('ecauth-ui-spin');
    });
  });
}

test('背景の明るさを調べ、塗りつぶしたボタンを背景から浮かせる', async ({ page }) => {
  const tone = () => page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));
  // ボタンの塗りと、その外側の背景とのコントラスト比
  const edge = () =>
    page.evaluate(() => {
      const luminance = (color: string) => {
        const [r, g, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
          const c = Number(v) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const a = luminance(getComputedStyle(document.getElementById('primary') as Element).backgroundColor);
      const b = luminance(getComputedStyle(document.body).backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });

  await open(page, themes['明るい背景']);
  expect(await tone()).toBe('dark');
  expect(await edge()).toBeGreaterThanOrEqual(3);
  expect(await contrast(page, '#primary')).toBeGreaterThanOrEqual(4.5);
  // 読める色を継承しているときは、文字色に手を出さない
  expect(await page.locator('#root').getAttribute('style')).toBeNull();

  await open(page, themes['濃い背景']);
  expect(await tone()).toBe('light');
  await expect(page.locator('#root')).toHaveAttribute('data-ecauth-tone', 'light');
  expect(await edge()).toBeGreaterThanOrEqual(3);
  expect(await contrast(page, '#primary')).toBeGreaterThanOrEqual(4.5);
  expect(await page.locator('#root').getAttribute('style')).toBeNull();
});

// EC-CUBE 4 系のログイン画面がこの形。塗りつぶしたボタンのために親が白い文字色を持ち、背景は明るい
test('継承した文字色が背景に対して読めないときは、読める色に替える', async ({ page }) => {
  const wrap = (color: string, background: string) =>
    `body { background: ${background}; } #root { color: ${color}; }`;

  await open(page, wrap('#fff', '#f3f4f4'));
  for (const selector of ['#outline', '#hint', '#link']) {
    expect(await contrast(page, selector), `補正の前の ${selector}`).toBeLessThan(4.5);
  }
  expect(await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement))).toBe('dark');
  for (const selector of ['#outline', '#hint', '#link']) {
    expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
  }

  await open(page, wrap('#222', '#14161a'));
  expect(await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement))).toBe('light');
  for (const selector of ['#outline', '#hint', '#link']) {
    expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
  }
});

// コントラストの測り方そのものを確かめる。ここが甘いと、ほかのテストが読めない文字を通す
test('コントラストは、透けた文字・透けた背景・opacity を重ねた色で測る', async ({ page }) => {
  const measured = async (css: string) => {
    await open(page, themes['明るい背景'], css);
    return contrast(page, '#hint');
  };

  expect(await measured('#hint { color: #000; }')).toBeCloseTo(21, 0);
  // 不透明な背景を持つ要素でも、opacity で下の白に近づく
  expect(await measured('#hint { background: #fff; color: #000; opacity: 0.05; }')).toBeLessThan(1.2);
  expect(await measured('#root { opacity: 0.05; } #hint { color: #000; }')).toBeLessThan(1.2);
  expect(await measured('#hint { color: rgba(0, 0, 0, 0.2); }')).toBeLessThan(1.7);
  // 白に半分透けた黒を重ねると灰色。黒い文字との比は 5.3 ほど
  expect(await measured('#root { background: rgba(0, 0, 0, 0.5); } #hint { color: #000; }')).toBeCloseTo(5.3, 0);
});

test('中間の明るさの背景では、背景から浮くほうの色を選ぶ', async ({ page }) => {
  await open(page, 'body { background: #999; color: #fff; }');
  const tone = await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));

  expect(tone).toBe('dark');
  expect(await style(page, '#primary', 'background-color')).toBe('rgb(31, 35, 40)');
  for (const selector of ['#outline', '#hint', '#primary']) {
    expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
  }
});

test('rgb() 以外で書いた背景色も読む', async ({ page }) => {
  const run = async (css: string) => {
    await open(page, css);
    const tone = await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));
    return { tone, style: await page.locator('#root').getAttribute('style') };
  };

  // 読める組み合わせなので、文字色には手を出さない
  expect(await run('body { background: oklch(0.2 0.02 260); color: #fff; }')).toEqual({ tone: 'light', style: null });
  expect(await run('body { background: color(srgb 0 0 0); color: #fff; }')).toEqual({ tone: 'light', style: null });
  expect(await run('body { background: oklch(0.97 0.01 90); color: #222; }')).toEqual({ tone: 'dark', style: null });
});

test('透けた背景と透けた文字色は、重ねた色で読めるかを決める', async ({ page }) => {
  const corrected = async (css: string) => {
    await open(page, `body { background: #fff; } ${css}`);
    await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));
    return (await page.locator('#root').getAttribute('style')) !== null;
  };

  // 白に半分透けた黒を重ねた灰色の上では、黒い文字は読める
  expect(await corrected('#root { background: rgba(0, 0, 0, 0.5); color: #000; }')).toBe(false);
  expect(await corrected('#root { background: rgba(0, 0, 0, 0.3); color: #000; }')).toBe(false);
  // 透けた黒は、白の上では薄い灰色にしか見えない
  expect(await corrected('#root { color: rgba(0, 0, 0, 0.2); }')).toBe(true);
  expect(await contrast(page, '#hint')).toBeGreaterThanOrEqual(4.5);
});

test('もう一度呼ぶと、前の補正を戻してから測り直す', async ({ page }) => {
  await open(page, 'body { background: #f3f4f4; } #root { color: #fff; }');
  const apply = () => page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));

  await apply();
  expect(await style(page, '#root', 'color')).toBe('rgb(31, 35, 40)');

  // 店舗が読める色に変えたら、その色を継承する
  await page.addStyleTag({ content: '#root { color: #224466; }' });
  await apply();
  expect(await style(page, '#root', 'color')).toBe('rgb(34, 68, 102)');

  // 店舗が自分で書いたインラインの色は消さない
  await page.evaluate(() => {
    (document.getElementById('root') as HTMLElement).style.color = 'rgb(0, 0, 128)';
  });
  await apply();
  expect(await style(page, '#root', 'color')).toBe('rgb(0, 0, 128)');
});

test('広い欄では幅を抑え、端まで使うテーマでは左右に余白を取る', async ({ page }) => {
  await open(page, themes['明るい背景']);
  const box = await page.evaluate(() => {
    const root = document.getElementById('root') as HTMLElement;
    root.style.width = '900px';
    root.classList.add('ecauth-ui-narrow', 'ecauth-ui-narrow--center', 'ecauth-ui-inset');
    const style = getComputedStyle(root);
    return { width: root.getBoundingClientRect().width, left: style.marginLeft, padding: style.paddingLeft };
  });

  expect(box.width).toBe(420);
  expect(box.left).not.toBe('0px');
  expect(box.padding).toBe('12px');
});

test('縦に並べたボタンは、間を空ける', async ({ page }) => {
  await open(page, themes['明るい背景']);
  const gap = await page.evaluate(() => {
    const stack = document.createElement('div');
    stack.className = 'ecauth-ui-stack';
    stack.innerHTML =
      '<button class="ecauth-ui-button ecauth-ui-button--block">A</button>' +
      '<div class="ecauth-ui-notice" hidden>x</div>' +
      '<form><button class="ecauth-ui-button ecauth-ui-button--block">B</button></form>';
    (document.getElementById('root') as HTMLElement).appendChild(stack);
    const [a, b] = Array.from(stack.querySelectorAll('button')).map((button) => button.getBoundingClientRect());
    return b.top - a.bottom;
  });

  // 隠した通知は場所を取らない
  expect(gap).toBe(12);
});

test('濃い背景でも、店舗の上書きは hover のときに戻らない', async ({ page }) => {
  await open(page, themes['濃い背景'], '.ecauth-ui .ecauth-ui-button { background: #0050b3; color: #ffffff; }');
  await page.evaluate(() => EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement));

  expect(await style(page, '#primary', 'background-color')).toBe('rgb(0, 80, 179)');
  await page.locator('#primary').hover();
  expect(await style(page, '#primary', 'background-color')).toBe('rgb(0, 80, 179)');
  expect(await style(page, '#primary', 'color')).toBe('rgb(255, 255, 255)');
});

test('アイコンは、枠線のボタンでは背景に、塗りつぶしたボタンでは塗りに合わせて選ぶ', async ({ page }) => {
  const shown = (theme: string, extra = '') =>
    (async () => {
      await open(page, theme, extra);
      return page.evaluate(() => {
        const icons =
          '<img class="ecauth-ui-icon" data-ecauth-tone="dark" alt="">' +
          '<img class="ecauth-ui-icon" data-ecauth-tone="light" alt="">';
        const pick = (id: string) => {
          const button = document.getElementById(id) as HTMLElement;
          button.insertAdjacentHTML('afterbegin', icons);
          return () =>
            Array.from(button.querySelectorAll<HTMLElement>('.ecauth-ui-icon'))
              .filter((icon) => getComputedStyle(icon).display !== 'none')
              .map((icon) => icon.dataset.ecauthTone);
        };
        const outline = pick('outline');
        const primary = pick('primary');
        EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement);
        return { outline: outline(), primary: primary() };
      });
    })();

  // dark は黒いアイコン、light は白いアイコン
  expect(await shown(themes['明るい背景'])).toEqual({ outline: ['dark'], primary: ['light'] });
  expect(await shown(themes['濃い背景'])).toEqual({ outline: ['light'], primary: ['dark'] });
  // 店舗が塗りの色を変えたら、その色に合わせる
  expect(await shown(themes['濃い背景'], ':root { --ecauth-accent: #0050b3; --ecauth-accent-contrast: #fff; }')).toEqual({
    outline: ['light'],
    primary: ['light'],
  });
});

test('店舗は、クラスを 1 つ重ねるだけでアイコンの表示を上書きできる', async ({ page }) => {
  await open(page, themes['明るい背景'], '.ecauth-ui .ecauth-ui-icon { display: none; }');
  const shown = await page.evaluate(() => {
    const icons =
      '<img class="ecauth-ui-icon" data-ecauth-tone="dark" alt="">' +
      '<img class="ecauth-ui-icon" data-ecauth-tone="light" alt="">';
    for (const id of ['outline', 'primary']) {
      (document.getElementById(id) as HTMLElement).insertAdjacentHTML('afterbegin', icons);
    }
    EcAuth.ui.applyTone(document.getElementById('root') as HTMLElement);
    return Array.from(document.querySelectorAll('.ecauth-ui-icon')).filter((icon) => getComputedStyle(icon).display !== 'none').length;
  });

  expect(shown).toBe(0);
});

test('処理中の表示を戻すと、ボタンの中のアイコンも戻る', async ({ page }) => {
  await open(page, themes['明るい背景']);
  const count = await page.evaluate(() => {
    const button = document.getElementById('outline') as HTMLElement;
    button.insertAdjacentHTML('afterbegin', '<img class="ecauth-ui-icon" data-ecauth-tone="dark" alt="">');
    EcAuth.ui.setBusy(button, true, '認証しています');
    EcAuth.ui.setBusy(button, false);
    return button.querySelectorAll('img').length;
  });

  expect(count).toBe(1);
  await expect(page.locator('#outline')).toHaveText('パスキーでログイン');
});

test('店舗は、変数とクラスの重ね書きで上書きできる', async ({ page }) => {
  await open(
    page,
    themes['明るい背景'],
    `:root { --ecauth-radius: 0px; --ecauth-accent: #0050b3; --ecauth-accent-contrast: #ffffff; }
     .ecauth-ui .ecauth-ui-button { text-transform: uppercase; border-width: 2px; }`,
  );

  expect(await style(page, '#outline', 'border-top-left-radius')).toBe('0px');
  expect(await style(page, '#primary', 'background-color')).toBe('rgb(0, 80, 179)');
  expect(await style(page, '#outline', 'border-top-width')).toBe('2px');
  expect(await style(page, '#outline', 'text-transform')).toBe('uppercase');
});
