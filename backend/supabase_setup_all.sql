-- ============================================================================
-- HOTFIX TYCOON — Supabase All-in-One Setup SQL
-- Supabase Dashboard -> SQL Editor -> New Query -> Paste All -> Run
-- ============================================================================

-- 1. Leaderboard Table & RLS (Public SELECT only; writes via FastAPI service_role)
create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  user_key text not null unique,
  nickname text not null check (char_length(nickname) between 1 and 20),
  tier smallint not null check (tier between 1 and 4),
  solved_count integer not null default 0 check (solved_count >= 0),
  accuracy numeric(5, 2) not null default 0 check (accuracy >= 0 and accuracy <= 100),
  boss_clear_ms integer not null check (boss_clear_ms between 4000 and 65000),
  play_time_sec integer not null default 0 check (play_time_sec >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_leaderboard_rank
  on public.leaderboard (tier desc, solved_count desc, boss_clear_ms asc);

alter table public.leaderboard enable row level security;

drop policy if exists "Allow public read leaderboard" on public.leaderboard;
create policy "Allow public read leaderboard"
  on public.leaderboard
  for select
  to anon, authenticated
  using (true);

-- 2. Hybrid RAG (pgvector + tsvector BM25 + RRF RPC)
create extension if not exists vector;

create table if not exists public.rag_documents (
  doc_id text primary key,
  source_type text not null,
  title text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding vector(768),
  fts tsvector generated always as (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))) stored,
  updated_at timestamptz not null default now()
);

create index if not exists idx_rag_documents_fts on public.rag_documents using gin (fts);
create index if not exists idx_rag_documents_embedding on public.rag_documents using hnsw (embedding vector_cosine_ops);

alter table public.rag_documents enable row level security;

drop policy if exists "Allow public read rag_documents" on public.rag_documents;
create policy "Allow public read rag_documents"
  on public.rag_documents
  for select
  to anon, authenticated
  using (true);

create or replace function public.match_rag_hybrid(
  query_text text,
  query_embedding vector(768),
  match_count int default 5,
  rrf_k int default 60
)
returns table (
  doc_id text,
  title text,
  content text,
  metadata jsonb,
  rrf_score float
)
language sql stable as $$
with dense as (
  select doc_id, row_number() over (order by embedding <=> query_embedding) as rank_ix
  from public.rag_documents
  where embedding is not null
  limit match_count * 4
),
sparse as (
  select doc_id, row_number() over (order by ts_rank_cd(fts, plainto_tsquery('simple', query_text)) desc) as rank_ix
  from public.rag_documents
  where fts @@ plainto_tsquery('simple', query_text)
  limit match_count * 4
),
combined as (
  select
    coalesce(dense.doc_id, sparse.doc_id) as doc_id,
    coalesce(1.0 / (rrf_k + dense.rank_ix), 0.0) + coalesce(1.0 / (rrf_k + sparse.rank_ix), 0.0) as rrf_score
  from dense
  full outer join sparse on dense.doc_id = sparse.doc_id
)
select d.doc_id, d.title, d.content, d.metadata, c.rrf_score
from combined c
join public.rag_documents d on d.doc_id = c.doc_id
order by c.rrf_score desc
limit match_count;
$$;
