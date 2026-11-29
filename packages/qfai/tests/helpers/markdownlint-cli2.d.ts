// Test-facing subset of the parameters accepted by markdownlint-cli2's main entry point.
declare module "markdownlint-cli2" {
  export function main(options: {
    argv: string[];
    directory: string;
    logMessage: (...args: unknown[]) => void;
    logError: (...args: unknown[]) => void;
    noImport: boolean;
  }): Promise<number>;
}
