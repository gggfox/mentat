import { describe, expect, it } from "vitest";
import { DiagramError, checkScene, sceneFromSvg, sceneToSvg } from "./diagramScene";
import { inflateZlib } from "./inflate";

const COMPRESSED = {
  dynamic:
    "eyJ2ZXJzaW9uIjoiMSIsImVuY29kaW5nIjoiYnN0cmluZyIsImNvbXByZXNzZWQiOnRydWUsImVuY29kZWQiOiJ42u2Qu1xyXHUwMDAyMVx1MDAxMERbQVx1MDAxMzvgc5HbIERcdTAwMDTL3XK2ZIxlrzifLEc0QVx1MDAwYtRBJ1SCQVx1MDAxNEBcdTAwMDFMNFx1MDAxYb2XTIHMgaHBuSdnh0hcdTAwMTNcdTAwMTQuXHUwMDFjkz176LVcdTAwMDI7PrGXXHUwMDA0vSuwQ0OpXHUwMDExXytyL+RHx23K0CuF+SNNdlx1MDAxMFx1MDAwM71ZKlx1MDAxOLajXHUwMDEx6K51R1x1MDAwN3ZNe9yft+tcIv/zc1D3XG5cdTAwMTTCVkja8aUqXHUwMDFjreP0rvVcdTAwMDVGd76bIn0=",
  stored:
    "eyJ2ZXJzaW9uIjoiMSIsImVuY29kaW5nIjoiYnN0cmluZyIsImNvbXByZXNzZWQiOnRydWUsImVuY29kZWQiOiJ4XHUwMDAxXHUwMDAxxVx1MDAwMTr+e1widHlwZVwiOlwiZXhjYWxpZHJhd1wiLFwidmVyc2lvblwiOjIsXCJlbGVtZW50c1wiOlt7XCJpZFwiOlwiYVwiLFwidHlwZVwiOlwicmVjdGFuZ2xlXCIsXCJ4XCI6MSxcInlcIjoyLFwid2lkdGhcIjozMCxcImhlaWdodFwiOjQwLFwibGFiZWxcIjpcIsOp4piDIHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eFwifV0sXCJhcHBTdGF0ZVwiOnt9LFwiZmlsZXNcIjp7fX1Gd76bIn0=",
  fixed:
    "eyJ2ZXJzaW9uIjoiMSIsImVuY29kaW5nIjoiYnN0cmluZyIsImNvbXByZXNzZWQiOnRydWUsImVuY29kZWQiOiJ4XHUwMDAxq1YqqSxIVbJSSq1ITszJTClKLFfSUSpLLSrOzM9TsjLSUUrNSc1NzSspVrKKrlbKTFx1MDAwMSpNXHUwMDA0qoDqKkpNLknMS89JXHUwMDA1XG5VKFlcdTAwMTnqKFWCNZVnppRkKFlcdTAwMTlcdTAwMWLoKGWkZqZnlChZmVx1MDAwMNk5iUmpOUBth1c+mtGsUDFcbohcdTAwMDZKtbE6SolcdTAwMDVcdTAwMDXBJYklwICvrtVRSsvMSS1cdTAwMDYxa1x1MDAwMUZ3vpsifQ==",
};

function appSvg(payload: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg"><!-- svg-source:excalidraw --><metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:2 --><!-- payload-start -->${payload}<!-- payload-end --></metadata></svg>`;
}

const BOX = { id: "a", type: "rectangle", x: 10, y: 20, width: 100, height: 50, strokeColor: "#ff0000" };
const ARROW = {
  id: "b",
  type: "arrow",
  x: 110,
  y: 45,
  width: 80,
  height: 0,
  points: [
    [0, 0],
    [80, 0],
  ],
};
const LABEL = { id: "c", type: "text", x: 12, y: 30, text: "Café ☃\n<b>&", fontSize: 16 };

describe("sceneToSvg and sceneFromSvg", () => {
  it("keeps the elements in the SVG file, including non-ASCII text", () => {
    const scene = { elements: [BOX, ARROW, LABEL] };
    expect(sceneFromSvg(sceneToSvg(scene))).toEqual(scene);
  });

  it("draws the shapes and escapes the text", () => {
    const svg = sceneToSvg({ elements: [BOX, ARROW, LABEL] });
    expect(svg).toContain('<rect x="10" y="20" width="100" height="50"');
    expect(svg).toContain("<polyline");
    expect(svg).toContain("&#60;b&#62;&#38;");
    expect(svg).not.toContain("<b>");
  });

  it("does not draw a deleted element", () => {
    const svg = sceneToSvg({ elements: [BOX, { ...LABEL, isDeleted: true }] });
    expect(svg).not.toContain("<text");
  });

  it("refuses a file that has no scene", () => {
    expect(() => sceneFromSvg("<svg></svg>")).toThrow(DiagramError.NoScene);
    expect(() => sceneFromSvg(appSvg("not base64 json"))).toThrow(DiagramError.NoScene);
  });

  it.each(Object.entries(COMPRESSED))("reads a %s compressed scene from the app", (_name, payload) => {
    const scene = sceneFromSvg(appSvg(payload));
    expect(scene.elements).toHaveLength(1);
    expect(scene.elements[0]).toMatchObject({ id: "a", x: 1, label: expect.stringContaining("é☃") });
  });
});

describe("checkScene", () => {
  it("refuses an empty scene, too many elements, and a large scene", () => {
    expect(() => checkScene({ elements: [] })).toThrow(DiagramError.EmptyScene);
    const many = Array.from({ length: 2001 }, (_, index) => ({ ...BOX, id: String(index) }));
    expect(() => checkScene({ elements: many })).toThrow(DiagramError.TooManyElements);
    expect(() => checkScene({ elements: [{ ...BOX, note: "x".repeat(500_000) }] })).toThrow(DiagramError.SceneTooLarge);
    expect(() => checkScene({ elements: [BOX] })).not.toThrow();
  });
});

describe("inflateZlib", () => {
  it("reads a fixed Huffman block", () => {
    const bytes = inflateZlib(
      Uint8Array.from(atob("eAHLSM3JyVfIQJAAOi4GfQ=="), (char) => char.charCodeAt(0)),
      1000,
    );
    expect(new TextDecoder().decode(bytes)).toBe("hello hello hello");
  });

  it("refuses data that is too large after it is decompressed", () => {
    const data = Uint8Array.from(atob("eAHLSM3JyVfIQJAAOi4GfQ=="), (char) => char.charCodeAt(0));
    expect(() => inflateZlib(data, 5)).toThrow();
  });

  it("refuses data that is not valid", () => {
    expect(() => inflateZlib(Uint8Array.from([120, 156, 255, 255]), 1000)).toThrow();
  });
});
