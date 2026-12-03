import { createClient } from '@libsql/client';
let client;
export function getDB(){ if(!client) throw new Error('Database not initialized'); return client; }
export async function connectDB(){
 const url=process.env.TURSO_DATABASE_URL || 'file:./attendance.db';
 const authToken=process.env.TURSO_AUTH_TOKEN || undefined;
 client=createClient({url,authToken});
 await client.execute('PRAGMA foreign_keys = ON');
 await client.executeMultiple(`
 CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'EMPLOYEE', department TEXT DEFAULT '', office_location_id TEXT, shift_id TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE', must_change_password INTEGER NOT NULL DEFAULT 0, last_login_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS offices (id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT DEFAULT '', latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90), longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180), radius_meters REAL NOT NULL DEFAULT 100 CHECK(radius_meters > 0), accuracy_limit_meters REAL NOT NULL DEFAULT 50 CHECK(accuracy_limit_meters > 0), timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata', status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, start_time TEXT NOT NULL, end_time TEXT NOT NULL, work_days TEXT NOT NULL DEFAULT '[1,2,3,4,5,6]', grace_period_minutes INTEGER NOT NULL DEFAULT 10, break_minutes INTEGER NOT NULL DEFAULT 0, half_day_minutes INTEGER NOT NULL DEFAULT 240, overtime_after_minutes INTEGER NOT NULL DEFAULT 480, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attendance (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, work_date TEXT NOT NULL, shift_id TEXT, office_location_id TEXT, punch_in_event_id TEXT, punch_out_event_id TEXT, status TEXT NOT NULL DEFAULT 'WORKING', gross_minutes INTEGER NOT NULL DEFAULT 0, break_minutes INTEGER NOT NULL DEFAULT 0, net_working_minutes INTEGER NOT NULL DEFAULT 0, late_minutes INTEGER NOT NULL DEFAULT 0, overtime_minutes INTEGER NOT NULL DEFAULT 0, early_departure_minutes INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(employee_id,work_date));
 CREATE TABLE IF NOT EXISTS attendance_events (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, attendance_id TEXT, event_type TEXT NOT NULL, server_timestamp TEXT NOT NULL, latitude REAL, longitude REAL, accuracy_meters REAL, distance_from_office_meters REAL, verification_status TEXT NOT NULL, verification_reasons TEXT NOT NULL DEFAULT '[]', device_label TEXT, ip_metadata TEXT, idempotency_key TEXT UNIQUE, metadata TEXT, created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS correction_requests (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, attendance_id TEXT, requested_change TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING', reviewed_by TEXT, reviewed_at TEXT, decision_note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS refresh_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, revoked_at TEXT, created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL, entity_type TEXT, entity_id TEXT, before_json TEXT, after_json TEXT, reason TEXT, ip_metadata TEXT, created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(work_date);
 CREATE INDEX IF NOT EXISTS idx_events_employee_time ON attendance_events(employee_id,server_timestamp);
 CREATE INDEX IF NOT EXISTS idx_sessions_user ON refresh_sessions(user_id,revoked_at);
 `);
 console.log('Turso database connected and schema ready');
}
export const nowISO=()=>new Date().toISOString();
export const id=()=>crypto.randomUUID();
import crypto from 'node:crypto';
