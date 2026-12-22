<p align="center">
  <img src="media/icon.png" alt="Tag Ontology" width="128" height="128">
</p>

<h1 align="center">Tag Ontology for VS Code</h1>

[![Visual Studio Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/namhyeonko.tag-ontology?label=VS%20Marketplace&logo=visual-studio-code&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology)
[![Visual Studio Marketplace Installs](https://img.shields.io/visual-studio-marketplace/i/namhyeonko.tag-ontology?label=installs&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology)
[![Open VSX Version](https://img.shields.io/open-vsx/v/namhyeonko/tag-ontology?label=Open%20VSX&color=a60ee5)](https://open-vsx.org/extension/namhyeonko/tag-ontology)
[![Open VSX Downloads](https://img.shields.io/open-vsx/dt/namhyeonko/tag-ontology?label=Open%20VSX%20downloads&color=a60ee5)](https://open-vsx.org/extension/namhyeonko/tag-ontology)
[![CI](https://github.com/tag-ontology/vscode-tag-ontology/actions/workflows/ci.yml/badge.svg)](https://github.com/tag-ontology/vscode-tag-ontology/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/tag-ontology/vscode-tag-ontology?logo=github)](https://github.com/tag-ontology/vscode-tag-ontology/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**Link your tags the way you link notes — right inside VS Code, Cursor, and Open VSX editors.**

## Why Tag Ontology?

**One index for people and AI to find the right book, not a snippet.** Instead of chunking or modifying documentation files, Tag Ontology indexes only the **map**—concept tags, aliases, descriptions, and their `broader` / `related` hierarchy—in a plain JSON dictionary (`.tow/tag-dictionary.json` or `tow/tag-dictionary.json`). Like a textbook's index, **you** visually browse and organize project knowledge while **AI agents** navigate the exact same dictionary deterministically. Read the full [Philosophy](https://github.com/tag-ontology/tag-ontology/blob/main/docs/philosophy.md).

## Role in the Ecosystem

This extension is the **VS Code / Open VSX client** for the Tag Ontology ecosystem—bringing visual dictionary editing, connected Obsidian vault browsing, and six interactive graph views to your code projects and documentation repositories.

| Repository | Role |
| --- | --- |
| [`tag-ontology`](https://github.com/tag-ontology/tag-ontology) | Shared core library, CLI, and `@tag-ontology/ui` browser graph engine |
| [`obsidian-tag-ontology`](https://github.com/tag-ontology/obsidian-tag-ontology) | Obsidian plugin (desktop & mobile) for vault tag management and interactive graphs |
| **[`vscode-tag-ontology`](https://github.com/tag-ontology/vscode-tag-ontology)** *(this repo)* | **VS Code / Open VSX extension for project docs and connected Obsidian vaults** |
| [`tag-ontology-wiki`](https://github.com/tag-ontology/tag-ontology-wiki) | TOW agent skills for Claude Code, Codex, and Google Antigravity |

## Core Features

- **Six Fast, Lazy-Loaded Graph Modes:** Powered by [`@tag-ontology/ui`](https://www.npmjs.com/package/@tag-ontology/ui) — **Force**, **Vertical tree**, **Horizontal tree**, **Mind map**, **3D (beta)**, and **Ontology explorer (beta)**. 3D, Mind map, and Explorer bundles are code-split and loaded on demand so the 2D graph opens fast.
- **Sidebar Dictionary & Safe Editing:** Search tags by name or alias, inspect parent/child/related links and tagged documents, edit with external-conflict detection, and run **Dictionary check** — never editing your Markdown notes.
- **Connected Obsidian Vault:** Detects your connected vault (`~/.tow/config.json` or `$TOW_VAULT`) so you can browse vault notes read-only and import concepts (with their broader chain) into your project dictionary.
- **Shared Controls, Depth Colors & Focus Modes:** 3-section gear panel (**Filters**, **Display**, **Forces** with `↺` section-header resets), 6 unified Focus modes, flexible tag sizing, customizable depth color palettes, and **11 languages**.

## Installation & Quick Start

Requires **VS Code 1.90.0** or later (also available on [Open VSX](https://open-vsx.org/extension/namhyeonko/tag-ontology) for Cursor, Windsurf, VSCodium, and Antigravity):

```sh
code --install-extension namhyeonko.tag-ontology
```

1. Open any project folder or Obsidian vault and click the **Tag Ontology** icon in the Activity Bar.
2. Click **Create empty dictionary** if none exists (initializes local `.tow/` metadata without touching Git).
3. Click the graph button in the sidebar (or run **`Tag Ontology: Open Graph`**) to explore your concept hierarchy.

## Documentation

| Guide | Contents |
| --- | --- |
| [Installation & Updating](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/installation.md) | Open VSX, VS Marketplace, manual VSIX install, and verification |
| [Usage & Workflows](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/usage.md) | Project `.tow/` setup, sidebar editing, connected Obsidian vault, and 6 graph modes |
| [Reference](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/reference.md) | All 12 commands, 17 settings with defaults, and dictionary discovery paths |
| [Troubleshooting](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/troubleshooting.md) | Common activation, connected vault, conflict, and WebGL fixes |
| [FAQ](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/faq.md) | Open VSX editors, Git cleanliness, privacy, and read-only vault behavior |
| [Architecture](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/architecture.md) | Host/webview process split, CSP sandbox, and lazy-loaded graph chunks |
| [Development Guide](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/docs/development.md) | Local builds, tests, smoke tests, and linking core packages |
| [Philosophy](https://github.com/tag-ontology/tag-ontology/blob/main/docs/philosophy.md) | “One index for people and AI to find the right book, not a snippet”: the core philosophy |
| [CLI & Dictionary Contract](https://github.com/tag-ontology/tag-ontology/blob/main/docs/cli.md) | Complete JSON schema, validation rules, and `tag-ontology` CLI reference |
| [Contributing](https://github.com/tag-ontology/vscode-tag-ontology/blob/main/CONTRIBUTING.md) | PR guidelines and release workflow |

## License

[Apache-2.0](LICENSE)
