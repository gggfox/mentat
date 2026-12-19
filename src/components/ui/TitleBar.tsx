import type React from "react";
import "./ui.css";

type TitleBarProps = {
  title: string;
  meta?: React.ReactNode;
  id?: string;
};

export function TitleBar({ title, meta, id }: Readonly<TitleBarProps>) {
  return (
    <div className="ui-title-bar">
      <h1 id={id}>{title}</h1>
      {meta && <div className="meta">{meta}</div>}
    </div>
  );
}
