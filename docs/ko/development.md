# 개발 가이드

이 가이드는 **Tag Ontology for VS Code**를 소스에서 빌드, 테스트, 디버깅하는 방법을 안내합니다. PR 규칙과 릴리스 체크리스트는 [CONTRIBUTING.md](../../CONTRIBUTING.md)를 참고하세요.

## 사전 요구 사항

- **Node.js:** `22.18.0` 이상(테스트에서 네이티브 TypeScript 타입 스트리핑을 사용합니다)
- **npm:** `10` 이상

## 설치 및 빌드

```sh
git clone https://github.com/tag-ontology/vscode-tag-ontology.git
cd vscode-tag-ontology
npm ci
npm run build
```

## 아키텍처 및 레이어 경계

소스 코드는 `npm run lint`로 강제되는 엄격한 단방향 레이어를 따릅니다.

```text
src/extension.ts (VS Code API) → src/host/* (pure Node) → tag-ontology / tag-ontology/vault
src/webview/* (browser sandbox, imports types from src/messages.ts only)
```

- `src/host/*`와 `src/messages.ts`는 `vscode`를 임포트할 수 없으며, 이를 통해 VS Code를 실행하지 않고도 호스트 로직을 단위 테스트할 수 있습니다.
- `src/webview/*`는 `vscode`, `tag-ontology/vault`, Node 내장 모듈, `src/host/*`를 임포트할 수 없습니다.
- 무거운 `@tag-ontology/ui` 그래프 렌더러(`graph3d`, `mindmap`, `explorer`)는 `esbuild.config.mjs`에 의해 코드 분할되어 필요할 때 지연 로딩됩니다.
- 웹뷰의 엄격한 콘텐츠 보안 정책(CSP)을 준수하기 위해 `esbuild.config.mjs`는 서드파티 그래프 의존성의 런타임 `styleInject` 호출을 제거해 런타임에 인라인 `<style>` 태그가 주입되지 않도록 합니다.

## 검증 명령

```sh
npm run lint            # ESLint + layer boundary checks (0 errors)
npm test                # Pure Node host unit tests
npm run build           # Typecheck + host, webview, and smoke bundles
npm run check:package   # Verify vsce package file list & size
npm run test:host       # VS Code host smoke tests via @vscode/test-electron
npm run package         # Produce tag-ontology-X.Y.Z.vsix locally
```

디스플레이 서버가 없는 Linux/CI 환경에서는 `xvfb-run -a npm run test:host`로 호스트 스모크 테스트를 실행하세요.

## 미배포 코어 / UI 변경 사항 테스트

사전 규칙, 뷰 모델 또는 그래프 렌더러 변경은 먼저 [`tag-ontology`](https://github.com/tag-ontology/tag-ontology)에 반영해야 합니다. 배포 전 형제 디렉터리의 로컬 체크아웃을 함께 테스트하려면 다음 명령을 실행하세요.

```sh
npm --prefix ../tag-ontology run build
npm link ../tag-ontology/packages/tag-ontology ../tag-ontology/packages/ui --no-save
npm run build && npm test
```

커밋하기 전에는 반드시 고정된 배포 버전으로 복원하세요(로컬 링크를 가리키는 `package-lock.json`은 절대 커밋하지 마세요).

```sh
npm ci
```
