# 아키텍처

**Tag Ontology for VS Code**는 VS Code 호스트 API, 순수 Node.js 도메인 로직, 그리고 CSP 샌드박스 기반 브라우저 웹뷰를 엄격한 단방향 레이어로 분리하며, 이 경계는 ESLint로 강제됩니다.

## 프로세스 및 레이어 다이어그램

```text
VS Code Extension Host (Node.js)
├── src/extension.ts          VS Code commands, Activity Bar, Webview panels, settings
│       │
│       ▼
├── src/host/*                Pure Node logic (zero `vscode` imports — unit-testable)
│       │                       • dictionary discovery & conflict-safe saving
│       │                       • project .tow/ scope & overlay merging
│       │                       • connected vault detection & concept import
│       ▼
└── tag-ontology (+ /vault)   Pinned core library & filesystem scanner

        ▲  typed JSON messages (src/messages.ts)  ▼

Webview Sandbox (Browser, strict CSP)
├── src/webview/*             Sidebar UI + graph container (no Node / vscode imports)
│       │
│       ▼
└── @tag-ontology/ui          Shared Canvas 2D, Tree, Mind map, 3D WebGL, Explorer, Controls
    └── tag-ontology/view     Shared layout, focus, sizing, depth palette, 11-lang i18n
```

## 핵심 설계 결정

1. **`src/host/*`에서 `vscode` 임포트 금지:** 사전 탐색, 해시 기반 충돌 방지 병합, `.tow/` 오버레이 해석, 볼트 개념 가져오기 로직이 모두 순수 Node 모듈에 위치하므로 VS Code를 실행하지 않고도 `node --test`로 약 1초 만에 단위 테스트할 수 있습니다.
2. **엄격한 Webview CSP:** 웹뷰는 인라인 `<style>` 주입과 `eval`/`new Function`을 금지합니다. `esbuild.config.mjs`는 번들된 그래프 라이브러리(`force-graph`, `cytoscape`)에서 런타임 `styleInject` 호출을 제거하고 정적 CSS 변수로 대체해 배포합니다.
3. **코드 분할 기반 지연 그래프 뷰:** `esbuild.config.mjs`가 `graph3d`, `mindmap`, `explorer`를 별도 청크로 분할해 사용자가 해당 탭을 선택할 때만 온디맨드로 로드하므로 초기 웹뷰 로딩이 가볍게 유지됩니다.
4. **공용 코어 기반 동작 일관성:** VS Code와 Obsidian 플러그인 모두 정확히 동일한 배포 버전의 `tag-ontology` 및 `@tag-ontology/ui`에 의존하므로, 태그 검증, 하위 집계(roll-up), 계층 깊이 색상, 포커스 모드, 11개 언어 번역이 두 에디터에서 동일하게 동작합니다.

로컬 빌드, 검증 명령, 미배포 코어 변경 사항 링크 방법은 [개발 가이드](development.md)를 참고하세요.
