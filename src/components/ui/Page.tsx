import type React from "react";
import { cx } from "./cx";
import { TitleBar } from "./TitleBar";
import "./ui.css";

export type PageWidth = "narrow" | "wide";

type PageProps = {
  title: string;
  meta?: React.ReactNode;
  leading?: React.ReactNode;
  width?: PageWidth;
  className?: string;
  overlay?: React.ReactNode;
  children?: React.ReactNode;
};

export function Page({ title, meta, leading, width = "narrow", className, overlay, children }: Readonly<PageProps>) {
  return (
    <div className="screen">
      <div className="scroll-area">
        <div className={cx("ui-page", `width-${width}`, className)}>
          <TitleBar title={title} meta={meta} leading={leading} />
          {children}
        </div>
      </div>
      {overlay}
    </div>
  );
}
