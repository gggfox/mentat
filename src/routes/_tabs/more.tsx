import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button, IconButton, Page, Panel, SectionHeading } from "@/components/ui";
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { canOpenSection, SECTIONS, sectionById, type Section } from "@/components/shell/sections";
import { TabIcon } from "@/components/shell/icons";
import { movePin, replacePin, resolvePins } from "@/components/shell/tabPins";
import { useSavedPins, useSetPinnedTabs } from "@/components/shell/usePinnedTabs";
import { Role, useDisplayRole } from "@/hooks/useRole";
import type { TabSectionId } from "../../../convex/lib/tabSections";
import "@/styles/more.css";

export const Route = createFileRoute("/_tabs/more")({
  component: MoreScreen,
});

function SectionTile({ section }: Readonly<{ section: Section }>) {
  return (
    <Link to={section.to} className="more-tile">
      <TabIcon name={section.icon} />
      <span>{section.label}</span>
    </Link>
  );
}

type EditorProps = {
  pins: readonly TabSectionId[];
  sections: readonly Section[];
  onSave: (pins: TabSectionId[]) => void;
};

function PinEditor({ pins, sections, onSave }: Readonly<EditorProps>) {
  const [chosen, setChosen] = useState<TabSectionId | null>(null);
  const spare = sections.filter((section) => !pins.includes(section.id));
  const swapIn = (out: TabSectionId) => {
    if (chosen === null) return;
    onSave(replacePin(pins, out, chosen));
    setChosen(null);
  };
  return (
    <Panel>
      <SectionHeading>Pinned tabs</SectionHeading>
      <ol className="more-pins">
        {pins.map((id, index) => {
          const section = sectionById(id);
          return (
            <li key={id} className="more-pin">
              <IconButton
                icon={ChevronLeft}
                label={`Move ${section.label} left`}
                disabled={index === 0}
                onClick={() => onSave(movePin(pins, index, -1))}
              />
              <button
                type="button"
                className="more-pin-slot"
                disabled={chosen === null}
                onClick={() => swapIn(id)}
                aria-label={chosen === null ? section.label : `Replace ${section.label}`}
              >
                <TabIcon name={section.icon} />
                <span>{section.label}</span>
              </button>
              <IconButton
                icon={ChevronRight}
                label={`Move ${section.label} right`}
                disabled={index === pins.length - 1}
                onClick={() => onSave(movePin(pins, index, 1))}
              />
            </li>
          );
        })}
      </ol>
      <p className="more-hint">
        {spare.length === 0
          ? "All sections are pinned."
          : "Choose a section below. Then choose the pinned tab that it replaces."}
      </p>
      <div className="more-grid">
        {spare.map((section) => (
          <button
            key={section.id}
            type="button"
            className="more-tile"
            aria-pressed={chosen === section.id}
            onClick={() => setChosen(chosen === section.id ? null : section.id)}
          >
            <TabIcon name={section.icon} />
            <span>{section.label}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

function MoreScreen() {
  const [editing, setEditing] = useState(false);
  const isAdmin = useDisplayRole() === Role.Admin;
  const setPinned = useSetPinnedTabs();
  const sections = SECTIONS.filter((section) => canOpenSection(section.id, isAdmin));
  const pins = resolvePins(useSavedPins(), (id) => canOpenSection(id, isAdmin));
  const save = (next: TabSectionId[]) => void setPinned({ pinned: next }).catch(() => undefined);

  return (
    <Page
      title="More"
      meta={
        <Button variant="outline" size="sm" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Edit pins"}
        </Button>
      }
    >
      {editing && <PinEditor pins={pins} sections={sections} onSave={save} />}
      <div className="more-grid">
        {sections.map((section) => (
          <SectionTile key={section.id} section={section} />
        ))}
      </div>
    </Page>
  );
}
