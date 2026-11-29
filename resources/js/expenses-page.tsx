import { FormEvent, useEffect, useState } from 'react';
import { MoreHorizontal, Plus } from 'lucide-react';
import { api, getErrorMessage } from './api';

interface Category { id: number; name: string }
interface ExpenseRow {
    id: number;
    number: string;
    title: string;
    description: string | null;
    amount: number;
    spent_on: string;
    payment_method: string;
    vendor: string | null;
    reference_number: string | null;
    receipt_path: string | null;
    status: string;
    remarks: string | null;
    category?: { name: string } | null;
    recorder?: { name: string } | null;
    approver?: { name: string } | null;
    expense_category_id: number | null;
}
interface Page { data: ExpenseRow[]; current_page: number; last_page: number; total: number; from: number | null; to: number | null }
interface Summary { currency: string; total: number; today: number; month: number; year: number; pending: number }
interface Report { from: string; to: string; paid_total: number; pending_total: number; income_total: number; net: number; categories: Array<{ name: string; amount: number }> }

const empty = { title: '', expense_category_id: '', description: '', amount: '', spent_on: '', payment_method: 'cash', vendor: '', reference_number: '', remarks: '' };

export function ExpensesPage() {
    const [summary, setSummary] = useState<Summary | null>(null);
    const [categories, setCategories] = useState<Category[]>([]);
    const [page, setPage] = useState<Page | null>(null);
    const [search, setSearch] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [status, setStatus] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [current, setCurrent] = useState(1);
    const [menu, setMenu] = useState<number | null>(null);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<ExpenseRow | null>(null);
    const [viewing, setViewing] = useState<ExpenseRow | null>(null);
    const [form, setForm] = useState(empty);
    const [receipt, setReceipt] = useState<File | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [report, setReport] = useState<Report | null>(null);
    const [period, setPeriod] = useState('month');
    const money = (value: number) => `${summary?.currency ?? 'NPR'} ${value.toLocaleString()}`;

    function load() {
        const params = { page: current, per_page: 10, search, expense_category_id: categoryId, status, from, to };
        api.get<Page>('/api/institution/expenses', { params }).then(({ data }) => setPage(data)).catch((reason: unknown) => setError(getErrorMessage(reason)));
        api.get<{ data: Summary }>('/api/institution/expenses/summary').then(({ data }) => setSummary(data.data));
        api.get<{ data: Report }>('/api/institution/expenses/reports', { params: { period } }).then(({ data }) => setReport(data.data));
    }

    useEffect(() => {
        api.get<{ data: Category[] }>('/api/institution/expenses/categories').then(({ data }) => setCategories(data.data));
    }, []);

    useEffect(() => { load(); }, [current, search, categoryId, status, from, to, period]);

    function openCreate() {
        setEditing(null);
        setForm(empty);
        setReceipt(null);
        setOpen(true);
    }

    function openEdit(row: ExpenseRow) {
        setEditing(row);
        setForm({
            title: row.title,
            expense_category_id: String(row.expense_category_id ?? ''),
            description: row.description ?? '',
            amount: String(row.amount),
            spent_on: row.spent_on.slice(0, 10),
            payment_method: row.payment_method,
            vendor: row.vendor ?? '',
            reference_number: row.reference_number ?? '',
            remarks: row.remarks ?? '',
        });
        setReceipt(null);
        setOpen(true);
        setMenu(null);
    }

    async function save(event: FormEvent) {
        event.preventDefault();
        const body = new FormData();
        Object.entries(form).forEach(([key, value]) => body.append(key, value));
        if (receipt) body.append('receipt', receipt);
        try {
            if (editing) {
                body.append('_method', 'PATCH');
                await api.post(`/api/institution/expenses/${editing.id}`, body);
            } else {
                await api.post('/api/institution/expenses', body);
            }
            setOpen(false);
            setNotice(editing ? 'Expense updated.' : 'Expense recorded and waiting for approval.');
            load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason));
        }
    }

    async function act(row: ExpenseRow, action: 'approve' | 'reject' | 'pay') {
        setMenu(null);
        try {
            await api.post(`/api/institution/expenses/${row.id}/${action}`);
            setNotice(action === 'pay' ? 'Expense marked paid and posted to the ledger.' : `Expense ${action}d.`);
            load();
        } catch (reason: unknown) {
            setError(getErrorMessage(reason));
        }
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900">Expenses</h1>
                    <p className="mt-1 text-sm text-slate-500">Record school spending, attach bills, and approve payments before they reach the ledger.</p>
                </div>
                <button type="button" onClick={openCreate} className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"><Plus className="size-4" /> Add expense</button>
            </div>
            {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {[
                    ['Total expenses', summary?.total],
                    ["Today's expenses", summary?.today],
                    ['Monthly expenses', summary?.month],
                    ['Yearly expenses', summary?.year],
                    ['Pending expenses', summary?.pending],
                ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4">
                        <p className="text-sm text-slate-500">{label}</p>
                        <p className="mt-2 text-xl font-semibold text-slate-900">{money(Number(value ?? 0))}</p>
                    </div>
                ))}
            </div>
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-500">Search</span><input value={search} onChange={(event) => { setSearch(event.target.value); setCurrent(1); }} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder="Title, number, vendor" /></label>
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-500">Category</span><select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setCurrent(1); }} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"><option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-500">Status</span><select value={status} onChange={(event) => { setStatus(event.target.value); setCurrent(1); }} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option><option value="rejected">Rejected</option></select></label>
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-500">From</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setCurrent(1); }} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-500">To</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setCurrent(1); }} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 font-medium">Expense</th><th className="px-4 py-3 font-medium">Category</th><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 text-right font-medium">Actions</th></tr></thead>
                    <tbody>
                        {(page?.data ?? []).length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No expenses match these filters.</td></tr>}
                        {(page?.data ?? []).map((row) => (
                            <tr key={row.id} className="border-t border-slate-100">
                                <td className="px-4 py-3"><p className="font-medium text-slate-900">{row.title}</p><p className="text-xs text-slate-500">{row.number} · {row.vendor || 'No vendor'}</p></td>
                                <td className="px-4 py-3">{row.category?.name ?? '—'}</td>
                                <td className="px-4 py-3">{row.spent_on.slice(0, 10)}</td>
                                <td className="px-4 py-3 font-medium">{money(row.amount)}</td>
                                <td className="px-4 py-3 capitalize">{row.status}</td>
                                <td className="relative px-4 py-3 text-right">
                                    <button type="button" aria-label="Expense actions" onClick={() => setMenu(menu === row.id ? null : row.id)} className="rounded-lg p-2 hover:bg-slate-100"><MoreHorizontal className="size-4" /></button>
                                    {menu === row.id && (
                                        <div className="absolute right-4 z-10 w-40 rounded-xl border border-slate-200 bg-white p-1 text-left shadow-lg">
                                            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50" onClick={() => { setViewing(row); setMenu(null); }}>View</button>
                                            {row.status !== 'paid' && <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50" onClick={() => openEdit(row)}>Edit</button>}
                                            {row.status === 'pending' && <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50" onClick={() => void act(row, 'approve')}>Approve</button>}
                                            {row.status === 'approved' && <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50" onClick={() => void act(row, 'pay')}>Mark paid</button>}
                                            {row.status !== 'paid' && row.status !== 'rejected' && <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-rose-700 hover:bg-rose-50" onClick={() => void act(row, 'reject')}>Reject</button>}
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
                    <p>Showing {page?.from ?? 0}–{page?.to ?? 0} of {page?.total ?? 0}</p>
                    <div className="flex gap-2">
                        <button type="button" disabled={current <= 1} onClick={() => setCurrent((value) => value - 1)} className="h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Previous</button>
                        <button type="button" disabled={current >= (page?.last_page ?? 1)} onClick={() => setCurrent((value) => value + 1)} className="h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-40">Next</button>
                    </div>
                </div>
            </div>
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="font-semibold text-slate-900">Expense reports</h2>
                        <p className="text-sm text-slate-500">{report ? `${report.from} to ${report.to}` : 'Daily, monthly, and yearly spending.'}</p>
                    </div>
                    <div className="flex gap-2">
                        <select value={period} onChange={(event) => setPeriod(event.target.value)} className="h-10 rounded-lg border border-slate-200 px-3 text-sm"><option value="day">Daily</option><option value="month">Monthly</option><option value="year">Yearly</option></select>
                        <button type="button" onClick={() => window.print()} className="h-10 rounded-lg border border-slate-200 px-3 text-sm">Print</button>
                        <a href={`/api/institution/expenses/export?from=${report?.from ?? ''}&to=${report?.to ?? ''}`} className="inline-flex h-10 items-center rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white">Export CSV</a>
                    </div>
                </div>
                {report && (
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <div className="space-y-2 text-sm">
                            <p className="flex justify-between"><span>Paid expenses</span><span className="font-medium">{money(report.paid_total)}</span></p>
                            <p className="flex justify-between"><span>Pending expenses</span><span className="font-medium">{money(report.pending_total)}</span></p>
                            <p className="flex justify-between"><span>Fee income</span><span className="font-medium">{money(report.income_total)}</span></p>
                            <p className="flex justify-between border-t border-slate-100 pt-2"><span>Income versus expenses</span><span className="font-semibold">{money(report.net)}</span></p>
                        </div>
                        <div className="divide-y divide-slate-100 text-sm">
                            {report.categories.map((item) => <p key={item.name} className="flex justify-between py-1.5"><span>{item.name}</span><span>{money(item.amount)}</span></p>)}
                        </div>
                    </div>
                )}
            </section>
            {open && (
                <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center">
                    <form onSubmit={save} className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
                        <div className="border-b border-slate-200 px-5 py-4"><h2 className="text-lg font-semibold">{editing ? 'Edit expense' : 'Add expense'}</h2></div>
                        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
                            <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-slate-600">Title</span><input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Category</span><select required value={form.expense_category_id} onChange={(event) => setForm({ ...form, expense_category_id: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"><option value="">Select</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Amount</span><input required type="number" min={1} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Date</span><input required type="date" value={form.spent_on} onChange={(event) => setForm({ ...form, spent_on: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Payment method</span><select value={form.payment_method} onChange={(event) => setForm({ ...form, payment_method: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"><option value="cash">Cash</option><option value="bank">Bank</option><option value="cheque">Cheque</option><option value="online">Online</option></select></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Paid to</span><input value={form.vendor} onChange={(event) => setForm({ ...form, vendor: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600">Reference number</span><input value={form.reference_number} onChange={(event) => setForm({ ...form, reference_number: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-slate-600">Description</span><textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" rows={2} /></label>
                            <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-slate-600">Remarks</span><input value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" /></label>
                            <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-slate-600">Receipt or bill</span><input type="file" accept="image/*,.pdf" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} className="block w-full text-sm" /></label>
                        </div>
                        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm">Cancel</button>
                            <button type="submit" className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white">Save</button>
                        </div>
                    </form>
                </div>
            )}
            {viewing && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <div className="w-full max-w-lg rounded-2xl bg-white p-5">
                        <h2 className="text-lg font-semibold">{viewing.title}</h2>
                        <dl className="mt-3 space-y-2 text-sm">
                            <div className="flex justify-between"><dt className="text-slate-500">Number</dt><dd>{viewing.number}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">Category</dt><dd>{viewing.category?.name ?? '—'}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">Amount</dt><dd>{money(viewing.amount)}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">Recorded by</dt><dd>{viewing.recorder?.name ?? '—'}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">Approved by</dt><dd>{viewing.approver?.name ?? '—'}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd className="capitalize">{viewing.status}</dd></div>
                        </dl>
                        <p className="mt-3 text-sm text-slate-600">{viewing.description || viewing.remarks || 'No note recorded.'}</p>
                        {viewing.receipt_path && <a className="mt-3 inline-block text-sm font-medium text-blue-700" href={`/api/institution/expenses/${viewing.id}/receipt`} target="_blank" rel="noreferrer">Open receipt</a>}
                        <div className="mt-4 flex justify-end"><button type="button" onClick={() => setViewing(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm">Close</button></div>
                    </div>
                </div>
            )}
        </div>
    );
}
