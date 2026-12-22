import { API_BASE_URL } from './apiClient';

export interface RepoQuestionData {
  repo: string;
  file_path: string;
  line_number: number;
  rule_id: string;
  title: string;
  prompt: string;
  code_lines: string[];
  start_line: number;
  fix_line_in_snippet: number;
  options: string[];
  answer_idx: number;
  why_it_matters: string;
  interviewer_question: string;
  defense_points: string[];
  source_url: string;
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function extractSnippet(source: string, targetLine: number, radius = 4) {
  const all = source.split(/\r?\n/);
  const startIdx = Math.max(0, targetLine - 1 - radius);
  const endIdx = Math.min(all.length, targetLine + radius);
  return {
    code_lines: all.slice(startIdx, endIdx),
    start_line: startIdx + 1,
    fix_line_in_snippet: targetLine - startIdx,
  };
}

function scanPythonFallback(source: string, filePath: string) {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const nextTrimmed = (lines[i + 1] ?? '').trim();

    // Rule 1: Swallowed exception (except ...: followed by pass / continue)
    if (/^except(\s+Exception)?\s*:$/.test(trimmed) && /^(pass|continue)$/.test(nextTrimmed)) {
      const ln = i + 1;
      return {
        line: ln,
        rule_id: 'swallowed_exception',
        title: '예외 삼킴(silent pass)으로 장애 원인 추적 불가',
        prompt: `\`${filePath}\` L${ln}에서 예외를 로깅 없이 삼키고 있습니다. 버그 라인을 탭하고 안전한 처리 코드를 선택하세요.`,
        options: [
          "except Exception as exc: logger.warning('handled error: %s', exc)",
          'except: pass  # 모든 에러를 조용히 무시',
          'except BaseException: return None',
        ],
        answer_idx: 0,
        why_it_matters: '에러를 로그 없이 삼키면 프로덕션에서 조용한 데이터 유실이나 원인 불명 장애로 이어집니다.',
        interviewer_question: `${filePath} L${ln}에서 예외를 무시(pass)한 의도는 무엇이며, 운영 환경에서 이 오류를 어떻게 추적할 수 있나요?`,
        defense_points: [
          '구체적인 예외 타입을 명시하고 logger.warning/exception으로 구조화 로깅을 남김',
          '폴백이 필요한 경로라도 실패 메트릭을 집계해 장애 징후를 모니터링',
        ],
      };
    }

    // Rule 2: HTTP call missing timeout=
    if (/(requests\.(get|post|put|delete)|httpx\.(get|post)|urlopen)\(/.test(trimmed) && !/timeout\s*=/.test(trimmed)) {
      const ln = i + 1;
      return {
        line: ln,
        rule_id: 'missing_http_timeout',
        title: '외부 HTTP 호출에 timeout 미지정 (무한 대기 위험)',
        prompt: `\`${filePath}\` L${ln}의 외부 네트워크 호출에 timeout이 빠져 워커가 블로킹될 수 있습니다. 라인을 탭하고 패치하세요.`,
        options: [
          `${trimmed.replace(/\)$/, ', timeout=10.0)')}`,
          '# 네트워크 지연을 고려해 timeout=None 유지',
          'time.sleep(60)  # 수동 대기 후 재시도',
        ],
        answer_idx: 0,
        why_it_matters: '외부 API 무응답 시 timeout이 없으면 워커 스레드가 고갈되어 전체 서버 장애로 번집니다.',
        interviewer_question: `${filePath} L${ln}의 외부 API가 30초 이상 무응답일 때 서버 장애를 어떻게 막았나요?`,
        defense_points: [
          '모든 외부 I/O 호출에 명시적 timeout(예: 10초)을 설정해 리소스 고갈 방지',
          '타임아웃 시 제한된 재시도(지수 백오프) 또는 안전한 폴백 응답 반환',
        ],
      };
    }
  }
  return null;
}

export async function fetchFirstRepoQuestion(repoInput: string): Promise<RepoQuestionData> {
  const clean = repoInput
    .trim()
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\/$/, '');

  // 1. Prefer FastAPI Python AST scanner when backend(8000) is running
  try {
    const res = await fetch(`${API_BASE_URL}/api/repo/first-question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo: clean }),
    });
    if (res.ok) return (await res.json()) as RepoQuestionData;
  } catch {
    // Fallback to direct public GitHub API scan in browser
  }

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new Error("공개 GitHub 레포는 'owner/repo' 형식으로 입력해 주세요.");
  }

  const metaRes = await fetch(`https://api.github.com/repos/${clean}`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!metaRes.ok) throw new Error(`공개 레포를 찾지 못했습니다 (${clean}).`);
  const meta = (await metaRes.json()) as { default_branch?: string };
  const branch = meta.default_branch || 'main';

  const treeRes = await fetch(
    `https://api.github.com/repos/${clean}/git/trees/${branch}?recursive=1`,
    { headers: { Accept: 'application/vnd.github+json' } }
  );
  if (!treeRes.ok) throw new Error('레포 파일 트리를 불러오지 못했습니다.');
  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string; size?: number }>;
  };

  const pyFiles = (treeData.tree ?? [])
    .filter(
      (f) =>
        f.type === 'blob' &&
        f.path.endsWith('.py') &&
        !f.path.toLowerCase().includes('test') &&
        (f.size ?? 0) < 40000
    )
    .slice(0, 10);

  if (pyFiles.length === 0) {
    throw new Error(`\`${clean}\`에서 분석할 Python(.py) 파일을 찾지 못했습니다.`);
  }

  for (const f of pyFiles) {
    const fileRes = await fetch(
      `https://api.github.com/repos/${clean}/contents/${f.path}?ref=${branch}`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (!fileRes.ok) continue;
    const fileObj = (await fileRes.json()) as { content?: string };
    if (!fileObj.content) continue;
    const src = decodeBase64Utf8(fileObj.content);
    const hit = scanPythonFallback(src, f.path);
    if (hit) {
      const snip = extractSnippet(src, hit.line);
      return {
        repo: clean,
        file_path: f.path,
        line_number: hit.line,
        rule_id: hit.rule_id,
        title: hit.title,
        prompt: hit.prompt,
        code_lines: snip.code_lines,
        start_line: snip.start_line,
        fix_line_in_snippet: snip.fix_line_in_snippet,
        options: hit.options,
        answer_idx: hit.answer_idx,
        why_it_matters: hit.why_it_matters,
        interviewer_question: hit.interviewer_question,
        defense_points: hit.defense_points,
        source_url: `https://github.com/${clean}/blob/${branch}/${f.path}#L${hit.line}`,
      };
    }
  }

  throw new Error(
    `상위 ${pyFiles.length}개 Python 파일에서 고정밀 결함 패턴이 발견되지 않았습니다. 다른 공개 Python 레포를 넣어보세요.`
  );
}
