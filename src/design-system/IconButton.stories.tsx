import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { expect, fn } from "storybook/test";
import { IconButton } from "./primitives";

const meta = preview.meta({ component: IconButton, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Default = meta.story({ args: { icon: "play", label: "Phát", onClick: fn() }, play: async ({ canvas, userEvent }) => { await userEvent.click(canvas.getByRole("button", { name: "Phát" })); await expect(canvas.getByRole("button", { name: "Phát" })).toBeInTheDocument(); } });
export const Disabled = meta.story({ args: { icon: "pause", label: "Tạm dừng", disabled: true, onClick: fn() } });
