// Встраивает SQL-миграцию в server/schema.ts (чтобы серверные функции не читали файлы с диска).
import fs from 'node:fs';
const sqlite = fs.readFileSync('migrations/001_init.sqlite.sql', 'utf8');
const pg = fs.readFileSync('migrations/001_init.postgres.sql', 'utf8');
fs.writeFileSync('server/schema.ts', `// СГЕНЕРИРОВАНО scripts/gen-schema.mjs из migrations/*.sql — не править вручную.\nexport const SCHEMA_SQLITE = ${JSON.stringify(sqlite)};\nexport const SCHEMA_POSTGRES = ${JSON.stringify(pg)};\n`);
console.log('server/schema.ts updated');
