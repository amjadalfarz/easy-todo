EASY TODO — CLOUD SYNC BUILD

Includes the existing Easy Todo app and Sort dropdown, plus optional Supabase email authentication and cloud backup/sync.
Existing local task storage key is preserved: easyTodo.tasks.v1.

Files:
- index.html, styles.css, app.js: app
- cloud-config.js: paste Supabase URL and anon/public key
- SUPABASE_SCHEMA.sql: create the cloud table and Row Level Security policies
- SUPABASE_SETUP.txt: complete setup and migration instructions
- manifest.json, sw.js, icon.svg: installable/offline PWA files

IMPORTANT: file:// storage and an HTTPS website have separate browser storage. Export a backup from your current local app, deploy this version to HTTPS, then use Import backup before signing in.
Never expose the Supabase service_role key.
