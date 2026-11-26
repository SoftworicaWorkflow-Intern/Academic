import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
    BarChart,
    Bar,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import {
    CalendarDays,
    Download,
    Printer,
    RefreshCcw,
    Save,
    Search,
    Settings,
    Users,
} from 'lucide-react';
import { api, getErrorMessage } from './api';
import { WorkspaceLayout } from './app';

interface Option {
    id: number;
    name: string;
    academic_class_id?: number;
    start_date?: string;
    end_date?: string;
}

interface Metadata {
    sessions: Option[];
    classes: Option[];
    sections: Option[];
    periods: Option[];
}

interface StudentRow {
    id: number;
    roll_number: string;
    admission_number: string;
    full_name: string;
    photo_url: string | null;
    class_name: string;
    section_name: string;
    attendance: {
        status: string;
        check_in_time: string | null;
        remarks: string | null;
    } | null;
}

interface TeacherRow {
    id: number;
    employee_id: string;
    full_name: string;
    photo_url: string | null;
    department: string | null;
    designation: string | null;
    attendance: {
        status: string;
        check_in_time: string | null;
        check_out_time: string | null;
        working_minutes: number | null;
        remarks: string | null;
    } | null;
}

const statusStyles: Record<string, string> = {
    present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    absent: 'bg-rose-50 text-rose-700 border-rose-200',
    late: 'bg-amber-50 text-amber-700 border-amber-200',
    leave: 'bg-sky-50 text-sky-700 border-sky-200',
    half_day: 'bg-violet-50 text-violet-700 border-violet-200',
};

function today(): string {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function useMetadata() {
    const [metadata, setMetadata] = useState<Metadata>({ sessions: [], classes: [], sections: [], periods: [] });
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api.get<Metadata>('/api/institution/attendance/metadata')
            .then(({ data }) => setMetadata(data))
            .catch((requestError: unknown) => setError(getErrorMessage(requestError, 'Unable to load attendance options.')));
    }, []);

    return { metadata, error };
}

function MetricCards({ items }: { items: Array<{ label: string; value: string | number }> }) {
    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {items.map((item, index) => (
                <motion.div
                    key={item.label}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                    className="rounded-2xl border border-slate-200 bg-white p-5"
                >
                    <p className="text-sm text-slate-500">{item.label}</p>
                    <p className="mt-2 text-2xl font-semibold text-slate-900">{item.value}</p>
                </motion.div>
            ))}
        </div>
    );
}

