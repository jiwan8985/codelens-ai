import { AIClient } from './aiClient';

const REVIEW_RESPONSE = {
  bugs: [
    '잠재적 null 참조 — 반환값을 사용하기 전에 undefined 체크가 필요합니다',
    '예외 처리 누락 — async 함수의 rejected Promise가 처리되지 않을 수 있습니다',
  ],
  improvements: [
    '변수명을 좀 더 명확하게 작성하면 가독성이 향상됩니다 (예: `d` → `durationMs`)',
    '순수 함수로 분리하면 단위 테스트 작성이 쉬워집니다',
    '매직 넘버(예: 1000, 60)를 상수로 추출하세요',
  ],
  refactored: [
    '// ✅ 리팩터링 제안 (데모 모드)',
    'function processData(input: string | null): string {',
    '  if (input === null || input === undefined) {',
    '    throw new TypeError("input must not be null");',
    '  }',
    '  const TIMEOUT_MS = 3000;',
    '  const trimmed = input.trim();',
    '  return trimmed.length > 0 ? trimmed : "default";',
    '}',
  ].join('\n'),
  testCases: [
    'it("정상 입력 처리", () => {\n  expect(processData("hello")).toBe("hello");\n});',
    'it("공백 입력 처리", () => {\n  expect(processData("  ")).toBe("default");\n});',
    'it("null 입력 → TypeError", () => {\n  expect(() => processData(null)).toThrow(TypeError);\n});',
  ],
};

const PR_RESPONSE = `## 변경 요약 / Summary
- 핵심 기능 로직 개선 및 버그 수정
- Core logic improvement and bug fixes

## 변경 이유 / Motivation
- 사용자 피드백 반영 및 코드 품질 향상
- Addressing user feedback and improving code quality

## 영향 범위 / Impact
- 변경된 모듈에 의존하는 기능에 영향 있을 수 있음
- May impact features depending on the modified modules

## 테스트 방법 / Testing
\`\`\`bash
# 단위 테스트 실행
npm test

# 빌드 확인
npm run compile
\`\`\`
> ⚠️ 데모 모드 응답입니다. 실제 AI 응답을 받으려면 API 키를 설정하세요.`;

/** Returned when no API key is configured — provides realistic demo output. */
export class MockAdapter implements AIClient {
  async complete(_prompt: string): Promise<string> {
    await delay(800);
    return PR_RESPONSE;
  }

  async completeWithSystem(_system: string, userPrompt: string): Promise<string> {
    await delay(800);
    // Distinguish review vs PR request by checking the prompt content
    if (userPrompt.toLowerCase().includes('diff') || userPrompt.toLowerCase().includes('git')) {
      return PR_RESPONSE;
    }
    return JSON.stringify(REVIEW_RESPONSE, null, 2);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}
