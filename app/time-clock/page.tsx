'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase-browser';
import { clockErrorMessage, eligibleCompletedHours, isUnresolvedOpenPunch, preferredOpenPunch, punchAction } from '@/lib/timeclock-safety';
import { notifyTimeclockChanged, subscribeTimeclockChanges } from '@/lib/timeclock-events';
import { PAYROLL_ROLES, SCHOOL_MANAGEMENT_ROLES } from '@/lib/access-roles';
import styles from './time-clock.module.css';

type Employee = {
  id: string;
  school_id: string;
  profile_id: string | null;
  display_name: string;
  employee_code: string | null;
  active: boolean;
  clocking_enabled: boolean;
  pin_configured: boolean;
};

type TimeEntry = {
  id: string;
  school_id: string;
  employee_id: string;
  clock_in_at: string;
  clock_out_at: string | null;
  requires_correction: boolean;
  clock_in_method: string;
  clock_out_method: string | null;
  notes: string | null;
};

type Membership = {
  school_id: string;
  role: string;
  status: string;
};

type School = {
  id: string;
  name: string;
};

type ProfileOption = {
  id: string;
  display_name: string | null;
  email: string | null;
};

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfCurrentWeek() {
  const date = new Date();
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offset);
  date.setHours(0, 0, 0, 0);
  return dateInputValue(date);
}

