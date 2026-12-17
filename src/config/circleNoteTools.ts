import data from '@digi-garden/circlenote-tools/tools.json';

/**
 * CircleNote の公開中ツール。一覧の正本は digi-garden/circlenote-tools の tools.json で、
 * 新しい版は Dependabot が更新の PR として届ける（package.json の依存を手で書き換えない）。
 */
export interface CircleNoteTool {
  id: string;
  label: string;
  path: string;
  description: string;
}

export const CIRCLENOTE_TOOLS: ReadonlyArray<CircleNoteTool> = data.tools;

/** フッターの「他のツール」に出すもの（表示中のツールを除く） */
export function otherCircleNoteTools(currentId: string): ReadonlyArray<CircleNoteTool> {
  return CIRCLENOTE_TOOLS.filter((tool) => tool.id !== currentId);
}
