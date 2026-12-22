import "../lib/brand-tokens.css";
import "./styles.css";
import preview from "../../.storybook/preview";
import { Card, Badge } from "./primitives";

const cardMeta = preview.meta({ component: Card, tags: ["autodocs"], parameters: { layout: "centered" } });
export const Default = cardMeta.story({ render: () => <Card><strong>Bài học gần đây</strong><p className="ds-muted">Việt–Nhật · 3 câu</p></Card> });
export const Badges = cardMeta.story({ render: () => <div className="ds-row"><Badge>Việt–Nhật</Badge><Badge tone="success">Đã tải</Badge><Badge tone="danger">Câu khó</Badge></div> });