export function StudentAttendancePage() {
    const { metadata, error: metadataError } = useMetadata();
    const [sessionId, setSessionId] = useState('');
    const [classId, setClassId] = useState('');
    const [sectionId, setSectionId] = useState('');
    const [date, setDate] = useState(today());
    const [periodId, setPeriodId] = useState('');
    const [rows, setRows] = useState<StudentRow[]>([]);
    const [summary, setSummary] = useState({ total: 0, present: 0, absent: 0, late: 0, leave: 0, percentage: 0 });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [toast, setToast] = useState<string | null>(null);

    const sections = metadata.sections.filter((section) => String(section.academic_class_id) === classId);

    useEffect(() => {
        if (metadata.sessions.length && !sessionId) setSessionId(String(metadata.sessions.find((item) => item.name)?.id ?? ''));
    }, [metadata.sessions, sessionId]);

    async function loadAttendance() {
        if (!sessionId || !classId || !sectionId) return;
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get('/api/institution/attendance/students', {
                params: {
                    academic_session_id: sessionId,
                    class_id: classId,
                    section_id: sectionId,
                    attendance_date: date,
                    period_id: periodId || undefined,
                },
            });
            setRows(data.students);
            setSummary(data.summary);
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to load student attendance.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadAttendance();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionId, classId, sectionId, date, periodId]);

    function updateRow(id: number, field: 'status' | 'check_in_time' | 'remarks', value: string) {
        setRows((current) => current.map((row) => row.id === id
            ? { ...row, attendance: { status: row.attendance?.status ?? 'present', check_in_time: row.attendance?.check_in_time ?? null, remarks: row.attendance?.remarks ?? null, [field]: value } }
            : row));
    }

    function markAll(status: 'present' | 'absent') {
        setRows((current) => current.map((row) => ({
            ...row,
            attendance: { status, check_in_time: row.attendance?.check_in_time ?? null, remarks: row.attendance?.remarks ?? null },
        })));
    }

    function reset() {
        setRows((current) => current.map((row) => ({ ...row, attendance: null })));
    }

    async function save() {
        setError(null);
        setToast(null);
        try {
            await api.post('/api/institution/attendance/students', {
                academic_session_id: sessionId,
                class_id: classId,
                section_id: sectionId,
                attendance_date: date,
                period_id: periodId || null,
                submitted: true,
                records: rows.map((row) => ({
                    student_id: row.id,
                    status: row.attendance?.status ?? 'present',
                    check_in_time: row.attendance?.check_in_time || null,
                    remarks: row.attendance?.remarks || null,
                })),
            });
            setToast('Student attendance saved successfully.');
            await loadAttendance();
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to save student attendance.'));
        }
    }

    return (
        <WorkspaceLayout audience="institution" title="Student Attendance" subtitle="Mark and review attendance for enrolled students.">
            {(error || metadataError) && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error || metadataError}</div>}
            {toast && <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{toast}</div>}
            <MetricCards items={[
                { label: 'Total Students', value: summary.total },
                { label: 'Present Today', value: summary.present },
                { label: 'Absent Today', value: summary.absent },
                { label: 'Late Today', value: summary.late },
                { label: 'Attendance Percentage', value: `${summary.percentage}%` },
            ]} />

            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                    <select value={sessionId} onChange={(event) => setSessionId(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
                        <option value="">Academic session</option>
                        {metadata.sessions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                    <select value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(''); }} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
                        <option value="">Class</option>
                        {metadata.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                    <select value={sectionId} onChange={(event) => setSectionId(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm" disabled={!classId}>
                        <option value="">Section</option>
                        {sections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                    <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm" />
                    <select value={periodId} onChange={(event) => setPeriodId(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
                        <option value="">Daily / All periods</option>
                        {metadata.periods.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => markAll('present')} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">Mark All Present</button>
                    <button onClick={() => markAll('absent')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">Mark All Absent</button>
                    <button onClick={reset} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600"><RefreshCcw className="mr-1 inline size-4" />Reset</button>
                    <button onClick={save} disabled={!rows.length} className="ml-auto rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save className="mr-1 inline size-4" />Save Attendance</button>
                </div>
            </section>

            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {loading ? (
                    <div className="h-48 animate-pulse bg-slate-50" />
                ) : rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[920px] text-left">
                            <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                                <tr><th className="px-4 py-3">Roll</th><th className="px-4 py-3">Admission</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Class</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Check-in</th><th className="px-4 py-3">Remarks</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.map((row) => (
                                    <tr key={row.id} className="text-sm">
                                        <td className="px-4 py-3">{row.roll_number}</td>
                                        <td className="px-4 py-3">{row.admission_number}</td>
                                        <td className="px-4 py-3 font-medium text-slate-900">{row.full_name}</td>
                                        <td className="px-4 py-3 text-slate-600">{row.class_name} · {row.section_name}</td>
                                        <td className="px-4 py-3">
                                            <select
                                                value={row.attendance?.status ?? 'present'}
                                                onChange={(event) => updateRow(row.id, 'status', event.target.value)}
                                                className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${statusStyles[row.attendance?.status ?? 'present']}`}
                                            >
                                                <option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="leave">Leave</option>
                                            </select>
                                        </td>
                                        <td className="px-4 py-3"><input type="time" value={row.attendance?.check_in_time ?? ''} onChange={(event) => updateRow(row.id, 'check_in_time', event.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs" /></td>
                                        <td className="px-4 py-3"><input value={row.attendance?.remarks ?? ''} onChange={(event) => updateRow(row.id, 'remarks', event.target.value)} placeholder="Optional" className="h-9 w-44 rounded-lg border border-slate-200 px-2 text-xs" /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="p-10 text-center text-sm text-slate-500">Select a session, class, and section to load enrolled students.</div>
                )}
            </section>
        </WorkspaceLayout>
    );
}

export function TeacherAttendancePage() {
    const [date, setDate] = useState(today());
    const [department, setDepartment] = useState('');
    const [rows, setRows] = useState<TeacherRow[]>([]);
    const [summary, setSummary] = useState({ total: 0, present: 0, absent: 0, late: 0, half_day: 0, leave: 0, percentage: 0 });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [toast, setToast] = useState<string | null>(null);

    async function loadAttendance() {
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get('/api/institution/attendance/teachers', {
                params: { attendance_date: date, department: department || undefined },
            });
            setRows(data.teachers);
            setSummary(data.summary);
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to load teacher attendance.'));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadAttendance();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [date, department]);

    function updateRow(id: number, field: 'status' | 'check_in_time' | 'check_out_time' | 'remarks', value: string) {
        setRows((current) => current.map((row) => row.id === id
            ? {
                ...row,
                attendance: {
                    status: row.attendance?.status ?? 'present',
                    check_in_time: row.attendance?.check_in_time ?? null,
                    check_out_time: row.attendance?.check_out_time ?? null,
                    working_minutes: row.attendance?.working_minutes ?? null,
                    remarks: row.attendance?.remarks ?? null,
                    [field]: value,
                },
            }
            : row));
    }

    function markAll(status: 'present' | 'absent') {
        setRows((current) => current.map((row) => ({
            ...row,
            attendance: {
                status,
                check_in_time: row.attendance?.check_in_time ?? null,
                check_out_time: row.attendance?.check_out_time ?? null,
                working_minutes: row.attendance?.working_minutes ?? null,
                remarks: row.attendance?.remarks ?? null,
            },
        })));
    }

    async function save() {
        setError(null);
        setToast(null);
        try {
            await api.post('/api/institution/attendance/teachers', {
                attendance_date: date,
                records: rows.map((row) => ({
                    teacher_id: row.id,
                    status: row.attendance?.status ?? 'present',
                    check_in_time: row.attendance?.check_in_time || null,
                    check_out_time: row.attendance?.check_out_time || null,
                    remarks: row.attendance?.remarks || null,
                })),
            });
            setToast('Teacher attendance saved successfully.');
            await loadAttendance();
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to save teacher attendance.'));
        }
    }

    const departments = useMemo(() => Array.from(new Set(rows.map((row) => row.department).filter(Boolean))) as string[], [rows]);

    return (
        <WorkspaceLayout audience="institution" title="Teacher Attendance" subtitle="Record check-in, check-out, and daily teacher attendance.">
            {error && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
            {toast && <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{toast}</div>}
            <MetricCards items={[
                { label: 'Total Teachers', value: summary.total },
                { label: 'Present Today', value: summary.present },
                { label: 'Absent Today', value: summary.absent },
                { label: 'Late Today', value: summary.late },
                { label: 'Attendance Percentage', value: `${summary.percentage}%` },
            ]} />
            <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid gap-3 md:grid-cols-3">
                    <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm" />
                    <select value={department} onChange={(event) => setDepartment(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm">
                        <option value="">All departments</option>
                        {departments.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => markAll('present')} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Mark All Present</button>
                    <button onClick={() => markAll('absent')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">Mark All Absent</button>
                    <button onClick={save} disabled={!rows.length} className="ml-auto rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save className="mr-1 inline size-4" />Save Attendance</button>
                </div>
            </section>
            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {loading ? <div className="h-48 animate-pulse bg-slate-50" /> : rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1050px] text-left">
                            <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                                <tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Teacher</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Check-in</th><th className="px-4 py-3">Check-out</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Remarks</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.map((row) => (
                                    <tr key={row.id} className="text-sm">
                                        <td className="px-4 py-3">{row.employee_id}</td>
                                        <td className="px-4 py-3 font-medium text-slate-900">{row.full_name}</td>
                                        <td className="px-4 py-3 text-slate-600">{row.department || '—'} · {row.designation || '—'}</td>
                                        <td className="px-4 py-3"><input type="time" value={row.attendance?.check_in_time ?? ''} onChange={(event) => updateRow(row.id, 'check_in_time', event.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs" /></td>
                                        <td className="px-4 py-3"><input type="time" value={row.attendance?.check_out_time ?? ''} onChange={(event) => updateRow(row.id, 'check_out_time', event.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs" /></td>
                                        <td className="px-4 py-3">
                                            <select value={row.attendance?.status ?? 'present'} onChange={(event) => updateRow(row.id, 'status', event.target.value)} className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${statusStyles[row.attendance?.status ?? 'present']}`}>
                                                <option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="half_day">Half Day</option><option value="leave">Leave</option>
                                            </select>
                                        </td>
                                        <td className="px-4 py-3"><input value={row.attendance?.remarks ?? ''} onChange={(event) => updateRow(row.id, 'remarks', event.target.value)} placeholder="Optional" className="h-9 w-44 rounded-lg border border-slate-200 px-2 text-xs" /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <div className="p-10 text-center text-sm text-slate-500">No active teachers were found.</div>}
            </section>
        </WorkspaceLayout>
    );
}

export function AttendanceReportsPage() {
    const { metadata } = useMetadata();
    const [reportType, setReportType] = useState('student');
    const [sessionId, setSessionId] = useState('');
    const [classId, setClassId] = useState('');
    const [sectionId, setSectionId] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [status, setStatus] = useState('');
    const [report, setReport] = useState<{ summary: Record<string, number>; rows: Array<Record<string, unknown>>; trends: Array<{ month: string; present: number; absent: number }> } | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function applyFilters() {
        setError(null);
        try {
            const { data } = await api.get('/api/institution/attendance/reports', {
                params: {
                    report_type: reportType,
                    academic_session_id: sessionId || undefined,
                    class_id: classId || undefined,
                    section_id: sectionId || undefined,
                    start_date: startDate || undefined,
                    end_date: endDate || undefined,
                    status: status || undefined,
                },
            });
            setReport(data);
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to load attendance reports.'));
        }
    }

    useEffect(() => {
        void applyFilters();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function resetFilters() {
        setReportType('student');
        setSessionId('');
        setClassId('');
        setSectionId('');
        setStartDate('');
        setEndDate('');
        setStatus('');
    }

    const exportUrl = useMemo(() => {
        const params = new URLSearchParams({
            report_type: reportType,
            format: 'csv',
        });
        if (startDate) params.set('start_date', startDate);
        if (endDate) params.set('end_date', endDate);
        if (classId) params.set('class_id', classId);
        if (sectionId) params.set('section_id', sectionId);
        return `/api/institution/attendance/export?${params.toString()}`;
    }, [reportType, startDate, endDate, classId, sectionId]);

    return (
        <WorkspaceLayout audience="institution" title="Attendance Reports" subtitle="Analyze attendance records and export institution reports.">
            {error && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <select value={reportType} onChange={(event) => setReportType(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm"><option value="student">Student</option><option value="teacher">Teacher</option></select>
                    {reportType === 'student' && <select value={sessionId} onChange={(event) => setSessionId(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm"><option value="">Academic session</option>{metadata.sessions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
                    {reportType === 'student' && <select value={classId} onChange={(event) => { setClassId(event.target.value); setSectionId(''); }} className="h-11 rounded-xl border border-slate-200 px-3 text-sm"><option value="">Class</option>{metadata.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
                    {reportType === 'student' && <select value={sectionId} onChange={(event) => setSectionId(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm"><option value="">Section</option>{metadata.sections.filter((item) => !classId || String(item.academic_class_id) === classId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
                    <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm" />
                    <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3 text-sm" />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={applyFilters} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"><Search className="mr-1 inline size-4" />Apply Filters</button>
                    <button onClick={resetFilters} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600">Reset Filters</button>
                    <a href={exportUrl} className="ml-auto rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"><Download className="mr-1 inline size-4" />Excel / CSV</a>
                    <button onClick={() => window.open(`/api/institution/attendance/export?format=pdf&report_type=${reportType}`, '_blank')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"><Printer className="mr-1 inline size-4" />PDF / Print</button>
                </div>
            </section>
            {report && (
                <>
                    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <MetricCards items={[
                            { label: 'Working Days', value: report.summary.working_days ?? 0 },
                            { label: 'Average Attendance', value: `${Number(report.summary.average_attendance ?? 0).toFixed(1)}%` },
                            { label: 'Total Absences', value: report.summary.total_absences ?? 0 },
                            { label: 'Late Arrivals', value: report.summary.total_late ?? 0 },
                        ]} />
                    </div>
                    <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left">
                                    <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                                        <tr>{report.rows[0] && Object.keys(report.rows[0]).map((heading) => <th key={heading} className="px-4 py-3">{heading.replaceAll('_', ' ')}</th>)}</tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {report.rows.map((row, index) => (
                                            <tr key={index} className="text-sm">{Object.values(row).map((value, valueIndex) => <td key={valueIndex} className="px-4 py-3">{typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value ?? '—')}</td>)}</tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {!report.rows.length && <div className="p-10 text-center text-sm text-slate-500">No attendance records match these filters.</div>}
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-5">
                            <h2 className="text-sm font-semibold text-slate-900">Attendance trend</h2>
                            <div className="mt-4 h-72">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={report.trends}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                        <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                                        <YAxis tick={{ fontSize: 12 }} />
                                        <Tooltip />
                                        <Legend />
                                        <Bar dataKey="present" fill="#2563eb" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="absent" fill="#e11d48" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    </section>
                </>
            )}
        </WorkspaceLayout>
    );
}

export function AttendanceSettingsPage() {
    const [setting, setSetting] = useState<Record<string, unknown> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [toast, setToast] = useState<string | null>(null);

    useEffect(() => {
        api.get<{ data: Record<string, unknown> }>('/api/institution/attendance/settings')
            .then(({ data }) => setSetting(data.data))
            .catch((requestError: unknown) => setError(getErrorMessage(requestError, 'Unable to load attendance settings.')));
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setToast(null);
        try {
            const { data } = await api.put<{ data: Record<string, unknown> }>('/api/institution/attendance/settings', setting);
            setSetting(data.data);
            setToast('Attendance settings saved.');
        } catch (requestError: unknown) {
            setError(getErrorMessage(requestError, 'Unable to save attendance settings.'));
        }
    }

    function update(field: string, value: unknown) {
        setSetting((current) => current ? { ...current, [field]: value } : current);
    }

    return (
        <WorkspaceLayout audience="institution" title="Attendance Settings" subtitle="Configure institution-specific attendance rules.">
            {error && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
            {toast && <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{toast}</div>}
            {setting ? (
                <form onSubmit={submit} className="max-w-4xl rounded-2xl border border-slate-200 bg-white p-6">
                    <div className="mb-6 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Settings className="size-5" /></span><h2 className="text-sm font-semibold">Attendance configuration</h2></div>
                    <div className="grid gap-5 md:grid-cols-2">
                        <label className="text-sm font-medium text-slate-700">Default method
                            <select value={String(setting.default_method)} onChange={(event) => update('default_method', event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3"><option value="daily">Daily</option><option value="period-wise">Period-wise</option></select>
                        </label>
                        <label className="text-sm font-medium text-slate-700">Low attendance threshold (%)
                            <input type="number" min="1" max="100" value={Number(setting.student_low_attendance_threshold)} onChange={(event) => update('student_low_attendance_threshold', Number(event.target.value))} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                        <label className="text-sm font-medium text-slate-700">Late grace period (minutes)
                            <input type="number" min="0" max="180" value={Number(setting.late_grace_minutes)} onChange={(event) => update('late_grace_minutes', Number(event.target.value))} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                        <label className="text-sm font-medium text-slate-700">Teacher check-in time
                            <input type="time" value={String(setting.teacher_check_in_time ?? '')} onChange={(event) => update('teacher_check_in_time', event.target.value || null)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                        <label className="text-sm font-medium text-slate-700">Teacher check-out time
                            <input type="time" value={String(setting.teacher_check_out_time ?? '')} onChange={(event) => update('teacher_check_out_time', event.target.value || null)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                        <label className="text-sm font-medium text-slate-700">School opening time
                            <input type="time" value={String(setting.school_opening_time ?? '')} onChange={(event) => update('school_opening_time', event.target.value || null)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                        <label className="text-sm font-medium text-slate-700">School closing time
                            <input type="time" value={String(setting.school_closing_time ?? '')} onChange={(event) => update('school_closing_time', event.target.value || null)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3" />
                        </label>
                    </div>
                    <div className="mt-6 grid gap-3 sm:grid-cols-3">
                        {[
                            ['allow_editing', 'Allow attendance editing'],
                            ['require_absent_remarks', 'Require absent remarks'],
                            ['enable_check_in_out', 'Enable check-in / check-out'],
                        ].map(([field, label]) => (
                            <label key={field} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
                                <input type="checkbox" checked={Boolean(setting[field])} onChange={(event) => update(field, event.target.checked)} className="size-4" />
                                {label}
                            </label>
                        ))}
                    </div>
                    <button type="submit" className="mt-6 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">Save Settings</button>
                </form>
            ) : <div className="h-64 animate-pulse rounded-2xl bg-white" />}
        </WorkspaceLayout>
    );
}
