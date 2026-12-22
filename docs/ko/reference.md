# 레퍼런스: 명령, 설정 및 사전 탐색

**Tag Ontology for VS Code**의 전체 명령 및 설정 레퍼런스입니다. 단계별 사용법은 [사용 가이드](usage.md)를, 로컬 빌드 및 테스트 방법은 [개발 가이드](development.md)를 참고하세요.

## 명령

명령 팔레트(`Ctrl+Shift+P` / `Cmd+Shift+P`)의 **Tag Ontology** 카테고리에서 실행할 수 있습니다.

| 명령 | 설명 |
| --- | --- |
| `Tag Ontology: Open Graph` | 인터랙티브 그래프 패널을 엽니다 |
| `Tag Ontology: Open 3D graph` | 3D 포스 기반 그래프를 바로 엽니다 |
| `Tag Ontology: Open Ontology Explorer` | 카드 기반 온톨로지 탐색기를 바로 엽니다 |
| `Tag Ontology: Reload` | 사전을 다시 불러오고 프로젝트 문서를 재스캔합니다 |
| `Tag Ontology: Create Dictionary` | 현재 폴더에 빈 태그 사전을 생성합니다 |
| `Tag Ontology: Set Up Project` | 워크스페이스에 `.tow/` 프로젝트 설정을 초기화합니다 |
| `Tag Ontology: Choose Depth Color Palette` | 내장 또는 저장된 계층 색상 팔레트를 선택합니다 |
| `Tag Ontology: Add Depth Color Level` | 활성 계층 색상 팔레트에 색상 단계를 추가합니다 |
| `Tag Ontology: Remove Last Depth Color Level` | 활성 계층 색상 팔레트의 마지막 색상 단계를 삭제합니다 |
| `Tag Ontology: Set Depth Level Color` | 특정 계층 깊이에 `#rrggbb` 색상을 지정합니다 |
| `Tag Ontology: Save Depth Color Palette As…` | 현재 계층 색상 팔레트를 사용자 지정 이름으로 저장합니다 |
| `Tag Ontology: Manage Saved Palettes` | 저장된 계층 색상 팔레트를 확인하거나 삭제합니다 |

## 설정

| 설정 | 기본값 | 용도 |
| --- | --- | --- |
| `tagOntology.language` | `"auto"` | UI 언어: `auto`(VS Code 표시 언어 따름) 또는 지원되는 11개 언어 중 선택합니다. |
| `tagOntology.kebabNames` | `false` | 새 태그나 이름 변경 시 영문 소문자와 숫자를 하이픈으로 이은 형식만 허용합니다. |
| `tagOntology.colors.mode` | `"default"` | 태그 색상 모드: `default`, `single`, 또는 `depth`. |
| `tagOntology.colors.palette` | `"default"` | 계층 깊이별 색상에 사용할 내장 또는 저장된 팔레트입니다. |
| `tagOntology.colors.levelColors` | `[]` | `#rrggbb` 형식의 사용자 지정 깊이별 색상입니다(인덱스 0 = 루트). 비워 두면 활성 팔레트를 사용합니다. |
| `tagOntology.colors.savedPalettes` | `[]` | 이름 있는 계층 색상 팔레트 목록입니다(`{ "name", "colors" }`). |
| `tagOntology.colors.tagColor` | `""` | `single` 모드에서 사용할 `#rrggbb` 형식의 태그 색상입니다. 비워 두면 테마 강조색을 사용합니다. |
| `tagOntology.colors.titleAccent` | `true` | 선택한 태그의 색상을 사이드바 제목에도 적용합니다. |
| `tagOntology.sidebar.tagListStyle` | `"chips"` | 사이드바에서 태그 목록을 `chips` 형태 또는 한 줄에 하나씩(`list`) 표시합니다. |
| `tagOntology.tagSizeMode` | `"cumulative"` | 태그 노드 크기 계산 방식: `visible`, `cumulative`, 또는 `expanded`. |
| `tagOntology.tagSizeBasis` | `"tag"` | 태그 크기에 반영할 연결 종류: `tag`, `link`, 또는 `tag+link`. |
| `tagOntology.noteLinkSize` | `true` | 링크 수에 따라 노트 노드 크기를 조절합니다. 끄면 모든 노트를 동일한 크기로 표시합니다. |
| `tagOntology.focusMode` | `"off"` | 포커스 강조 범위: `off`, `neighbors`, `direct+notes`, `branch`, `branch+direct-notes`, 또는 `branch+notes`. |
| `tagOntology.views.tree` | `true` | 그래프 탭에 세로 트리 모드 버튼을 표시합니다. |
| `tagOntology.views.treeHorizontal` | `true` | 그래프 탭에 가로 트리 모드 버튼을 표시합니다. |
| `tagOntology.views.graph3d` | `true` | 3D 그래프 모드 버튼과 명령을 활성화합니다. |
| `tagOntology.views.explorer` | `true` | 온톨로지 탐색기 모드 버튼과 명령을 활성화합니다. |

## 파일 위치 및 스키마

| 경로 / 환경 변수 | 용도 |
| --- | --- |
| `tow/tag-dictionary.json` | Obsidian 볼트 내 권장 사전 경로 |
| `.tow/tag-dictionary.json` | 코드 저장소 내 권장 사전 경로(프로젝트 파일을 건드리지 않음) |
| `Tag-Dictionary.json` | 레거시 루트 사전 경로(폴백으로 자동 탐색) |
| `~/.tow/config.json` / `$TOW_VAULT` | 읽기 전용 Obsidian 볼트를 가리키는 개인 연결 설정 |

전체 JSON 스키마, 검증 규칙 및 CLI 규격은 [`tag-ontology/docs/cli.md`](https://github.com/tag-ontology/tag-ontology/blob/main/docs/cli.md)를 참고하세요.
