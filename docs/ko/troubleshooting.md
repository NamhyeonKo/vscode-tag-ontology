# 문제 해결 가이드

**Tag Ontology for VS Code**에서 자주 발생하는 문제와 해결 방법을 정리했습니다. 설치 단계는 [설치 가이드](installation.md)를, 정확한 설정 항목은 [레퍼런스](reference.md)를 참고하세요.

## 확장이 활성화되지 않거나 활동 표시줄 아이콘이 보이지 않음

- **원인:** 에디터 버전이 `1.90.0` 미만이거나 워크스페이스 폴더가 열려 있지 않습니다.
- **해결 방법:**
  1. **도움말 → 정보(Help → About)**에서 VS Code `1.90.0+`(또는 동등한 Open VSX 에디터 빌드)인지 확인하세요.
  2. 폴더를 엽니다(**파일 → 폴더 열기…**). 이름 없는 단일 버퍼만 연 상태에서는 사전 탐색을 위한 워크스페이스 루트가 제공되지 않습니다.

## 워크스페이스에서 사전을 찾을 수 없음

- **원인:** `tow/tag-dictionary.json`, `.tow/tag-dictionary.json`, `Tag-Dictionary.json` 경로에 사전 파일이 존재하지 않습니다.
- **해결 방법:**
  1. Tag Ontology 사이드바에서 **빈 사전 만들기(Create empty dictionary)**를 클릭하거나 **`Tag Ontology: Create Dictionary`**를 실행하세요.
  2. 올바른 JSON 구조인데도 불러오기에 실패한다면 사이드바 오류 배너에서 정확한 JSON 파싱 오류나 스키마 검증 상세 내용을 확인하세요.

## 연결된 Obsidian 볼트가 감지되지 않음

- **원인:** 에디터 실행 환경에서 `~/.tow/config.json`과 `TOW_VAULT` 환경 변수 모두 실제 존재하는 볼트 디렉터리를 가리키지 않습니다.
- **해결 방법:**
  1. `~/.tow/config.json` 내부에 지정된 경로가 디스크에 실제로 존재하는지 확인하세요.
  2. macOS/Linux의 GUI 실행 환경에서는 `.zshrc`/`.bashrc`에 설정한 셸 환경 변수가 에디터로 상속되지 않을 수 있습니다. `$TOW_VAULT`보다 `~/.tow/config.json` 사용을 권장합니다.
  3. 설정을 수정한 뒤 **`Tag Ontology: Reload`**를 실행하세요.

## 외부 충돌로 인해 저장이 거부됨

- **원인:** VS Code가 사전 파일을 불러온 뒤 다른 도구(Obsidian, `tag-ontology` CLI 또는 TOW)가 해당 파일을 수정했습니다.
- **해결 방법:**
  1. 확장은 충돌하는 외부 수정 사항을 덮어쓰지 않기 위해 의도적으로 저장을 거부하고 입력 중인 폼을 열어 둡니다.
  2. **`Tag Ontology: Reload`**를 실행해 최신 파일 상태를 확인한 뒤 변경 사항을 깔끔하게 다시 적용하세요.

## 3D 그래프 뷰가 빈 캔버스로 표시됨

- **원인:** 에디터 창에서 WebGL 또는 GPU 하드웨어 가속이 비활성화되어 있습니다.
- **해결 방법:**
  1. 에디터 설정이나 실행 플래그에서 GPU 가속이 활성화되어 있는지 확인하세요.
  2. 2D **Force**, **세로 트리(Vertical tree)**, **가로 트리(Horizontal tree)**, **마인드맵(Mind map)**, **온톨로지 탐색기(Ontology explorer)** 모드는 WebGL이 필요하지 않으므로 대안으로 사용할 수 있습니다.

## 태그된 프로젝트 노트가 그래프에 표시되지 않음

- **원인:** `.tow/config.json`에 지정된 `docs` 접두사나 `exclude` 글롭 패턴이 해당 경로를 필터링하고 있거나, `.tow/documents.json`의 오버레이 키가 실제 파일 대소문자와 정확히 일치하지 않습니다.
- **해결 방법:**
  1. `.tow/config.json`의 `docs` 및 `exclude` 배열을 확인하세요.
  2. `.tow/documents.json`의 모든 키가 파일의 상대 경로 및 대소문자와 정확히 일치하는지 확인한 뒤 **`Tag Ontology: Reload`**를 실행하세요.
