import { useEffect, useState } from "react";
import { Check, Copy } from "@/components/ui/icons";
import { Button } from "@/components/ui";

type DiagramCodeProps = { diagramUrl: string };

const COPIED_MS = 2000;

export function DiagramCode({ diagramUrl }: Readonly<DiagramCodeProps>) {
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(diagramUrl)
      .then((response) => (response.ok ? response.text() : null))
      .then((value) => {
        if (active) setText(value);
      })
      .catch(() => {
        if (active) setText(null);
      });
    return () => {
      active = false;
    };
  }, [diagramUrl]);

  if (text === null) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };

  return (
    <div className="library-diagram">
      <div className="library-diagram-head">
        <span>Mermaid</span>
        <Button variant="link" size="sm" icon={copied ? Check : Copy} onClick={handleCopy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="library-diagram-code">
        <code>{text}</code>
      </pre>
    </div>
  );
}
