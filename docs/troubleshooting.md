# Troubleshooting Guide

Common issues and solutions for **Tag Ontology for VS Code**. For installation steps see [Installation](installation.md); for exact settings see [Reference](reference.md).

## Extension Does Not Activate or Activity Bar Icon Is Missing

- **Cause:** Editor version is older than `1.90.0`, or no workspace folder is open.
- **Fix:**
  1. Check **Help → About** and confirm VS Code `1.90.0+` (or an equivalent Open VSX editor build).
  2. Open a folder (**File → Open Folder…**); single untitled buffers do not provide a workspace root for dictionary discovery.

## Dictionary Not Found in Workspace

- **Cause:** No dictionary exists at `tow/tag-dictionary.json`, `.tow/tag-dictionary.json`, or `Tag-Dictionary.json`.
- **Fix:**
  1. Click **Create empty dictionary** in the Tag Ontology sidebar, or run **`Tag Ontology: Create Dictionary`**.
  2. If your dictionary uses a valid JSON structure but fails to load, check the sidebar error banner for exact JSON parse or schema validation details.

## Connected Obsidian Vault Is Not Detected

- **Cause:** Neither `~/.tow/config.json` nor the `TOW_VAULT` environment variable points to an existing vault directory in the editor's launch environment.
- **Fix:**
  1. Verify the path inside `~/.tow/config.json` exists on disk.
  2. On macOS/Linux GUI launches, shell exports in `.zshrc`/`.bashrc` may not be inherited by the editor—prefer `~/.tow/config.json` over `$TOW_VAULT`.
  3. Run **`Tag Ontology: Reload`** after updating the config.

## Save Refused Due to External Conflict

- **Cause:** Another tool (Obsidian, `tag-ontology` CLI, or TOW) modified the dictionary file after VS Code loaded it.
- **Fix:**
  1. The extension intentionally refuses to overwrite conflicting external edits and keeps your form open.
  2. Run **`Tag Ontology: Reload`** to inspect the latest file state, then reapply your edit cleanly.

## 3D Graph View Shows a Blank Canvas

- **Cause:** WebGL or GPU hardware acceleration is disabled in the editor window.
- **Fix:**
  1. Verify GPU acceleration is enabled in your editor settings/flags.
  2. Use the 2D **Force**, **Vertical tree**, **Horizontal tree**, **Mind map**, or **Ontology explorer** modes—none of them require WebGL.

## Tagged Project Notes Are Missing from the Graph

- **Cause:** `.tow/config.json` specifies `docs` prefixes or `exclude` globs that filter out those paths, or overlay keys in `.tow/documents.json` do not match exact file casing.
- **Fix:**
  1. Check `.tow/config.json` (`docs` and `exclude` arrays).
  2. Ensure every key in `.tow/documents.json` matches the exact relative path and case of the file, then run **`Tag Ontology: Reload`**.
