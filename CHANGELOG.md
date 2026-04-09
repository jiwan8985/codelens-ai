# Changelog

All notable changes to CodeLens AI are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [Unreleased]

---

## [0.0.1] — 2026-04-09

### Added

#### 익스텐션 기반 구조 (Prompt 01)
- VSCode 익스텐션 스캐폴딩 — `extension.ts` 진입점, 명령 등록 파이프라인
- AI 프로바이더 추상화 레이어 (`AIClient` 인터페이스 + `clientFactory`)
- `ClaudeAdapter` — Anthropic Claude 3.5 Sonnet API 연동 (`/v1/messages`)
- `GeminiAdapter` — Google Gemini 2.0 Flash API 연동 (systemInstruction 지원)
- `OpenAIAdapter` — OpenAI gpt-4o-mini Chat Completions API 연동
- `MockAdapter` — API 키 없이 데모 동작을 위한 내장 목 응답
- `configManager` — VSCode `SecretStorage` 기반 API 키 안전 저장
- API 키 미설정 시 "설정 열기" 버튼 알림 + 데모 모드 자동 폴백
- 기본 AI 프로바이더를 `gemini`로 설정

#### 아키텍처 시각화 (Prompt 02)
- `stackDetector.ts` — `ts-morph` + `glob`으로 `.ts/.tsx/.js/.jsx/.py` 스캔
  - TS/JS: import 선언 및 `require()` 콜 추출
  - Python: 정규식으로 `import` / `from ... import` 파싱
  - `package.json`, `requirements.txt`, `pom.xml` 병렬 파싱
  - 감지 카테고리: DB · HTTP 클라이언트 · 프레임워크 · 외부 API
- `dependencyMapper.ts` — `StackInfo` → Mermaid `graph LR` 문자열 변환
  - DB: 실린더 노드, 외부 API: 다이아몬드 노드
- `ArchPanel.tsx` — React 웹뷰 컴포넌트
  - 카테고리별 색상 뱃지 (Framework 보라 / DB 파랑 / HTTP 초록 / API 노랑)
  - Mermaid CDN(`mermaid@10.6.1`)으로 SVG 다이어그램 렌더링
  - loading / empty / error / ready 상태 관리
- `showArchitecture.ts` 커맨드
  - 워크스페이스 열릴 때 자동 실행
  - `.ts/.js/.py` 파일 저장 시 자동 갱신
  - Webview ready 신호 핸드셰이크 패턴

#### AI 코드 리뷰어 (Prompt 03)
- `reviewCode.ts` — 선택 코드 블록 추출 → AI 리뷰 → `ReviewPanel` 렌더링
  - 시니어 개발자 역할 시스템 프롬프트 (JSON 출력 형식 강제)
  - AI 응답에서 마크다운 코드 펜스 제거 후 `ReviewResult` 파싱
- `ReviewPanel.tsx` — 코드 리뷰 결과 웹뷰
  - 버그: 빨간 카드 / 개선점: 노란 카드
  - 리팩터링 제안: BEFORE / AFTER 2컬럼 diff 뷰
  - 테스트 케이스: 복사 버튼 포함 코드 블록 (`vscode.env.clipboard` 연동)

#### PR 자동 작성기 (Prompt 03)
- `generatePR.ts` — `simple-git`으로 `git diff HEAD~1` 추출
  - staged diff, unstaged diff 순차 폴백
  - 8000자 초과 diff 자동 트리밍
  - 한국어/영어 이중 섹션 PR body 생성
  - `createQuickPick()`으로 섹션 헤딩 미리보기
  - "클립보드에 복사" / "편집기에서 열기" 액션

#### 빌드 설정
- Webpack 3-번들 구조: `extension.js` · `webview.js` · `reviewPanel.js`
- `ts-morph`, `glob`, `simple-git` webpack externals 처리 (번들 크기 최적화)
- 웹뷰 번들 `transpileOnly: true` 설정으로 크로스 번들 타입 오류 방지
- `.gitignore`, `README.md`, `LICENSE` (MIT), `CHANGELOG.md` 추가

### Dependencies
- `glob@^10.3.10` — 워크스페이스 파일 검색
- `ts-morph@^27.0.2` — TypeScript/JavaScript AST 분석
- `simple-git@^3.35.2` — git diff 추출

[Unreleased]: https://github.com/your-org/codelens-ai/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/your-org/codelens-ai/releases/tag/v0.0.1
