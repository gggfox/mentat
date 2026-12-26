import { useId, useRef, useState } from "react";
import { useAction } from "convex/react";
import { Search } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import { Button, Input, InputGroup } from "@/components/ui";
import { MAX_SEARCH_QUESTION_LENGTH, runSearch, type SearchState } from "@/lib/librarySearch";
import { isImeComposing } from "@/utils/isImeComposing";
import { formatTimestamp } from "./format";

export function SearchPanel() {
  const search = useAction(api.chunks.search);
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const latest = useRef(0);
  const statusId = useId();

  const submit = async () => {
    if (!question.trim() || state.status === "loading") return;
    const ticket = ++latest.current;
    setState({ status: "loading" });
    const next = await runSearch(search, question);
    if (ticket === latest.current) setState(next);
  };

  return (
    <section className="library-search" aria-label="Search the Library">
      <search>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <InputGroup>
            <Input
              type="search"
              aria-label="Search the Library"
              aria-describedby={statusId}
              placeholder="Search the Library"
              leading={<Search size={18} aria-hidden />}
              value={question}
              maxLength={MAX_SEARCH_QUESTION_LENGTH}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && isImeComposing(event)) event.preventDefault();
              }}
            />
            <Button type="submit" disabled={!question.trim() || state.status === "loading"}>
              Search
            </Button>
          </InputGroup>
        </form>
      </search>
      <div id={statusId} role="status" aria-live="polite">
        <SearchOutput state={state} />
      </div>
    </section>
  );
}

function SearchOutput({ state }: Readonly<{ state: SearchState }>) {
  switch (state.status) {
    case "idle":
      return null;
    case "loading":
      return <p className="library-search-note">Searching...</p>;
    case "empty":
      return <p className="library-search-note">No matches for "{state.question}".</p>;
    case "error":
      return (
        <p className="library-message error" role="alert">
          {state.message}
        </p>
      );
    case "results":
      return (
        <ol className="library-search-results" aria-label={`Matches for "${state.question}"`}>
          {state.results.map((result) => (
            <li key={result.chunkId} className="library-search-result">
              {result.url.startsWith("file:") ? (
                <strong>{result.documentTitle}</strong>
              ) : (
                <a href={result.url} target="_blank" rel="noopener noreferrer">
                  {result.documentTitle}
                </a>
              )}
              <span className="library-search-meta">
                {result.location}
                {result.startSeconds === undefined ? "" : ` at ${formatTimestamp(result.startSeconds)}`}
              </span>
              <p>{result.text}</p>
            </li>
          ))}
        </ol>
      );
  }
}
