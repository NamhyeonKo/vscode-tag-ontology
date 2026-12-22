# 자주 묻는 질문 (FAQ)

## 이 확장은 Cursor, Windsurf, VSCodium, Antigravity에서도 동작하나요?

네. **Tag Ontology for VS Code**는 [Open VSX](https://open-vsx.org/extension/namhyeonko/tag-ontology)와 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology) 모두에 `namhyeonko.tag-ontology` ID로 배포됩니다.

## Tag Ontology가 Markdown 파일이나 소스 파일을 수정하나요?

아니요, 절대 수정하지 않습니다. 사이드바에서 수행하는 모든 편집은 태그 사전 JSON(`tow/tag-dictionary.json`, `.tow/tag-dictionary.json` 또는 `Tag-Dictionary.json`)에만 기록됩니다. Markdown 노트와 코드 파일은 그대로 유지됩니다.

## `.tow/` 폴더가 프로젝트의 Git 이력을 오염시키지 않나요?

그렇지 않습니다. 개인용 프로젝트 태그만 관리하고 싶다면 `.tow/documents.local.json`을 로컬에만 두거나 `.tow/`를 `.git/info/exclude`(또는 `.gitignore`)에 추가하면 됩니다. 반대로 팀과 통제 어휘집을 공유하고 싶다면 `.tow/tag-dictionary.json`을 커밋해 함께 관리할 수 있습니다.

## Obsidian 없이도 이 확장을 사용할 수 있나요?

네. Obsidian이 설치되어 있지 않아도 문서 저장소, 위키, 코드베이스 등 Markdown 파일이 포함된 모든 폴더에서 사용할 수 있습니다.

## VS Code에서 연결된 Obsidian 볼트가 읽기 전용인 이유는 무엇인가요?

코드 프로젝트에서 작업하는 동안 프로젝트 작업이 개인 볼트를 실수로 변경하지 않도록 연결된 볼트는 의도적으로 **읽기 전용**으로 탐색됩니다. 대신 볼트의 개념을 상위(`broader`) 계층 체인과 함께 프로젝트의 `.tow/tag-dictionary.json`으로 **가져오기(import)**할 수 있습니다. 볼트의 사전을 직접 편집하려면 해당 볼트 폴더 자체를 워크스페이스로 여세요.

## 3D 뷰 때문에 시작 속도가 느려지지 않나요?

아니요. 무거운 `@tag-ontology/ui` 그래프 렌더러(`graph3d`, `mindmap`, `explorer`)는 코드 분할되어 해당 모드로 전환할 때만 지연 로딩됩니다. 따라서 확장 활성화와 2D Force 그래프 시작 속도는 빠르게 유지됩니다.

## 확장이 텔레메트리를 수집하거나 네트워크 요청을 보내나요?

아니요. 모든 기능은 번들된 `tag-ontology` 코어와 `@tag-ontology/ui` 렌더러를 사용해 사용자의 로컬 머신에서 완전히 오프라인으로 동작합니다.
