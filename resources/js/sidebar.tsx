import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export interface NavItem {
    label: string;
    to: string;
    icon?: LucideIcon;
    permission?: string | null;
    any?: string[];
    children?: NavItem[];
}

export function InstitutionSidebar({
    items,
    collapsed,
    onNavigate,
    searchQuery,
}: {
    items: NavItem[];
    collapsed: boolean;
    onNavigate: () => void;
    searchQuery: string;
}) {
    const location = useLocation();
    const currentPath = location.pathname + location.search;
    const paths = items.flatMap((item) => [item.to, ...(item.children ?? []).map((child) => child.to)]);
    const [openItems, setOpenItems] = useState<string[]>([]);

    useEffect(() => {
        const activeItems = items
            .filter((item) => item.children?.length && (
                isActive(currentPath, item.to, paths)
                || item.children.some((child) => isActive(currentPath, child.to, paths))
            ))
            .map((item) => item.to);

        setOpenItems((current) => (
            current.length === activeItems.length && current.every((to, index) => to === activeItems[index])
                ? current
                : activeItems
        ));
    }, [items, location.pathname, location.search]);

    return (
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-6" aria-label="School dashboard navigation">
            {items.length > 0 ? (
                <div className="space-y-1">
                    {items.map((item) => {
                        const Icon = item.icon;
                        const activeChild = item.children?.some((child) => isActive(currentPath, child.to, paths)) ?? false;
                        const active = isActive(currentPath, item.to, paths) || activeChild;
                        const expanded = openItems.includes(item.to)
                            || Boolean(searchQuery && item.children?.length);

                        return (
                            <div key={item.to}>
                                <div className={`flex items-center rounded-xl transition-colors ${active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100'}`}>
                                    {item.children?.length && !collapsed ? (
                                        <button
                                            type="button"
                                            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${item.label}`}
                                            aria-expanded={expanded}
                                            onClick={() => setOpenItems((current) => current.includes(item.to)
                                                ? current.filter((to) => to !== item.to)
                                                : [...current, item.to])}
                                            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium"
                                        >
                                            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
                                            <span className="truncate">{item.label}</span>
                                            <ChevronDown className={`ml-auto size-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                                        </button>
                                    ) : (
                                        <Link
                                            to={item.to}
                                            title={collapsed ? item.label : undefined}
                                            aria-label={collapsed ? item.label : undefined}
                                            aria-current={isActive(currentPath, item.to, paths) ? 'page' : undefined}
                                            onClick={onNavigate}
                                            className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${collapsed ? 'justify-center' : ''}`}
                                        >
                                            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
                                            {!collapsed && <span className="truncate">{item.label}</span>}
                                        </Link>
                                    )}
                                </div>
                                <AnimatePresence initial={false}>
                                    {!collapsed && expanded && item.children && item.children.length > 0 && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.18 }}
                                            className="overflow-hidden"
                                        >
                                            <div className="space-y-0.5 pb-1 pl-5 pt-1">
                                                {item.children.map((child) => {
                                                    const ChildIcon = child.icon;
                                                    const childActive = isActive(currentPath, child.to, paths);

                                                    return (
                                                        <Link
                                                            key={child.to}
                                                            to={child.to}
                                                            title={collapsed ? child.label : undefined}
                                                            aria-current={childActive ? 'page' : undefined}
                                                            onClick={onNavigate}
                                                            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors ${childActive ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
                                                        >
                                                            {ChildIcon && <ChildIcon className="size-3.5 shrink-0" aria-hidden="true" />}
                                                            <span className="truncate">{child.label}</span>
                                                        </Link>
                                                    );
                                                })}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className="px-3 py-4 text-sm text-slate-500">No navigation items match your search.</p>
            )}
        </nav>
    );
}

export interface NavGroup {
    label: string;
    icon: LucideIcon;
    items: NavItem[];
}

export function AppSidebar({
    groups,
    collapsed,
    onNavigate,
}: {
    groups: NavGroup[];
    collapsed: boolean;
    onNavigate: () => void;
}) {
    const location = useLocation();
    const paths = groups.flatMap((group) => group.items.flatMap((item) => [item.to, ...(item.children ?? []).map((child) => child.to)]));
    const [openGroups, setOpenGroups] = useState<string[]>([]);
    const [openItems, setOpenItems] = useState<string[]>([]);

    useEffect(() => {
        const currentPath = location.pathname + location.search;
        const active = groups.filter((group) => group.items.some((item) => isActive(currentPath, item.to, paths) || item.children?.some((child) => isActive(currentPath, child.to, paths)))).map((group) => group.label);
        const activeItems = groups.flatMap((group) => group.items.filter((item) => item.children?.some((child) => isActive(currentPath, child.to, paths))).map((item) => item.to));
        setOpenGroups((current) => current.length === active.length && current.every((label, index) => label === active[index]) ? current : active);
        setOpenItems((current) => current.length === activeItems.length && current.every((to, index) => to === activeItems[index]) ? current : activeItems);
    }, [location.pathname, location.search, groups]);

    return (
        <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-6" aria-label="Sidebar">
            {groups.map((group) => {
                const Icon = group.icon;
                const expanded = openGroups.includes(group.label);
                const currentPath = location.pathname + location.search;
                const groupActive = group.items.some((item) => isActive(currentPath, item.to, paths) || item.children?.some((child) => isActive(currentPath, child.to, paths)));

                if (group.items.length === 1) {
                    const item = group.items[0];
                    const active = isActive(currentPath, item.to, paths);

                    return (
                        <section key={group.label}>
                            <Link
                                to={item.to}
                                title={collapsed ? item.label : undefined}
                                aria-current={active ? 'page' : undefined}
                                onClick={onNavigate}
                                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100'}`}
                            >
                                <Icon className="size-4 shrink-0" />
                                {!collapsed && item.label}
                            </Link>
                        </section>
                    );
                }

                return (
                    <section key={group.label}>
                        <button
                            type="button"
                            aria-expanded={expanded}
                            title={collapsed ? group.label : undefined}
                            onClick={() => setOpenGroups((current) => current.includes(group.label) ? current.filter((label) => label !== group.label) : [...current, group.label])}
                            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${groupActive ? 'bg-blue-50/70 text-blue-800' : 'text-slate-700 hover:bg-slate-100'}`}
                        >
                            <Icon className="size-4 shrink-0" />
                            {!collapsed && <span className="truncate">{group.label}</span>}
                            {!collapsed && <ChevronDown className={`ml-auto size-4 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />}
                        </button>
                        <AnimatePresence initial={false}>
                            {expanded && !collapsed && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.18 }}
                                    className="overflow-hidden"
                                >
                                    <div className="mt-1 space-y-0.5 pl-4">
                                        {group.items.map((item) => {
                                            const active = isActive(currentPath, item.to, paths);

                                            if (!item.children?.length) {
                                                return (
                                                    <Link key={item.to} to={item.to} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={`block rounded-lg px-3 py-2 text-sm transition-colors ${active ? 'bg-blue-50 font-medium text-blue-800' : 'text-slate-600 hover:bg-slate-100'}`}>
                                                        {item.label}
                                                    </Link>
                                                );
                                            }

                                            const itemExpanded = openItems.includes(item.to);

                                            return (
                                                <div key={item.to}>
                                                    <div className="flex items-center rounded-lg">
                                                        <Link to={item.to} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={`min-w-0 flex-1 truncate px-3 py-2 text-sm transition-colors ${active ? 'font-medium text-blue-800' : 'text-slate-600 hover:text-slate-900'}`}>
                                                            {item.label}
                                                        </Link>
                                                        <button type="button" aria-label={`Toggle ${item.label}`} aria-expanded={itemExpanded} onClick={() => setOpenItems((current) => current.includes(item.to) ? current.filter((to) => to !== item.to) : [...current, item.to])} className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
                                                            <ChevronDown className={`size-4 transition-transform ${itemExpanded ? 'rotate-180' : ''}`} />
                                                        </button>
                                                    </div>
                                                    <AnimatePresence initial={false}>
                                                        {itemExpanded && (
                                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.16 }} className="overflow-hidden pl-3">
                                                                {item.children.map((child) => (
                                                                    <Link key={child.to} to={child.to} title={child.label} onClick={onNavigate} aria-current={isActive(currentPath, child.to, paths) ? 'page' : undefined} className={`block rounded-lg px-3 py-1.5 text-xs transition-colors ${isActive(currentPath, child.to, paths) ? 'bg-blue-50 font-medium text-blue-800' : 'text-slate-500 hover:bg-slate-100'}`}>
                                                                        {child.label}
                                                                    </Link>
                                                                ))}
                                                            </motion.div>
                                                        )}
                                                    </AnimatePresence>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                        {collapsed && (
                            <div className="mt-1 space-y-1">
                                {group.items.map((item) => (
                                    <div key={item.to} className="space-y-1">
                                        <Link to={item.to} title={item.label} onClick={onNavigate} aria-label={item.label} aria-current={isActive(currentPath, item.to, paths) ? 'page' : undefined} className={`block rounded-lg px-3 py-2 text-center text-xs ${isActive(currentPath, item.to, paths) ? 'bg-blue-50 text-blue-800' : 'text-slate-500 hover:bg-slate-100'}`}>
                                            {item.icon ? <item.icon className="mx-auto size-4" /> : item.label.slice(0, 1)}
                                        </Link>
                                        {(item.children ?? []).map((child) => (
                                            <Link key={child.to} to={child.to} title={child.label} onClick={onNavigate} aria-label={child.label} aria-current={isActive(currentPath, child.to, paths) ? 'page' : undefined} className={`block rounded-lg px-3 py-1.5 text-center text-xs ${isActive(currentPath, child.to, paths) ? 'bg-blue-50 text-blue-800' : 'text-slate-400 hover:bg-slate-100'}`}>
                                                {child.label.slice(0, 1)}
                                            </Link>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                );
            })}
        </nav>
    );
}

function isActive(currentPath: string, to: string, all: string[]): boolean {
    const [pathname, search = ''] = currentPath.split('?');
    const [targetPath, targetSearch] = to.split('?');

    if (targetSearch && pathname === targetPath) {
        return new URLSearchParams(search).toString() === new URLSearchParams(targetSearch).toString();
    }

    if (pathname === targetPath) {
        return true;
    }

    if (!pathname.startsWith(`${targetPath}/`)) {
        return false;
    }

    return !all.some((other) => {
        const otherPath = other.split('?')[0];

        return otherPath !== targetPath && otherPath.startsWith(targetPath) && (pathname === otherPath || pathname.startsWith(`${otherPath}/`));
    });
}

export function visibleGroups(groups: NavGroup[], permissions: string[], roles: string[]): NavGroup[] {
    return groups
        .map((group) => ({
            ...group,
            items: visibleItems(group.items, permissions, roles),
            }))
        .filter((group) => group.items.length > 0);
}

export function visibleItems(items: NavItem[], permissions: string[], roles: string[]): NavItem[] {
    const canSee = (item: NavItem): boolean => {
        if (item.permission === 'institution-admin' && !roles.includes('institution-admin') && !roles.includes('institution-owner')) {
            return false;
        }

        if (item.any?.length && !item.any.some((permission) => permissions.includes(permission))) {
            return false;
        }

        if (item.permission && item.permission !== 'institution-admin' && !permissions.includes(item.permission)) {
            return false;
        }

        return true;
    };

    return items
        .filter((item) => canSee(item) && (!item.children?.length || item.children.some(canSee)))
        .map((item) => ({
            ...item,
            children: item.children?.filter(canSee),
        }));
}

export function NotePage({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{detail}</p>
            {children}
        </section>
    );
}
