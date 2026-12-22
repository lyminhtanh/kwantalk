import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { expect, fn } from "storybook/test";
import { LibrarySearchField } from "./library-search";

const meta = preview.meta({ component: LibrarySearchField, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Empty = meta.story({ args: { label: "Tìm bài học", clearLabel: "Xóa tìm kiếm", placeholder: "Tìm bài học…", value: "", onChange: fn() } });
export const WithQuery = meta.story({ args: { label: "Tìm bài học", clearLabel: "Xóa tìm kiếm", placeholder: "Tìm bài học…", value: "Nhật", onChange: fn() }, play: async ({ canvas, userEvent }) => { await userEvent.click(canvas.getByRole("button", { name: "Xóa tìm kiếm" })); await expect(canvas.getByRole("textbox", { name: "Tìm bài học" })).toHaveValue("Nhật"); } });
