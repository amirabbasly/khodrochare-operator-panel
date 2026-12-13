'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import ChangePasswordModal from '@/components/ChangePasswordModal';
import { NAV_ITEMS } from '@/lib/constants';
import { faDateWithWeekday, initials, todayISO } from '@/lib/format';

export default function PanelShell({ children }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
  const drawer=useRef(null),trigger=useRef(null);
  useEffect(()=>{try{setCollapsed(localStorage.getItem('kcrm.sidebar-collapsed')==='true');}catch{}const media=window.matchMedia('(max-width:980px)');const update=()=>setMobile(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  function toggle(){if(mobile){setMenuOpen(value=>!value);return;}setCollapsed(value=>{try{localStorage.setItem('kcrm.sidebar-collapsed',String(!value));}catch{}return !value;});}
  function closeMenu(){if(mobile){setMenuOpen(false);trigger.current?.focus();}else if(!collapsed)toggle();}
  useEffect(()=>{if(!mobile||!menuOpen)return;const previous=document.body.style.overflow;document.body.style.overflow='hidden';const focusables=()=>Array.from(drawer.current?.querySelectorAll('a[href],button:not(:disabled)')||[]);focusables()[0]?.focus();const key=e=>{if(e.key==='Escape'){setMenuOpen(false);trigger.current?.focus();}if(e.key==='Tab'){const nodes=focusables(),first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}};document.addEventListener('keydown',key);return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',key);};},[mobile,menuOpen]);
  const [passwordOpen, setPasswordOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  if (loading || !user) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="loading-block">
          <span className="spinner" />
          <span>در حال بارگذاری پنل…</span>
        </div>
      </div>
    );
  }

  const navItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const activeItem = navItems.find((item) => pathname.startsWith(item.href));

  return (
    <div className={`app-shell${collapsed?' sidebar-collapsed':''}`}>
      <div
        className={`sidebar-backdrop ${menuOpen ? 'open' : ''}`}
        onClick={closeMenu}
        aria-hidden="true"
      />

      <aside id="crm-sidebar" ref={drawer} className={`sidebar ${menuOpen ? 'open' : ''}`} inert={mobile?!menuOpen:collapsed} aria-hidden={mobile?!menuOpen:collapsed}>
        <div className="brand"><button type="button" className="sidebar-close" onClick={closeMenu} aria-label="بستن منو">×</button>
          <div className="brand-logo">🚗</div>
          <div>
            <div className="brand-title">امداد خودرو سراسری</div>
            <div className="brand-subtitle">سامانه مدیریت اپراتورها (CRM)</div>
          </div>
        </div>

        <div className="sidebar-section-title">منوی اصلی</div>
        <nav>
          <ul className="nav-list">
            {navItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`nav-link ${pathname.startsWith(item.href) ? 'active' : ''}`}
                >
                  <span className="nav-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="nav-text">
                    <span className="nav-label">{item.label}</span>
                    <span className="nav-desc">{item.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="avatar">{initials(user.fullName)}</span>
            <div>
              <div className="sidebar-user-name">{user.fullName}</div>
              <div className="sidebar-user-role">
                {user.role === 'admin' ? 'مدیر سیستم' : 'اپراتور پاسخگو'}
              </div>
            </div>
          </div>
          {user.role === 'admin' ? (
            <button
              type="button"
              className="sidebar-logout"
              onClick={() => setPasswordOpen(true)}
              style={{ marginBottom: 8 }}
            >
              🔑 تغییر رمز عبور
            </button>
          ) : (
            <div className="sidebar-hint" style={{ marginBottom: 8 }}>
              🔒 رمز عبور و اطلاعات حساب فقط توسط مدیر تغییر می‌کند
            </div>
          )}
          <button type="button" className="sidebar-logout" onClick={logout}>
            خروج از حساب
          </button>
        </div>
      </aside>

      <div className="content-area">
        <header className="topbar">
          <div className="flex-center gap-12">
            <button
              type="button"
              className="menu-toggle"
              ref={trigger}
              onClick={toggle}
              aria-label="منو"
              aria-controls="crm-sidebar"
              aria-expanded={mobile?menuOpen:!collapsed}
            >
              ☰
            </button>
            <div>
              <div className="topbar-title">{activeItem?.label || 'پنل مدیریت'}</div>
              <div className="topbar-subtitle">{activeItem?.description || 'سامانه CRM امداد خودرو'}</div>
            </div>
          </div>

          <div className="topbar-actions">
            <Link href="/store" className={`topbar-store-link${pathname.startsWith('/store') ? ' active' : ''}`} aria-current={pathname.startsWith('/store') ? 'page' : undefined}>
              <span aria-hidden="true">▣</span><span>فروشگاه</span>
            </Link>
            <Link href="/finance" className={`topbar-finance-link${pathname.startsWith('/finance') ? ' active' : ''}`} aria-current={pathname.startsWith('/finance') ? 'page' : undefined}>
              <span aria-hidden="true">﷼</span><span>مالی / لینک پرداخت</span>
            </Link>
            <span className="topbar-date">{faDateWithWeekday(todayISO())}</span>
            <span className="badge badge-brand">
              {user.role === 'admin' ? '👤 مدیر' : '🎧 اپراتور'}
            </span>
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      {user.role === 'admin' ? (
        <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      ) : null}
    </div>
  );
}
