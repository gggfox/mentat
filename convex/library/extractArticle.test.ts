import { describe, expect, it } from "vitest";
import { extractArticle } from "./extractArticle";

const paragraph = (text: string) => `<p>${text} ${"More words here. ".repeat(20)}</p>`;

const ARTICLE_PAGE = `<!doctype html>
<html>
  <head><title>Raft explained | Example Blog</title></head>
  <body>
    <nav><a href="/">Home</a> <a href="/about">About</a></nav>
    <article>
      <h1>Raft explained</h1>
      ${paragraph("Raft is a consensus algorithm.")}
      <h2>Leader election</h2>
      ${paragraph("A follower becomes a candidate.")}
      <script>trackVisitor()</script>
    </article>
    <footer>Copyright 2026</footer>
  </body>
</html>`;

describe("extractArticle", () => {
  it("gets the title and the article text", () => {
    const article = extractArticle(ARTICLE_PAGE, "https://example.com/raft");

    expect(article.title).toContain("Raft explained");
    expect(article.text).toContain("Raft is a consensus algorithm.");
    expect(article.text).toContain("## Leader election");
    expect(article.text).toContain("A follower becomes a candidate.");
  });

  it("removes the navigation, the footer, and the scripts", () => {
    const article = extractArticle(ARTICLE_PAGE, "https://example.com/raft");

    expect(article.text).not.toContain("About");
    expect(article.text).not.toContain("Copyright");
    expect(article.text).not.toContain("trackVisitor");
  });

  it("puts a blank line between blocks", () => {
    const article = extractArticle(ARTICLE_PAGE, "https://example.com/raft");

    expect(article.text).toMatch(/algorithm\.[^\n]*\n\n## Leader election\n\nA follower/);
  });

  it("uses the body text when the page has no article", () => {
    const article = extractArticle(
      "<html><head><title>Short</title></head><body><p>Only one line.</p></body></html>",
      "https://example.com/short"
    );

    expect(article.title).toBe("Short");
    expect(article.text).toBe("Only one line.");
  });

  it("uses the link as the title when the page has no title", () => {
    const article = extractArticle(
      "<html><body><p>Text</p></body></html>",
      "https://example.com/untitled"
    );

    expect(article.title).toBe("https://example.com/untitled");
  });
});
