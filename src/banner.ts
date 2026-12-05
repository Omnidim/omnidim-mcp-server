import { PACKAGE_NAME } from "./package-info.js";

const OMNI_ROWS = [
    " ██████╗ ███╗   ███╗███╗   ██╗██╗",
    "██╔═══██╗████╗ ████║████╗  ██║██║",
    "██║   ██║██╔████╔██║██╔██╗ ██║██║",
    "██║   ██║██║╚██╔╝██║██║╚██╗██║██║",
    "╚██████╔╝██║ ╚═╝ ██║██║ ╚████║██║",
    " ╚═════╝ ╚═╝     ╚═╝╚═╝  ╚═══╝╚═╝",
];
const DIM_ROWS = [
    "██████╗ ██╗███╗   ███╗███████╗███╗   ██╗███████╗██╗ ██████╗ ███╗   ██╗",
    "██╔══██╗██║████╗ ████║██╔════╝████╗  ██║██╔════╝██║██╔═══██╗████╗  ██║",
    "██║  ██║██║██╔████╔██║█████╗  ██╔██╗ ██║███████╗██║██║   ██║██╔██╗ ██║",
    "██║  ██║██║██║╚██╔╝██║██╔══╝  ██║╚██╗██║╚════██║██║██║   ██║██║╚██╗██║",
    "██████╔╝██║██║ ╚═╝ ██║███████╗██║ ╚████║███████║██║╚██████╔╝██║ ╚████║",
    "╚═════╝ ╚═╝╚═╝     ╚═╝╚══════╝╚═╝  ╚═══╝╚══════╝╚═╝ ╚═════╝ ╚═╝  ╚═══╝",
];

export const WORDMARK_WIDTH = OMNI_ROWS[0].length + DIM_ROWS[0].length;

const OMNI_RGB: [number, number, number] = [19, 180, 174];
const DIM_RGB: [number, number, number] = [192, 210, 216];
const OMNI_256 = 37;
const DIM_256 = 152;

function supportsTrueColor(): boolean {
    const ct = (process.env.COLORTERM || "").toLowerCase();
    return ct.includes("truecolor") || ct.includes("24bit");
}

function painter(rgb: [number, number, number], code256: number): (s: string) => string {
    const open = supportsTrueColor()
        ? `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m`
        : `\x1b[38;5;${code256}m`;
    return (s) => `${open}${s}\x1b[0m`;
}

export function renderWordmark(columns: number | undefined): string | null {
    if (!columns || columns < WORDMARK_WIDTH + 2) return null;
    const omni = painter(OMNI_RGB, OMNI_256);
    const dimn = painter(DIM_RGB, DIM_256);
    return OMNI_ROWS.map((row, i) => `  ${omni(row)}${dimn(DIM_ROWS[i])}`).join("\n");
}

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`;
const italic = (s: string): string => `\x1b[3m${s}\x1b[0m`;
const dim = (s: string): string => `\x1b[2m${s}\x1b[0m`;

function brand(): string {
    return `${bold("OmniDimension")} ${dim("·")} ${italic("Voice AI")} MCP Server`;
}

export function isInteractive(): boolean {
    return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

export function printInteractiveHelp(version: string): void {
    const lines = [
        "",
        `  ${brand()}   ${dim(`v${version}`)}`,
        "",
        `  ${bold("Claude Code")}`,
        `    claude mcp add omnidim -e OMNIDIM_API_KEY=... -- npx -y ${PACKAGE_NAME}`,
        "",
        `  ${bold("Claude Desktop · Grok Build · Windsurf")}`,
        '      "omnidim": {',
        '        "command": "npx",',
        `        "args": ["-y", "${PACKAGE_NAME}"],`,
        '        "env": { "OMNIDIM_API_KEY": "your_key" }',
        "      }",
        "",
        `  ${dim("API key")}   omnidim.io/api-management`,
        `  ${dim("Docs")}      https://docs.omnidim.io`,
        "",
    ];
    process.stdout.write(lines.join("\n") + "\n");
}

export function startupBanner(version: string, toolCount: number): string {
    return `\n  ${brand()}   ${dim(`v${version} · ${toolCount} tools`)}\n`;
}

const teal = (s: string): string => `\x1b[38;5;30m${s}\x1b[0m`;

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const BRAND_GLYPH = "●";

function brandLine(glyph: string): string {
    return `  ${teal(glyph)}  ${bold("OmniDimension")} ${dim("·")} ${italic("Voice AI")}`;
}

const SUBTITLE = `     ${dim("MCP server setup")} ${dim("·")} ${dim("omnidim.io")}`;

export async function printAnimatedSetupBanner(): Promise<void> {
    if (!process.stdout.isTTY) {
        printSetupBanner();
        return;
    }
    const wordmark = renderWordmark(process.stdout.columns);
    if (wordmark) {
        process.stdout.write("\n" + wordmark + "\n\n");
        process.stdout.write(`  ${bold("OmniDimension")} ${dim("·")} ${italic("Voice AI")}\n`);
        process.stdout.write(SUBTITLE + "\n\n");
        return;
    }
    process.stdout.write("\n");
    process.stdout.write("\x1b[?25l");
    try {
        for (let i = 0; i < 16; i++) {
            process.stdout.write(`\r${brandLine(SPINNER[i % SPINNER.length])}`);
            await new Promise((r) => setTimeout(r, 70));
        }
        process.stdout.write(`\r${brandLine(BRAND_GLYPH)}`);
    } finally {
        process.stdout.write("\x1b[?25h");
    }
    process.stdout.write("\n");
    process.stdout.write(SUBTITLE + "\n\n");
}

function printSetupBanner(): void {
    const lines = ["", brandLine(BRAND_GLYPH), SUBTITLE, ""];
    process.stdout.write(lines.join("\n") + "\n");
}
