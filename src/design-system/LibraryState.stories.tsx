import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { LibraryEmptyState, LibrarySkeleton } from "./library";

const meta = preview.meta({ component: LibrarySkeleton, tags: ["autodocs"], parameters: { layout: "padded" } });
export const Loading = meta.story({ args: { count: 2 } });
export const Empty = meta.story({ render: () => <LibraryEmptyState><p>Chưa có bài học nào.</p></LibraryEmptyState> });
export const EmptyWithAction = meta.story({ render: () => <LibraryEmptyState action={<button type="button" className="ds-button ds-button-primary">Thêm bài học</button>}><p>Chưa có kết quả phù hợp.</p></LibraryEmptyState> });
