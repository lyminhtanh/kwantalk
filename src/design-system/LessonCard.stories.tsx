import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { expect, fn } from "storybook/test";
import { Icon } from "@/app/icon-set";
import { Button } from "./primitives";
import { LessonCardSummary } from "./lesson-card";

const meta = preview.meta({ component: LessonCardSummary, tags: ["autodocs"], parameters: { layout: "padded" } });
export const NotStarted = meta.story({ args: { title: "1 Hour N3 Japanese Immersion", sourceLabel: "Văn bản", sentenceLabel: "3 câu", status: "Chưa bắt đầu", sourceIcon: <Icon name="text" size={20} />, actions: <Button variant="primary" size="sm" onClick={fn()}>Học</Button> } });
export const InProgress = meta.story({ args: { title: "Learn Real-Life English: 4 Habits", sourceLabel: "Bản ghi âm", sentenceLabel: "4 câu", status: "Câu 2 / 4", sourceIcon: <Icon name="mic" size={20} />, progress: 50, actions: <Button size="sm" onClick={fn()}>Tiếp tục</Button>, tags: <span className="ds-badge ds-badge-accent">Đang học</span> } });
export const Completed = meta.story({ args: { title: "Team Updates & Permission Dialogues", sourceLabel: "Bài mẫu", sentenceLabel: "2 câu", status: "Hoàn thành", sourceIcon: <Icon name="library" size={20} />, progress: 100, actions: <Button variant="ghost" size="sm" onClick={fn()}>Học lại</Button>, tags: <span className="ds-badge ds-badge-success">Hoàn thành</span> } });
export const PlayFromTitle = meta.story({ args: { title: "Lesson 2 nhà hàng", sourceLabel: "Văn bản", sentenceLabel: "2 câu", status: "Chưa bắt đầu", sourceIcon: <Icon name="text" size={20} />, onTitleClick: fn() }, play: async ({ canvas, userEvent, args }) => { await userEvent.click(canvas.getByRole("button", { name: "Lesson 2 nhà hàng" })); await expect(args.onTitleClick).toHaveBeenCalledOnce(); } });
