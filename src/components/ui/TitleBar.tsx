import type React from "react";
import "./ui.css";

type TitleBarProps = {
  title: string;
  meta?: React.ReactNode;
  leading?: React.ReactNode;
  id?: string;
};

export function TitleBar({ title, meta, leading, id }: Readonly<TitleBarProps>) {
  return (
    <header className="ui-title-bar">
      {leading}
      <h1 id={id}>{title}</h1>
      {meta && <div className="meta">{meta}</div>}
    </header>
  );
}
