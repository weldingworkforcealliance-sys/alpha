import { describe, expect, it } from 'vitest';
import { isPublicRoute, loginRouteFor, safePostLoginRoute } from '../lib/auth-routes';

describe('server route protection', () => {
  it('keeps only intentional entry routes public', () => {
    expect(isPublicRoute('/login')).toBe(true);
    expect(isPublicRoute('/join/ABC123')).toBe(true);
    expect(isPublicRoute('/tech105/join')).toBe(true);
    expect(isPublicRoute('/tech105/join/ABC123')).toBe(true);
    expect(isPublicRoute('/courseware/tech105/spring-2027/lessons/module-01/index.html')).toBe(true);
    expect(isPublicRoute('/classroom/tech105')).toBe(false);
    expect(isPublicRoute('/tech105/join-admin')).toBe(false);
    expect(isPublicRoute('/job/ABC123')).toBe(true);
    expect(isPublicRoute('/demo')).toBe(true);
    expect(isPublicRoute('/demo/programs')).toBe(true);
    expect(isPublicRoute('/demo/nursing')).toBe(true);
    expect(isPublicRoute('/demolition')).toBe(false);
    expect(isPublicRoute('/dashboard')).toBe(false);
    expect(isPublicRoute('/owner/admin')).toBe(false);
  });

  it('uses the training login for protected training pages', () => {
    expect(loginRouteFor('/training')).toBe('/training/login');
    expect(loginRouteFor('/training/session/123/teacher')).toBe('/training/login');
    expect(loginRouteFor('/planner')).toBe('/login');
  });

  it('allows safe protected return targets only', () => {
    expect(safePostLoginRoute('/planner?day=3#notes')).toBe('/planner?day=3#notes');
    expect(safePostLoginRoute('https://attacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('//attacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('/login')).toBe('/dashboard');
    expect(safePostLoginRoute('/login?next=/planner')).toBe('/dashboard');
  });

  it('rejects encoded, backslash, and control-character redirect tricks', () => {
    expect(safePostLoginRoute('/\\attacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('/%5C%5Cattacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('/%2F%2Fattacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('/%252F%252Fattacker.example')).toBe('/dashboard');
    expect(safePostLoginRoute('/planner\n/unsafe')).toBe('/dashboard');
    expect(safePostLoginRoute('/planner%')).toBe('/dashboard');
  });
});
