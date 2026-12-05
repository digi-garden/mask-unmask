import data from './circlenote-tools.json';

/** CircleNote の公開中ツール。中身は circlenote-tools.json（全ツールで同じ内容）にある */
export interface CircleNoteTool {
  id: string;
  label: string;
  path: string;
}

export const CIRCLENOTE_TOOLS: ReadonlyArray<CircleNoteTool> = data.tools;

/** フッターの「他のツール」に出すもの（表示中のツールを除く） */
export function otherCircleNoteTools(currentId: string): ReadonlyArray<CircleNoteTool> {
  return CIRCLENOTE_TOOLS.filter((tool) => tool.id !== currentId);
}
