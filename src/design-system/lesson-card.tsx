import type { ReactNode } from "react";

export type LessonCardSummaryProps = {
  title: string;
  sourceLabel: string;
  sentenceLabel: string;
  status: string;
  sourceIcon: ReactNode;
  actions?: ReactNode;
  tags?: ReactNode;
  progress?: number;
  sample?: ReactNode;
};

export function LessonCardSummary({ title, sourceLabel, sentenceLabel, status, sourceIcon, actions, tags, progress, sample }: LessonCardSummaryProps) {
  return (
    <div className="lib-card-row">
      <div className="lib-tile" title={sourceLabel}>{sourceIcon}<span className="lib-tile-label">{sourceLabel}</span></div>
      <div className="lib-card-main">
        <div className="lib-title-row">
          <strong className="lib-title">{title}</strong>
          {actions && <div className="lib-title-actions">{actions}</div>}
        </div>
        <p className="lib-meta"><span>{sourceLabel}</span><span aria-hidden="true">·</span><span>{sentenceLabel}</span><span aria-hidden="true">·</span><span className={status !== "Chưa bắt đầu" ? "lib-meta-status" : undefined}>{status}</span></p>
        {sample}
        {progress !== undefined && <div className="lib-progress" role="progressbar" aria-label={`Tiến độ ${Math.round(progress)}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>}
        {tags && <div className="lib-tags">{tags}</div>}
      </div>
    </div>
  );
}
