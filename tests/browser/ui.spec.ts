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
    const element = document.querySelector(sel) as HTMLElement;
    // 透明でない背景を持つ、いちばん近い祖先を背景とみなす
    let background = [255, 255, 255];
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const { rgb, alpha } = parse(getComputedStyle(node).backgroundColor);
      if (alpha === 1) {
        background = rgb;
        break;
      }
    }
    const a = luminance(parse(getComputedStyle(element).color).rgb);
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
      for (const selector of ['#outline', '#primary', '#link', '#hint', '#error', '#success', '#info']) {
        expect(await contrast(page, selector), selector).toBeGreaterThanOrEqual(4.5);
      }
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
