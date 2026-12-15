# Project architecture

- Keep analysis model calls server-side using `@lovable.dev/ai-gateway`; consume native Responses streams to completion and return `{ summary, meta }` JSON to preserve the search UI contract.
- Generate Edge Function model declarations in `supabase/functions/_shared/ai-gateway` with the SDK CLI; do not hand-edit generated contracts.