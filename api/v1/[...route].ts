// Vercel Function: весь REST API /api/v1/* (Hono). БД — из DATABASE_URL (Supabase Postgres или Turso).
import { handle } from 'hono/vercel';
import { buildApp } from '../../server/index.js';

const app = buildApp();
export const GET = handle(app);
export const POST = handle(app);
export const PUT = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
