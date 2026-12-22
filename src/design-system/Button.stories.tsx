import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { fn } from "storybook/test";
import { Button } from "./primitives";

const meta = preview.meta({ component: Button, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Primary = meta.story({ args: { variant: "primary", children: "Lưu", onClick: fn() } });
export const Secondary = meta.story({ args: { children: "Hủy", onClick: fn() } });
export const Ghost = meta.story({ args: { variant: "ghost", children: "Bỏ qua", onClick: fn() } });
export const Danger = meta.story({ args: { variant: "danger", children: "Xóa", onClick: fn() } });
export const Loading = meta.story({ args: { variant: "primary", loading: true, children: "Lưu", onClick: fn() } });
export const Disabled = meta.story({ args: { disabled: true, children: "Không khả dụng", onClick: fn() } });
export const LongLabel = meta.story({ args: { variant: "primary", children: "Tiếp tục học bài học hiện tại", onClick: fn() } });