function formatTime(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function hoursBetween(start: string, end: string | null, now = Date.now()) {
  const startMs = new Date(start).getTime();
  const endMs = end ? new Date(end).getTime() : now;
  return Math.max(0, (endMs - startMs) / 3_600_000);
}

function elapsedLabel(start: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(start).getTime()) / 60_000));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${String(hours).padStart(2, '0')}h ${String(remainder).padStart(2, '0')}m`;
}

function toLocalDateTimeInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function localInputToIso(value: string) {
  return value ? new Date(value).toISOString() : null;
}

export default function TimeClockPage() {
  const router = useRouter();
  const [supabase] = useState(getSupabase);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [profileOptions, setProfileOptions] = useState<ProfileOption[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [pin, setPin] = useState('');
  const [pinEmployeeId, setPinEmployeeId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [selfPin, setSelfPin] = useState('');
  const [rangeStart, setRangeStart] = useState(startOfCurrentWeek);
  const [rangeEnd, setRangeEnd] = useState(() => dateInputValue(new Date()));
  const [now, setNow] = useState(() => Date.now());

  const [newEmployeeName, setNewEmployeeName] = useState('');
  const [newEmployeeCode, setNewEmployeeCode] = useState('');
  const [newEmployeeProfileId, setNewEmployeeProfileId] = useState('');

  const [adjustingEntryId, setAdjustingEntryId] = useState('');
  const [adjustIn, setAdjustIn] = useState('');
  const [adjustOut, setAdjustOut] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustmentRequest, setAdjustmentRequest] = useState(0);
  const adjustmentRef = useRef<HTMLDivElement>(null);
  const clockOutRef = useRef<HTMLInputElement>(null);
  const reviewedEntryId = useRef('');
  const loadVersion = useRef(0);

  useEffect(() => {
    if (!adjustmentRequest) return;
    adjustmentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    clockOutRef.current?.focus({ preventScroll: true });
  }, [adjustmentRequest]);

  const currentMembership = useMemo(
    () => memberships.find((membership) => membership.school_id === schoolId) ?? null,
    [memberships, schoolId]
  );

  const isManager = Boolean(
    isOwner || (currentMembership && SCHOOL_MANAGEMENT_ROLES.has(currentMembership.role))
  );

  const canReport = Boolean(
    isOwner || (currentMembership && PAYROLL_ROLES.has(currentMembership.role))
  );

  const employeeById = useMemo(() => {
    const map = new Map<string, Employee>();
    employees.forEach((employee) => map.set(employee.id, employee));
    return map;
  }, [employees]);

  const openByEmployee = useMemo(() => {
    const map = new Map<string, TimeEntry>();
    entries.forEach((entry) => {
      if (!entry.clock_out_at) {
        const preferred = preferredOpenPunch([...(map.has(entry.employee_id) ? [map.get(entry.employee_id)!] : []), entry]);
        if (preferred) map.set(entry.employee_id, preferred);
      }
    });
    return map;
  }, [entries]);

  const unresolvedByEmployee = useMemo(() => {
    const map = new Map<string, TimeEntry>();
    entries.forEach((entry) => {
      if ((isUnresolvedOpenPunch(entry, now) || (entry.clock_out_at === null && punchAction(entry, now) === 'in'))) map.set(entry.employee_id, entry);
    });
    return map;
  }, [entries, now]);

  const myEmployee = useMemo(
    () => employees.find((employee) => employee.profile_id === userId) ?? null,
    [employees, userId]
  );

  const selectedEmployee = useMemo(
    () => employeeById.get(selectedEmployeeId) ?? null,
    [employeeById, selectedEmployeeId]
  );

  const filteredEntries = useMemo(() => {
    return [...entries]
      .filter((entry) => {
        const day = dateInputValue(new Date(entry.clock_in_at));
        return day >= rangeStart && day <= rangeEnd;
      })
      .sort((a, b) => b.clock_in_at.localeCompare(a.clock_in_at));
  }, [entries, rangeStart, rangeEnd]);

  const totalHours = useMemo(
    () => filteredEntries.reduce((sum, entry) => sum + eligibleCompletedHours(entry), 0),
    [filteredEntries]
  );

  // Reporting starts with the active employee roster, not the set of punches.
  // Historical, inactive employees remain visible when they have punches in range.
  const employeeReportRows = useMemo(() => {
    type Row = { id: string; name: string; punches: number; completedHours: number; open: number; review: number };
    const byId = new Map<string, Row>();
    for (const employee of employees.filter((employee) => employee.active)) {
      byId.set(employee.id, { id: employee.id, name: employee.display_name, punches: 0, completedHours: 0, open: 0, review: 0 });
    }
    for (const entry of filteredEntries) {
      const row = byId.get(entry.employee_id) ?? {
        id: entry.employee_id,
        name: employeeById.get(entry.employee_id)?.display_name ?? 'Former or unknown employee',
        punches: 0, completedHours: 0, open: 0, review: 0,
      };
      row.punches += 1;
      if (!entry.clock_out_at) row.open += 1;
      else {
        const eligibleHours = eligibleCompletedHours(entry);
        row.completedHours += eligibleHours;
        if (eligibleHours === 0) row.review += 1;
      }
      byId.set(entry.employee_id, row);
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }, [employees, employeeById, filteredEntries]);

  const completedReviewCount = filteredEntries.filter(
    (entry) => entry.clock_out_at !== null && eligibleCompletedHours(entry) === 0
  ).length;

  const currentSchool = schools.find((school) => school.id === schoolId) ?? null;

  const loadSchoolData = useCallback(async () => {
    if (!schoolId) return;
    const version = ++loadVersion.current;
    setRefreshing(true);
    setError('');

    try {
      const startIso = new Date(`${rangeStart}T00:00:00`).toISOString();
      const endIso = new Date(`${rangeEnd}T23:59:59.999`).toISOString();

      const [employeeResult, rangeEntryResult, openEntryResult] = await Promise.all([
        supabase
          .from('timeclock_employees')
          .select('id,school_id,profile_id,display_name,employee_code,active,clocking_enabled,pin_configured')
          .eq('school_id', schoolId)
          .eq('active', true)
          .order('display_name'),
        supabase
          .from('timeclock_entries')
          .select('id,school_id,employee_id,clock_in_at,clock_out_at,clock_in_method,clock_out_method,notes,requires_correction')
          .eq('school_id', schoolId)
          .gte('clock_in_at', startIso)
          .lte('clock_in_at', endIso)
          .order('clock_in_at', { ascending: false }),
        supabase
          .from('timeclock_entries')
          .select('id,school_id,employee_id,clock_in_at,clock_out_at,clock_in_method,clock_out_method,notes,requires_correction')
          .eq('school_id', schoolId)
          .is('clock_out_at', null),
      ]);

      if (version !== loadVersion.current) return;
      const loadError = employeeResult.error || rangeEntryResult.error || openEntryResult.error;
      if (loadError) throw loadError;

      const loadedEmployees = (employeeResult.data ?? []) as Employee[];
      const combinedEntries = new Map<string, TimeEntry>();
      [...((rangeEntryResult.data ?? []) as TimeEntry[]), ...((openEntryResult.data ?? []) as TimeEntry[])].forEach(
        (entry) => combinedEntries.set(entry.id, entry)
      );

      setEmployees(loadedEmployees);
      setEntries(Array.from(combinedEntries.values()));
      setNow(Date.now());

      setSelectedEmployeeId((current) => {
        if (current && loadedEmployees.some((employee) => employee.id === current)) return current;
        return loadedEmployees[0]?.id ?? '';
      });

      setPinEmployeeId((current) => {
        if (current && loadedEmployees.some((employee) => employee.id === current)) return current;
        return loadedEmployees[0]?.id ?? '';
      });

      if (isManager) {
        const memberResult = await supabase
          .from('school_memberships')
          .select('user_id')
          .eq('school_id', schoolId)
          .eq('status', 'active');

        if (version !== loadVersion.current) return;
        if (!memberResult.error) {
          const ids = (memberResult.data ?? []).map((row: { user_id: string }) => row.user_id);
          if (ids.length > 0) {
            const profileResult = await supabase
              .from('profiles')
              .select('id,display_name,email')
              .in('id', ids)
              .order('display_name');
            if (version === loadVersion.current && !profileResult.error) setProfileOptions((profileResult.data ?? []) as ProfileOption[]);
          } else {
            setProfileOptions([]);
          }
        }
      } else {
        setProfileOptions([]);
      }
    } catch (err) {
      if (version !== loadVersion.current) return;
      const message = err instanceof Error ? err.message : 'Unable to load time clock data';
      setError(message);
    } finally {
      if (version === loadVersion.current) setRefreshing(false);
    }
  }, [schoolId, rangeStart, rangeEnd, supabase, isManager]);

  useEffect(() => {
    const initialize = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const session = sessionData.session;
        if (!session) {
          router.push('/login');
          return;
        }

        setUserId(session.user.id);

        const [ownerResult, membershipResult] = await Promise.all([
          supabase.rpc('is_platform_owner'),
          supabase
            .from('school_memberships')
            .select('school_id,role,status')
            .eq('user_id', session.user.id)
            .eq('status', 'active'),
        ]);

        const owner = Boolean(ownerResult.data);
        const activeMemberships = (membershipResult.data ?? []) as Membership[];
        setIsOwner(owner);
        setMemberships(activeMemberships);

        let schoolResult;
        if (owner) {
          schoolResult = await supabase.from('schools').select('id,name').eq('status', 'active').order('name');
        } else {
          const ids = activeMemberships.map((membership) => membership.school_id);
          schoolResult = ids.length
            ? await supabase.from('schools').select('id,name').in('id', ids).order('name')
            : { data: [], error: null };
        }

        if (schoolResult.error) throw schoolResult.error;
        const loadedSchools = (schoolResult.data ?? []) as School[];
        setSchools(loadedSchools);
        const requestedSchool = new URLSearchParams(window.location.search).get('school');
        setSchoolId(loadedSchools.find((school) => school.id === requestedSchool)?.id ?? loadedSchools[0]?.id ?? '');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to open the time clock';
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    initialize();
  }, [router, supabase]);

  useEffect(() => {
    void loadSchoolData();
    const unsubscribe = subscribeTimeclockChanges('workspace', () => { void loadSchoolData(); });
    return () => {
      unsubscribe();
      loadVersion.current += 1;
    };
  }, [loadSchoolData]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const handlePunch = async (employee: Employee) => {
    const openEntry = openByEmployee.get(employee.id);
    const action = punchAction(openEntry);
    if (action === 'review') {
      setError('A previous shift is still open and requires a manager correction. Do not clock out at the current time.');
      return;
    }
    const selfPunch = employee.profile_id === userId;
    const enteredPin = selfPunch ? null : pin.trim();

    if (!selfPunch && !isManager) {
      setError('You may only clock yourself in or out.');
      return;
    }

    if (!selfPunch && !/^\d{4,8}$/.test(enteredPin ?? '')) {
      setError('Enter the employee PIN before using kiosk clocking.');
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');
    try {
      const functionName = action === 'out' ? 'timeclock_clock_out' : 'timeclock_clock_in';
      const { error: rpcError } = await supabase.rpc(functionName, {
        p_employee_id: employee.id,
        p_pin: enteredPin,
      });
      if (rpcError) throw rpcError;

      setNotice(`${employee.display_name} ${action === 'out' ? 'clocked out' : 'clocked in'} successfully.`);
      setPin('');
      notifyTimeclockChanged('workspace');
      await loadSchoolData();
    } catch (err) {
      const message = clockErrorMessage(err, 'Clock action failed');
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetPin = async (employeeId: string, value: string, clear: () => void) => {
    if (!/^\d{4,8}$/.test(value)) {
      setError('PIN must contain 4 to 8 digits.');
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('timeclock_set_pin', {
        p_employee_id: employeeId,
        p_pin: value,
      });
      if (rpcError) throw rpcError;
      const employee = employeeById.get(employeeId);
      setNotice(`${employee?.display_name ?? 'Employee'} PIN updated.`);
      clear();
      await loadSchoolData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update PIN';
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateEmployee = async () => {
    if (!isManager || !schoolId) return;
    const linked = profileOptions.find((profile) => profile.id === newEmployeeProfileId) ?? null;
    const name = newEmployeeName.trim() || linked?.display_name?.trim() || '';
    if (!name) {
      setError('Enter an employee name or select an LTG account.');
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('timeclock_create_employee', {
        p_school_id: schoolId,
        p_display_name: name,
        p_profile_id: newEmployeeProfileId || null,
        p_employee_code: newEmployeeCode.trim() || null,
      });
      if (rpcError) throw rpcError;
      setNotice(`${name} added to the time clock.`);
      setNewEmployeeName('');
      setNewEmployeeCode('');
      setNewEmployeeProfileId('');
      await loadSchoolData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to add employee';
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const beginAdjustment = useCallback((entry: TimeEntry) => {
    setAdjustingEntryId(entry.id);
    setAdjustmentRequest((request) => request + 1);
    setAdjustIn(toLocalDateTimeInput(entry.clock_in_at));
    setAdjustOut(toLocalDateTimeInput(entry.clock_out_at));
    setAdjustReason('');
    setError('');
  }, []);

  useEffect(() => {
    const requestedEntry = new URLSearchParams(window.location.search).get('review');
    if (!isManager || !requestedEntry || reviewedEntryId.current === requestedEntry) return;
    // Only open records returned by the signed-in user's authorized school query.
    const entry = entries.find((candidate) => candidate.id === requestedEntry && candidate.school_id === schoolId);
    if (!entry) return;
    reviewedEntryId.current = requestedEntry;
    beginAdjustment(entry);
  }, [beginAdjustment, entries, isManager, schoolId]);

  const saveAdjustment = async () => {
    if (!adjustingEntryId || !adjustIn || adjustReason.trim().length < 3) {
      setError('A corrected clock-in time and a reason of at least 3 characters are required.');
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('timeclock_adjust_entry', {
        p_entry_id: adjustingEntryId,
        p_new_clock_in_at: localInputToIso(adjustIn),
        p_new_clock_out_at: localInputToIso(adjustOut),
        p_reason: adjustReason.trim(),
      });
      if (rpcError) throw rpcError;
      const correctedEntry = entries.find((entry) => entry.id === adjustingEntryId);
      const name = employeeById.get(correctedEntry?.employee_id ?? '')?.display_name ?? 'Selected employee';
      setNotice(`${name}: time entry corrected and audit history recorded.${adjustOut ? '' : ' This punch remains open because no clock-out time was entered.'}`);
      setAdjustingEntryId('');
      setAdjustIn('');
      setAdjustOut('');
      setAdjustReason('');
      notifyTimeclockChanged('workspace');
      await loadSchoolData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to adjust time entry';
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const exportWorkbook = async () => {
    setActionLoading(true);
    setError('');
    try {
      const { buildTimeclockWorkbook } = await import('@/lib/timeclock-workbook');
      const workbook = buildTimeclockWorkbook(filteredEntries.map((entry) => ({
        employeeId: entry.employee_id,
        employee: employeeById.get(entry.employee_id)?.display_name ?? 'Unknown employee',
        date: dateInputValue(new Date(entry.clock_in_at)),
        clockIn: formatTime(entry.clock_in_at),
        clockOut: formatTime(entry.clock_out_at),
        hours: Number(hoursBetween(entry.clock_in_at, entry.clock_out_at, now).toFixed(4)),
        status: entry.clock_out_at ? 'Complete' : 'Clocked In',
        methodIn: entry.clock_in_method,
        methodOut: entry.clock_out_method ?? '',
        entryId: entry.id,
        clockInAt: entry.clock_in_at,
        clockOutAt: entry.clock_out_at,
      })), rangeStart, rangeEnd, employees.filter((employee) => employee.active).map((employee) => ({
        employeeId: employee.id,
        employee: employee.display_name,
      })));
      const bytes = await workbook.xlsx.writeBuffer();
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `LTG_Time_Clock_Payroll_Weekly_${rangeStart}_to_${rangeEnd}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export the attendance workbook.');
    } finally {
      setActionLoading(false);
    }
  };
  const myAction = punchAction(myEmployee ? openByEmployee.get(myEmployee.id) : null, now);
  const myUnresolved = Boolean(myEmployee && unresolvedByEmployee.has(myEmployee.id));
  const kioskAction = punchAction(selectedEmployee ? openByEmployee.get(selectedEmployee.id) : null, now);
  const kioskUnresolved = Boolean(selectedEmployee && unresolvedByEmployee.has(selectedEmployee.id));

  if (loading) {
    return <main className={styles.loading}>Opening LTG Time Clock…</main>;
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}>Living Teacher Guide</div>
          <h1>Employee Time Clock</h1>
          <p>Server-timestamped attendance with school-level reporting and correction history.</p>
        </div>
        <div className={styles.headerActions}>
          <button onClick={() => router.push('/dashboard')}>Back to Planner</button>
          {canReport && <button onClick={() => router.push('/school')}>School Dashboard</button>}
        </div>
      </header>

      <main className={styles.main}>
        {schools.length > 1 && (
          <section className={styles.schoolBar}>
            <label>
              School
              <select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>{school.name}</option>
                ))}
              </select>
            </label>
          </section>
        )}

        {error && <div className={styles.error}>{error}</div>}
        {notice && <div className={styles.notice}>{notice}</div>}

        <section className={styles.summaryGrid}>
          <div className={styles.summaryCard}>
            <span>School</span>
            <strong>{currentSchool?.name ?? 'No school selected'}</strong>
          </div>
          <div className={styles.summaryCard}>
            <span>Clocked In Now</span>
            <strong>{[...openByEmployee.values()].filter(entry => punchAction(entry, now) === 'out').length}</strong>
          </div>
          <div className={styles.summaryCard}>
            <span>Completed Hours (excluding exceptions)</span>
            <strong>{totalHours.toFixed(2)}</strong>
          </div>
          <div className={styles.summaryCard}>
            <span>Shifts Needing Review</span>
            <strong>{unresolvedByEmployee.size + completedReviewCount}</strong>
          </div>
        </section>

        <div className={styles.twoColumn}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <span className={styles.kicker}>MY TIME</span>
                <h2>My Time Clock</h2>
              </div>
            </div>

            {myEmployee ? (
              <>
                <div className={styles.employeeHero}>
                  <div>
                    <strong>{myEmployee.display_name}</strong>
                    <span>{myEmployee.employee_code || 'LTG employee'}</span>
                  </div>
                  <div className={myAction === 'out' ? styles.statusIn : myUnresolved ? styles.statusReview : styles.statusOut}>
                    {myAction === 'out' ? 'CLOCKED IN' : myUnresolved ? 'CLOCKED OUT · PREVIOUS SHIFT NEEDS REVIEW' : 'CLOCKED OUT'}
                  </div>
                </div>

                {openByEmployee.get(myEmployee.id) && myAction === 'out' && (
                  <div className={styles.elapsed}>
                    Clocked in at {formatTime(openByEmployee.get(myEmployee.id)!.clock_in_at)} ·{' '}
                    {elapsedLabel(openByEmployee.get(myEmployee.id)!.clock_in_at, now)}
                  </div>
                )}

                {myUnresolved && (
                  <div className={styles.reviewNotice} role="alert">
                    A previous clock-in from {formatDate(unresolvedByEmployee.get(myEmployee.id)!.clock_in_at)} is unresolved.
                    {myAction === 'in' ? 'You can clock in for a new shift. ' : ''}Ask a manager to correct the previous shift separately.
                    This open shift is excluded from payroll totals.
                    {isManager && <button type="button" disabled={actionLoading} onClick={() => beginAdjustment(unresolvedByEmployee.get(myEmployee.id)!)}>Correct My Previous Punch</button>}
                  </div>
                )}

                <button
                  className={myAction === 'out' ? styles.clockOutButton : styles.clockInButton}
                  disabled={actionLoading || !myEmployee.clocking_enabled || myAction === 'review'}
                  onClick={() => handlePunch(myEmployee)}
                >
                  {myAction === 'review' ? 'REVIEW REQUIRED' : myAction === 'out' ? 'CLOCK OUT' : 'CLOCK IN'}
                </button>

                <div className={styles.pinRow}>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    placeholder={myEmployee.pin_configured ? 'Reset kiosk PIN' : 'Set kiosk PIN'}
                    value={selfPin}
                    onChange={(event) => setSelfPin(event.target.value.replace(/\D/g, ''))}
                  />
                  <button
                    disabled={actionLoading || !selfPin}
                    onClick={() => handleSetPin(myEmployee.id, selfPin, () => setSelfPin(''))}
                  >
                    {myEmployee.pin_configured ? 'Reset PIN' : 'Set PIN'}
                  </button>
                </div>
              </>
            ) : (
              <div className={styles.empty}>Your LTG account is not linked to a time-clock employee record.</div>
            )}
          </section>

          {isManager && (
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <span className={styles.kicker}>SHARED KIOSK</span>
                  <h2>Employee Clock</h2>
                </div>
                <span className={styles.managerBadge}>Manager Mode</span>
              </div>

              <label className={styles.field}>
                Employee
                <select value={selectedEmployeeId} onChange={(event) => { setSelectedEmployeeId(event.target.value); setPin(''); }}>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.display_name}</option>
                  ))}
                </select>
              </label>

              {selectedEmployee && (
                <>
                  <div className={styles.kioskStatus}>
                    <div>
                      <strong>{selectedEmployee.display_name}</strong>
                      <span>
                        {selectedEmployee.pin_configured ? 'PIN ready' : 'PIN not configured'}
                        {selectedEmployee.profile_id ? ' · LTG linked' : ' · Kiosk only'}
                      </span>
                    </div>
                    <div className={kioskAction === 'out' ? styles.statusIn : kioskUnresolved ? styles.statusReview : styles.statusOut}>
                      {kioskAction === 'out' ? 'IN' : kioskUnresolved ? 'OUT · PREVIOUS SHIFT NEEDS REVIEW' : 'OUT'}
                    </div>
                  </div>

                  {selectedEmployee.profile_id !== userId && (
                    <label className={styles.field}>
                      Employee PIN
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        placeholder="4–8 digits"
                        value={pin}
                        onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                      />
                    </label>
                  )}

                  {kioskUnresolved && <div className={styles.reviewNotice}>This employee has an unresolved earlier shift. {kioskAction === 'in' ? 'Clock in to start a new shift. ' : ''}A manager must correct the earlier shift separately.</div>}
                  <button
                    className={kioskAction === 'out' ? styles.clockOutButton : styles.clockInButton}
                    disabled={actionLoading || !selectedEmployee.clocking_enabled || kioskAction === 'review'}
                    onClick={() => handlePunch(selectedEmployee)}
                  >
                    {kioskAction === 'review' ? 'REVIEW REQUIRED' : kioskAction === 'out' ? 'CLOCK OUT' : 'CLOCK IN'}
                  </button>
                </>
              )}
            </section>
          )}
        </div>

        {isManager && (
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <span className={styles.kicker}>ADMINISTRATION</span>
                <h2>Employee Setup</h2>
              </div>
            </div>

            <div className={styles.adminGrid}>
              <div>
                <h3>Add Employee</h3>
                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    Link LTG account (optional)
                    <select value={newEmployeeProfileId} onChange={(event) => setNewEmployeeProfileId(event.target.value)}>
                      <option value="">Kiosk-only employee</option>
                      {profileOptions
                        .filter((profile) => !employees.some((employee) => employee.profile_id === profile.id))
                        .map((profile) => (
                          <option key={profile.id} value={profile.id}>
                            {profile.display_name || profile.email || profile.id}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    Display name
                    <input value={newEmployeeName} onChange={(event) => setNewEmployeeName(event.target.value)} placeholder="Employee name" />
                  </label>
                  <label className={styles.field}>
                    Employee code
                    <input value={newEmployeeCode} onChange={(event) => setNewEmployeeCode(event.target.value)} placeholder="Optional" />
                  </label>
                </div>
                <button disabled={actionLoading} onClick={handleCreateEmployee}>Add Employee</button>
              </div>

              <div>
                <h3>Set / Reset Kiosk PIN</h3>
                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    Employee
                    <select value={pinEmployeeId} onChange={(event) => setPinEmployeeId(event.target.value)}>
                      {employees.map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.display_name}{employee.pin_configured ? ' · PIN set' : ' · needs PIN'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    New PIN
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={newPin}
                      onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
                      placeholder="4–8 digits"
                    />
                  </label>
                </div>
                <button
                  disabled={actionLoading || !pinEmployeeId || !newPin}
                  onClick={() => handleSetPin(pinEmployeeId, newPin, () => setNewPin(''))}
                >
                  Save PIN
                </button>
              </div>
            </div>
          </section>
        )}

        {isManager && unresolvedByEmployee.size > 0 && (
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <span className={styles.kicker}>PAYROLL EXCEPTIONS</span>
                <h2>Unresolved Open Shifts</h2>
              </div>
            </div>
            <p>These prior shifts are not current clock-ins and are excluded from payable totals. Correct the actual times, preserving the audit trail.</p>
            {[...unresolvedByEmployee.values()].map((entry) => (
              <div className={styles.reviewNotice} key={entry.id}>
                <strong>{employeeById.get(entry.employee_id)?.display_name ?? 'Employee'}</strong>
                {' · Open since '}{formatDate(entry.clock_in_at)}{' at '}{formatTime(entry.clock_in_at)}
                {' · '}
                <button type="button" disabled={actionLoading} aria-expanded={adjustingEntryId === entry.id} aria-controls="time-entry-correction" onClick={() => beginAdjustment(entry)}>Correct Shift</button>
              </div>
            ))}
          </section>
        )}

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <span className={styles.kicker}>{canReport ? 'REPORTING' : 'MY HISTORY'}</span>
              <h2>{canReport ? 'Attendance Report' : 'My Attendance'}</h2>
            </div>
            <div className={styles.reportActions}>
              {canReport && <button onClick={exportWorkbook} disabled={actionLoading || (filteredEntries.length === 0 && employees.length === 0)}>Export Weekly Excel</button>}
              <button onClick={() => { notifyTimeclockChanged('workspace'); void loadSchoolData(); }} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
            </div>
          </div>

          <div className={styles.rangeBar}>
            <label className={styles.field}>
              From
              <input type="date" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} />
            </label>
            <label className={styles.field}>
              Through
              <input type="date" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} />
            </label>
            <div className={styles.rangeTotal}>
              <span>Completed hours (excluding exceptions)</span>
              <strong>{totalHours.toFixed(2)}</strong>
            </div>
          </div>

          {canReport && (
            <div>
              <h3>Recorded hours by employee</h3>
              <p>Active employees are listed even when no punches were recorded. Missing punches require a schedule check; they do not establish that an employee did not work.</p>
              <div className={styles.tableWrap}>
                <table>
                  <thead><tr><th>Employee</th><th>Punches</th><th>Eligible completed hours</th><th>Review status</th></tr></thead>
                  <tbody>
                    {employeeReportRows.map((row) => (
                      <tr key={row.id}>
                        <td><strong>{row.name}</strong></td>
                        <td>{row.punches}</td>
                        <td>{row.punches === 0 ? '—' : row.completedHours.toFixed(2)}</td>
                        <td>{row.punches === 0 ? 'No punches recorded: verify schedule and missing time' :
                          row.open || row.review ? `${row.open} open punch(es); ${row.review} shift(s) requiring review` : 'Recorded'}</td>
                      </tr>
                    ))}
                    {employeeReportRows.length === 0 && <tr><td colSpan={4} className={styles.emptyCell}>No employees or punches available for this school.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adjustingEntryId && isManager && (
            <div id="time-entry-correction" ref={adjustmentRef} className={styles.adjustBox} role="region" aria-labelledby="time-entry-correction-title">
              <h3 id="time-entry-correction-title">Correct Time Entry</h3>
              <p><strong>{employeeById.get(entries.find((entry) => entry.id === adjustingEntryId)?.employee_id ?? '')?.display_name ?? 'Selected employee'}</strong></p>
              {error && <div role="alert" className={styles.error}>{error}</div>}
              <p>Every correction is retained in the adjustment history with the manager and reason.</p>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  Clock in
                  <input type="datetime-local" value={adjustIn} onChange={(event) => setAdjustIn(event.target.value)} />
                </label>
                <label className={styles.field}>
                  Clock out
                  <input ref={clockOutRef} type="datetime-local" value={adjustOut} onChange={(event) => setAdjustOut(event.target.value)} />
                </label>
                <label className={styles.fieldWide}>
                  Reason
                  <input value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} placeholder="Required correction reason" />
                </label>
              </div>
              <div className={styles.inlineActions}>
                <button onClick={saveAdjustment} disabled={actionLoading}>Save Correction</button>
                <button className={styles.secondaryButton} onClick={() => setAdjustingEntryId('')}>Cancel</button>
              </div>
            </div>
          )}

          {completedReviewCount > 0 && (
            <div className={styles.reviewNotice} role="status">
              {completedReviewCount} completed {completedReviewCount === 1 ? 'shift is' : 'shifts are'} over the 16-hour review threshold in this report.
              They appear in the audit table but are excluded from completed totals until corrected and approved.
            </div>
          )}

          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  {canReport && <th>Employee</th>}
                  <th>Date</th>
                  <th>Clock In</th>
                  <th>Clock Out</th>
                  <th>Hours</th>
                  <th>Status</th>
                  {isManager && <th>Correction</th>}
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const employee = employeeById.get(entry.employee_id);
                  const longCompleted = entry.clock_out_at !== null && eligibleCompletedHours(entry) === 0;
                  const staleOpen = (isUnresolvedOpenPunch(entry, now) || (entry.clock_out_at === null && punchAction(entry, now) === 'in'));
                  return (
                    <tr key={entry.id}>
                      {canReport && <td><strong>{employee?.display_name ?? 'Unknown employee'}</strong></td>}
                      <td>{formatDate(entry.clock_in_at)}</td>
                      <td>{formatTime(entry.clock_in_at)}</td>
                      <td>{formatTime(entry.clock_out_at)}</td>
                      <td>{hoursBetween(entry.clock_in_at, entry.clock_out_at, now).toFixed(2)}{longCompleted || staleOpen ? ' (excluded)' : ''}</td>
                      <td>
                        <span className={longCompleted || staleOpen ? styles.statusReview : entry.clock_out_at ? styles.completePill : styles.openPill}>
                          {longCompleted ? 'REVIEW LONG SHIFT' : staleOpen ? 'REVIEW OLD PUNCH' : entry.clock_out_at ? 'Complete' : 'Clocked In'}
                        </span>
                      </td>
                      {isManager && (
                        <td>
                          <button className={styles.tableButton} onClick={() => beginAdjustment(entry)}>Adjust</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredEntries.length === 0 && (
                  <tr>
                    <td colSpan={isManager ? (canReport ? 7 : 6) : (canReport ? 6 : 5)} className={styles.emptyCell}>
                      No time entries in this date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

