# CodeLens AI

AI 기반 코드 리뷰 · PR 자동 작성 · 아키텍처 시각화를 제공하는 VSCode 익스텐션.

## 기능

### 코드 리뷰 (Review Code)
에디터에서 코드 블록을 선택하고 명령을 실행하면 사이드 패널에 AI 리뷰 결과가 표시됩니다.

- 버그 및 잠재적 오류 목록 (빨간 카드)
- 개선 제안 목록 (노란 카드)
- 리팩터링 제안 — BEFORE / AFTER 비교 뷰
- 테스트 케이스 — 복사 버튼 포함

### PR 자동 작성 (Generate PR Description)
`git diff HEAD~1` 을 분석해 PR body를 자동 생성합니다.

- 변경 요약 / 변경 이유 / 영향 범위 / 테스트 방법 섹션 포함
- 한국어와 영어 이중 언어 출력
- QuickPick 미리보기 → 클립보드 복사 또는 편집기에서 열기

### 아키텍처 시각화 (Show Architecture)
워크스페이스를 자동 스캔하여 기술 스택 의존성 다이어그램을 사이드 패널에 표시합니다.

- 감지 대상: DB (PostgreSQL, MySQL, MongoDB, Redis …), HTTP 클라이언트 (Axios, fetch …), 프레임워크 (Express, NestJS, FastAPI …), 외부 API (Stripe, OpenAI …)
- 파일 저장 시 자동 갱신
- Mermaid 다이어그램으로 시각화

## 지원 AI 프로바이더

| 프로바이더 | 기본값 | 모델 |
|------------|--------|------|
| Gemini | ✅ | gemini-2.0-flash |
| Claude | — | claude-3-5-sonnet-20241022 |
| OpenAI | — | gpt-4o-mini |

> API 키 없이 실행하면 **데모 모드(Mock)**로 동작합니다.

## 빠른 시작

### 1. 익스텐션 설치 및 빌드

```bash
git clone <repo>
cd codelens-ai
npm install
npm run compile
```

### 2. VSCode에서 디버그 실행

`F5` → Extension Development Host 창이 열립니다.

### 3. API 키 설정 (선택)

설정(`Ctrl+,`) → `CodeLens AI` 검색 → `apiProvider` 선택 후 명령 팔레트에서 키 입력.
또는 익스텐션 실행 시 나타나는 알림에서 **설정 열기**를 클릭하세요.

## 명령 (Command Palette / 우클릭 메뉴)

| 명령 | 설명 |
|------|------|
| `CodeLens AI: Review Code` | 선택한 코드 AI 리뷰 |
| `CodeLens AI: Generate PR Description` | git diff 기반 PR body 생성 |
| `CodeLens AI: Show Architecture` | 아키텍처 다이어그램 표시 |

## 설정

| 키 | 기본값 | 설명 |
|----|--------|------|
| `codelensai.apiProvider` | `gemini` | 사용할 AI 프로바이더 |
| `codelensai.apiKey` | — | API 키 (SecretStorage에 안전하게 저장) |

## 개발

```bash
npm run watch      # 파일 변경 시 자동 재빌드
npm run compile    # 단발성 빌드
npm run lint       # ESLint 검사
npm run package    # 프로덕션 빌드 (.vsix 패키징 준비)
```

## 라이선스

MIT — [LICENSE](LICENSE) 참조
