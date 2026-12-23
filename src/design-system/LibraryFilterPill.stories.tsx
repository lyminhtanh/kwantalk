import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { expect, fn } from "storybook/test";
import { LibraryFilterPill } from "./library";

const meta = preview.meta({ component: LibraryFilterPill, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Selected = meta.story({ args: { label: "Tất cả", count: "12 bài", selected: true, onClick: fn() } });
export const Unselected = meta.story({ args: { label: "Đang học", count: "4 bài", selected: false, onClick: fn() } });
export const Pressed = meta.story({ args: { label: "Câu khó", count: "3 bài", pressed: true, onClick: fn() } });
export const Disabled = meta.story({ args: { label: "Đã tải", count: "0 bài", disabled: true, onClick: fn() } });
export const WithCount = meta.story({ args: { label: "Tất cả", count: "12 bài", selected: true, testId: "count-all", onClick: fn() }, play: async ({ canvas, userEvent, args }) => { await expect(canvas.getByTestId("count-all")).toHaveTextContent("12 bài"); await userEvent.click(canvas.getByRole("radio")); await expect(args.onClick).toHaveBeenCalledOnce(); } });
