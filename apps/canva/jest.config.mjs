import { pathsToModuleNameMapper } from "ts-jest";
import tsconfig from "./tsconfig.json" with { type: "json" };

const { compilerOptions } = tsconfig;

/** Shared by both projects below. */
const base = {
  testRegex: "\\.(spec|test)\\.[mc]?tsx?$",
  testPathIgnorePatterns: [
    "/node_modules/",
    "/.agents/",
    "/.claude/",
    "/.codex/",
  ],
  modulePathIgnorePatterns: [
    "./internal/",
    "./node_modules/",
    "./.agents/",
    "./.claude/",
    "./.codex/",
  ],
  moduleNameMapper: pathsToModuleNameMapper(compilerOptions.paths || {}, {
    prefix: "<rootDir>/",
  }),
  transform: {
    ".+\\.(css)$": "jest-css-modules-transform",
    "^.+\\.tsx?$": [
      "@swc/jest",
      {
        jsc: {
          transform: { react: { runtime: "automatic" } },
          experimental: {
            plugins: [
              [
                "@swc/plugin-formatjs",
                {
                  idInterpolationPattern: "[sha512:contenthash:base64:6]",
                  ast: true,
                },
              ],
            ],
          },
        },
      },
    ],
  },
};

/** @type {import('jest').Config} */
export default {
  projects: [
    // The Canva app: jsdom + the Canva SDK test environments.
    {
      ...base,
      displayName: "app",
      testEnvironment: "jsdom",
      roots: ["<rootDir>/src"],
      setupFiles: ["<rootDir>/jest.setup.ts"],
    },
    // The Cloudflare Worker: plain Node (fetch, Request, WebCrypto).
    {
      ...base,
      displayName: "backend",
      testEnvironment: "node",
      roots: ["<rootDir>/backend"],
    },
  ],
};
