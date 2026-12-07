import { parseMarkdown, type Inline } from "@/lib/markdown";

function InlineNodes({ nodes }: Readonly<{ nodes: Inline[] }>) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "bold":
        return <strong key={index}>{node.text}</strong>;
      case "italic":
        return <em key={index}>{node.text}</em>;
      case "code":
        return <code key={index}>{node.text}</code>;
      case "break":
        return <br key={index} />;
      default:
        return <span key={index}>{node.text}</span>;
    }
  });
}

/** Shows a small part of Markdown as React nodes. It never makes HTML from the text. */
export function Markdown({ source }: Readonly<{ source: string }>) {
  return (
    <div className="markdown">
      {parseMarkdown(source).map((block, index) => {
        if (block.type === "paragraph") {
          return (
            <p key={index}>
              <InlineNodes nodes={block.content} />
            </p>
          );
        }
        const List = block.ordered ? "ol" : "ul";
        return (
          <List key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <InlineNodes nodes={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
