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
  onTitleClick?: () => void;
  tileLabel?: string;
};

export function LessonCardSummary({ title, sourceLabel, sentenceLabel, status, sourceIcon, actions, tags, progress, sample, onTitleClick, tileLabel }: LessonCardSummaryProps) {
  return (
    <div className="lib-card-row qe-card-row">
      <div className={`lib-tile qe-tile ${sourceIcon ? "qe-tile-has-icon" : "qe-tile-orb"}`} title={tileLabel ?? sourceLabel}>{sourceIcon}<span className="lib-tile-label">{tileLabel ?? sourceLabel}</span></div>
      <div className="lib-card-main qe-card-main">
        <div className="lib-title-row">
          {onTitleClick ? <button type="button" className="lib-title lib-title-btn qe-title" onClick={onTitleClick}>{title}</button> : <strong className="lib-title qe-title">{title}</strong>}
          {actions && <div className="lib-title-actions">{actions}</div>}
        </div>
        <p className="lib-meta qe-meta">{tileLabel && <><span>{sourceLabel}</span><span aria-hidden="true">·</span></>}<span>{sentenceLabel}</span><span aria-hidden="true">·</span><span className={status !== "Chưa bắt đầu" ? "lib-meta-status qe-status" : undefined}>{status}</span></p>
        {sample}
        {progress !== undefined && <div className="lib-progress qe-progress" role="progressbar" aria-label={`Tiến độ ${Math.round(progress)}%`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>}
        {tags && <div className="lib-tags">{tags}</div>}
      </div>
    </div>
  );
}
