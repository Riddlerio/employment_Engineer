import { useCallback, useEffect, useState } from 'react';
import {
  getSupabaseClient,
  LeaderboardRow,
  submitLeaderboardScore,
} from '../core/apiClient';
import { useGameStore } from '../core/gameStore';
import { TIER_INFO } from '../core/economy';
import { haptics } from '../core/haptics';

const LOCAL_SIM_BOARD: LeaderboardRow[] = [
  { user_key: 'npc_1', nickname: '판교H100장인', tier: 4, solved_count: 34, accuracy: 94.5, boss_clear_ms: 19400, play_time_sec: 1200 },
  { user_key: 'npc_2', nickname: 'RAG튜닝고수', tier: 3, solved_count: 21, accuracy: 89.2, boss_clear_ms: 26800, play_time_sec: 840 },
  { user_key: 'npc_3', nickname: '고시원탈출러', tier: 2, solved_count: 11, accuracy: 84.0, boss_clear_ms: 34200, play_time_sec: 420 },
  { user_key: 'npc_4', nickname: '야근하는주니어', tier: 1, solved_count: 5, accuracy: 78.5, boss_clear_ms: 44100, play_time_sec: 180 },
];

export function Leaderboard() {
  const save = useGameStore((s) => s.save);
  const setNickname = useGameStore((s) => s.setNickname);

  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [nickInput, setNickInput] = useState(save.nickname);

  const supabase = getSupabaseClient();

  const fetchBoard = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('leaderboard')
        .select('user_key, nickname, tier, solved_count, accuracy, boss_clear_ms, play_time_sec')
        .order('tier', { ascending: false })
        .order('solved_count', { ascending: false })
        .order('boss_clear_ms', { ascending: true })
        .limit(20);

      if (error) {
        setStatusMsg(`조회 실패: ${error.message}`);
      } else {
        setRows((data as LeaderboardRow[]) ?? []);
      }
    } catch {
      setStatusMsg('리더보드 연결 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const handleSubmit = async () => {
    if (!save.bestBossClearMs) {
      setStatusMsg('보스 러시를 1회 이상 클리어한 후 기록을 등록할 수 있습니다.');
      return;
    }

    haptics.tap();
    setNickname(nickInput);
    setSubmitting(true);
    setStatusMsg(null);

    const accuracy =
      save.attemptCount > 0 ? Number(((save.solvedCount / save.attemptCount) * 100).toFixed(2)) : 100;

    try {
      const res = await submitLeaderboardScore({
        user_key: save.userKey,
        nickname: nickInput.trim() || save.nickname,
        tier: save.tier,
        solved_count: save.solvedCount,
        accuracy,
        boss_clear_ms: save.bestBossClearMs,
        play_time_sec: Math.floor(save.playTimeSec),
      });
      setStatusMsg(`✅ ${res.message}`);
      await fetchBoard();
    } catch (err) {
      setStatusMsg(`❌ ${err instanceof Error ? err.message : '등록 실패'}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* My Profile & Submit Card */}
      <div className="rounded-xl bg-[#131B33] border border-slate-800 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>MY RANKING PROFILE</span>
          <span>KEY: {save.userKey}</span>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            maxLength={20}
            value={nickInput}
            onChange={(e) => setNickInput(e.target.value)}
            placeholder="닉네임 입력"
            className="flex-1 rounded-xl bg-[#0B1020] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00F0FF]"
          />
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="px-3.5 py-2 rounded-xl bg-[#00F0FF] text-[#0B1020] font-bold text-xs active:scale-95 transition disabled:opacity-50"
          >
            {submitting ? '등록 중...' : '기록 등록'}
          </button>
        </div>

        <div className="flex justify-between text-[11px] font-mono text-slate-400">
          <span>티어: {TIER_INFO[save.tier]?.badge ?? `T${save.tier}`}</span>
          <span>해결: {save.solvedCount}</span>
          <span>
            최고 보스:{' '}
            {save.bestBossClearMs ? `${(save.bestBossClearMs / 1000).toFixed(2)}s` : '미클리어'}
          </span>
        </div>

        {statusMsg && (
          <div className="text-[11px] font-mono text-amber-300 bg-[#0B1020] rounded-lg px-2.5 py-1.5">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Leaderboard List (Supabase or Local Sim Fallback) */}
      {!supabase ? (
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono text-slate-400 px-0.5">
            로컬 시뮬레이션 랭킹 (Supabase 연동 시 글로벌 자동 전환)
          </div>
          {[
            ...LOCAL_SIM_BOARD,
            {
              user_key: save.userKey,
              nickname: save.nickname,
              tier: save.tier,
              solved_count: save.solvedCount,
              accuracy:
                save.attemptCount > 0
                  ? Math.round((save.solvedCount / save.attemptCount) * 100)
                  : 100,
              boss_clear_ms: save.bestBossClearMs ?? 59900,
              play_time_sec: Math.floor(save.playTimeSec),
            },
          ]
            .sort((a, b) => b.tier - a.tier || b.solved_count - a.solved_count || a.boss_clear_ms - b.boss_clear_ms)
            .map((row, idx) => {
              const isMe = row.user_key === save.userKey;
              return (
                <div
                  key={row.user_key}
                  className={`rounded-xl px-3 py-2 border flex items-center justify-between text-xs ${
                    isMe ? 'bg-[#00F0FF]/12 border-[#00F0FF]/60' : 'bg-[#131B33] border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 font-mono font-black text-[#00F0FF]">#{idx + 1}</span>
                    <div>
                      <div className="font-bold text-white">
                        {row.nickname} {isMe && <span className="text-[10px] text-[#00F0FF]">(ME)</span>}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        T{row.tier} · 해결 {row.solved_count} · 정확도 {row.accuracy}%
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-amber-300 font-bold">
                    {row.boss_clear_ms >= 59900 ? '-' : `${(row.boss_clear_ms / 1000).toFixed(1)}s`}
                  </div>
                </div>
              );
            })}
        </div>
      ) : loading ? (
        <div className="rounded-xl bg-[#131B33] border border-slate-800 p-6 text-center text-xs font-mono text-slate-400">
          Supabase 리더보드 로딩 중...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl bg-[#131B33] border border-slate-800 p-6 text-center text-xs text-slate-400">
          아직 등록된 기록이 없습니다. 첫 번째 랭커가 되어보세요!
        </div>
      ) : (
        <div className="space-y-1.5">
          {rows.map((row, idx) => {
            const isMe = row.user_key === save.userKey;
            return (
              <div
                key={row.user_key}
                className={`rounded-xl px-3 py-2.5 border flex items-center justify-between text-xs ${
                  isMe
                    ? 'bg-[#00F0FF]/12 border-[#00F0FF]/60'
                    : 'bg-[#131B33] border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 font-mono font-black text-[#00F0FF]">#{idx + 1}</span>
                  <div>
                    <div className="font-bold text-white">
                      {row.nickname} {isMe && <span className="text-[10px] text-[#00F0FF]">(ME)</span>}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      T{row.tier} · 해결 {row.solved_count} · 정확도 {row.accuracy}%
                    </div>
                  </div>
                </div>
                <div className="font-mono text-amber-300 font-bold">
                  {(row.boss_clear_ms / 1000).toFixed(2)}s
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
