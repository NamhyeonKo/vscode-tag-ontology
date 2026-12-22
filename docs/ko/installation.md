# 설치 및 업데이트 가이드

이 가이드는 VS Code, Cursor, Windsurf, VSCodium 등 Open VSX 호환 에디터에서 **Tag Ontology for VS Code**를 설치, 업데이트, 검증하는 방법을 안내합니다.

## 요구 사항

- **에디터:** Visual Studio Code `1.90.0` 이상(또는 Open VSX를 지원하는 호환 VS Code 포크)
- **워크스페이스:** Markdown 노트나 문서가 포함된 로컬 폴더(Git 저장소 또는 Obsidian 볼트)
- **별도 런타임 불필요:** 확장에 고정된 버전의 `tag-ontology` 코어와 `@tag-ontology/ui` 그래프 뷰가 번들되어 있으므로 Node.js나 CLI를 따로 설치하지 않아도 됩니다.

## 1. Open VSX Registry (Cursor, Windsurf, VSCodium, Antigravity)

1. **확장(Extensions)** 뷰를 엽니다(`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. **`Tag Ontology`**(`namhyeonko.tag-ontology`)를 검색합니다.
3. **설치(Install)**를 클릭합니다.

또는 마켓플레이스 페이지에서 바로 열 수 있습니다: [Open VSX — `namhyeonko/tag-ontology`](https://open-vsx.org/extension/namhyeonko/tag-ontology).

## 2. Visual Studio Marketplace (VS Code)

확장 뷰에서 **`Tag Ontology`**를 검색해 설치하거나 [Visual Studio Marketplace 페이지](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology)에서 설치할 수 있습니다. 터미널에서는 다음 명령을 실행하세요.

```sh
code --install-extension namhyeonko.tag-ontology
```

## 3. 수동 VSIX 설치 (오프라인 / 폐쇄망 환경)

1. [GitHub Releases](https://github.com/tag-ontology/vscode-tag-ontology/releases) 페이지에서 `tag-ontology-X.Y.Z.vsix` 파일을 다운로드합니다.
2. CLI로 설치합니다.

```sh
code --install-extension tag-ontology-X.Y.Z.vsix
```

또는 명령 팔레트(`Ctrl+Shift+P` / `Cmd+Shift+P`)를 열고 **`Extensions: Install from VSIX…`**을 실행하세요.

## 업데이트

Open VSX 또는 Visual Studio Marketplace에서 설치한 확장은 기본적으로 자동 업데이트됩니다. 수동으로 확인하려면 **확장(Extensions)** 뷰에서 **확장 업데이트 확인(Check for Extension Updates)**을 클릭하세요. 수동 VSIX 설치의 경우 새 `.vsix` 파일을 다운로드해 다시 설치하면 기존 설정과 사전이 그대로 유지됩니다.

## 설치 확인

1. 에디터에서 아무 폴더나 열고 활동 표시줄(Activity Bar)에 **Tag Ontology** 아이콘이 표시되는지 확인합니다.
2. 명령 팔레트(`Ctrl+Shift+P` / `Cmd+Shift+P`)를 열고 **`Tag Ontology: Open Graph`** 명령이 표시되는지 확인합니다.
3. 활동 표시줄의 **Tag Ontology** 아이콘을 클릭합니다. 워크스페이스에 사전(`tow/tag-dictionary.json`, `.tow/tag-dictionary.json` 또는 `Tag-Dictionary.json`)이 있으면 태그가 즉시 불러와지며, 없으면 **빈 사전 만들기(Create empty dictionary)**를 클릭해 새로 생성할 수 있습니다.

## 문제 해결

- **확장이 활성화되지 않음:** 에디터 버전이 `1.90.0` 이상인지, 그리고 이름 없는 단일 파일이 아니라 폴더를 열었는지 확인하세요.
- **연결된 Obsidian 볼트가 감지되지 않음:** `~/.tow/config.json`이 실제로 존재하는 볼트 디렉터리를 가리키는지 또는 에디터 실행 환경에 `$TOW_VAULT`가 설정되어 있는지 확인한 뒤 **`Tag Ontology: Reload`**를 실행하세요.
- **3D 뷰가 빈 캔버스로 표시됨:** 에디터 창에서 하드웨어 가속 / WebGL이 활성화되어 있는지 확인하세요. 2D Force, 트리, 마인드맵, 탐색기 뷰는 WebGL 없이도 동작합니다.
