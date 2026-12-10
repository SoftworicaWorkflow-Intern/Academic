import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { LoaderCircle, MoreHorizontal } from "lucide-react";
import { createPortal } from "react-dom";
import { api as http, getWorkspaceUser } from "./api";
import { useSearchParams } from "react-router-dom";

function toInstitution(path: string): string {
  if (path.startsWith("/api/")) {
    return path;
  }
  return `/api/institution${path.startsWith("/") ? path : `/${path}`}`;
}

const api = {
  get: (path: string, config?: object) => http.get(toInstitution(path), config),
  post: (path: string, data?: unknown, config?: object) => http.post(toInstitution(path), data, config),
  patch: (path: string, data?: unknown, config?: object) => http.patch(toInstitution(path), data, config),
  delete: (path: string, config?: object) => http.delete(toInstitution(path), config),
};

function asRows(payload: unknown): AnyRow[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)) {
    return (payload as { data: AnyRow[] }).data;
  }
  return [];
}

type AnyRow = Record<string, any>;

function Field({ label, children, required = false, error }: { label: string; children: React.ReactNode; required?: boolean; error?: string }) {
  return <label className="block min-w-0 text-sm"><span className="mb-1.5 block font-medium text-slate-700">{label}{required && <span className="ml-1 text-rose-600" aria-label="required">*</span>}</span>{children}{error && <span role="alert" className="mt-1 block text-xs text-rose-700">{error}</span>}</label>;
}
const inputCls = "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500";
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`${inputCls} ${props.className ?? ""}`} />; }
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) { return <select {...props} className={`${inputCls} ${props.className ?? ""}`} />; }
function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea {...props} className={`${inputCls} ${props.className ?? ""}`} />; }
function RowActions({ items }: { items: Array<{ label: string; onClick: () => void; danger?: boolean }> }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) {
        return;
      }

      const bounds = trigger.getBoundingClientRect();
      const menuHeight = items.length * 36 + 8;
      const top = bounds.bottom + menuHeight <= window.innerHeight - 8
        ? bounds.bottom
        : Math.max(8, bounds.top - menuHeight);

      setPosition({
        top,
        left: Math.max(8, Math.min(bounds.right - 160, window.innerWidth - 168)),
      });
    };
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    updatePosition();
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [items.length, open]);

  return (
    <div className="inline-block text-left">
      <button ref={triggerRef} type="button" aria-label="Actions" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        <MoreHorizontal className="size-4" />
      </button>
      {open && position && createPortal(
        <div ref={menuRef} className="fixed z-[100] w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-lg" style={position}>
          {items.map((item) => (
            <button key={item.label} type="button" className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${item.danger ? "text-rose-700 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-50"}`} onClick={() => { setOpen(false); item.onClick(); }}>
              {item.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
function Btn({ children, tone = "primary", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "ghost" | "danger" }) {
  const cls = tone === "primary" ? "bg-blue-700 text-white hover:bg-blue-800" : tone === "danger" ? "bg-rose-600 text-white hover:bg-rose-700" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";
  return <button {...props} className={`rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50 ${cls} ${props.className ?? ""}`}>{children}</button>;
}
function Modal({ open, title, onClose, children, footer, className }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; className?: string }) {
  if (!open) return null;
  const hasFooter = footer !== undefined;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"><div className={`max-h-[92vh] w-full ${className ?? "max-w-5xl"} rounded-2xl bg-white shadow-xl ${hasFooter ? "flex flex-col overflow-hidden" : "overflow-auto p-5"}`}><div className={`flex shrink-0 items-center justify-between gap-3 ${hasFooter ? "border-b border-slate-200 px-5 py-4" : "mb-4"}`}><h3 className="text-lg font-semibold text-slate-900">{title}</h3><button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">✕</button></div>{hasFooter ? <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div> : children}{hasFooter && <div className="shrink-0 border-t border-slate-200 bg-white px-5 py-4">{footer}</div>}</div></div>;
}
function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="text-base font-semibold text-slate-900">{title}</h3>{action}</div>{children}</section>;
}
function Table({ cols, rows }: { cols: string[]; rows: React.ReactNode[][] }) {
  return <div className="overflow-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b border-slate-200 text-slate-500">{cols.map(c => <th key={c} className="px-2 py-2 font-medium whitespace-nowrap">{c}</th>)}</tr></thead><tbody>{rows.length ? rows.map((r, i) => <tr key={i} className="border-b border-slate-100 align-top">{r.map((c, j) => <td key={j} className="px-2 py-2">{c}</td>)}</tr>) : <tr><td className="px-2 py-6 text-center text-slate-500" colSpan={cols.length}>No records found.</td></tr>}</tbody></table></div>;
}
function Page({ title, subtitle, children, action }: { title: string; subtitle: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold text-slate-900">{title}</h1><p className="text-sm text-slate-500">{subtitle}</p></div>{action}</div>{children}</div>;
}
function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="text-sm text-slate-500">{label}</div><div className="mt-1 text-2xl font-semibold text-slate-900">{value}</div></div>;
}
const errMsg = (error: unknown): string => {
  if (axios.isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(error)) {
    const errors = error.response?.data?.errors;
    const first = errors ? Object.values(errors).flat()[0] : undefined;

    return first
      ?? error.response?.data?.message
      ?? (error.response
        ? `Academic request failed (HTTP ${error.response.status}).`
        : `Unable to reach the academic service: ${error.message}`);
  }

  return error instanceof Error ? error.message : "Unable to complete the academic request.";
};

export function AcademicSessionsPage() {
  const [rows, setRows] = useState<AnyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AnyRow | null>(null);
  const [form, setForm] = useState<any>({ name: "", code: "", starts_on: "", ends_on: "", registration_starts_on: "", registration_ends_on: "", description: "", status: "active", is_current: false });
  const load = async () => { setLoading(true); try { const res = await api.get("/academic-sessions", { params: { per_page: 100 } }); setRows(asRows(res.data)); } catch (e: any) { setMsg(errMsg(e)); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const openNew = () => { setEditing(null); setForm({ name: "", code: "", starts_on: "", ends_on: "", registration_starts_on: "", registration_ends_on: "", description: "", status: "active", is_current: false }); setOpen(true); };
  const openEdit = (r: AnyRow) => { setEditing(r); setForm({ name: r.name ?? "", code: r.code ?? "", starts_on: r.starts_on?.slice(0,10) ?? "", ends_on: r.ends_on?.slice(0,10) ?? "", registration_starts_on: r.registration_starts_on?.slice(0,10) ?? "", registration_ends_on: r.registration_ends_on?.slice(0,10) ?? "", description: r.description ?? "", status: r.status ?? "active", is_current: !!r.is_current }); setOpen(true); };
  const save = async () => { setMsg(""); try { if (editing) await api.patch(`/academic-sessions/${editing.id}`, form); else await api.post("/academic-sessions", form); setOpen(false); await load(); } catch (e: any) { setMsg(errMsg(e)); } };
  const act = async (fn: () => Promise<any>) => { setMsg(""); try { await fn(); await load(); } catch (e: any) { setMsg(errMsg(e)); } };
  return <Page title="Academic Sessions" subtitle="Create and manage academic years, set the current session, and archive old sessions." action={<Btn onClick={openNew}>+ Add Academic Session</Btn>}>
    {msg && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{msg}</div>}
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Total Academic Sessions" value={rows.length} /><Stat label="Active Sessions" value={rows.filter(r => r.status === "active" || r.is_current).length} /><Stat label="Upcoming Sessions" value={rows.filter(r => r.status === "upcoming").length} /><Stat label="Completed Sessions" value={rows.filter(r => r.status === "completed" || r.status === "archived").length} /></div>
    <Card title="Academic Sessions">{loading ? <div className="text-sm text-slate-500">Loading...</div> : <Table cols={["Session Name","Start Date","End Date","Total Classes","Total Students","Status","Actions"]} rows={rows.map(r => [
      r.name, r.starts_on?.slice(0,10) || "-", r.ends_on?.slice(0,10) || "-", String(r.school_classes_count ?? 0), String(r.student_enrollments_count ?? 0), <span className={`rounded-full px-2 py-1 text-xs ${r.is_current || r.status==="active"?"bg-emerald-50 text-emerald-700":r.status==="archived"||r.status==="completed"?"bg-slate-100 text-slate-700":"bg-amber-50 text-amber-700"}`}>{r.is_current ? "Current" : r.status}</span>,
      <RowActions items={[{ label: "Edit", onClick: () => openEdit(r) }, ...(!r.is_current && r.status!=="archived" ? [{ label: "Set Current", onClick: () => act(() => api.post(`/academic-sessions/${r.id}/set-current`)) }] : []), ...(r.status!=="archived" ? [{ label: "Archive", onClick: () => act(() => api.post(`/academic-sessions/${r.id}/archive`)), danger: true }] : [])]} />
    ])} />}</Card>
    <Modal open={open} title={editing ? "Edit Academic Session" : "Add Academic Session"} onClose={() => setOpen(false)}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Session Name"><Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} /></Field>
        <Field label="Session Code"><Input value={form.code} onChange={e=>setForm({...form,code:e.target.value})} /></Field>
        <Field label="Start Date"><Input type="date" value={form.starts_on} onChange={e=>setForm({...form,starts_on:e.target.value})} /></Field>
        <Field label="End Date"><Input type="date" value={form.ends_on} onChange={e=>setForm({...form,ends_on:e.target.value})} /></Field>
        <Field label="Registration Start"><Input type="date" value={form.registration_starts_on} onChange={e=>setForm({...form,registration_starts_on:e.target.value})} /></Field>
        <Field label="Registration End"><Input type="date" value={form.registration_ends_on} onChange={e=>setForm({...form,registration_ends_on:e.target.value})} /></Field>
        <Field label="Status"><Select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="upcoming">Upcoming</option><option value="active">Active</option><option value="completed">Completed</option><option value="archived">Archived</option></Select></Field>
        <label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" checked={form.is_current} onChange={e=>setForm({...form,is_current:e.target.checked})} /> Set as current session</label>
        <div className="md:col-span-2"><Field label="Description"><Textarea rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} /></Field></div>
      </div>
      <div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setOpen(false)}>Cancel</Btn><Btn onClick={save}>Save Session</Btn></div>
    </Modal>
  </Page>;
}

export function ClassesSectionsPage() {
  const [classes, setClasses] = useState<AnyRow[]>([]);
  const [sessions, setSessions] = useState<AnyRow[]>([]);
  const [teachers, setTeachers] = useState<AnyRow[]>([]);
  const [enrollments, setEnrollments] = useState<AnyRow[]>([]);
  const [msg, setMsg] = useState("");
  const [classOpen, setClassOpen] = useState(false); const [sectionOpen, setSectionOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<AnyRow|null>(null); const [editingSection, setEditingSection] = useState<AnyRow|null>(null);
  const [classForm, setClassForm] = useState<any>({ name:"", code:"", academic_session_id:"", level_order:"", description:"", status:"active" });
  const [sectionForm, setSectionForm] = useState<any>({ school_class_id:"", academic_session_id:"", name:"", code:"", capacity:"", teacher_id:"", room_number:"", status:"active" });
  const [filter, setFilter] = useState({ academic_session_id:"", school_class_id:"" });
  const load = async () => {
    try {
      const [c,s,t,e] = await Promise.all([api.get("/classes"), api.get("/academic-sessions"), api.get("/teachers?per_page=100"), api.get("/student-enrollments",{params:{academic_session_id:filter.academic_session_id||undefined, school_class_id:filter.school_class_id||undefined}})]);
      setClasses(asRows(c.data)); setSessions(asRows(s.data)); setTeachers(asRows(t.data)); setEnrollments(asRows(e.data));
    } catch (e:any) { setMsg(errMsg(e)); }
  };
  useEffect(() => { load(); }, [filter.academic_session_id, filter.school_class_id]);
  const saveClass = async () => { try { const payload = {...classForm, level_order: classForm.level_order===""?null:Number(classForm.level_order), academic_session_id: classForm.academic_session_id||null}; editingClass ? await api.patch(`/classes/${editingClass.id}`, payload) : await api.post("/classes", payload); setClassOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const saveSection = async () => { try { const payload = {...sectionForm, capacity: sectionForm.capacity===""?null:Number(sectionForm.capacity), teacher_id: sectionForm.teacher_id||null, academic_session_id: sectionForm.academic_session_id||null}; editingSection ? await api.patch(`/sections/${editingSection.id}`, payload) : await api.post("/sections", payload); setSectionOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const del = async (url:string) => { if(!confirm("Delete this record?")) return; try { await api.delete(url); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  return <Page title="Classes & Sections" subtitle="Manage classes, sections, capacity, class teachers, and student enrollment records." action={<div className="flex gap-2"><Btn tone="ghost" onClick={()=>{setEditingClass(null); setClassForm({name:"",code:"",academic_session_id:"",level_order:"",description:"",status:"active"}); setClassOpen(true);}}>Add Class</Btn><Btn onClick={()=>{setEditingSection(null); setSectionForm({school_class_id:"",academic_session_id:"",name:"",code:"",capacity:"",teacher_id:"",room_number:"",status:"active"}); setSectionOpen(true);}}>Add Section</Btn></div>}>
    {msg && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{msg}</div>}
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Total Classes" value={classes.length} /><Stat label="Active Classes" value={classes.filter(c=>c.status==="active").length} /><Stat label="Total Sections" value={classes.reduce((a,c)=>a+(c.sections?.length||0),0)} /><Stat label="Total Enrolled Students" value={enrollments.length} /></div>
    <Card title="Filters"><div className="grid gap-3 md:grid-cols-3"><Field label="Academic Session"><Select value={filter.academic_session_id} onChange={e=>setFilter({...filter,academic_session_id:e.target.value})}><option value="">All</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Field label="Class"><Select value={filter.school_class_id} onChange={e=>setFilter({...filter,school_class_id:e.target.value})}><option value="">All</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field><div className="flex items-end"><Btn tone="ghost" onClick={()=>setFilter({academic_session_id:"",school_class_id:""})}>Reset</Btn></div></div></Card>
    <Card title="Classes"><Table cols={["Name","Code","Session","Sections","Capacity","Status","Actions"]} rows={classes.map(c=>[c.name,c.code||"-",c.academic_session?.name||"-",String(c.sections?.length||0),String(c.sections?.reduce((a:any,s:any)=>a+(s.capacity||0),0)||0),c.status||"active",<RowActions items={[{ label: "Edit", onClick: ()=>{setEditingClass(c); setClassForm({name:c.name||"",code:c.code||"",academic_session_id:c.academic_session_id||"",level_order:c.level_order??"",description:c.description||"",status:c.status||"active"}); setClassOpen(true);} }, { label: "Delete", danger: true, onClick: ()=>del(`/classes/${c.id}`) }]} />])} /></Card>
    <Card title="Sections"><Table cols={["Section","Class","Session","Teacher","Room","Capacity","Status","Actions"]} rows={classes.flatMap((c:any)=>(c.sections||[]).map((s:any)=>[s.name,c.name,c.academic_session?.name||sessions.find(x=>x.id===s.academic_session_id)?.name||"-",s.class_teacher?.user?.name||"-",s.room_number||"-",s.capacity??"-",s.status||"active",<RowActions items={[{ label: "Edit", onClick: ()=>{setEditingSection(s); setSectionForm({school_class_id:s.school_class_id,academic_session_id:s.academic_session_id||"",name:s.name||"",code:s.code||"",capacity:s.capacity??"",teacher_id:s.teacher_id||"",room_number:s.room_number||"",status:s.status||"active"}); setSectionOpen(true);} }, { label: "Delete", danger: true, onClick: ()=>del(`/sections/${s.id}`) }]} />]))} /></Card>
    <Card title="Enrollments / Promotion Records"><Table cols={["Student","Admission No","Session","Class","Section","Roll","Status"]} rows={enrollments.map((e:any)=>[`${e.student?.first_name||""} ${e.student?.last_name||""}`.trim()||"-",e.student?.admission_number||"-",e.academic_session?.name||"-",e.school_class?.name||"-",e.section?.name||"-",e.roll_number||"-",e.status||"-"])} /></Card>
    <Modal open={classOpen} title={editingClass?"Edit Class":"Add Class"} onClose={()=>setClassOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Class Name"><Input value={classForm.name} onChange={e=>setClassForm({...classForm,name:e.target.value})} /></Field>
      <Field label="Code"><Input value={classForm.code} onChange={e=>setClassForm({...classForm,code:e.target.value})} /></Field>
      <Field label="Academic Session"><Select value={classForm.academic_session_id} onChange={e=>setClassForm({...classForm,academic_session_id:e.target.value})}><option value="">Select</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Level Order"><Input type="number" value={classForm.level_order} onChange={e=>setClassForm({...classForm,level_order:e.target.value})} /></Field>
      <Field label="Status"><Select value={classForm.status} onChange={e=>setClassForm({...classForm,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>
      <div className="md:col-span-2"><Field label="Description"><Textarea rows={3} value={classForm.description} onChange={e=>setClassForm({...classForm,description:e.target.value})} /></Field></div>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setClassOpen(false)}>Cancel</Btn><Btn onClick={saveClass}>Save</Btn></div></Modal>
    <Modal open={sectionOpen} title={editingSection?"Edit Section":"Add Section"} onClose={()=>setSectionOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Class"><Select value={sectionForm.school_class_id} onChange={e=>setSectionForm({...sectionForm,school_class_id:e.target.value})}><option value="">Select</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="Academic Session"><Select value={sectionForm.academic_session_id} onChange={e=>setSectionForm({...sectionForm,academic_session_id:e.target.value})}><option value="">Select</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Section Name"><Input value={sectionForm.name} onChange={e=>setSectionForm({...sectionForm,name:e.target.value})} /></Field>
      <Field label="Code"><Input value={sectionForm.code} onChange={e=>setSectionForm({...sectionForm,code:e.target.value})} /></Field>
      <Field label="Capacity"><Input type="number" value={sectionForm.capacity} onChange={e=>setSectionForm({...sectionForm,capacity:e.target.value})} /></Field>
      <Field label="Class Teacher"><Select value={sectionForm.teacher_id} onChange={e=>setSectionForm({...sectionForm,teacher_id:e.target.value})}><option value="">Select</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.user?.name || `${t.first_name||""} ${t.last_name||""}`.trim() || `Teacher #${t.id}`}</option>)}</Select></Field>
      <Field label="Room"><Input value={sectionForm.room_number} onChange={e=>setSectionForm({...sectionForm,room_number:e.target.value})} /></Field>
      <Field label="Status"><Select value={sectionForm.status} onChange={e=>setSectionForm({...sectionForm,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setSectionOpen(false)}>Cancel</Btn><Btn onClick={saveSection}>Save</Btn></div></Modal>
  </Page>;
}

export function SubjectsPage() {
  const [subjects, setSubjects] = useState<AnyRow[]>([]);
  const [classes, setClasses] = useState<AnyRow[]>([]);
  const [sessions, setSessions] = useState<AnyRow[]>([]);
  const [teachers, setTeachers] = useState<AnyRow[]>([]);
  const [assignments, setAssignments] = useState<AnyRow[]>([]);
  const [msg, setMsg] = useState(""); const [open,setOpen]=useState(false); const [assignOpen,setAssignOpen]=useState(false);
  const [editing,setEditing]=useState<AnyRow|null>(null);
  const [form,setForm]=useState<any>({name:"",code:"",description:"",category:"",subject_type:"compulsory",credit_hours:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0,status:"active"});
  const [assign,setAssign]=useState<any>({school_class_id:"",subject_id:"",academic_session_id:"",teacher_id:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0});
  const load = async () => { try { const [s,c,se,t,a]=await Promise.all([api.get("/subjects"),api.get("/classes"),api.get("/academic-sessions"),api.get("/teachers?per_page=100"),api.get("/class-subjects")]); setSubjects(asRows(s.data)); setClasses(asRows(c.data)); setSessions(asRows(se.data)); setTeachers(asRows(t.data)); setAssignments(asRows(a.data)); } catch(e:any){ setMsg(errMsg(e)); } };
  useEffect(()=>{load();},[]);
  const save = async ()=>{ try { const payload={...form, credit_hours:form.credit_hours===""?null:Number(form.credit_hours)}; editing?await api.patch(`/subjects/${editing.id}`,payload):await api.post("/subjects",payload); setOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const saveAssign = async ()=>{ try { await api.post("/class-subjects",{...assign, teacher_id:assign.teacher_id||null, academic_session_id:assign.academic_session_id||null}); setAssignOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const del = async (url:string)=>{ if(!confirm("Delete?")) return; try{await api.delete(url); load();}catch(e:any){setMsg(errMsg(e));}};
  return <Page title="Subjects" subtitle="Create subjects and assign them to classes, sessions, and teachers." action={<div className="flex gap-2"><Btn tone="ghost" onClick={()=>{setAssign({school_class_id:"",subject_id:"",academic_session_id:"",teacher_id:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0}); setAssignOpen(true);}}>Assign to Class</Btn><Btn onClick={()=>{setEditing(null); setForm({name:"",code:"",description:"",category:"",subject_type:"compulsory",credit_hours:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0,status:"active"}); setOpen(true);}}>Add Subject</Btn></div>}>
    {msg && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{msg}</div>}
    <Card title="Subject List"><Table cols={["Name","Code","Type","Category","Credit Hrs","Full/Pass","Practical","Status","Actions"]} rows={subjects.map(s=>[s.name,s.code,s.subject_type||"-",s.category||"-",s.credit_hours??"-",`${s.full_marks}/${s.pass_marks}`,`${s.practical_full_marks||0}/${s.practical_pass_marks||0}`,s.status||"active",<RowActions items={[{ label: "Edit", onClick: ()=>{setEditing(s); setForm({...s, credit_hours:s.credit_hours??"", description:s.description??"", category:s.category??"", status:s.status||"active"}); setOpen(true);} }, { label: "Delete", danger: true, onClick: ()=>del(`/subjects/${s.id}`) }]} />])} /></Card>
    <Card title="Class Subject Assignments"><Table cols={["Class","Subject","Session","Teacher","Marks","Actions"]} rows={assignments.map(a=>[a.school_class?.name||a.school_class_id,a.subject?.name||a.subject_id,a.academic_session?.name||a.academic_session_id||"-",a.teacher?.user?.name||"-",`${a.full_marks}/${a.pass_marks}`,<RowActions items={[{ label: "Remove", danger: true, onClick: ()=>del(`/class-subjects/${a.id}`) }]} />])} /></Card>
    <Modal open={open} title={editing?"Edit Subject":"Add Subject"} onClose={()=>setOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Subject Name"><Input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} /></Field>
      <Field label="Code"><Input value={form.code} onChange={e=>setForm({...form,code:e.target.value})} /></Field>
      <Field label="Type"><Select value={form.subject_type} onChange={e=>setForm({...form,subject_type:e.target.value})}><option value="compulsory">Compulsory</option><option value="optional">Optional</option><option value="theory">Theory</option><option value="practical">Practical</option><option value="both">Both</option></Select></Field>
      <Field label="Category"><Input value={form.category} onChange={e=>setForm({...form,category:e.target.value})} /></Field>
      <Field label="Credit Hours"><Input type="number" value={form.credit_hours} onChange={e=>setForm({...form,credit_hours:e.target.value})} /></Field>
      <Field label="Status"><Select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field>
      <Field label="Full Marks"><Input type="number" value={form.full_marks} onChange={e=>setForm({...form,full_marks:Number(e.target.value)})} /></Field>
      <Field label="Pass Marks"><Input type="number" value={form.pass_marks} onChange={e=>setForm({...form,pass_marks:Number(e.target.value)})} /></Field>
      <Field label="Practical Full"><Input type="number" value={form.practical_full_marks} onChange={e=>setForm({...form,practical_full_marks:Number(e.target.value)})} /></Field>
      <Field label="Practical Pass"><Input type="number" value={form.practical_pass_marks} onChange={e=>setForm({...form,practical_pass_marks:Number(e.target.value)})} /></Field>
      <div className="md:col-span-2"><Field label="Description"><Textarea rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} /></Field></div>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setOpen(false)}>Cancel</Btn><Btn onClick={save}>Save</Btn></div></Modal>
    <Modal open={assignOpen} title="Assign Subject to Class" onClose={()=>setAssignOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Class"><Select value={assign.school_class_id} onChange={e=>setAssign({...assign,school_class_id:e.target.value})}><option value="">Select</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="Subject"><Select value={assign.subject_id} onChange={e=>setAssign({...assign,subject_id:e.target.value})}><option value="">Select</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Session"><Select value={assign.academic_session_id} onChange={e=>setAssign({...assign,academic_session_id:e.target.value})}><option value="">Select</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Teacher"><Select value={assign.teacher_id} onChange={e=>setAssign({...assign,teacher_id:e.target.value})}><option value="">Select</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.user?.name || `Teacher #${t.id}`}</option>)}</Select></Field>
      <Field label="Full Marks"><Input type="number" value={assign.full_marks} onChange={e=>setAssign({...assign,full_marks:Number(e.target.value)})} /></Field>
      <Field label="Pass Marks"><Input type="number" value={assign.pass_marks} onChange={e=>setAssign({...assign,pass_marks:Number(e.target.value)})} /></Field>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setAssignOpen(false)}>Cancel</Btn><Btn onClick={saveAssign}>Assign</Btn></div></Modal>
  </Page>;
}

export function TimetablePage() {
  const [classes,setClasses]=useState<AnyRow[]>([]); const [sections,setSections]=useState<AnyRow[]>([]); const [sessions,setSessions]=useState<AnyRow[]>([]);
  const [subjects,setSubjects]=useState<AnyRow[]>([]); const [teachers,setTeachers]=useState<AnyRow[]>([]);
  const [periods,setPeriods]=useState<AnyRow[]>([]); const [entries,setEntries]=useState<AnyRow[]>([]); const [msg,setMsg]=useState("");
  const [pOpen,setPOpen]=useState(false); const [eOpen,setEOpen]=useState(false); const [editingP,setEditingP]=useState<AnyRow|null>(null); const [editingE,setEditingE]=useState<AnyRow|null>(null);
  const [filter,setFilter]=useState({school_class_id:"",section_id:"",academic_session_id:""});
  const [pForm,setPForm]=useState<any>({name:"",label:"",starts_at:"08:00",ends_at:"08:45",sort_order:0,is_break:false});
  const [eForm,setEForm]=useState<any>({academic_session_id:"",school_class_id:"",section_id:"",day_of_week:"monday",timetable_period_id:"",subject_id:"",teacher_id:"",room_number:"",effective_from:"",effective_to:"",status:"active"});
  const load = async () => {
    try {
      const [c,s,sub,t,p,e] = await Promise.all([api.get("/classes"),api.get("/academic-sessions"),api.get("/subjects"),api.get("/teachers?per_page=100"),api.get("/timetable-periods"),api.get("/timetable-entries",{params:filter})]);
      const classRows = asRows(c.data);
      setClasses(classRows);
      setSections(classRows.flatMap((item) => (item.sections ?? []).map((section: AnyRow) => ({ ...section, school_class_id: section.school_class_id ?? item.id }))));
      setSessions(asRows(s.data)); setSubjects(asRows(sub.data)); setTeachers(asRows(t.data)); setPeriods(asRows(p.data)); setEntries(asRows(e.data));
    } catch(e:any){ setMsg(errMsg(e)); }
  };
  useEffect(()=>{load();},[filter.school_class_id,filter.section_id,filter.academic_session_id]);
  const saveP = async ()=>{ try { editingP?await api.patch(`/timetable-periods/${editingP.id}`,pForm):await api.post("/timetable-periods",pForm); setPOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const saveE = async ()=>{ try { const payload={...eForm, subject_id:eForm.subject_id||null, teacher_id:eForm.teacher_id||null, effective_from:eForm.effective_from||null, effective_to:eForm.effective_to||null}; editingE?await api.patch(`/timetable-entries/${editingE.id}`,payload):await api.post("/timetable-entries",payload); setEOpen(false); load(); } catch(e:any){ setMsg(errMsg(e)); } };
  const del = async (url:string)=>{ if(!confirm("Delete?")) return; try{await api.delete(url); load();}catch(e:any){setMsg(errMsg(e));} };
  const days=["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
  const visibleSections = sections.filter((s:any)=>!filter.school_class_id || String(s.school_class_id)===String(filter.school_class_id));
  return <Page title="Timetable" subtitle="Define periods and assign class routines with teacher/room conflict validation." action={<div className="flex gap-2"><Btn tone="ghost" onClick={()=>{setEditingP(null); setPForm({name:"",label:"",starts_at:"08:00",ends_at:"08:45",sort_order:periods.length,is_break:false}); setPOpen(true);}}>Add Period</Btn><Btn onClick={()=>{setEditingE(null); setEForm({academic_session_id:filter.academic_session_id||"",school_class_id:filter.school_class_id||"",section_id:filter.section_id||"",day_of_week:"monday",timetable_period_id:"",subject_id:"",teacher_id:"",room_number:"",effective_from:"",effective_to:"",status:"active"}); setEOpen(true);}}>Add Entry</Btn></div>}>
    {msg && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{msg}</div>}
    <Card title="Filters"><div className="grid gap-3 md:grid-cols-4"><Field label="Session"><Select value={filter.academic_session_id} onChange={e=>setFilter({...filter,academic_session_id:e.target.value})}><option value="">All</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Field label="Class"><Select value={filter.school_class_id} onChange={e=>setFilter({...filter,school_class_id:e.target.value,section_id:""})}><option value="">All</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field><Field label="Section"><Select value={filter.section_id} onChange={e=>setFilter({...filter,section_id:e.target.value})}><option value="">All</option>{visibleSections.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><div className="flex items-end"><Btn tone="ghost" onClick={()=>setFilter({school_class_id:"",section_id:"",academic_session_id:""})}>Reset</Btn></div></div></Card>
    <Card title="Periods"><Table cols={["Order","Name","Label","Start","End","Break","Actions"]} rows={periods.map(p=>[p.sort_order,p.name,p.label||"-",p.starts_at,p.ends_at,p.is_break?"Yes":"No",<RowActions items={[{ label: "Edit", onClick: ()=>{setEditingP(p); setPForm({...p}); setPOpen(true);} }, { label: "Delete", danger: true, onClick: ()=>del(`/timetable-periods/${p.id}`) }]} />])} /></Card>
    <Card title="Timetable Entries"><Table cols={["Day","Period","Class","Section","Subject","Teacher","Room","Status","Actions"]} rows={entries.map(e=>[e.day_of_week,e.period?.name||e.timetable_period_id,e.school_class?.name||e.school_class_id,e.section?.name||"-",e.subject?.name||"Break/Free",e.teacher?.user?.name||"-",e.room_number||"-",e.status||"active",<RowActions items={[{ label: "Edit", onClick: ()=>{setEditingE(e); setEForm({academic_session_id:e.academic_session_id||"",school_class_id:e.school_class_id||"",section_id:e.section_id||"",day_of_week:e.day_of_week||"monday",timetable_period_id:e.timetable_period_id||"",subject_id:e.subject_id||"",teacher_id:e.teacher_id||"",room_number:e.room_number||"",effective_from:e.effective_from?.slice(0,10)||"",effective_to:e.effective_to?.slice(0,10)||"",status:e.status||"active"}); setEOpen(true);} }, { label: "Delete", danger: true, onClick: ()=>del(`/timetable-entries/${e.id}`) }]} />])} /></Card>
    <Modal open={pOpen} title={editingP?"Edit Period":"Add Period"} onClose={()=>setPOpen(false)}><div className="grid gap-3 md:grid-cols-2"><Field label="Name"><Input value={pForm.name} onChange={e=>setPForm({...pForm,name:e.target.value})} /></Field><Field label="Label"><Input value={pForm.label} onChange={e=>setPForm({...pForm,label:e.target.value})} /></Field><Field label="Start"><Input type="time" value={pForm.starts_at} onChange={e=>setPForm({...pForm,starts_at:e.target.value})} /></Field><Field label="End"><Input type="time" value={pForm.ends_at} onChange={e=>setPForm({...pForm,ends_at:e.target.value})} /></Field><Field label="Sort Order"><Input type="number" value={pForm.sort_order} onChange={e=>setPForm({...pForm,sort_order:Number(e.target.value)})} /></Field><label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" checked={!!pForm.is_break} onChange={e=>setPForm({...pForm,is_break:e.target.checked})} /> Break period</label></div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setPOpen(false)}>Cancel</Btn><Btn onClick={saveP}>Save</Btn></div></Modal>
    <Modal open={eOpen} title={editingE?"Edit Timetable Entry":"Add Timetable Entry"} onClose={()=>setEOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Session"><Select value={eForm.academic_session_id} onChange={e=>setEForm({...eForm,academic_session_id:e.target.value})}><option value="">Select</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Class"><Select value={eForm.school_class_id} onChange={e=>setEForm({...eForm,school_class_id:e.target.value,section_id:""})}><option value="">Select</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="Section"><Select value={eForm.section_id} onChange={e=>setEForm({...eForm,section_id:e.target.value})}><option value="">Select</option>{sections.filter((s:any)=>String(s.school_class_id)===String(eForm.school_class_id)).map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Day"><Select value={eForm.day_of_week} onChange={e=>setEForm({...eForm,day_of_week:e.target.value})}>{days.map(d=><option key={d} value={d}>{d}</option>)}</Select></Field>
      <Field label="Period"><Select value={eForm.timetable_period_id} onChange={e=>setEForm({...eForm,timetable_period_id:e.target.value})}><option value="">Select</option>{periods.map(p=><option key={p.id} value={p.id}>{p.name} ({p.starts_at}-{p.ends_at})</option>)}</Select></Field>
      <Field label="Subject"><Select value={eForm.subject_id} onChange={e=>setEForm({...eForm,subject_id:e.target.value})}><option value="">None/Break</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Teacher"><Select value={eForm.teacher_id} onChange={e=>setEForm({...eForm,teacher_id:e.target.value})}><option value="">Select</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.user?.name || `Teacher #${t.id}`}</option>)}</Select></Field>
      <Field label="Room"><Input value={eForm.room_number} onChange={e=>setEForm({...eForm,room_number:e.target.value})} /></Field>
      <Field label="Effective From"><Input type="date" value={eForm.effective_from} onChange={e=>setEForm({...eForm,effective_from:e.target.value})} /></Field>
      <Field label="Effective To"><Input type="date" value={eForm.effective_to} onChange={e=>setEForm({...eForm,effective_to:e.target.value})} /></Field>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setEOpen(false)}>Cancel</Btn><Btn onClick={saveE}>Save</Btn></div></Modal>
  </Page>;
}

export function ExaminationsPage() {
  const [exams,setExams]=useState<AnyRow[]>([]); const [classes,setClasses]=useState<AnyRow[]>([]); const [sessions,setSessions]=useState<AnyRow[]>([]); const [subjects,setSubjects]=useState<AnyRow[]>([]);
  const [subjectAssignments,setSubjectAssignments]=useState<AnyRow[]>([]);
  const [examSubjects,setExamSubjects]=useState<AnyRow[]>([]); const [selectedExam,setSelectedExam]=useState<number| "">("");
  const [searchParams]=useSearchParams();
  const requestedExamType=searchParams.get("exam_type")||"";
  const permissions=getWorkspaceUser()?.permissions||[];
  const canManageExaminations=permissions.includes("academics.manage");
  const canPublishMarks=permissions.includes("marks.publish");
  const [msg,setMsg]=useState(""); const [open,setOpen]=useState(false); const [schedOpen,setSchedOpen]=useState(false);
  const [editing,setEditing]=useState<AnyRow|null>(null);
  const [dropdownsLoading,setDropdownsLoading]=useState(false); const [saving,setSaving]=useState(false);
  const [formErrors,setFormErrors]=useState<Record<string,string>>({}); const [msgType,setMsgType]=useState<"success"|"error">("error");
  const [form,setForm]=useState<any>({name:"",code:"",exam_type:requestedExamType,school_class_id:"",academic_session_id:"",description:"",starts_on:"",ends_on:"",result_publication_on:"",status:"draft",subject_id:""});
  const [sched,setSched]=useState<any>({subject_id:"",section_id:"",exam_date:"",starts_at:"",ends_at:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0,room_number:""});
  const selectedExamRecord=exams.find((exam:any)=>Number(exam.id)===Number(selectedExam));
  const selectedExamClass=classes.find((schoolClass:any)=>Number(schoolClass.id)===Number(selectedExamRecord?.school_class_id));
  const examSections=selectedExamClass?.sections??[];
  const classAssignments=subjectAssignments.filter((assignment:any)=>Number(assignment.school_class_id)===Number(form.school_class_id));
  const formSubjects=form.school_class_id&&classAssignments.length>0
    ? subjects.filter((subject:any)=>classAssignments.some((assignment:any)=>Number(assignment.subject_id)===Number(subject.id)))
    : subjects;
  const load = async () => {
    setDropdownsLoading(true);
    try {
      const [examinationResponse, classResponse, sessionResponse, subjectResponse, assignmentResponse] = await Promise.all([
        api.get("/examinations", { params: { exam_type: requestedExamType || undefined } }),
        api.get("/classes"),
        api.get("/academic-sessions", { params: { per_page: 100 } }),
        api.get("/subjects"),
        api.get("/class-subjects"),
      ]);
      setExams(asRows(examinationResponse.data));
      setClasses(asRows(classResponse.data));
      setSessions(asRows(sessionResponse.data));
      setSubjects(asRows(subjectResponse.data));
      setSubjectAssignments(asRows(assignmentResponse.data));
    } catch (error) {
      setMsg(errMsg(error));
      setMsgType("error");
    } finally {
      setDropdownsLoading(false);
    }
  };
  const loadSched = async (id:number|string) => {
    if (!id) {
      setExamSubjects([]);
      return;
    }
    try {
      const response = await api.get(`/examinations/${id}/subjects`);
      setExamSubjects(asRows(response.data));
    } catch (error) {
      setMsg(errMsg(error));
      setMsgType("error");
    }
  };
  useEffect(()=>{load();},[requestedExamType]); useEffect(()=>{loadSched(selectedExam);},[selectedExam]);
  const updateFormField = (field:string, value:string) => {
    setForm((current:any) => ({
      ...current,
      [field]: value,
      ...(field === "school_class_id" ? { subject_id: "" } : {}),
    }));
    setFormErrors((current) => {
      const next = { ...current };
      delete next[field];
      if (field === "starts_on") delete next.ends_on;
      if (field === "ends_on") delete next.result_publication_on;
      if (field === "school_class_id") delete next.subject_id;
      return next;
    });
  };
  const validateForm = () => {
    const errors:Record<string,string> = {};
    if (!form.name.trim()) errors.name = "Enter an examination name.";
    if (!form.exam_type.trim()) errors.exam_type = "Enter a terminal or exam type.";
    if (!form.school_class_id) errors.school_class_id = "Select a class.";
    if (!editing && formSubjects.length > 0 && !form.subject_id) errors.subject_id = "Select a subject.";
    if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) {
      errors.ends_on = "The end date must be on or after the start date.";
    }
    if (form.ends_on && form.result_publication_on && form.result_publication_on < form.ends_on) {
      errors.result_publication_on = "The result publication date must be on or after the examination end date.";
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };
  const save = async (event:React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validateForm()) return;

    setSaving(true);
    setMsg("");
    let examinationCreated = false;

    try {
      const { subject_id, ...formData } = form;
      const payload = { ...formData, academic_session_id: form.academic_session_id || null };
      let savedExamination:AnyRow;

      if (editing) {
        savedExamination = (await api.patch(`/examinations/${editing.id}`, payload)).data.data;
      } else {
        const response = await api.post("/examinations", payload);
        savedExamination = response.data.data;
        examinationCreated = true;

        if (subject_id) {
          const assignment = subjectAssignments.find((item:any) => (
            Number(item.school_class_id) === Number(form.school_class_id)
            && Number(item.subject_id) === Number(subject_id)
          ));

          await api.post(`/examinations/${savedExamination.id}/subjects`, {
            school_class_id: Number(form.school_class_id),
            subject_id: Number(subject_id),
            section_id: null,
            full_marks: Number(assignment?.full_marks ?? 100),
            pass_marks: Number(assignment?.pass_marks ?? 40),
            theory_marks: Number(assignment?.full_marks ?? 100),
            practical_marks: Number(assignment?.practical_full_marks ?? 0),
            exam_date: null,
            starts_at: null,
            ends_at: null,
            room: null,
          });
        }
      }

      setOpen(false);
      setFormErrors({});
      setMsgType("success");
      setMsg(editing ? "Examination updated successfully." : "Examination created successfully.");
      void load();
    } catch (error) {
      if (examinationCreated) {
        setOpen(false);
        setMsgType("error");
        setMsg(`The examination was saved, but its subject could not be scheduled: ${errMsg(error)}`);
        void load();
      } else {
        if (axios.isAxiosError<{ errors?:Record<string,string[]> }>(error) && error.response?.data.errors) {
          setFormErrors(Object.fromEntries(Object.entries(error.response.data.errors).map(([field, messages]) => [field, messages[0]])));
        }
        setMsgType("error");
        setMsg(errMsg(error));
      }
    } finally {
      setSaving(false);
    }
  };
  const saveSched = async ()=>{ if(!selectedExam||!selectedExamRecord) return; try { await api.post(`/examinations/${selectedExam}/subjects`, {...sched, school_class_id:selectedExamRecord.school_class_id, section_id:sched.section_id||null, theory_marks:sched.full_marks, practical_marks:sched.practical_full_marks, room:sched.room_number||null, exam_date:sched.exam_date||null, starts_at:sched.starts_at||null, ends_at:sched.ends_at||null}); setSchedOpen(false); loadSched(selectedExam); } catch(e:any){ setMsg(errMsg(e)); setMsgType("error"); } };
  const act = async (fn:()=>Promise<any>)=>{ try{await fn(); load(); if(selectedExam) loadSched(selectedExam);}catch(e:any){setMsg(errMsg(e));setMsgType("error");}};
  return <Page title="Examinations" subtitle="Create exams, schedule subject papers, and manage exam workflow." action={canManageExaminations?<Btn onClick={()=>{setEditing(null); setFormErrors({}); setMsg(""); setForm({name:"",code:"",exam_type:requestedExamType,school_class_id:"",academic_session_id:"",description:"",starts_on:"",ends_on:"",result_publication_on:"",status:"draft",subject_id:""}); setOpen(true);}}>Add Examination</Btn>:undefined}>
    {msg && <div role={msgType==="success"?"status":"alert"} className={`rounded-xl border px-4 py-3 text-sm ${msgType==="success"?"border-emerald-200 bg-emerald-50 text-emerald-800":"border-rose-200 bg-rose-50 text-rose-800"}`}>{msg}</div>}
    <Card title="Exam List"><Table cols={["Name","Type","Class","Session","Dates","Status","Actions"]} rows={exams.map(e=>[e.name,e.exam_type,e.school_class?.name||e.school_class_id,e.academic_session?.name||"-",`${e.starts_on?.slice(0,10)||"-"} to ${e.ends_on?.slice(0,10)||"-"}`,e.status||"draft",(canManageExaminations||canPublishMarks?<RowActions items={[
      ...(canManageExaminations?[{ label:"Edit", onClick:()=>{setEditing(e); setFormErrors({}); setMsg(""); setForm({name:e.name||"",code:e.code||"",exam_type:e.exam_type||"",school_class_id:e.school_class_id||"",academic_session_id:e.academic_session_id||"",description:e.description||"",starts_on:e.starts_on?.slice(0,10)||"",ends_on:e.ends_on?.slice(0,10)||"",result_publication_on:e.result_publication_on?.slice(0,10)||"",status:e.status||"draft",subject_id:""}); setOpen(true);} },{ label:"Schedule", onClick:()=>setSelectedExam(e.id) },{ label:"Delete", danger:true, onClick:()=>act(async()=>{if(confirm("Delete exam?")) await api.delete(`/examinations/${e.id}`);}) }]:[]),
      ...(canPublishMarks?[{ label:"Submit", onClick:()=>act(()=>api.post(`/examinations/${e.id}/workflow`,{action:"submit"})) },{ label:"Publish", onClick:()=>act(()=>api.post(`/examinations/${e.id}/publish`)) }]:[]),
    ]} />:"-")])} /></Card>
    <Card title="Exam Subject Schedule" action={canManageExaminations?<div className="flex gap-2"><Select value={selectedExam} onChange={e=>setSelectedExam(e.target.value?Number(e.target.value):"")}><option value="">Select exam</option>{exams.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</Select>{selectedExam && <Btn onClick={()=>{setSched({subject_id:"",section_id:"",exam_date:"",starts_at:"",ends_at:"",full_marks:100,pass_marks:40,practical_full_marks:0,practical_pass_marks:0,room_number:""}); setSchedOpen(true);}}>Add Subject</Btn>}</div>:<Select value={selectedExam} onChange={e=>setSelectedExam(e.target.value?Number(e.target.value):"")}><option value="">Select exam</option>{exams.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</Select>}>
      <Table cols={["Subject","Class","Section","Date","Time","Marks","Room",...(canManageExaminations?["Actions"]:[])]} rows={examSubjects.map(s=>[s.subject?.name||s.subject_id,s.school_class?.name||selectedExamRecord?.school_class?.name||"-",s.section?.name||"All",s.exam_date?.slice(0,10)||"-",`${s.starts_at||"-"} - ${s.ends_at||"-"}`,`${s.full_marks}/${s.pass_marks}`,s.room||"-",...(canManageExaminations?[<RowActions items={[{ label: "Remove", danger: true, onClick: ()=>act(()=>api.delete(`/examination-subjects/${s.id}`)) }]} />]:[])])} />
    </Card>
    <Modal
      open={open}
      title={editing?"Edit Examination":"Add Examination"}
      onClose={()=>setOpen(false)}
      className="max-w-3xl"
      footer={<div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-500"><span className="text-rose-600">*</span> Required fields</p><div className="flex justify-end gap-2"><Btn type="button" tone="ghost" disabled={saving} onClick={()=>setOpen(false)}>Cancel</Btn><Btn type="submit" form="examination-form" disabled={saving||dropdownsLoading} className="inline-flex items-center gap-2">{saving&&<LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{saving?"Saving…":editing?"Save Changes":"Save Examination"}</Btn></div></div>}
    >
      <form id="examination-form" onSubmit={save} noValidate className="space-y-5">
        {msg&&msgType==="error"&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{msg}</div>}
        <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          <div className="mb-4 border-b border-slate-200 pb-3"><h4 className="text-sm font-semibold text-slate-900">1. Basic Information</h4><p className="mt-1 text-xs text-slate-500">Set the exam name, terminal, and current status.</p></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Exam Name" required error={formErrors.name}><Input required aria-invalid={Boolean(formErrors.name)} autoFocus placeholder="e.g. Second Terminal Examination 2026" value={form.name} onChange={e=>updateFormField("name",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field>
            <Field label="Terminal / Exam Type" required error={formErrors.exam_type}><Input required aria-invalid={Boolean(formErrors.exam_type)} maxLength={80} placeholder="e.g. Second Terminal" value={form.exam_type} onChange={e=>updateFormField("exam_type",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field>
            <Field label="Status"><Select value={form.status} onChange={e=>updateFormField("status",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100"><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="published">Published</option><option value="archived">Archived</option></Select></Field>
            <div className="sm:col-span-2"><Field label="Description"><Textarea rows={3} placeholder="Optional notes about this examination" value={form.description} onChange={e=>updateFormField("description",e.target.value)} className="min-h-24 rounded-xl border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field></div>
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          <div className="mb-4 border-b border-slate-200 pb-3"><h4 className="text-sm font-semibold text-slate-900">2. Academic Details</h4><p className="mt-1 text-xs text-slate-500">Choose the class, academic session, and subject for this exam.</p></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Class" required error={formErrors.school_class_id}><Select required aria-invalid={Boolean(formErrors.school_class_id)} disabled={dropdownsLoading} value={form.school_class_id} onChange={e=>updateFormField("school_class_id",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100"><option value="">{dropdownsLoading?"Loading classes…":"Select a class"}</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Academic Session"><Select disabled={dropdownsLoading} value={form.academic_session_id} onChange={e=>updateFormField("academic_session_id",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100"><option value="">{dropdownsLoading?"Loading sessions…":"No session selected"}</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            {!editing&&<div className="sm:col-span-2"><Field label="Subject" required={formSubjects.length>0} error={formErrors.subject_id}><Select required={formSubjects.length>0} aria-invalid={Boolean(formErrors.subject_id)} disabled={dropdownsLoading||!form.school_class_id||formSubjects.length===0} value={form.subject_id} onChange={e=>updateFormField("subject_id",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100"><option value="">{dropdownsLoading?"Loading subjects…":!form.school_class_id?"Select a class first":formSubjects.length?"Select a subject":"No subjects available"}</option>{formSubjects.map((subject:any)=><option key={subject.id} value={String(subject.id)}>{subject.name}</option>)}</Select></Field>{form.school_class_id&&classAssignments.length===0&&<p className="mt-1.5 text-xs text-slate-500">No class-specific subjects are assigned yet; showing all available subjects.</p>}</div>}
          </div>
          {dropdownsLoading&&<p role="status" className="mt-3 flex items-center gap-2 text-xs text-blue-700"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Loading class, session, and subject options…</p>}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
          <div className="mb-4 border-b border-slate-200 pb-3"><h4 className="text-sm font-semibold text-slate-900">3. Examination Timeline</h4><p className="mt-1 text-xs text-slate-500">Set the exam dates and when results will be published.</p></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Start Date" error={formErrors.starts_on}><Input type="date" aria-invalid={Boolean(formErrors.starts_on)} value={form.starts_on} onChange={e=>updateFormField("starts_on",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field>
            <Field label="End Date" error={formErrors.ends_on}><Input type="date" aria-invalid={Boolean(formErrors.ends_on)} value={form.ends_on} onChange={e=>updateFormField("ends_on",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field>
            <Field label="Result Publication Date" error={formErrors.result_publication_on}><Input type="date" aria-invalid={Boolean(formErrors.result_publication_on)} value={form.result_publication_on} onChange={e=>updateFormField("result_publication_on",e.target.value)} className="h-11 rounded-xl border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:ring-4 focus:ring-blue-100" /></Field>
          </div>
        </section>
      </form>
    </Modal>
    <Modal open={schedOpen} title="Add Exam Subject Schedule" onClose={()=>setSchedOpen(false)}><div className="grid gap-3 md:grid-cols-2">
      <Field label="Subject"><Select value={sched.subject_id} onChange={e=>setSched({...sched,subject_id:e.target.value})}><option value="">Select</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Section"><Select value={sched.section_id} onChange={e=>setSched({...sched,section_id:e.target.value})}><option value="">All sections</option>{examSections.map((section:any)=><option key={section.id} value={section.id}>{section.name}</option>)}</Select></Field>
      <Field label="Exam Date"><Input type="date" value={sched.exam_date} onChange={e=>setSched({...sched,exam_date:e.target.value})} /></Field>
      <Field label="Start Time"><Input type="time" value={sched.starts_at} onChange={e=>setSched({...sched,starts_at:e.target.value})} /></Field>
      <Field label="End Time"><Input type="time" value={sched.ends_at} onChange={e=>setSched({...sched,ends_at:e.target.value})} /></Field>
      <Field label="Full Marks"><Input type="number" value={sched.full_marks} onChange={e=>setSched({...sched,full_marks:Number(e.target.value)})} /></Field>
      <Field label="Pass Marks"><Input type="number" value={sched.pass_marks} onChange={e=>setSched({...sched,pass_marks:Number(e.target.value)})} /></Field>
      <Field label="Practical Full"><Input type="number" value={sched.practical_full_marks} onChange={e=>setSched({...sched,practical_full_marks:Number(e.target.value)})} /></Field>
      <Field label="Practical Pass"><Input type="number" value={sched.practical_pass_marks} onChange={e=>setSched({...sched,practical_pass_marks:Number(e.target.value)})} /></Field>
      <Field label="Room"><Input value={sched.room_number} onChange={e=>setSched({...sched,room_number:e.target.value})} /></Field>
    </div><div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setSchedOpen(false)}>Cancel</Btn><Btn onClick={saveSched}>Add</Btn></div></Modal>
  </Page>;
}

export function MarksResultsPage() {
  const [exams,setExams]=useState<AnyRow[]>([]); const [classes,setClasses]=useState<AnyRow[]>([]); const [sections,setSections]=useState<AnyRow[]>([]); const [subjects,setSubjects]=useState<AnyRow[]>([]);
  const [students,setStudents]=useState<AnyRow[]>([]); const [results,setResults]=useState<AnyRow[]>([]); const [scales,setScales]=useState<AnyRow[]>([]); const [assignments,setAssignments]=useState<AnyRow[]>([]);
  const [msg,setMsg]=useState("");
  const [sel,setSel]=useState({school_class_id:"",section_id:"",examination_id:"",subject_id:""});
  const [rows,setRows]=useState<AnyRow[]>([]);
  const [search,setSearch]=useState(""); const [sortBy,setSortBy]=useState<"name"|"roll">("roll"); const [page,setPage]=useState(1);
  const permissions=getWorkspaceUser()?.permissions||[];
  const canEnterMarks=permissions.includes("marks.enter");
  const canManageAcademics=permissions.includes("academics.manage") || permissions.includes("academics.create");
  const canPublishMarks=permissions.includes("marks.publish");
  const pageSize=20;
  const [scaleForm,setScaleForm]=useState<any>({name:"",is_default:false,rules:[{grade:"A+",min_percent:80,max_percent:100,grade_point:4,remarks:"Excellent"},{grade:"A",min_percent:70,max_percent:79,grade_point:3.6,remarks:"Very Good"},{grade:"B",min_percent:60,max_percent:69,grade_point:3.2,remarks:"Good"},{grade:"C",min_percent:50,max_percent:59,grade_point:2.8,remarks:"Satisfactory"},{grade:"D",min_percent:40,max_percent:49,grade_point:2.4,remarks:"Pass"},{grade:"F",min_percent:0,max_percent:39,grade_point:0,remarks:"Fail"}]});
  const [scaleOpen,setScaleOpen]=useState(false);
  const loadBase = async ()=>{ try { const [e,c,sub,sc,a]=await Promise.all([api.get("/examinations"),api.get("/classes"),api.get("/subjects"),api.get("/grading-scales"),api.get("/class-subjects")]); const classRows = asRows(c.data); setExams(asRows(e.data)); setClasses(classRows); setSections(classRows.flatMap((item) => (item.sections ?? []).map((section: AnyRow) => ({ ...section, school_class_id: section.school_class_id ?? item.id })))); setSubjects(asRows(sub.data)); setScales(asRows(sc.data)); setAssignments(asRows(a.data));} catch(e:any){setMsg(errMsg(e));}};
  useEffect(()=>{loadBase();},[]);
  useEffect(()=>{ const loadStudents=async()=>{ if(!sel.school_class_id){setStudents([]); setRows([]); return;} try { const r=await api.get(`/classes/${sel.school_class_id}/students`); const list=asRows(r.data); setStudents(sel.section_id ? list.filter((s:any)=>String(s.section_id)===String(sel.section_id)) : list); } catch(e:any){setMsg(errMsg(e));}}; loadStudents(); },[sel.school_class_id,sel.section_id]);
  const loadResults = async ()=>{ if(!sel.examination_id){setResults([]); return;} try { const r=await api.get(`/examinations/${sel.examination_id}/results`); setResults(asRows(r.data.data?.students));} catch(e:any){setMsg(errMsg(e));}};
  useEffect(()=>{loadResults();},[sel.examination_id]);
  useEffect(()=>{setRows(students.map((student:any)=>{ const result=results.find((item:any)=>Number(item.student?.id)===Number(student.id)); const subject=result?.subjects?.find((item:any)=>Number(item.subject_id)===Number(sel.subject_id)); return {student_id:student.id,theory_marks:subject?.theory_marks??"",practical_marks:subject?.practical_marks??""};}));},[students,results,sel.subject_id]);
  const selectedAssignment=assignments.find((item:any)=>Number(item.school_class_id)===Number(sel.school_class_id)&&Number(item.subject_id)===Number(sel.subject_id));
  const classAssignments=assignments.filter((assignment:any)=>Number(assignment.school_class_id)===Number(sel.school_class_id));
  const availableSubjects=!sel.school_class_id
    ? []
    : classAssignments.length>0
      ? subjects.filter((subject:any)=>classAssignments.some((assignment:any)=>Number(assignment.subject_id)===Number(subject.id)))
      : subjects;
  const filteredRows=rows.filter((row:any)=>{const student=students.find((item:any)=>Number(item.id)===Number(row.student_id)); return `${student?.first_name||""} ${student?.last_name||""} ${student?.roll_number||""} ${student?.admission_number||""}`.toLowerCase().includes(search.toLowerCase());}).sort((first:any,second:any)=>{const a=students.find((item:any)=>Number(item.id)===Number(first.student_id)); const b=students.find((item:any)=>Number(item.id)===Number(second.student_id)); return String(sortBy==="roll"?a?.roll_number||"":`${a?.first_name||""} ${a?.last_name||""}`).localeCompare(String(sortBy==="roll"?b?.roll_number||"":`${b?.first_name||""} ${b?.last_name||""}`),undefined,{numeric:true,sensitivity:"base"});});
  const pageCount=Math.max(1,Math.ceil(filteredRows.length/pageSize));
  const pageRows=filteredRows.slice((page-1)*pageSize,page*pageSize).map((row:any)=>({row,index:rows.findIndex((item:any)=>Number(item.student_id)===Number(row.student_id))}));
  const scoreRow=(row:AnyRow)=>{const theory=Number(row.theory_marks||0); const practical=Number(row.practical_marks||0); const full=Number(selectedAssignment?.full_marks||0); const practicalFull=Number(selectedAssignment?.practical_full_marks||0); const maximum=full+practicalFull; const total=theory+practical; const percentage=maximum?Math.round(total/maximum*10000)/100:0; const passed=theory>=Number(selectedAssignment?.pass_marks||0)&&practical>=Number(selectedAssignment?.practical_pass_marks||0)&&total<=maximum&&percentage>=40; const grade=!passed?"F":percentage>=90?"A+":percentage>=80?"A":percentage>=70?"B+":percentage>=60?"B":percentage>=50?"C":"D"; return {total,maximum,percentage,passed,grade};};
  const saveMarks = async ()=>{ if(!sel.examination_id||!sel.subject_id) { setMsg("Select exam and subject."); return; } const submitted=rows.filter((row:any)=>row.theory_marks!==""); if(!submitted.length){setMsg("Enter marks for at least one student before saving.");return;} try { await api.post(`/examinations/${sel.examination_id}/marks`, { subject_id:Number(sel.subject_id), marks: submitted.map((row:any)=>({student_id:row.student_id,theory_marks:Number(row.theory_marks),practical_marks:row.practical_marks===""?null:Number(row.practical_marks)})) }); setMsg("Marks saved as draft."); await loadResults(); } catch(e:any){ setMsg(errMsg(e)); } };
  const workflow = async (action:string)=>{ if(!sel.examination_id) return; try { await api.post(`/examinations/${sel.examination_id}/workflow`,{action}); setMsg(`Marks ${action} successful.`); loadResults(); } catch(e:any){ setMsg(errMsg(e)); } };
  const saveScale = async ()=>{ try { await api.post("/grading-scales", scaleForm); setScaleOpen(false); loadBase(); } catch(e:any){ setMsg(errMsg(e)); } };
  const filteredSections = sections.filter((s:any)=>!sel.school_class_id || String(s.school_class_id)===String(sel.school_class_id));
  const exportResults=()=>{const csv=[["Roll Number","Student","Subject","Full Marks","Pass Marks","Obtained","Percentage","Grade","Status"],...filteredRows.map((row:any)=>{const student=students.find((item:any)=>Number(item.id)===Number(row.student_id));const score=scoreRow(row);return [student?.roll_number||"",`${student?.first_name||""} ${student?.last_name||""}`.trim(),subjects.find((item:any)=>Number(item.id)===Number(sel.subject_id))?.name||"",selectedAssignment?.full_marks||"",selectedAssignment?.pass_marks||"",score.total,score.percentage,score.grade,score.passed?"Pass":"Fail"];})].map(line=>line.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(",")).join("\r\n");const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));link.download="marks-results.csv";link.click();URL.revokeObjectURL(link.href);};
  return <Page title="Marks & Results" subtitle="Enter, review, and publish class and subject results." action={canManageAcademics?<Btn tone="primary" onClick={()=>setScaleOpen(true)}>Add Grading Scale</Btn>:undefined}>
    {msg && <div className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">{msg}</div>}
    <Card title="Selection"><div className="grid gap-3 md:grid-cols-4">
      <Field label="Class"><Select value={sel.school_class_id} onChange={e=>setSel({...sel,school_class_id:e.target.value,section_id:"",subject_id:""})}><option value="">Select</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="Section"><Select value={sel.section_id} onChange={e=>setSel({...sel,section_id:e.target.value})}><option value="">All</option>{filteredSections.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Exam"><Select value={sel.examination_id} onChange={e=>setSel({...sel,examination_id:e.target.value,subject_id:""})}><option value="">Select</option>{exams.filter((exam:any)=>!sel.school_class_id||Number(exam.school_class_id)===Number(sel.school_class_id)).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</Select></Field>
      <Field label="Subject"><Select disabled={!sel.school_class_id} value={sel.subject_id} onChange={e=>setSel({...sel,subject_id:e.target.value})}><option value="">Select</option>{availableSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
    </div></Card>
    <Card title="Marks Entry" action={canEnterMarks?<div className="flex flex-wrap gap-2"><Btn tone="ghost" onClick={saveMarks}>Save Draft</Btn>{canPublishMarks&&<RowActions items={[{ label:"Submit",onClick:()=>workflow("submit") },{ label:"Approve",onClick:()=>workflow("approve") },{ label:"Publish",onClick:()=>workflow("publish") },{ label:"Lock",onClick:()=>workflow("lock") }]} />}</div>:undefined}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <Field label="Search student"><Input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Name, roll, or admission no." /></Field>
          <Field label="Sort by"><Select value={sortBy} onChange={e=>setSortBy(e.target.value as "name"|"roll")}><option value="roll">Roll number</option><option value="name">Name</option></Select></Field>
          <div className="text-sm text-slate-500 sm:self-end sm:pb-2">{selectedAssignment?`Full marks ${selectedAssignment.full_marks} · Pass marks ${selectedAssignment.pass_marks}`:""}</div>
        </div>
          <div className="flex gap-2">
            <Btn type="button" tone="ghost" onClick={()=>window.print()}>Print / PDF</Btn>
            <Btn type="button" tone="ghost" onClick={exportResults}>Export CSV</Btn>
          </div>
      </div>
      <Table cols={["Roll","Student","Theory","Practical","Obtained","%","Grade","Status"]} rows={pageRows.map(({row,index}:any)=>{const student=students.find((item:any)=>Number(item.id)===Number(row.student_id));const score=scoreRow(row);return [student?.roll_number||"-",`${student?.first_name||""} ${student?.last_name||""}`.trim(),canEnterMarks?<Input aria-label={`Theory marks for ${student?.first_name||"student"}`} type="number" min={0} max={selectedAssignment?.full_marks} value={row.theory_marks} onChange={e=>setRows((current:any[])=>current.map((item:any,i:number)=>i===index?{...item,theory_marks:e.target.value}:item))}/>:row.theory_marks||"-",canEnterMarks?<Input aria-label={`Practical marks for ${student?.first_name||"student"}`} type="number" min={0} max={selectedAssignment?.practical_full_marks||0} value={row.practical_marks} onChange={e=>setRows((current:any[])=>current.map((item:any,i:number)=>i===index?{...item,practical_marks:e.target.value}:item))}/>:row.practical_marks||"-",`${score.total}/${score.maximum}`,`${score.percentage}%`,score.grade,<span className={score.passed?"text-emerald-700":"text-rose-700"}>{score.passed?"Pass":"Fail"}</span>];})}/>
      <div className="mt-3 flex items-center justify-between text-sm text-slate-600"><span>{filteredRows.length} students</span><div className="flex items-center gap-2"><Btn tone="ghost" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Btn><span>Page {page} of {pageCount}</span><Btn tone="ghost" disabled={page>=pageCount} onClick={()=>setPage(page+1)}>Next</Btn></div></div>
    </Card>
    <Card title="Results / Report Preview"><Table cols={["Student","Admission No","Obtained","Maximum","%","Grade","Result"]} rows={results.map((r:any)=>[`${r.student?.first_name||""} ${r.student?.last_name||""}`.trim(),r.student?.admission_number||"-",r.total,r.maximum,`${r.percentage}%`,r.grade,r.passed?"Pass":"Fail"])} /></Card>
    {canManageAcademics&&<Card title="Grading Scales"><Table cols={["Name","Default","Grades"]} rows={scales.map((s:any)=>[s.name,s.is_default?"Yes":"No",(s.rules||[]).map((i:any)=>`${i.grade}:${i.min_percent}-${i.max_percent}`).join(", ")])} /></Card>}
    <Modal open={scaleOpen} title="Add Grading Scale" onClose={()=>setScaleOpen(false)}>
      <div className="grid gap-3 md:grid-cols-2"><Field label="Scale Name"><Input value={scaleForm.name} onChange={e=>setScaleForm({...scaleForm,name:e.target.value})} /></Field><label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" checked={scaleForm.is_default} onChange={e=>setScaleForm({...scaleForm,is_default:e.target.checked})} /> Default scale</label></div>
      <div className="mt-3 space-y-2">{scaleForm.rules.map((it:any,idx:number)=><div key={idx} className="grid gap-2 md:grid-cols-6"><Input placeholder="Grade" value={it.grade} onChange={e=>{const rules=[...scaleForm.rules]; rules[idx]={...it,grade:e.target.value}; setScaleForm({...scaleForm,rules});}} /><Input type="number" placeholder="Min" value={it.min_percent} onChange={e=>{const rules=[...scaleForm.rules]; rules[idx]={...it,min_percent:Number(e.target.value)}; setScaleForm({...scaleForm,rules});}} /><Input type="number" placeholder="Max" value={it.max_percent} onChange={e=>{const rules=[...scaleForm.rules]; rules[idx]={...it,max_percent:Number(e.target.value)}; setScaleForm({...scaleForm,rules});}} /><Input type="number" placeholder="GPA" value={it.grade_point} onChange={e=>{const rules=[...scaleForm.rules]; rules[idx]={...it,grade_point:Number(e.target.value)}; setScaleForm({...scaleForm,rules});}} /><Input placeholder="Remarks" value={it.remarks} onChange={e=>{const rules=[...scaleForm.rules]; rules[idx]={...it,remarks:e.target.value}; setScaleForm({...scaleForm,rules});}} /><Btn tone="danger" onClick={()=>setScaleForm({...scaleForm,rules:scaleForm.rules.filter((_:any,i:number)=>i!==idx)})}>Remove</Btn></div>)}</div>
      <div className="mt-3 flex gap-2"><Btn tone="ghost" onClick={()=>setScaleForm({...scaleForm,rules:[...scaleForm.rules,{grade:"",min_percent:0,max_percent:0,grade_point:0,remarks:""}]})}>Add Grade Row</Btn></div>
      <div className="mt-4 flex justify-end gap-2"><Btn tone="ghost" onClick={()=>setScaleOpen(false)}>Cancel</Btn><Btn onClick={saveScale}>Save Scale</Btn></div>
    </Modal>
  </Page>;
}
