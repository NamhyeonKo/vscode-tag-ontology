# Installation & Updating Guide

This guide covers installing, updating, and verifying **Tag Ontology for VS Code** across VS Code, Cursor, Windsurf, VSCodium, and other Open VSX editors.

## Requirements

- **Editor:** Visual Studio Code `1.90.0` or later (or any compatible VS Code fork using Open VSX)
- **Workspace:** Any local folder containing Markdown notes or documentation (a Git repository or an Obsidian vault)
- **No external runtime required:** The extension bundles its pinned `tag-ontology` core and `@tag-ontology/ui` graph views—you do not need to install Node.js or the CLI separately.

## 1. Open VSX Registry (Cursor, Windsurf, VSCodium, Antigravity)

1. Open the **Extensions** view (`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. Search for **`Tag Ontology`** (`namhyeonko.tag-ontology`).
3. Click **Install**.

Or open the listing directly: [Open VSX — `namhyeonko/tag-ontology`](https://open-vsx.org/extension/namhyeonko/tag-ontology).

## 2. Visual Studio Marketplace (VS Code)

Install from the Extensions view by searching **`Tag Ontology`**, from the [Visual Studio Marketplace page](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology), or from the terminal:

```sh
code --install-extension namhyeonko.tag-ontology
```

## 3. Manual VSIX Install (Offline / Air-Gapped)

1. Download `tag-ontology-X.Y.Z.vsix` from the [GitHub Releases](https://github.com/tag-ontology/vscode-tag-ontology/releases) page.
2. Install via CLI:

```sh
code --install-extension tag-ontology-X.Y.Z.vsix
```

Or open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Extensions: Install from VSIX…`**.

## Updating

Extensions installed from Open VSX or Visual Studio Marketplace update automatically by default. To check manually, open the **Extensions** view and click **Check for Extension Updates**. For manual VSIX installs, download and install the newer `.vsix` file—your settings and dictionaries are preserved.

## Verification

1. Open any folder in your editor and check that the **Tag Ontology** icon appears in the Activity Bar.
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and confirm **`Tag Ontology: Open Graph`** is available.
3. Click the **Tag Ontology** Activity Bar icon—if the workspace has a dictionary (`tow/tag-dictionary.json`, `.tow/tag-dictionary.json`, or `Tag-Dictionary.json`), tags load immediately; otherwise you can click **Create empty dictionary**.

## Troubleshooting

- **Extension does not activate:** Ensure your editor version is `1.90.0` or newer and you have opened a folder (not a single untitled file).
- **Connected Obsidian vault not detected:** Confirm `~/.tow/config.json` points to an existing vault directory or that `$TOW_VAULT` is exported in your editor's environment, then run **`Tag Ontology: Reload`**.
- **3D view shows a blank canvas:** Verify hardware acceleration / WebGL is enabled in your editor window. The 2D Force, Tree, Mind map, and Explorer views do not require WebGL.
