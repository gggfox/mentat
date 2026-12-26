import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";

export const FAKE_KEY_ID = "FAKEKEYID";
export const FAKE_SECRET = "fakesecret";

const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function signatureIsValid(request: IncomingMessage): boolean {
  const authorization = request.headers.authorization ?? "";
  const match =
    /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d+)\/(\w+)\/s3\/aws4_request, ?SignedHeaders=([^,]+), ?Signature=(\w+)$/.exec(
      authorization,
    );
  if (!match) return false;
  const [, keyId, day = "", region = "", signedHeaders = "", signature] = match;
  const url = new URL(request.url ?? "/", "http://stub");
  const headers = signedHeaders.split(";").map((name) => `${name}:${String(request.headers[name]).trim()}\n`);
  const canonical = [
    request.method,
    url.pathname,
    url.search.slice(1).split("&").sort().join("&"),
    headers.join(""),
    signedHeaders,
    String(request.headers["x-amz-content-sha256"]),
  ].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const text = ["AWS4-HMAC-SHA256", String(request.headers["x-amz-date"]), scope, sha256(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${FAKE_SECRET}`, day), region), "s3"), "aws4_request");
  return keyId === FAKE_KEY_ID && hmac(key, text).toString("hex") === signature;
}

export async function startFakeS3(bucket: string, objects: Map<string, Buffer>) {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://stub");
    if (!signatureIsValid(request)) return void response.writeHead(403).end();
    if (pathname === `/${bucket}`) {
      const keys = [...objects.keys()].map((key) => `<Contents><Key>${key}</Key></Contents>`);
      return void response.end(`<ListBucketResult>${keys.join("")}</ListBucketResult>`);
    }
    const body = objects.get(pathname.slice(bucket.length + 2));
    return void (body ? response.end(body) : response.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The stub server has no port.");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
