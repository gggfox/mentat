import { useState } from "react";
import { Button } from "@/components/ui";
import { Copy } from "@/components/ui/icons";
import { ADD_PATH, barButtonCode } from "@/lib/bookmarkDraft";

const HINTS = {
  drag: "Do not click the button here. Drag it to the bookmark bar.",
  copied: "Code copied. Make a new bookmark in the browser and put the code in its address field.",
  failed: "The browser did not permit the copy. Drag the button instead.",
} as const;

function setCode(link: HTMLAnchorElement | null) {
  link?.setAttribute("href", barButtonCode(window.location.origin));
}

export function BarButton() {
  const [hint, setHint] = useState<keyof typeof HINTS | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(barButtonCode(window.location.origin));
      setHint("copied");
    } catch {
      setHint("failed");
    }
  };

  return (
    <div className="bm-import">
      <p className="bm-note">
        Drag this button to the bookmark bar of Chrome, Zen or Safari. Then click it on a page to add the page as a
        Bookmark. A small window opens, and you click Save there.
      </p>
      <div className="bm-bar">
        <a
          ref={setCode}
          href={ADD_PATH}
          className="ui-button variant-primary size-md"
          onClick={(event) => {
            event.preventDefault();
            setHint("drag");
          }}
        >
          Save to Mentat
        </a>
        <Button variant="outline" icon={Copy} onClick={() => void copy()}>
          Copy the code
        </Button>
      </div>
      {hint && (
        <p className="bm-note" role="status">
          {HINTS[hint]}
        </p>
      )}
      <p className="bm-note">Some sites block the button. For such a page, copy its link and use Add on this screen.</p>
    </div>
  );
}
