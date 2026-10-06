import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
await fs.mkdir(publicDir, { recursive: true });

const colors = {
  paper: "#f8f7f4",
  ink: "#292c28",
  clay: "#a5503d",
  line: "#dcded6",
  muted: "#71776e",
};

// A folded sheet with three evenly spaced lines. Broad negative spaces keep
// the same silhouette legible from a browser tab to a large sharing card.
const mark = `<path d="M15 9h25l11 11v34H15V9Z" fill="${colors.clay}"/>
  <path d="M40 9v11h11" fill="${colors.paper}" fill-opacity=".58"/>
  <path d="M23 28h20M23 36h20M23 44h13" fill="none" stroke="${colors.paper}" stroke-width="4"/>`;
const svg = (width, height, content) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;

const logo = svg(64, 64, `<title>ととのえ</title>${mark}`);
const favicon = svg(64, 64, `<title>ととのえ</title><rect width="64" height="64" rx="13" fill="${colors.paper}"/>${mark}`);
const appleIcon = svg(180, 180, `<rect width="180" height="180" fill="${colors.paper}"/><g transform="translate(10 10) scale(2.5)">${mark}</g>`);

const serif = "Hiragino Mincho ProN, YuMincho, serif";
const sans = "Hiragino Sans, Hiragino Kaku Gothic ProN, sans-serif";

const sheetLines = [
  [251, 183], [266, 183], [281, 130],
  [311, 183], [326, 183], [341, 183], [356, 107],
  [386, 183], [401, 183], [416, 157],
].map(([y, width]) => `<path d="M853 ${y}h${width}" stroke="${colors.line}" stroke-width="3"/>`).join("");

const socialCard = svg(1200, 630, `
  <rect width="1200" height="630" fill="${colors.paper}"/>
  <g transform="translate(64 51) scale(1.05)">${mark}</g>
  <text x="144" y="90" font-family="${sans}" font-size="35" font-weight="600" letter-spacing="3" fill="${colors.ink}">ととのえ</text>
  <text x="147" y="119" font-family="Helvetica, Arial, sans-serif" font-size="12" letter-spacing="2.4" fill="${colors.muted}">TRANSCRIPT EDITOR</text>
  <path d="M76 153h1048" stroke="${colors.line}" stroke-width="1"/>
  <text x="75" y="268" font-family="${serif}" font-size="59" font-weight="400" fill="${colors.ink}">文字起こしを、</text>
  <text x="75" y="352" font-family="${serif}" font-size="59" font-weight="400" fill="${colors.ink}">読みやすい文章に。</text>
  <text x="79" y="407" font-family="${sans}" font-size="17" letter-spacing="1.2" fill="${colors.muted}">言葉の意味を、そのままに。</text>
  <g>
    <path d="M830 206h257v310H830z" fill="#eeeee7"/>
    <path d="M811 187h257v310H811z" fill="#fff" stroke="${colors.line}" stroke-width="1.5"/>
    <path d="M835 218h3v23h-3z" fill="${colors.clay}"/>
    <path d="M853 223h112" stroke="${colors.ink}" stroke-width="5"/>
    ${sheetLines}
    <path d="M853 463h182" stroke="${colors.line}" stroke-width="1"/>
    <text x="1036" y="480" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="9" fill="${colors.muted}">01</text>
  </g>
  <g font-family="${sans}" font-size="17" fill="${colors.ink}">
    <text x="78" y="533" font-family="Helvetica, Arial, sans-serif" font-size="11" letter-spacing="1" fill="${colors.clay}">01</text>
    <text x="109" y="535">貼り付ける</text>
    <path d="M216 529h32" stroke="${colors.line}"/>
    <text x="271" y="533" font-family="Helvetica, Arial, sans-serif" font-size="11" letter-spacing="1" fill="${colors.clay}">02</text>
    <text x="302" y="535">整える</text>
    <path d="M375 529h32" stroke="${colors.line}"/>
    <text x="430" y="533" font-family="Helvetica, Arial, sans-serif" font-size="11" letter-spacing="1" fill="${colors.clay}">03</text>
    <text x="461" y="535">印刷する</text>
  </g>
  <text x="1124" y="584" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="10" letter-spacing="2.1" fill="${colors.muted}">TOTONOE</text>
`);

await Promise.all([
  fs.writeFile(path.join(publicDir, "logo-mark.svg"), logo),
  fs.writeFile(path.join(publicDir, "favicon.svg"), favicon),
  fs.writeFile(path.join(publicDir, "og.svg"), socialCard),
  sharp(Buffer.from(appleIcon)).png().toFile(path.join(publicDir, "apple-touch-icon.png")),
  sharp(Buffer.from(socialCard)).png().toFile(path.join(publicDir, "og.png")),
  sharp(Buffer.from(favicon)).resize(32, 32).png().toFile(path.join(publicDir, "favicon-32.png")),
]);

for (const name of ["apple-touch-icon.png", "og.png", "favicon-32.png"]) {
  const { width, height } = await sharp(path.join(publicDir, name)).metadata();
  console.log(`${name}: ${width} × ${height}`);
}
