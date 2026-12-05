import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import App from './App';
import { CIRCLENOTE_TOOLS } from './config/circleNoteTools';
import * as usePersistedStateHook from './hooks/usePersistedState';

describe('App Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('入力テキストの変更に伴い、入力から消えたAUTOマップが即座に同期・削除されること (指摘1&5)', async () => {
    render(<App />);

    const maskInput = screen.getByLabelText('仮名化元の入力テキスト') as HTMLTextAreaElement;

    // 1. 自動検出されるアドレスを入力
    fireEvent.change(maskInput, { target: { value: 'john@example.com' } });

    // debounceの500ms進める
    act(() => {
      vi.advanceTimersByTime(500);
    });

    const outputText = screen.getByLabelText('仮名化後の出力テキスト') as HTMLTextAreaElement;
    expect(outputText.value).toBe('[CN_EMAIL_0001]');

    // 2. 入力からアドレスを消去
    fireEvent.change(maskInput, { target: { value: 'こんにちは' } });

    // debounceの500ms進める
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(outputText.value).toBe('こんにちは');

    // 置換マップ一覧内にタグが表示されていない（即座に同期削除されたこと）
    const items = screen.queryByText('[CN_EMAIL_0001]');
    expect(items).toBeNull();
  });

  it('トースト通知が3秒後に自動的に画面から消去されること (指摘5)', async () => {
    render(<App />);

    // 全クリアボタンをクリックしてトーストを発火させる
    const clearBtn = screen.getByRole('button', { name: '共通クリア (リセット)' });
    fireEvent.click(clearBtn);

    const confirmBtn = screen.getByRole('button', { name: 'クリア実行' });
    fireEvent.click(confirmBtn);

    // トースト出現の確認
    const toast = screen.getByRole('status');
    expect(toast.textContent).toContain('すべてのデータと置換マップを消去しました');

    // 3秒 (3000ms) 時間を進める
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    // トーストが消滅したことの確認
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('ストレージの書き込み容量超過等で保存に失敗した場合にエラーメッセージがトースト通知されること (指摘4&5)', () => {
    // setState が QuotaExceededError を返すようにフックのモックを作成
    const mockSetState = vi.fn().mockReturnValue({
      success: false,
      error: new DOMException('QuotaExceededError', 'QuotaExceededError')
    });
    const mockClear = vi.fn();

    vi.spyOn(usePersistedStateHook, 'usePersistedState').mockReturnValue([
      {
        version: 1,
        mappings: [],
        maskInput: '',
        unmaskInput: '',
        detectionToggles: { APIKEY: true, IPV4: true, IPV6: true, EMAIL: true, PHONE: true },
        activeTab: 'mask'
      },
      mockSetState,
      mockClear
    ]);

    render(<App />);

    const maskInput = screen.getByLabelText('仮名化元の入力テキスト') as HTMLTextAreaElement;

    // 文字を入力して setState 実行を促す
    fireEvent.change(maskInput, { target: { value: 'a' } });

    // debounceの500ms進める
    act(() => {
      vi.advanceTimersByTime(500);
    });

    // 容量超過エラーメッセージトーストが出現すること
    const toast = screen.getByRole('status');
    expect(toast.textContent).toContain('エラー: セッションストレージ容量制限を超えたため、設定を保存できませんでした。');

    // 保存失敗時に、テキストエリア表示が直前の正常値 (空) へロールバックされていること (指摘2)
    expect(maskInput.value).toBe('');
  });

  it('499ms時点では出力が更新されず、500ms到達時に更新されること (非ブロッカー推奨テスト1)', () => {
    render(<App />);

    const maskInput = screen.getByLabelText('仮名化元の入力テキスト') as HTMLTextAreaElement;
    fireEvent.change(maskInput, { target: { value: 'john@example.com' } });

    // 499ms 進める (まだ更新されない)
    act(() => {
      vi.advanceTimersByTime(499);
    });

    const outputText = screen.getByLabelText('仮名化後の出力テキスト') as HTMLTextAreaElement;
    expect(outputText.value).toBe('');

    // あと 1ms 進めて 500ms 到着 (更新される)
    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(outputText.value).toBe('[CN_EMAIL_0001]');
  });

  it('clearState() の removeItem() 失敗時にエラートーストが表示され、入力とマップが維持されること (非ブロッカー推奨テスト2)', () => {
    // clearState が失敗 (success: false) を返すようにモック
    const mockSetState = vi.fn().mockReturnValue({ success: true });
    const mockClear = vi.fn().mockReturnValue({
      success: false,
      error: new Error('Clear storage failed')
    });

    vi.spyOn(usePersistedStateHook, 'usePersistedState').mockReturnValue([
      {
        version: 1,
        mappings: [{ tag: '[CN_EMAIL_0001]', original: 'john@example.com', category: 'EMAIL', source: 'AUTO' }],
        maskInput: 'john@example.com',
        unmaskInput: '',
        detectionToggles: { APIKEY: true, IPV4: true, IPV6: true, EMAIL: true, PHONE: true },
        activeTab: 'mask'
      },
      mockSetState,
      mockClear
    ]);

    render(<App />);

    // 全クリアボタンをクリック
    const clearBtn = screen.getByRole('button', { name: '共通クリア (リセット)' });
    fireEvent.click(clearBtn);

    const confirmBtn = screen.getByRole('button', { name: 'クリア実行' });
    fireEvent.click(confirmBtn);

    // エラートーストが出現すること
    const toast = screen.getByRole('status');
    expect(toast.textContent).toContain('エラー: データの消去に失敗しました。');

    // 入力およびマッピングがクリアされずに維持されていること
    const maskInput = screen.getByLabelText('仮名化元の入力テキスト') as HTMLTextAreaElement;
    expect(maskInput.value).toBe('john@example.com');
  });

  it('フッターに「安全性とプライバシー」および外部「利用規約」「プライバシーポリシー」リンクが安全属性付きで表示されること', () => {
    render(<App />);

    const safetyLink = screen.getByRole('link', { name: '安全性とプライバシー' });
    expect(safetyLink.getAttribute('href')).toBe('/mask-unmask/safety-and-privacy');

    const termsLink = screen.getByRole('link', { name: '利用規約' });
    expect(termsLink.getAttribute('href')).toBe('https://digi-garden.com/terms/');
    expect(termsLink.getAttribute('target')).toBe('_blank');
    expect(termsLink.getAttribute('rel')).toBe('noopener noreferrer');

    const privacyPolicyLink = screen.getByRole('link', { name: 'プライバシーポリシー' });
    expect(privacyPolicyLink.getAttribute('href')).toBe('https://digi-garden.com/privacy/');
    expect(privacyPolicyLink.getAttribute('target')).toBe('_blank');
    expect(privacyPolicyLink.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('ホーム画面に用途説明・最短手順・注意事項・FAQが表示され、過剰な保証表現を含まないこと (SEO-05)', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Mask & Unmask の用途・使い方・よくある質問' })
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: '主な用途・使用例' })).toBeDefined();
    expect(screen.getByRole('heading', { name: '最短の利用手順' })).toBeDefined();
    expect(screen.getByRole('heading', { name: '利用上の注意点' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'よくある質問（FAQ）' })).toBeDefined();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toContain('完全匿名化');
    expect(bodyText).not.toContain('全種類の個人情報を自動検出');
    expect(bodyText).not.toContain('絶対に安全');
  });
  it('フッターの「他のツール」に、circlenote-tools.json の自分以外の公開中ツールがすべて並ぶこと', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'CircleNoteの他のツール' });
    const links = within(nav).getAllByRole('link');
    const expected = CIRCLENOTE_TOOLS.filter((tool) => tool.id !== 'mask-unmask');
    expect(links.map((a) => a.textContent)).toEqual(expected.map((tool) => tool.label));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(expected.map((tool) => tool.path));
    expect(within(nav).getByRole('link', { name: 'Snap-Redact' })).toHaveAttribute('href', '/snap-redact/');
  });
});
