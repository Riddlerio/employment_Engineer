-- HOTFIX TYCOON Hybrid RAG Schema (Supabase pgvector + tsvector BM25 + RRF)
-- Default dimension 768 matches Ollama nomic-embed-text (change to 1024 for bge-m3).

create extension if not exists vector;

create table if not exists public.rag_documents (
  doc_id text primary key,
  source_type text not null,          -- 'chapter_scenario' | 'archetype_rubric' | 'tech_blog'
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
revoke select on public.rag_documents from anon, authenticated;
-- No anon/authenticated policies: rag_documents is readable/writable strictly via FastAPI service_role.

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
