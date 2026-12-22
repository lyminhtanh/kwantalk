import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { expect, fn } from "storybook/test";
import { SegmentedControl } from "./primitives";

const meta = preview.meta({ component: SegmentedControl, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Default = meta.story({ args: { label: "Lọc nội dung", value: "all", options: [{ value: "all", label: "Tất cả" }, { value: "due", label: "Đến hạn" }, { value: "done", label: "Đã học" }], onChange: fn() }, play: async ({ canvas, userEvent }) => { await userEvent.click(canvas.getByRole("radio", { name: "Đến hạn" })); await expect(canvas.getByRole("radio", { name: "Đến hạn" })).toBeInTheDocument(); } });
export const WithDisabledOption = meta.story({ args: { label: "Lọc nội dung", value: "all", options: [{ value: "all", label: "Tất cả" }, { value: "due", label: "Đến hạn", disabled: true }], onChange: fn() } });
